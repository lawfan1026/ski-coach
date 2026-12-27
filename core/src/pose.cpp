#include "skicore/pose.h"

namespace ski {

Skeleton::Skeleton(double h) : H(h) {
  thigh = 0.245 * h; shin = 0.246 * h; ankle = 0.105;     // ankle above the boot sole, m
  hipHalf = 0.052 * h; pelvisUp = 0.060 * h;
  spine = 0.105 * h; chest = 0.135 * h;                    // pelvis top to chest, chest to neck
  shoulderHalf = 0.112 * h; shoulderUp = 0.108 * h;        // from the chest joint
  upperArm = 0.172 * h; forearm = 0.185 * h; neck = 0.145 * h;
  pole = 0.68 * h;
}

namespace {
constexpr double kSkiTop = 0.052;   // boot sole above the ski base

// Two-bone reach: returns the middle joint, bending toward `pole`.
Vec3 bend(const Vec3& a, Vec3& b, double l1, double l2, const Vec3& toward) {
  Vec3 d = b - a;
  double D = d.len(), mx = (l1 + l2) * 0.9985, mn = std::fabs(l1 - l2) + 0.02;
  Vec3 u = d.norm();
  if (D > mx) { D = mx; b = a + u * D; }
  if (D < mn) { D = mn; b = a + u * D; }
  double x = (D * D + l1 * l1 - l2 * l2) / (2 * D), y = std::sqrt(std::max(0.0, l1 * l1 - x * x));
  return a + u * x + reject(toward, u).norm() * y;
}
// A bone hanging from `a` to `b`: local -Z points at b, Y stays near `fwd`.
Basis hang(const Vec3& a, const Vec3& b, const Vec3& fwd) { return basisZY(a - b, fwd); }
double angle(const Vec3& a, const Vec3& b) { return std::acos(clampd(a.norm().dot(b.norm()), -1, 1)); }
}  // namespace

Poser::Poser(const Terrain& t, const Body& b, const SkiGear& g, const Technique& q)
    : tech(q), T(t), body(b), gear(g), S(b.height) {}

void Poser::plan(const Run& r) {
  plants.clear();
  int turn = -1;
  double prev = -9;
  for (size_t i = 0; i < r.frames.size(); i++) {
    const Frame& g = r.frames[i];
    if (g.turn == turn) continue;
    bool first = turn < 0;
    turn = g.turn;
    if (first || !g.turnSide) continue;
    // The touch goes with the edge change, which comes a little after the track starts to bend.
    size_t at = i;
    while (at + 1 < r.frames.size() && r.frames[at].turn == turn && r.frames[at].t < g.t + 1.2 && r.frames[at].lean * g.turnSide < 0) at++;
    const Frame& f = r.frames[at];
    if (f.turnSide != g.turnSide || f.t - prev < 0.28 || f.airTime > 0.3) continue;
    // Touch down beside the front boot, on the inside of the new turn.
    Vec3 n = T.meanNormal(f.foot.x, f.foot.y), k = reject(f.travel, n).norm(), rt = k.cross(n).norm();
    double out = 0.42, fwd = 0.30 + 0.05 * clampd(f.speed - 4, 0, 5);
    Vec3 p = f.foot + k * fwd + rt * (out * f.turnSide);
    p.z = T.height(p.x, p.y);
    double each = std::max(0.3, f.t - prev);
    plants.push_back({f.t - 0.02, p, f.turnSide, prev < 0 ? 1.0 : clampd(2.4 - 0.8 * each, 0.35, 1.0)});
    prev = f.t;
  }
}

void Poser::track(const Frame& f) {
  if (f.turnSide && f.turnSide != lastSide && f.t - lastPlantT > 0.45 && f.contact) {
    Vec3 n = f.up, k = f.travel, rt = k.cross(n).norm();
    Vec3 p = f.foot + k * (0.35 + 0.16 * f.speed) + rt * (0.42 * f.turnSide);
    p.z = T.height(p.x, p.y);
    if (plants.size() > 4) plants.erase(plants.begin());
    plants.push_back({f.t + 0.16, p, f.turnSide, 0.9});
    lastPlantT = f.t;
    lastSide = f.turnSide;
  }
}

std::vector<Pose> Poser::poses(const Run& r) {
  const int n = int(r.frames.size()), every = 4;
  // A trunk weighs half the body, so it swings far slower than the legs.
  std::vector<double> raw, eased;
  for (int i = 0; i < n; i += every) raw.push_back(pose(r.frames[size_t(i)], &r.body).trunk);
  const int m = int(raw.size());
  const double sigma = (T.spec.jump.on ? 0.07 : 0.15) * 120 / every;
  for (int i = 0; i < m; i++) {
    double sum = 0, w = 0;
    for (int j = std::max(0, i - int(3 * sigma)); j <= std::min(m - 1, i + int(3 * sigma)); j++) {
      double g = std::exp(-0.5 * (i - j) * (i - j) / (sigma * sigma));
      sum += g * raw[size_t(j)]; w += g;
    }
    eased.push_back(sum / w);
  }
  std::vector<Pose> out;
  for (int i = 0; i < n; i++) {
    int a = std::min(m - 1, i / every), b = std::min(m - 1, a + 1);
    out.push_back(pose(r.frames[size_t(i)], &r.body, lerp(eased[size_t(a)], eased[size_t(b)], double(i % every) / every)));
  }
  return out;
}

Pose Poser::pose(const Frame& f, const Path* line, double pitchGiven) {
  Pose P;
  const Vec3 up(0, 0, 1);
  Vec3 nb = f.up, tv = f.travel, B = tv.cross(nb).norm();
  Vec3 e = (nb + B * std::tan(clampd(f.lean, -1.2, 1.2)) + tv * std::tan(f.tilt)).norm();

  // ---- Skis --------------------------------------------------------------
  const double turnYaw = f.yaw + f.slip;
  Vec3 k = rotate(tv, nb, -turnYaw).norm();
  const bool air = !f.contact;
  bool sw = std::cos(f.yaw) < -0.5;
  double width = tech.width, toe = tech.toeIn;
  if (T.spec.jump.on) {
    // On a jump, a wide or splayed landing shows only once the skis reach for the snow.
    bool before = f.com.y < T.spec.jump.y;
    double late = before ? 0 : f.contact ? 1 : smoothstep(0.15, 0.5, f.airTime);
    width = lerp(std::min(width, 0.30), width, late);
    toe *= late;
  }
  Vec3 n0 = f.snowN;
  if (air) n0 = lerp(e, f.up, 0.6).norm();
  Vec3 k0 = reject(k, n0).norm(), r0 = k0.cross(n0).norm();
  double sideOf = r0.dot(B) >= 0 ? 1 : -1;
  if (std::fabs(r0.dot(B)) < 0.35) sideOf = 0;
  double edge = clampd(f.edge, -1.25, 1.25) * sideOf;
  // The inside ski leads a little, more as the turn tightens.
  double lead = 0.13 * std::sin(clampd(f.lean, -1, 1)) * sideOf * (sw ? -1 : 1);
  Vec3 ank[2], knee[2], hip[2], fwdSki[2], upSki[2];
  for (int i = 0; i < 2; i++) {
    double s = i ? 1 : -1;  // left, right
    double spread = rad(toe) * s;
    Vec3 ks = rotate(k0, n0, spread);
    Vec3 c = f.foot + r0 * (s * width / 2) + k0 * (s * lead);
    Vec3 n = n0;
    if (!air && !f.box) {
      // Each ski sits on its own patch of snow.
      double q = 0.32 * gear.length;
      double zf = T.height(c.x + ks.x * q, c.y + ks.y * q), zb = T.height(c.x - ks.x * q, c.y - ks.y * q), zc = T.height(c.x, c.y);
      double sink = T.snow.sink * 0.55;
      c.z = 0.5 * zc + 0.25 * (zf + zb) - sink;
      Vec3 h(ks.x, ks.y, 0);
      double hl = std::max(1e-6, std::hypot(ks.x, ks.y));
      ks = Vec3(ks.x / hl, ks.y / hl, (zf - zb) / (2 * q)).norm();
      n = reject(lerp(T.meanNormal(c.x, c.y), f.snowN, 0.5), ks).norm();
    } else if (f.box) {
      double top = T.boxTop(c.y);
      c.z = std::max(top, T.height(c.x, c.y));
      if (!T.onBox(c.x, c.y)) c.z = top;
      ks = reject(ks, n).norm();
    }
    Vec3 us = rotate(n, ks, edge).norm();
    // On edge, the ski pivots about the buried edge so its centre lifts slightly.
    c = c + n * (0.5 * gear.waist * std::fabs(std::sin(edge)) * 0.6);
    fwdSki[i] = ks;
    upSki[i] = us;
    Basis b = basisYZ(ks, us);
    P.bone[size_t(i ? SkiR : SkiL)] = {c, b};
    Vec3 sole = c + us * kSkiTop - ks * 0.05;
    P.bone[size_t(i ? BootR : BootL)] = {sole + us * S.ankle, b};
    ank[i] = sole + us * S.ankle;
  }

  // ---- Trunk directions --------------------------------------------------
  // Feet, hips and shoulders turn in sequence; the chest stays closer to the fall line.
  double down = wrapPi(-f.heading);  // the way straight downhill, measured from travel
  double face = 0;                   // where the pelvis faces, from travel
  double chest = 0;
  if (T.spec.jump.on || T.spec.box.on) {
    face = f.yaw + 0.45 * f.yawBody;
    chest = f.yaw + f.yawBody;
  } else {
    double base = f.yaw, c = tech.counter;
    double toDown = sw ? 0 : clampd(down - f.slip, -rad(75), rad(75));
    face = base + f.slip + 0.35 * c * toDown;
    chest = base + f.slip + 0.72 * c * toDown;
    if (tech.counter < 0) { face = base + f.slip * (1 + 0.3); chest = base + f.slip * 1.6 + 0.8 * c * -f.lean; }
  }
  double flex = sat((0.96 - f.leg / body.maxLeg()) / 0.44);
  double phi = f.lean;
  // The trunk tips less than the legs, which is what keeps weight on the outside ski.
  double ang = clampd(tech.angulation / 14.0, -1.0, 2.2);
  double trunkSide = phi * clampd(0.62 - 0.27 * ang, 0.0, 1.05), pelvSide = lerp(phi, trunkSide, 0.45);

  Vec3 fP = rotate(tv, nb, -face), fC = rotate(tv, nb, -chest);
  auto tipped = [&](double side) { return rotate(nb, tv, side).norm(); };
  Vec3 uP = tipped(pelvSide), uC = tipped(trunkSide);
  // Gravity decides upright: the trunk leans back toward vertical a little on steep ground.
  Vec3 grav = reject(up, B).norm();
  uP = lerp(uP, rotate(grav, tv, pelvSide), 0.22).norm();
  uC = lerp(uC, rotate(grav, tv, trunkSide), 0.22).norm();

  const double M = body.mass, G = body.gear;
  const double mSki = gear.mass + gear.binding;
  auto solve = [&](double pitch, Vec3& pel, Basis& bp, Basis& bs, Basis& bc, Vec3& pSpine, Vec3& pChest) {
    double back = 0.0;
    Vec3 zP = rotate(uP, fP.cross(uP).norm(), -(pitch * 0.62 + back)).norm();
    Vec3 fC2 = fC;
    Vec3 zC = rotate(uC, fC2.cross(uC).norm(), -pitch).norm();
    // rotate() about the right-hand axis by a negative angle tips forward.
    bp = basisZY(zP, fP);
    bc = basisZY(zC, fC2);
    bs = basisZY(lerp(zP, zC, 0.5), lerp(bp.Y, bc.Y, 0.5));
    Vec3 err;
    for (int it = 0; it < 6; it++) {
      pSpine = pel + bp.Z * S.pelvisUp;
      pChest = pSpine + bs.Z * S.spine;
      Vec3 sum;
      double m = 0;
      auto add = [&](double mm, const Vec3& c) { sum += c * mm; m += mm; };
      add(0.142 * M + 0.10 * G, pel + bp.Z * (0.35 * S.pelvisUp));
      add(0.139 * M + 0.12 * G, pSpine + bs.Z * (0.5 * S.spine));
      add(0.216 * M + 0.30 * G, pChest + bc.Z * (0.42 * S.chest));
      add(0.081 * M + 0.06 * G, pChest + bc.Z * (S.chest + 0.55 * S.neck));
      for (int i = 0; i < 2; i++) {
        double s = i ? 1 : -1;
        Vec3 sh = pChest + bc.X * (s * S.shoulderHalf) + bc.Z * S.shoulderUp;
        add(0.050 * M + 0.04 * G, sh + bc.Y * 0.20 + bc.X * (s * 0.10) - bc.Z * 0.22);
        Vec3 hp = pel + bp.X * (s * S.hipHalf);
        hip[i] = hp;
        Vec3 a = ank[i];
        Vec3 toward = lerp(fP, fwdSki[i], 0.65) + bp.X * (s * 0.05);
        Vec3 h2 = a;
        knee[i] = bend(hp, h2, S.thigh, S.shin, toward);
        add(0.100 * M + 0.10 * G, hp + (knee[i] - hp) * 0.43);
        add(0.0465 * M + 0.05 * G, knee[i] + (h2 - knee[i]) * 0.43);
        // The boot and its share of the gear, with the ski.
        add(0.0145 * M + 0.04 * G, a - upSki[i] * 0.03 + fwdSki[i] * 0.03);
        add(mSki, P.bone[size_t(i ? SkiR : SkiL)].p + upSki[i] * 0.02);
      }
      err = f.com - sum / m;
      pel += err * 1.25;
    }
    return err.len();
  };

  // The boot fixes how far the shin can tip, so hip position follows from the trunk's pitch.
  Vec3 pel = f.com - e * 0.05 * S.H / 1.78, pSpine, pChest;
  Basis bp, bs, bc;
  double wantShin = rad(22 + 13 * flex + 45 * clampd(f.cop, -0.25, 0.20));
  double lo = rad(air || T.spec.jump.on ? 8 : 14), hi = rad(34 + 22 * flex), pitch = rad(24 + 22 * flex);
  auto shinAngle = [&]() {
    double a = 0;
    for (int i = 0; i < 2; i++) {
      Vec3 d = (knee[i] - ank[i]).norm();
      // The outside leg carries the weight, so its boot decides.
      double w = 0.5 + 0.35 * (i ? 1 : -1) * -clampd(f.lean / 0.35, -1, 1);
      a += w * std::atan2(d.dot(fwdSki[i]), d.dot(upSki[i]));
    }
    return a;
  };
  if (pitchGiven >= 0) {
    pitch = rad(pitchGiven);
    P.comError = solve(pitch, pel, bp, bs, bc, pSpine, pChest);
  } else if (air) {
    // Nothing to balance against: the trunk just stays quiet over the feet.
    pitch = rad(25 + 24 * flex);
    P.comError = solve(pitch, pel, bp, bs, bc, pSpine, pChest);
  } else for (int it = 0; it < 11; it++) {
    Vec3 q = pel;
    P.comError = solve(pitch, q, bp, bs, bc, pSpine, pChest);
    pel = q;
    double a = shinAngle();
    // More trunk pitch puts the hips further back and stands the shins up.
    if (a > wantShin) lo = pitch; else hi = pitch;
    pitch = 0.5 * (lo + hi);
  }
  // Past what a boot allows, the hips have to drop back instead.
  double over = shinAngle() - rad(36), under = rad(-2) - shinAngle();
  if (over > 0) pel += lerp(fwdSki[0], fwdSki[1], 0.5) * -std::min(0.16, over * S.shin * 1.1), P.comError += over * S.shin;
  if (under > 0) pel += lerp(fwdSki[0], fwdSki[1], 0.5) * std::min(0.10, under * S.shin), P.comError += under * S.shin;
  pSpine = pel + bp.Z * S.pelvisUp;
  pChest = pSpine + bs.Z * S.spine;
  P.trunk = deg(pitch);
  P.bone[Pelvis] = {pel, bp};
  P.bone[Spine] = {pSpine, bs};
  P.bone[Chest] = {pChest, bc};

  // ---- Legs --------------------------------------------------------------
  for (int i = 0; i < 2; i++) {
    double s = i ? 1 : -1;
    hip[i] = pel + bp.X * (s * S.hipHalf);
    Vec3 a = ank[i];
    Vec3 toward = lerp(fP, fwdSki[i], 0.65) + bp.X * (s * 0.05);
    knee[i] = bend(hip[i], a, S.thigh, S.shin, toward);
    Vec3 kf = reject(toward, (hip[i] - knee[i]).norm()).norm();
    P.bone[size_t(i ? ThighR : ThighL)] = {hip[i], hang(hip[i], knee[i], kf)};
    P.bone[size_t(i ? ShinR : ShinL)] = {knee[i], hang(knee[i], ank[i], lerp(kf, fwdSki[i], 0.7))};
    double kn = 180 - deg(angle(hip[i] - knee[i], ank[i] - knee[i]));
    (i ? P.kneeR : P.kneeL) = kn;
    Vec3 d = (knee[i] - ank[i]).norm();
    (i ? P.shinR : P.shinL) = deg(std::atan2(d.dot(fwdSki[i]), d.dot(upSki[i])));
  }
  P.hip = 180 - deg(angle(pChest - pel, lerp(knee[0], knee[1], 0.5) - pel));
  P.angulation = deg(std::fabs(phi) - std::fabs(trunkSide));
  P.counter = deg(wrapPi(chest - (f.yaw + f.slip))) * -sgn(f.lean);

  // ---- Head --------------------------------------------------------------
  Vec3 neckP = pChest + bc.Z * S.chest;
  Vec3 eyes = neckP + bc.Z * (0.6 * S.neck);
  Vec3 aim = eyes + tv * 12 - nb * 3;
  if (line && !line->p.empty()) {
    PathPoint a = line->at(f.pathS + std::max(3.0, f.speed * tech.look));
    aim = Vec3(a.x, a.y, T.meanHeight(a.x, a.y) + 0.8);
  }
  Vec3 g = (aim - eyes).norm();
  if (T.spec.jump.on && f.airTime > 0 && std::fabs(f.yaw) > 0.05 && std::fabs(tech.spin) > 1) {
    // Turn the head to find the landing before the body gets there.
    double left = std::max(0.0, std::fabs(rad(tech.spin)) - std::fabs(f.yaw));
    g = (rotate(bc.Y, nb, -sgn(tech.spin) * std::min(left, rad(75))) - nb * 0.45).norm();
  }
  double yawH = std::atan2(g.dot(bc.X), g.dot(bc.Y));
  Vec3 fH = rotate(reject(bc.Y, up).norm(), up, -clampd(yawH, -rad(78), rad(78)));
  double pit = clampd(std::asin(clampd(g.z, -1, 1)), -rad(55), rad(25));
  Vec3 upH = lerp(up, reject(uC, tv).norm(), 0.35).norm();
  Vec3 gz = (reject(fH, up).norm() * std::cos(pit) + up * std::sin(pit)).norm();
  P.gaze = gz;
  Basis bh = basisYZ(lerp(gz, bc.Y, 0.12).norm(), upH);
  P.bone[Head] = {neckP, bh};

  // ---- Arms and poles ----------------------------------------------------
  double tuck = 0;
  if (T.spec.jump.on && air && std::fabs(tech.spin) > 1) {
    double done = std::fabs(f.yaw), goal = rad(std::fabs(tech.spin));
    tuck = tech.tuck * smoothstep(0.02, 0.18, f.airTime) * (1 - smoothstep(goal * 0.80, goal, done));
  }
  double windUp = T.spec.jump.on ? f.yawBody : 0;
  for (int i = 0; i < 2; i++) {
    double s = i ? 1 : -1;
    Vec3 sh = pChest + bc.X * (s * S.shoulderHalf) + bc.Z * S.shoulderUp;
    double u = S.H / 1.78, h = tech.hands;
    // Hands ahead of the body, about waist height and wider than the elbows.
    Vec3 rel(s * 0.20, lerp(-0.12, 0.44, h), lerp(-0.42, -0.30, h));
    if (T.spec.box.on || (T.spec.jump.on && !air)) rel = Vec3(s * 0.26, lerp(-0.12, 0.38, h), lerp(-0.40, -0.28, h));
    if (T.spec.jump.on && air && tuck < 0.05) rel = Vec3(s * 0.30, 0.34, -0.24);
    if (std::fabs(windUp) > 0.05 && T.spec.jump.on && !air) rel.x += windUp * 0.22, rel.y += -s * windUp * 0.10;
    if (tuck > 0) rel = lerp(rel, Vec3(s * -0.02, 0.26, -0.26), tuck);
    if (f.box) rel = Vec3(s * 0.32, 0.32, -0.28);
    // Balance reaction: arms lift and widen when unweighted.
    double light = f.contact ? sat(0.5 - f.load) : 0.5;
    if (!T.spec.jump.on) rel.x += s * 0.06 * light, rel.z += 0.05 * light;

    // Pole swing and plant.
    double w = 0, planted = 0;
    Vec3 tipW;
    for (const Plant& pl : plants) {
      if ((pl.side > 0) != (i == 1)) continue;
      double dt = f.t - pl.t;
      if (dt < -0.32 || dt > 0.42) continue;
      w = smoothstep(-0.32, -0.03, dt) * (1 - smoothstep(0.14, 0.42, dt)) * (0.55 + 0.45 * pl.weight);
      tipW = pl.tip;
      planted = dt >= -0.01 && dt < 0.13 ? 1 : 0;
      // The arm reaches forward for the plant, then the hand stays in front as the body passes.
      rel.y += 0.10 * w;
      rel.z += 0.07 * smoothstep(-0.32, -0.08, dt) * (1 - smoothstep(0.0, 0.25, dt));
      rel.x += s * 0.05 * w;
    }
    Vec3 hand = sh + (bc.X * rel.x + bc.Y * rel.y + bc.Z * rel.z) * u;
    // Poles trail back and down; a plant swings the tip forward with the wrist.
    Vec3 trail = (tv * -0.62 + nb * -0.72 + bc.X * (s * 0.24)).norm();
    if (sw) trail = (bc.Y * -0.62 + nb * -0.72 + bc.X * (s * 0.24)).norm();
    if (T.spec.jump.on && air) {
      // Tips stay low and behind, tucked under the forearms.
      Vec3 fw = reject(bc.Y, up).norm();
      trail = (fw * -0.80 - up * 0.45 + bc.X * (s * 0.22)).norm();
    }
    if (f.box) trail = (bc.X * (s * 0.35) - nb * 0.55 - reject(bc.Y, up).norm() * 0.60).norm();
    Vec3 dir = trail;
    if (w > 0) {
      Vec3 to = tipW - hand;
      double d = to.len();
      Vec3 want = to / std::max(0.2, d);
      dir = lerp(trail, want, sat(w * 1.15)).norm();
      if (planted) {
        dir = want;
        hand += want * clampd(d - S.pole * 0.985, -0.30, 0.22);
      }
    }
    Vec3 elbowTo = (bc.Y * -0.55 - bc.Z * 0.75 + bc.X * (s * 0.60)).norm();
    Vec3 hd = hand;
    Vec3 el = bend(sh, hd, S.upperArm, S.forearm, elbowTo);
    // Keep the pole out of the snow while it swings.
    Vec3 tip = hd + dir * S.pole;
    double g2 = T.height(tip.x, tip.y) + (planted ? -0.03 : 0.05);
    for (int it = 0; it < 6 && tip.z < g2; it++) {
      dir = (dir + up * ((g2 - tip.z) / S.pole * 1.1)).norm();
      tip = hd + dir * S.pole;
      g2 = T.height(tip.x, tip.y) + (planted ? -0.03 : 0.05);
    }
    Vec3 fa = bc.Y;
    P.bone[size_t(i ? UpperArmR : UpperArmL)] = {sh, hang(sh, el, fa)};
    Vec3 foreF = reject(lerp(nb, bc.X * -s, 0.4), (el - hd).norm()).norm();
    P.bone[size_t(i ? ForearmR : ForearmL)] = {el, hang(el, hd, foreF)};
    // The hand wraps the grip: its forward axis runs up the pole.
    P.bone[size_t(i ? HandR : HandL)] = {hd, hang(el, hd + (hd - el) * 0.4, dir * -1.0)};
    P.bone[size_t(i ? PoleR : PoleL)] = {hd, basisZY(dir * -1.0, (hd - el).norm())};
    (i ? P.plantR : P.plantL) = planted;
  }
  return P;
}

}  // namespace ski
