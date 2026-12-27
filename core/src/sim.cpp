#include "skicore/sim.h"

namespace ski {

namespace {
constexpr double kDt = 1.0 / 479.9;  // inner step
constexpr double kLean = 11.0;     // how quickly the body changes lean, rad/s natural frequency
}  // namespace

Sim::Sim(const Terrain& tt, const Body& b, const SkiGear& g, const Technique& q, const RunOptions& o)
    : tech(q), opt(o), T(tt), body(b), gear(g) {
  mass = b.total(2 * (g.mass + g.binding));
  legMax = b.maxLeg();
  legMin = b.minLeg();
}

void Sim::setLine(const Path* l, const Path* c) {
  line = l;
  cpath = c;
  // The skis' track is longer than the body's path, so match them up point by point.
  toFoot.clear();
  swing = 1;
  if (!l || !c) return;
  size_t j = 0;
  for (const PathPoint& a : c->p) {
    auto d2 = [&](size_t k) { double dx = l->p[k].x - a.x, dy = l->p[k].y - a.y; return dx * dx + dy * dy; };
    size_t best = j;
    for (size_t k = j; k < std::min(l->p.size(), j + 14); k++) if (d2(k) < d2(best)) best = k;
    j = best;
    toFoot.push_back(l->p[j].s);
  }
  if (!l->p.empty() && l->p.back().turn > 0) {
    double each = l->length() / (l->p.back().turn + 1);
    swing = std::pow(kPi * std::sqrt(legMax * tech.stance / kG) * tech.speed / std::max(1.0, each), 2);
  }
}

double Sim::footS(double s) const {
  if (toFoot.empty()) return s;
  double f = clampd(s / cpath->ds, 0, double(toFoot.size() - 1));
  size_t i = size_t(f), k = std::min(i + 1, toFoot.size() - 1);
  return lerp(toFoot[i], toFoot[k], f - double(i));
}

// The ski bridges small hollows: height is averaged along its length, slope taken tip to tail.
Hit Sim::footing(double x, double y, const Vec3& along) const {
  Hit c = T.surface(x, y);
  if (c.kind == Surface::Box) return c;
  double q = 0.30 * gear.length;
  double ax = along.x, ay = along.y, l = std::sqrt(ax * ax + ay * ay);
  if (l < 1e-6) return c;
  ax /= l; ay /= l;
  double a = T.height(x + ax * q, y + ay * q), b = T.height(x - ax * q, y - ay * q);
  double w = 0.35;  // sideways, the two feet
  double r = T.height(x + ay * w, y - ax * w), s = T.height(x - ay * w, y + ax * w);
  double gz = (a - b) / (2 * q), gs = (r - s) / (2 * w);
  double z = 0.5 * c.z + 0.17 * (a + b) + 0.08 * (r + s);
  Vec3 fwd(ax, ay, gz), right(ay, -ax, gs);
  return {z, right.cross(fwd).norm(), Surface::Snow};
}

Vec3 Sim::feetAt(const Vec3& e, double& len, Hit& hit, const Vec3& along) const {
  double l = len;
  for (int i = 0; i < 4; i++) {
    Vec3 f = p - e * l;
    hit = footing(f.x, f.y, along);
    // Newton step along the leg toward the surface.
    double gap = f.z - hit.z, rate = e.dot(hit.n) / std::max(0.2, hit.n.z);
    l += gap / std::max(0.3, rate);
    l = clampd(l, 0.1, 30);
    if (std::fabs(gap) < 1e-4) break;
  }
  len = l;
  Vec3 f = p - e * l;
  hit = footing(f.x, f.y, along);
  return f;
}

// Height of the snow above the smoothed hill, some distance ahead along the line.
double Sim::reliefAhead(double ds) const {
  double x, y;
  if (line && !line->p.empty()) {
    PathPoint a = line->at(footS(sLine + ds));
    x = a.x; y = a.y;
  } else {
    double k = steerK, h = heading + 0.5 * k * ds;
    x = p.x + std::sin(h) * ds;
    y = p.y + std::cos(h) * ds;
  }
  return T.reliefAt(x, y);
}

// Turning inertia about the long axis: torso and legs, arms by how far out they are, skis and boots.
double Sim::spinInertia(double arms) const {
  double m = body.mass, h = body.height;
  double trunk = 0.0165 * m * h * h * 0.31;                // roughly a 17 cm cylinder
  double arm = 0.10 * m * std::pow(lerp(0.20, 0.58, arms), 2);
  double one = gear.mass * gear.length * gear.length / 12 + (gear.mass + gear.binding + 2.2) * std::pow(0.5 * tech.width + 0.04, 2) + 2.2 * 0.006;
  return trunk + arm + 2 * one;
}

// Arms come in just after takeoff and open again to slow the last part of a spin.
double Sim::armsAt(double airNow, double done, double goal) const {
  double arms = 1 - tech.tuck * smoothstep(0.02, 0.18, airNow);
  return lerp(arms, 1.0, smoothstep(goal * 0.80, goal, done));
}

void Sim::reset(double x, double y, double speed, double head) {
  heading = head;
  t = 0;
  Vec3 n = T.meanNormal(x, y);
  L = tech.stance * legMax;
  Vec3 dir = reject(Vec3(std::sin(head), std::cos(head), 0), n).norm();
  p = Vec3(x, y, T.height(x, y)) + n * L;
  v = dir * speed;
  phi = dphi = eps = slip = edge = 0;
  force = legForceAvg = 1;
  brakeHold = 0.35;
  brakeAvg = leanOver = 0;
  sLine = 0;
  if (line && cpath && !cpath->p.empty()) {
    // Begin already balanced over the first turn.
    PathPoint c = cpath->at(0), f = line->at(footS(0));
    phi = std::atan(clampd(((c.x - f.x) * std::cos(c.heading) - (c.y - f.y) * std::sin(c.heading)) / L, -1.0, 1.0));
    p = Vec3(x, y, T.height(x, y)) + n * (L * std::cos(phi));
  }
  yawBase = yaw = opt.switchStance ? kPi : 0;
  contact = true;
  live = Metrics{};
  live.speedStart = speed;
}

double estimateAir(const Terrain& t, double speed, double pop) {
  const JumpSpec& J = t.spec.jump;
  if (!J.on) return 0;
  double a = rad(J.takeoff), vy = speed * std::cos(a) - pop * std::sin(a), vz = speed * std::sin(a) + pop * std::cos(a);
  double y = J.y, z = t.lipZ;
  for (double s = 0; s < 6; s += 0.002) {
    y += vy * 0.002;
    vz -= kG * 0.002;
    z += vz * 0.002;
    if (s > 0.1 && z <= t.height(0, y)) return s;
  }
  return 6;
}

// How long this flight will last, with the legs reaching for the snow as they do below.
double Sim::flightTime(double leg) const {
  Vec3 q = p, u = v;
  Vec3 n = T.meanNormal(p.x, p.y);
  const double h = 0.004;
  for (double s = 0; s < 5; s += h) {
    u.z -= kG * h;
    q += u * h;
    leg = approach(leg, lerp(0.80, 0.93, smoothstep(0.25, 0.55, s)) * legMax, 0.10, h);
    Vec3 f = q - n * leg;
    if (s > 0.12 && f.z <= T.surface(f.x, f.y).z) return s;
  }
  return 5;
}

Frame Sim::step(double dt, const Input* in) {
  int n = std::max(1, int(std::ceil(dt / kDt)));
  double h = dt / n;
  Frame fr{};
  for (int it = 0; it < n; it++) {
    t += h;
    const bool onLine = line && cpath && !line->p.empty();
    Vec3 nb = T.meanNormal(p.x, p.y);
    double sp = v.len();
    Vec3 dirH(std::sin(heading), std::cos(heading), 0);
    if (std::hypot(v.x, v.y) > 0.4) { heading = std::atan2(v.x, v.y); dirH = Vec3(std::sin(heading), std::cos(heading), 0); }
    Vec3 tv = reject(dirH, nb).norm(), B = tv.cross(nb).norm();  // B points to the skier's right of travel
    double vh = std::hypot(v.x, v.y);

    // ---- Where to go ------------------------------------------------------
    double kappa = 0, latErr = 0, latRate = 0, phase = 0.5, targetSpeed = tech.speed, offset = 0;
    int side = 0, turn = 0;
    if (onLine) {
      sLine += vh * h;
      for (int k = 0; k < 2; k++) {
        PathPoint a = cpath->at(sLine);
        double along = (p.x - a.x) * std::sin(a.heading) + (p.y - a.y) * std::cos(a.heading);
        sLine = clampd(sLine + along, 0, cpath->length());
      }
      // Looking a second or more ahead gives time to move early; looking at the ski tips makes every move late.
      double ahead = 0.165 - 0.13 * clampd(1 - tech.look / 1.3, 0, 1);
      PathPoint a = cpath->at(sLine), q = cpath->at(sLine + vh * ahead), qf = line->at(footS(sLine + vh * ahead));
      double rx = std::cos(a.heading), ry = -std::sin(a.heading);  // right of the path
      latErr = (a.x - p.x) * rx + (a.y - p.y) * ry;
      latRate = -(v.x * rx + v.y * ry);
      kappa = q.kappa;
      // How far to the side of the body the planned track puts the feet.
      offset = (q.x - qf.x) * std::cos(q.heading) - (q.y - qf.y) * std::sin(q.heading);
      phase = a.phase;
      side = a.side;
      turn = a.turn;
    } else if (in) {
      steerK = approach(steerK, in->steer * clampd(1.0 / std::max(3.0, 0.16 * vh * vh / kG * 6.0), 0.02, 0.30), 0.16, h);
      kappa = steerK;
      side = std::fabs(steerK) < 0.01 ? 0 : (steerK > 0 ? 1 : -1);
    }

    const bool tricks = T.spec.jump.on || T.spec.box.on;
    // No braking on the way in; ease to a stop-ready speed once the trick is done.
    if (tricks) targetSpeed = (T.spec.jump.on ? landed && t > landT + 0.7 : boxDone) ? 5.0 : 99;
    double toLip = T.spec.jump.on ? T.spec.jump.y - (p.y) : 1e9;

    // ---- Lean -------------------------------------------------------------
    double support = clampd(legForceAvg, 0.55, 3.0) * kG;
    double fLat = kappa * vh * vh + kG * B.z;  // the snow must also hold the skier against the side slope
    if (onLine) {
      // Slower than planned, the same track needs less lean; faster needs more.
      double x = std::pow(vh / std::max(1.0, tech.speed), 2), ease = x * (1 + swing) / (1 + swing * x);
      bool bumps = T.bumpHeight > 0.05;
      fLat = offset * ease / clampd(L * std::cos(phi), 0.4, 1.1) * support + (bumps ? 3.0 : 6.0) * latErr + (bumps ? 3.0 : 4.5) * latRate;
    }
    double ang = rad(tech.angulation);
    double holdNow = T.snow.hold * clampd((std::fabs(phi) + ang) / rad(34), 0.25, 1.0);
    double maxLean = std::min(std::atan(holdNow * 0.98), rad(60));
    bool onBoxNow = T.onBox(p.x, p.y);
    if (onBoxNow || wasOnBox) maxLean = rad(1.5);
    double want = clampd(std::atan2(fLat, support), -maxLean, maxLean);
    // In the air, or light between turns, the feet can still swing under the body, only more gently.
    double wl = contact ? kLean : 6.0;
    if (!contact) want = tricks ? 0 : clampd(want, -rad(32), rad(32));
    double ddphi = wl * wl * (want - phi) - 2 * 0.9 * wl * dphi;
    dphi += ddphi * h;
    phi += dphi * h;

    // ---- Fore-aft: keep the body square to the snow the skis are about to meet
    Vec3 skiDir = rotate(tv, nb, -(yaw)).norm();
    double nowTilt = 0;
    {
      double lead = clampd(-tech.foreaftLag + 0.10, -0.4, 0.2) * vh;
      Vec3 q = p + tv * lead;
      Hit a = footing(q.x, q.y, skiDir);
      double d = std::atan2(a.n.dot(tv), a.n.dot(nb));
      double share = tricks ? 1.0 : 0.62;
      nowTilt = clampd(share * d, -rad(24), rad(24));
      double back = std::asin(clampd(tech.foreaft / std::max(0.5, L), -0.6, 0.6)) * std::cos(yaw);
      if (wasOnBox || onBoxNow) back = rad(tech.boxLean);
      nowTilt += back;
      // Braking pushes on the feet, so the body has to stay a little behind them to keep its balance.
      if (!onBoxNow && !wasOnBox) nowTilt -= std::atan(brakeAvg / clampd(legForceAvg, 0.5, 3.0));
    }
    if (contact) eps = approach(eps, nowTilt, 0.075, h);

    // ---- Leg length and force ---------------------------------------------
    Vec3 e = (nb + B * std::tan(phi) + tv * std::tan(eps)).norm();
    double len = L;
    Hit hit;
    Vec3 f = feetAt(e, len, hit, skiDir);
    double zMean = (p.z - T.meanHeight(p.x, p.y)) * nb.z;
    double bump = (hit.z - T.meanHeight(f.x, f.y)) * nb.z;
    double reach = contact ? legMax : airL;
    bool touching = len <= reach + (contact ? 0.004 : 0);
    // Smooth the bumps ahead: this is the path the body would like to take.
    double A = clampd(tech.absorb, 0, 1);
    // Late legs meet the front of the bump stiff, then fold once it has already pushed.
    bool rising = reliefAhead(0.30) > reliefAhead(-0.10) + 0.02;
    if (tech.absorbLag > 0.02 && rising) A *= 1 - 0.95 * sat((tech.absorbLag - 0.02) / 0.12);
    const bool rough = T.bumpHeight + T.spec.rollerHeight + T.spec.roughness > 0.05;
    double late = tech.absorbLag * vh;
    if (it % 4 == 0) {  // the hill ahead changes slowly, so look once per frame
      double sum = 0, wsum = 0, span = clampd(0.42 * vh, 0.8, 4.0);
      for (int k = -4; k <= 4; k++) {
        double g = std::exp(-0.5 * k * k / 4.0);
        sum += g * reliefAhead(k * span / 3.0 - late);
        wsum += g;
      }
      soft = sum / wsum * nb.z;
      hereR = reliefAhead(-late) * nb.z;
      if (rough && !tricks)
        for (int k = 0; k <= 6; k++) next[k] = reliefAhead(k * 0.055 * vh - late) * nb.z;
    }
    double cosLean = e.dot(nb);
    // Rise a little into each turn, soften between turns.
    double breathe = tech.unweight * legMax * (onLine && side ? std::sin(kPi * clampd(phase, 0, 1)) - 0.6 : 0.0) * 0.6;
    double stance = tech.stance * legMax + breathe;
    crouch = approach(crouch, in ? in->crouch : 0, 0.10, h);
    stance -= crouch * 0.32 * legMax;

    // Pop: settle, then drive up so the legs finish extending at the lip.
    double push = 0;
    const double kPop = 0.26, vPop = 1.45 * tech.pop * std::sqrt(body.strength);
    bool popping = false;
    if (T.spec.jump.on && !launched) {
      double tl = toLip / std::max(1.0, vh) - tech.popEarly;
      double low = 0.95 * legMax - 0.5 * vPop * kPop;
      double set = smoothstep(1.3, 0.55, tl);
      stance = lerp(stance, low, set);
      if (tl <= kPop && tl > 0) { popping = true; push = vPop / kPop; }
      if (tl <= 0 && tech.popEarly > 0) stance = 0.95 * legMax;
    }
    if (T.spec.box.on && !boxDone && !onBoxNow) {
      double tb = (T.spec.box.y - 0.25 - p.y) / std::max(1.0, vh);
      if (tb < 0.9 && tb > 0) stance = lerp(stance, 0.80 * legMax, smoothstep(0.9, 0.35, tb));
      if (tb < 0.16 && tb > 0) { popping = true; push = 9.0; }
    }
    if (in && in->pop && contact && popTimer < 0) popTimer = 0.16;
    if (popTimer >= 0) { popTimer -= h; popping = true; push = 9.5; if (popTimer < 0) popTimer = -1; }

    // Between turns the legs fold so the body can cross over without rising: its height is set by
    // the deepest lean nearby, not by the lean right now.
    double peakK = std::fabs(kappa);
    if (onLine && it % 4 == 0) for (int k = -3; k <= 5; k++) peakK = std::max(peakK, std::fabs(cpath->at(sLine + k * 0.11 * vh).kappa));
    if (onLine && it % 4 != 0) peakK = std::max(peakK, peakAhead);
    peakAhead = peakK;
    double pk = std::min(std::atan(peakK * vh * vh / kG), maxLean);
    leanPeak = approach(leanPeak, std::max(pk, std::fabs(phi)), 0.18, h);
    double height = lerp(cosLean, std::cos(std::max(leanPeak, std::fabs(phi))), 0.5);

    double wantZ = std::min(stance, (tricks ? 0.96 : 0.92) * legMax) * std::max(height, 0.50) + lerp(hereR, soft, A) - 0.55 * T.snow.sink;   // the skis ride below the surface in soft snow
    // Seeing the bump coming: keep enough bend in hand for the next top and enough reach for the next hole.
    if (!tricks && rough) {
      double lo = -9, hi = 9;
      for (int k = 0; k <= 6; k++) {
        double tk = k * 0.055, r = next[k];
        lo = std::max(lo, r + (legMin + 0.07) * cosLean - 1.0 * tk);
        hi = std::min(hi, r + 0.97 * legMax * cosLean + 1.1 * tk);
      }
      double safe = std::max(std::min(wantZ, hi), lo);
      wantZ = lerp(wantZ, safe, A);
    }
    // Stand up on the box, not on the hill below it.
    boxRise = approach(boxRise, onBoxNow ? 0.92 * (T.boxTop(p.y) - T.meanHeight(p.x, p.y)) * nb.z : 0, 0.10, h);
    wantZ += boxRise;
    double zRate = v.dot(nb);
    // The smoothed hill's own curve needs force too (rolls, the run-up to a lip).
    Vec3 q2 = p + v * 0.02;
    double curve = -v.dot(T.meanNormal(q2.x, q2.y) - nb) / 0.02;
    double kp = lerp(330, 150, A), kd = lerp(28, 21, A);
    // Locked legs at touchdown: hardly any give, so the snow hits back all at once.
    const bool locked = launched && A < 0.5;
    if (locked) kp = lerp(1500, 330, 2 * A), kd = lerp(60, 28, 2 * A);
    double acc = popping ? push : kp * (wantZ - zMean) - kd * zRate;
    double fn = mass * (acc + kG * nb.z + curve);
    double cmd = clampd(fn / std::max(0.35, e.dot(nb)), 0, 1e9) / (mass * kG);
    double bend = sat((len - legMin) / (0.42 * legMax));
    double strong = body.strength * (locked ? 9.0 : lerp(2.1, 4.0, bend));
    cmd = std::min(cmd, strong);
    force = approach(force, cmd, 0.022, h);
    if (len > legMax - 0.03) force *= sat((legMax - len) / 0.03);
    double F = force * mass * kG;
    if (len < legMin) {
      F += 45000 * (legMin - len) + 1800 * std::max(0.0, -zRate);
      live.jolt += h;
      if (legMin - len > 0.11) crash("legs");
    }

    // ---- Contact ----------------------------------------------------------
    Vec3 a(0, 0, -kG);
    double cda = 0.52 * std::pow(body.height / 1.8, 2) * lerp(0.65, 1.0, sat((len - legMin) / (0.5 * legMax)));
    a += v * (-0.5 * 1.15 * cda * sp / mass);
    double N = 0, side1 = 0, lim = 1, brake = 0;
    const bool boxed = touching && hit.kind == Surface::Box;
    if (touching) {
      if (!contact) {
        // Landing: how hard, and pointing where.
        double vn = v.dot(hit.n);
        if (air > 0.18) {
          double drop = vn * vn / (2 * kG);
          if (!landed || drop > live.landDrop) {
            if (launched && !landed) {
              live.air = air;
              live.distanceAir = f.y - takeoff.y;
              live.landDrop = drop;
              live.spinDone = deg(yaw - yawBase);
              live.landOver = f.y - T.jumpKnuckle;
              landed = true;
              landT = t;
              legForceAvg = 1;
              double off = std::fabs(wrapPi(yaw - std::round(yaw / kPi) * kPi));
              if (off > rad(42)) crash("sideways");
              yaw = std::round(yaw / kPi) * kPi + wrapPi(yaw - std::round(yaw / kPi) * kPi);
            }
          }
        }
        force = clampd(-vn * 1.1, 0.4, strong);
        contact = true;
        air = 0;
        dyaw = 0;
      }
      Vec3 d = reject(tv, hit.n).norm(), l = d.cross(hit.n).norm();
      N = F * std::max(0.0, e.dot(hit.n));
      double Fl = F * e.dot(l);
      SnowModel m = T.snow;
      if (boxed) { m.glide = 0.055; m.hold = 0.05; m.skid = 0.02; m.plow = 0; m.jolt = 0; }
      double leanSnow = N > 1 ? std::atan2(Fl, N) : 0;
      double sg = std::tanh(phi / rad(4));
      double angNow = ang * std::min(1.0, std::fabs(phi) / rad(9));
      double wantEdge = std::fabs(leanSnow) + angNow;
      if (boxed) wantEdge = rad(std::fabs(tech.boxEdge));
      edge = approach(edge, sg * std::min(wantEdge, rad(80)), 0.03, h);

      // Turning the skis across the travel: as much as the turn needs, more to slow down.
      double kNow = std::fabs(Fl / mass + a.dot(l)) / std::max(4.0, sp * sp);
      double carve = std::max(3.5, gear.radius * std::cos(edge));
      double needK = kNow * carve > 1 ? 1 - 1 / (kNow * carve) : 0;
      double steer = needK * rad(24);
      double over = sp - targetSpeed;
      double late1 = onLine && side ? smoothstep(0.12, 0.5, phase) * (1 - 0.5 * smoothstep(0.88, 1.0, phase)) : 1.0;
      // Too fast: point the skis further across. The amount settles at whatever holds the speed.
      brakeHold = clampd(brakeHold + 0.45 * over * h, 0, 1);
      double br = clampd(brakeHold + 0.30 * over, 0, 1) * std::min(1.0, 1.7 * tech.skid) * rad(tech.skidMax) * late1;
      if (side) br = std::max(br, tech.skidEarly * rad(34) * smoothstep(0.0, 0.08, phase) * (1 - smoothstep(0.30, 0.5, phase)));
      if (in) br = in->brake * rad(62);
      double slipWant = std::min(steer + br, rad(std::max(tech.skidMax, in ? 62.0 : 0.0)));
      double sideSign = side ? double(side) : (std::fabs(sg) > 0.3 ? sg : 1.0);
      if (boxed) slipWant = 0;
      slip = approach(slip, slipWant * sideSign, 0.09, h);

      double hold = m.hold * clampd((std::fabs(edge)) / rad(34), 0.12, 1.0) * lerp(0.8, 1.0, sat((tech.outside - 0.5) / 0.25));
      lim = std::fabs(Fl) / std::max(1.0, hold * N);
      double applied = lim > 1 ? Fl / lim : Fl;
      double sb = std::sin(std::fabs(slip) + rad(tricks && !landed ? 0.0 : std::fabs(tech.toeIn)));
      brake = m.glide * N + std::fabs(applied) * std::min(1.2, std::tan(std::min(std::fabs(slip), rad(50)))) * 0.8 + N * m.skid * sb * (0.35 + 0.65 * sb);
      if (lim > 1) brake += N * m.skid * 0.4 * std::min(1.0, lim - 1);
      double misaligned = std::fabs(std::sin(yaw));
      if (!boxed && !tech.boxTurn) brake += N * m.skid * misaligned;
      // One loaded ski sinks and drags; two sharing the load float.
      brake += mass * m.plow * sp * sp * (1 + 5.0 * std::pow(std::max(0.0, 2 * tech.outside - 1.3), 2) * sat(std::fabs(phi) / rad(10)));
      if (m.jolt > 0) {
        joltNoise = noise2(p.x / 1.3, p.y / 1.3, T.spec.seed + 91);
        brake += N * m.jolt * std::max(0.0, joltNoise) * smoothstep(2, 8, sp);
      }
      if (sp < 0.3) brake *= sp / 0.3;
      a += (hit.n * N + l * applied - d * brake) / mass;
      side1 = applied / (mass * kG);
      brakeG = brake / (mass * kG);
      brakeAvg = approach(brakeAvg, brakeG, 0.12, h);
      // Where the line of force meets the ski.
      Vec3 r = p - f;
      double c = r.dot(d) + brake / std::max(0.35 * mass * kG, N) * r.dot(hit.n);
      cop = approach(cop, clampd(c * std::cos(slip), -0.6, 0.6), 0.02, h);
      L = len;
      if (boxed) {
        // On plastic any real edge angle catches or slides out.
        if (std::fabs(tech.boxEdge) > 5.5) { live.boxOff += h; if (live.boxOff > 0.12) crash("edge"); }
        // Skis pointing partly along the box steer themselves off its side.
        if (tech.boxTurn != 0) v += B * (1.5 * std::sin(2 * yaw) * h);
        if (std::fabs(f.x) > T.spec.box.width / 2 + 0.02) crash("offside");
        if (std::fabs(tech.boxLean) > 9) { live.boxOff += h; if (live.boxOff > 0.25) crash(tech.boxLean < 0 ? "slipout" : "forward"); }
      }
      legForceAvg = approach(legForceAvg, F / (mass * kG), 0.28, h);
    } else {
      if (contact) {
        contact = false;
        air = 0;
        airL = std::min(len, 0.97 * legMax);
        takeoff = f;
        if (T.spec.jump.on && p.y > T.spec.jump.y - 1.2 && !launched) {
          launched = true;
          live.lipSpeed = sp;
          double lipA = rad(T.spec.jump.takeoff);
          double pop = v.z * std::cos(lipA) - vh * std::sin(lipA);
          live.popSpeed = pop;
          live.inertia = spinInertia(1 - tech.tuck);
          if (tech.spin != 0) {
            // The rotation that would land square after this flight, and the most the body can set.
            double air0 = std::max(0.25, flightTime(airL)), goal = rad(std::fabs(tech.spin));
            double H = goal * live.inertia / air0;
            for (int k = 0; k < 6; k++) {
              double y1 = 0;
              for (double q = 0; q < air0; q += 0.005) y1 += H / spinInertia(armsAt(q, y1, goal)) * 0.005;
              H *= goal / std::max(0.2, y1);
            }
            double cap = 34 * body.strength * (body.mass / 80) * (0.55 + 0.45 * tech.pop);
            live.spinNeed = H / cap;
            spinH = std::min(H, cap) * tech.spinDrive * sgn(tech.spin);
          }
        } else if (T.spec.box.on && !boxDone && tech.boxTurn != 0 && !wasOnBox && p.y > T.spec.box.y - 3) {
          boxTurnFrom = yaw;
          boxAirT = 0;
        }
        if (in && std::fabs(in->spin) > 0.1) spinH = in->spin * 26 * (body.mass / 80);
      }
      air += h;
      // Flight: rotation is fixed at takeoff; only the arms can change its rate.
      if (spinH != 0) {
        double goal = in ? 1e9 : rad(std::fabs(tech.spin));
        dyaw = spinH / spinInertia(armsAt(air, std::fabs(yaw - yawBase), goal));
        yaw += dyaw * h;
        live.spinRate = std::max(live.spinRate, std::fabs(deg(dyaw)));
      }
      // Reach for the snow; tuck the legs a little on a real jump.
      double air1 = launched && !landed ? lerp(0.80, 0.93, smoothstep(0.25, 0.55, air)) : 0.965;
      airL = approach(airL, air1 * legMax, 0.10, h);
      L = std::min(len, airL);
      f = p - e * L;
      force = approach(force, 0, 0.02, h);
      legForceAvg = approach(legForceAvg, 0.6, 0.35, h);
      slip = approach(slip, 0, 0.25, h);
      edge = approach(edge, phi, 0.2, h);
      cop = approach(cop, 0, 0.1, h);
      brakeG = 0;
      live.airHeight = std::max(live.airHeight, f.z - T.surface(f.x, f.y).z);
    }

    // Box: turn the feet on the way on, hold, and turn back at the end.
    if (T.spec.box.on && tech.boxTurn != 0) {
      double turnT = 0.24, target = rad(tech.boxTurn);
      double tb = (p.y - (T.spec.box.y - 0.30)) / std::max(1.0, vh);
      double te = (p.y - (T.spec.box.y + T.spec.box.length - 0.10)) / std::max(1.0, vh);
      double on = smooth01((tb + 0.10) / turnT), off = smooth01(te / turnT);
      yaw = yawBase + target * on * (1 - off);
    }
    if (boxed && !wasOnBox) { live.boxSpeed = sp; wasOnBox = true; }
    if (boxed) live.boxTime += h;
    if (wasOnBox && !boxed && p.y > T.spec.box.y + T.spec.box.length) { boxDone = true; wasOnBox = false; }

    // The shoulders lead a spin and unwind through it.
    double lead = 0;
    if (T.spec.jump.on && tech.spin != 0) {
      double tl = toLip / std::max(1.0, vh);
      double s1 = sgn(tech.spin);
      if (!launched) lead = s1 * (lerp(0, -0.45, smoothstep(1.1, 0.45, tl)) + 1.05 * smoothstep(0.34, 0.0, tl));
      else if (!landed) lead = s1 * lerp(0.60, 0.05, smoothstep(0.0, 0.75, std::fabs(yaw - yawBase) / std::max(0.1, rad(std::fabs(tech.spin)))));
    }
    if (T.spec.box.on && tech.boxTurn != 0) lead = -(yaw - yawBase) * 0.42;
    yawBody = approach(yawBody, lead, 0.05, h);

    // ---- Move -------------------------------------------------------------
    v += a * h;
    p += v * h;
    lastBump = bump;
    if (crashed) v = v * std::exp(-h * 1.5);
    // Far beyond the speed they meant to ski: control is gone.
    if (onLine && !tricks && v.len() > std::max(2.1 * tech.speed, tech.speed + 7.5)) crash("speed");
    if (it == 0) for (const Tree& k : T.trees) if (std::fabs(k.y - p.y) < 1.2) {
      double r = k.r + 0.22;
      if (std::hypot(k.x - p.x, k.y - p.y) < r || std::hypot(k.x - f.x, k.y - f.y) < r) crash("tree");
    }
    if (std::fabs(phi) > rad(63) && contact && t > 0.5) { leanOver += h; if (leanOver > 0.10) crash("lean"); } else leanOver = 0;

    if (it == n - 1) {
      Vec3 out = tv;
      fr.t = t;
      fr.com = p;
      fr.vel = v;
      fr.foot = f;
      fr.up = nb;
      fr.snowN = hit.n;
      fr.travel = out;
      fr.heading = heading;
      fr.speed = v.len();
      fr.leg = L;
      fr.lean = phi;
      fr.tilt = eps;
      fr.edge = edge;
      fr.slip = slip;
      fr.yaw = yaw;
      fr.yawBody = yawBody;
      fr.load = touching ? F / (mass * kG) : 0;
      fr.side = side1;
      fr.outside = lerp(0.5, tech.outside, sat(std::fabs(phi) / rad(12)));
      fr.cop = cop * (std::cos(yaw) < -0.5 ? -1 : 1);
      fr.grip = touching ? lim : 0;
      fr.bump = bump;
      fr.phase = phase;
      fr.brake = brakeG;
      fr.offLine = latErr;
      fr.airTime = air;
      fr.pathS = sLine;
      fr.turn = turn;
      fr.turnSide = side;
      fr.contact = touching;
      fr.box = boxed;
      fr.crashed = crashed;
    }
  }
  live.crash = crashWhy;
  live.crashed = crashed;
  return fr;
}

Run simulate(const Terrain& t, const Body& b, const SkiGear& g, const Technique& q, const RunOptions& o) {
  Run r;
  LineKind k = LineKind::Turns;
  if (o.skill == Skill::Moguls) k = LineKind::Bumps;
  if (o.skill == Skill::Trees) k = LineKind::Trees;
  if (o.skill == Skill::Gates) k = LineKind::Gates;
  if (o.skill == Skill::Jump || o.skill == Skill::Spin || o.skill == Skill::Box) k = LineKind::Straight;
  r.line = planPath(t, q, k, o.startY, std::min(o.endY + 6, t.maxY() - 1));
  double legs = std::sqrt(b.maxLeg() * q.stance / kG);
  r.body = k == LineKind::Straight ? r.line : r.line.bodyPath(legs * q.speed, t, b.maxLeg() * q.stance);
  Sim s(t, b, g, q, o);
  s.setLine(&r.line, &r.body);
  if (r.line.p.empty()) return r;
  PathPoint a = r.body.at(0);
  s.reset(a.x, a.y, o.startSpeed > 0 ? o.startSpeed : q.speed, a.heading);
  Metrics& m = r.m;
  const double dt = 1.0 / 120;
  double on = 0, slipT = 0, wash = 0, back = 0, off = 0, sum = 0, loadSum = 0, brakeSum = 0, tt = 0, settle = 0.8;
  if (k == LineKind::Straight) settle = 0.1;
  int lastTurn = -1;
  std::vector<double> loads;
  std::vector<double> reach;
  double legLo = 9, legHi = 0, kap = 0, kapN = 0;
  while (s.live.jolt < 1e9) {
    Frame f = s.step(dt, nullptr);
    r.frames.push_back(f);
    double w = dt;
    if (f.t > settle) {
      tt += w;
      sum += f.speed * w;
      loadSum += f.load * w;
      brakeSum += f.brake * w;
      if (f.contact) on += w;
      if (f.contact) loads.push_back(f.load);
      if (f.grip > 1.02 && f.load > 0.4) wash += w;
      if (f.contact && f.cop < -0.13) back += w;
      slipT += std::fabs(f.slip) * w;
      off += f.offLine * f.offLine * w;
      m.speedMax = std::max(m.speedMax, f.speed);
      m.edgePeak = std::max(m.edgePeak, std::fabs(deg(f.edge)));
      m.leanPeak = std::max(m.leanPeak, std::fabs(deg(f.lean)));
      m.gripPeak = std::max(m.gripPeak, f.load > 0.4 ? f.grip : 0);
      if (f.contact) { m.copBack = std::min(m.copBack, f.cop); m.copFront = std::max(m.copFront, f.cop); }
      if (f.contact) { legLo = std::min(legLo, f.leg); legHi = std::max(legHi, f.leg); reach.push_back(f.leg); }
      if (f.turn != lastTurn && f.turnSide != 0) { m.turns++; lastTurn = f.turn; }
      if (f.turnSide) { kap += std::fabs(r.body.at(f.pathS).kappa) * w; kapN += w; }
    }
    if (f.com.y > o.endY) { m.finished = true; break; }
    if (f.t > o.maxTime || f.crashed) break;
    if (f.speed < 0.4 && f.t > 2) break;
  }
  tt = std::max(tt, 1e-6);
  Metrics live = s.live;
  m.time = r.frames.back().t;
  m.distance = r.frames.back().pathS;
  m.speedStart = live.speedStart;
  m.speedEnd = r.frames.back().speed;
  m.speedMean = sum / tt;
  m.loadMean = loadSum / tt;
  m.brakeMean = brakeSum / tt;
  m.contact = on / tt;
  m.washout = wash / tt;
  m.backseat = back / tt;
  m.slipMean = deg(slipT / tt);
  m.offLine = std::sqrt(off / tt);
  m.jolt = live.jolt / tt;
  if (!loads.empty()) {
    std::sort(loads.begin(), loads.end());
    m.loadPeak = loads[size_t(0.985 * double(loads.size() - 1))];
  }
  m.legMin = legLo;
  m.legMax = legHi;
  m.legTravel = std::max(0.0, legHi - legLo);
  if (!t.spec.jump.on && !t.spec.box.on && reach.size() > 200) {
    // What the legs do turn after turn; one odd moment does not count.
    std::sort(reach.begin(), reach.end());
    m.legTravel = reach[reach.size() * 95 / 100] - reach[reach.size() / 20];
  }
  m.turnTime = m.turns ? tt / m.turns : 0;
  m.turnRadius = kapN > 0 && kap > 0 ? kapN / kap : 0;
  m.crashed = live.crashed;
  m.crash = live.crash;
  m.lipSpeed = live.lipSpeed;
  m.popSpeed = live.popSpeed;
  m.air = live.air;
  m.airHeight = live.airHeight;
  m.distanceAir = live.distanceAir;
  m.landDrop = live.landDrop;
  m.landOver = live.landOver;
  m.spinDone = live.spinDone;
  m.spinRate = live.spinRate;
  m.spinNeed = live.spinNeed;
  m.inertia = live.inertia;
  m.boxSpeed = live.boxSpeed;
  m.boxTime = live.boxTime;
  m.boxOff = live.boxOff;
  if (live.air > 0) {
    bool seen = false;
    double low = 9;
    for (auto& f : r.frames) {
      if (f.airTime > 0.18) seen = true;
      if (seen && f.contact) { m.landLoad = std::max(m.landLoad, f.load); low = std::min(low, f.leg); }
    }
    m.landLegs = low < 9 ? 0.93 * s.legMax - low : 0;
  }
  return r;
}

}  // namespace ski
