#include "skicore/muscles.h"

namespace ski {

namespace {

const char* const kIds[MuscleCount] = {
  "footArch", "shinFront", "toeLift", "calfOuter", "calfDeep", "peroneals", "shinDeep",
  "rectusFemoris", "quadOuter", "quadInner", "quadDeep", "hamOuter", "hamInner", "adductors", "hipSide",
  "gluteMax", "gluteMed", "hipFlexors", "hipRotators", "pelvicFloor",
  "abs", "obliqueOuter", "obliqueInner", "deepCore", "diaphragm", "backExtensors", "deepBack", "sideBack",
  "lats", "pecs", "serratus", "midBack", "traps", "deltFront", "deltSide", "deltBack", "rotatorCuff", "biceps", "triceps", "grip", "wristBack",
  "neckFront", "neckBack"};
const char* const kJointIds[kJoints] = {
  "ankleL", "kneeL", "hipBendL", "hipOutL", "hipTurnL", "ankleR", "kneeR", "hipBendR", "hipOutR", "hipTurnR", "backArch", "backSide", "backTurn"};

enum Seg { SPelvis, SBelly, SChest, SHead, SThighL, SThighR, SShinL, SShinR, SBootL, SBootR, SSkiL, SSkiR, SArmL, SArmR, SForeL, SForeR };
enum Ang { AAnkle = 0, AKnee = 2, AHip = 4, AOut = 6, ATurn = 8, ABack = 10, ASide, ATwist, AElbow = 13, AShoulder = 15 };

// Strength (N) follows Rajagopal and others (2016), "Full-body musculoskeletal model for
// muscle-driven simulation of human gait"; levers (m) are rounded from the same kind of
// model. Order of levers: toes up, straighten the knee, bend the hip, hip out, hip turn out.
// `real` brings the summed strength of each joint down to what fit adults show on a strength
// test, about 280 N m straightening the knee and 180 N m pushing the toes down.
struct LegMuscle { Muscle m; double force; double arm[5]; double fibre; double real; };
const LegMuscle kLeg[] = {
  {ShinFront, 1227, {.042, 0, 0, 0, 0}, .068, .62},
  {ToeLift, 889, {.040, 0, 0, 0, 0}, .072, .62},
  {CalfOuter, 4691, {-.048, -.020, 0, 0, 0}, .055, .45},
  {CalfDeep, 6195, {-.046, 0, 0, 0, 0}, .044, .38},
  {Peroneals, 1636, {-.009, 0, 0, 0, 0}, .048, .60},
  {ShinDeep, 3061, {-.013, 0, 0, 0, 0}, .040, .60},
  {RectusFemoris, 2192, {0, .042, .043, .008, 0}, .076, .62},
  {QuadOuter, 5149, {0, .042, 0, 0, 0}, .099, .60},
  {QuadInner, 2748, {0, .042, 0, 0, 0}, .097, .60},
  {QuadDeep, 1697, {0, .043, 0, 0, 0}, .099, .60},
  {HamOuter, 1870, {0, -.031, -.044, -.008, .008}, .100, .80},
  {HamInner, 3073, {0, -.037, -.054, -.006, -.006}, .080, .80},
  {Adductors, 3931, {0, 0, -.014, -.055, -.004}, .115, .80},
  {HipSide, 660, {0, 0, .048, .038, -.010}, .100, .85},
  {GluteMax, 3338, {0, 0, -.058, .010, .026}, .150, .90},
  {GluteMed, 3945, {0, 0, -.004, .046, -.010}, .065, .78},
  {HipFlexors, 2448, {0, 0, .040, .004, .004}, .110, .85},
  {HipRotators, 2500, {0, 0, -.004, .010, .022}, .045, .70}};
constexpr int kLegs = int(sizeof(kLeg) / sizeof(kLeg[0]));

// Trunk levers: arch the back, bend to this muscle's own side, turn toward its own side.
struct TrunkMuscle { Muscle m; double force; double arm[3]; };
const TrunkMuscle kTrunk[] = {
  {Abs, 900, {-.090, .030, 0}},
  {ObliqueOuter, 1300, {-.045, .105, -.075}},
  {ObliqueInner, 1150, {-.035, .100, .080}},
  {BackExtensors, 2600, {.058, .040, .012}},
  {DeepBack, 900, {.045, .015, -.012}},
  {SideBack, 750, {.030, .070, 0}},
  {Lats, 700, {.050, .070, .030}}};
constexpr int kTrunks = int(sizeof(kTrunk) / sizeof(kTrunk[0]));

// Shares a set of joint turning forces among muscles that can only pull: least squares on
// the efforts, held between a floor and full effort. Bigger muscles cost more to use, so
// neighbours that do the same job, like the heads of the thigh muscle, work alike.
template <int N, int D>
void share(const double (&pull)[N][D], const double (&need)[D], const double (&scale)[D], const double (&floor)[N], const double (&cost)[N], double (&x)[N]) {
  double sum[D], w[D];
  for (int d = 0; d < D; d++) w[d] = 60.0 / (scale[d] * scale[d]);
  for (int i = 0; i < N; i++) x[i] = clampd(x[i], floor[i], 1);
  for (int d = 0; d < D; d++) { sum[d] = -need[d]; for (int i = 0; i < N; i++) sum[d] += pull[i][d] * x[i]; }
  for (int it = 0; it < 60; it++) {
    double moved = 0;
    for (int i = 0; i < N; i++) {
      double g = cost[i] * x[i], h = cost[i];
      for (int d = 0; d < D; d++) { g += w[d] * pull[i][d] * sum[d]; h += w[d] * pull[i][d] * pull[i][d]; }
      double to = clampd(x[i] - g / h, floor[i], 1), step = to - x[i];
      if (step == 0) continue;
      for (int d = 0; d < D; d++) sum[d] += pull[i][d] * step;
      x[i] = to;
      moved = std::max(moved, std::fabs(step));
    }
    if (moved < 1e-4) break;
  }
}
// A muscle gives less while it shortens quickly and more while it is being stretched.
double byspeed(double v) { return v > 0 ? std::max(0.25, (1 - v) / (1 + 3.5 * v)) : 1 + 0.35 * std::min(1.0, -v * 6); }
double bell(double x, double mid, double wide, double least) { double k = (x - mid) / wide; return std::max(least, std::exp(-k * k)); }
double between(const Vec3& a, const Vec3& b, const Vec3& axis) { return std::atan2(a.cross(b).dot(axis), a.dot(b)); }

}  // namespace

const char* muscleId(int m) { return m >= 0 && m < MuscleCount ? kIds[m] : ""; }
const char* jointId(int j) { return j >= 0 && j < kJoints ? kJointIds[j] : ""; }

Muscles::Muscles(const Terrain& t, const Body& b, const SkiGear& g) : T(t), body(b), gear(g) {
  const double M = b.mass, G = b.gear, s = g.mass + g.binding;
  mass = {.142 * M + .10 * G, .139 * M + .12 * G, .216 * M + .30 * G, .081 * M + .06 * G,
          .100 * M + .10 * G, .100 * M + .10 * G, .0465 * M + .05 * G, .0465 * M + .05 * G,
          .0145 * M + .04 * G, .0145 * M + .04 * G, s, s,
          .028 * M + .02 * G, .028 * M + .02 * G, .022 * M + .02 * G, .022 * M + .02 * G};
}

Muscles::State Muscles::sample(const Frame& f, const Pose& p) const {
  State x{};
  int n = 0;
  auto vec = [&](const Vec3& v) { x[size_t(n++)] = v.x; x[size_t(n++)] = v.y; x[size_t(n++)] = v.z; };
  auto at = [&](int b) -> const BonePose& { return p.bone[size_t(b)]; };
  auto part = [&](int a, int b, double k) { vec(lerp(at(a).p, at(b).p, k)); };
  const double h = body.height;
  part(Pelvis, Spine, .35); part(Spine, Chest, .5);
  vec(at(Chest).p + at(Chest).b.Z * (.057 * h)); vec(at(Head).p + at(Head).b.Z * (.080 * h));
  part(ThighL, ShinL, .43); part(ThighR, ShinR, .43); part(ShinL, BootL, .43); part(ShinR, BootR, .43);
  for (int b : {BootL, BootR}) vec(at(b).p - at(b).b.Z * .03 + at(b).b.Y * .03);
  for (int b : {SkiL, SkiR}) vec(at(b).p + at(b).b.Z * .02);
  part(UpperArmL, ForearmL, .44); part(UpperArmR, ForearmR, .44); part(ForearmL, HandL, .65); part(ForearmR, HandR, .65);

  // Joint angles, radians: toes up, knee bent, hip bent, hip out, hip turned out ...
  std::array<double, kAng> q{};
  const Basis &P = at(Pelvis).b, &C = at(Chest).b;
  for (int i = 0; i < 2; i++) {
    double s = i ? 1 : -1;
    Vec3 thigh = (at(i ? ShinR : ShinL).p - at(i ? ThighR : ThighL).p).norm();
    q[size_t(AAnkle + i)] = rad(i ? p.shinR : p.shinL);
    q[size_t(AKnee + i)] = rad(i ? p.kneeR : p.kneeL);
    q[size_t(AHip + i)] = std::atan2(thigh.dot(P.Y), -thigh.dot(P.Z));
    q[size_t(AOut + i)] = std::asin(clampd(s * thigh.dot(P.X), -1, 1));
    // The ski's direction against the pelvis, seen along the leg.
    Vec3 fwd = at(i ? SkiR : SkiL).b.Y;
    q[size_t(ATurn + i)] = -s * between(reject(P.Y, thigh).norm(), reject(fwd, thigh).norm(), -thigh);
    Vec3 up = (at(i ? ForearmR : ForearmL).p - at(i ? UpperArmR : UpperArmL).p).norm(), fore = (at(i ? HandR : HandL).p - at(i ? ForearmR : ForearmL).p).norm();
    q[size_t(AElbow + i)] = std::acos(clampd(up.dot(fore), -1, 1));
    q[size_t(AShoulder + i)] = std::atan2(up.dot(C.Y), -up.dot(C.Z));
  }
  // ... the back arched, bent to the right and turned to the left, chest against pelvis.
  q[ABack] = -between(P.Z, C.Z, -P.X); q[ASide] = between(P.Z, C.Z, P.Y); q[ATwist] = between(P.Y, C.Y, P.Z);
  for (double v : q) x[size_t(n++)] = v;
  for (int b : {SkiL, SkiR, Chest}) { vec(at(b).b.X); vec(at(b).b.Y); vec(at(b).b.Z); }
  vec(f.vel);
  return x;
}

Effort Muscles::solve(const Frame& f, const Pose& p, const State& x, const State& v, const State& a, const Ahead& next) {
  Effort E;
  const Vec3 g(0, 0, -kG);
  auto seg = [&](const State& s, int i) { return Vec3(s[size_t(3 * i)], s[size_t(3 * i + 1)], s[size_t(3 * i + 2)]); };
  auto ang = [&](const State& s, int i) { return s[size_t(3 * kSeg + i)]; };
  auto axis = [&](const State& s, int b, int k) { size_t o = size_t(3 * kSeg + kAng + 9 * b + 3 * k); return Vec3(s[o], s[o + 1], s[o + 2]); };
  auto turning = [&](const State& d, int b) { return (axis(x, b, 0).cross(axis(d, b, 0)) + axis(x, b, 1).cross(axis(d, b, 1)) + axis(x, b, 2).cross(axis(d, b, 2))) * 0.5; };
  const size_t o = size_t(kState - 3);
  const Vec3 acc(v[o], v[o + 1], v[o + 2]);
  // How a part is being thrown about, against the body as a whole. A lip or a landing shows up in
  // the drawn pose as a jerk no muscle causes, so it is held to what legs can do.
  auto pushed = [&](int i) { Vec3 d = seg(a, i) - acc; double l = d.len(); return acc + (l > 20 ? d * (20 / l) : d) - Vec3(0, 0, -kG); };
  auto bone = [&](int b) -> const BonePose& { return p.bone[size_t(b)]; };
  double total = 0;
  for (double m : mass) total += m;

  // Snow force on the body: whatever gravity and the air leave unexplained of its motion.
  Vec3 snow;
  if (f.contact) snow = (acc - g) * total + f.vel * (0.5 * 1.1 * 0.5 * f.vel.len());
  double push = snow.len() / (total * kG);
  if (push > 1e-6) snow = snow * (clampd(push, f.load * 0.6, f.load * 1.4) / push);   // the smoothed motion must agree with the load
  const double load = snow.len() / (total * kG);
  const int outer = f.lean > 0 ? 0 : 1;

  // Stiffening ahead of a hit, and against the last one still passing through.
  const double hit = std::max(load, next.load);
  E.brace = clampd(0.07 + 0.17 * std::max(0.0, hit - 0.75) + 0.05 * sat(f.speed / 14) + 0.10 * sat(std::fabs(f.yawBody) / 0.6), 0, 1);
  // In the air the core holds the body in one piece, harder the faster it turns.
  if (!f.contact) E.brace = std::max(E.brace, 0.22 + 0.26 * sat(std::fabs(turning(v, 2).dot(bone(Chest).b.Z)) / 6.3));
  const double ready = next.landing < 0.16 ? 1 : next.landing < 0.30 ? 0.55 : 0;       // legs tense before they touch down

  // ---- Legs ---------------------------------------------------------------
  for (int i = 0; i < 2; i++) {
    const double s = i ? 1 : -1;
    const int side = i * MuscleCount;
    const BonePose &ski = bone(i ? SkiR : SkiL), &boot = bone(i ? BootR : BootL), &shin = bone(i ? ShinR : ShinL), &thigh = bone(i ? ThighR : ThighL);
    const double part = i == outer ? f.outside : 1 - f.outside;
    Vec3 F = snow * part;
    double down = ski.b.X.dot(f.snowN);
    Vec3 press = ski.p + ski.b.Y * clampd(f.cop, -.35, .30) - ski.b.X * (sgn(down) * sat(std::fabs(down) / .15) * gear.waist / 2);
    // Turning force needed from the muscles at a joint to move everything beyond it.
    auto need = [&](const Vec3& J, std::initializer_list<int> beyond) {
      Vec3 m;
      for (int b : beyond) m += (seg(x, b) - J).cross(pushed(b) * mass[size_t(b)]);
      return m - (press - J).cross(F);
    };
    const double heavy = gear.mass + gear.binding + 2.2, swing = heavy * gear.length * gear.length / 16;
    Vec3 spinUp = turning(a, i);
    if (spinUp.len() > 45) spinUp = spinUp * (45 / spinUp.len());
    Vec3 skiTwist = ski.b.X * (spinUp.dot(ski.b.X) * swing) + ski.b.Z * (spinUp.dot(ski.b.Z) * swing);
    if (f.contact) skiTwist = skiTwist * 0.15;                     // on the snow, the snow turns the ski
    Vec3 mA = need(boot.p, {SBootL + i, SSkiL + i}) + skiTwist;
    Vec3 mK = need(shin.p, {SShinL + i, SBootL + i, SSkiL + i}) + skiTwist;
    Vec3 mH = need(thigh.p, {SThighL + i, SShinL + i, SBootL + i, SSkiL + i}) + skiTwist;
    // The boot shell carries most of what the ankle sees; bending past its own lean takes the shin muscles.
    double lean = p.shinL * (1 - i) + p.shinR * i;
    double ankle = 0.38 * mA.dot(boot.b.X) + clampd(1.0 * (lean - 15), -10, 24);
    // Turning the ski under a still body drags its edges through the snow.
    double pivot = -s * ang(v, ATurn + i) * -1, grind = clampd(pivot * 5, -14, 14) * part * std::min(2.0, load);
    double nd[5] = {ankle, mK.dot(shin.b.X), mH.dot(thigh.b.X), -s * mH.dot(thigh.b.Y), -s * mH.dot(thigh.b.Z) * 0.6 + grind + 14 * ang(x, ATurn + i)};
    for (int d = 0; d < 5; d++) E.joint[size_t(5 * i + d)] = nd[d];

    const double knee = deg(ang(x, AKnee + i)), hip = deg(ang(x, AHip + i));
    const double sped[5] = {ang(v, AAnkle + i), -ang(v, AKnee + i), ang(v, AHip + i), ang(v, AOut + i), ang(v, ATurn + i)};
    double pull[kLegs][5], floor[kLegs], cost[kLegs], level[kLegs];
    const double scale[5] = {25, 50, 50, 40, 25};
    // Joints are kept stiff by both sides pulling at once, more with load, edge and an impact on the way.
    const double w = std::min(3.0, part * load * 1.5), edge = sat(std::fabs(f.edge) / 0.9), still = 0.03 + 0.045 * w + 0.17 * ready;
    for (int k = 0; k < kLegs; k++) {
      const LegMuscle& L = kLeg[k];
      double shorten = 0;
      for (int d = 0; d < 5; d++) shorten += L.arm[d] * sped[d];
      shorten /= L.fibre * 10;
      double reach = 1;
      switch (L.m) {
        case RectusFemoris: reach = bell(knee - 0.4 * hip, 40, 75, .45); break;
        case QuadOuter: case QuadInner: case QuadDeep: reach = bell(knee, 62, 68, .5); break;
        case HamOuter: case HamInner: reach = bell(knee - 0.5 * hip, 10, 85, .45); break;
        case GluteMax: reach = bell(hip, 45, 85, .55); break;
        case HipFlexors: case HipSide: reach = bell(hip, 25, 80, .45); break;
        case CalfOuter: reach = bell(knee, 0, 95, .4); break;
        default: break;
      }
      double most = L.force * L.real * body.strength * reach * byspeed(shorten);
      for (int d = 0; d < 5; d++) pull[k][d] = L.arm[d] * most;
      double base = still;
      if (L.m == Adductors) base += (0.05 + 0.13 * edge) * w;       // holding the edge angle keeps the legs from sliding apart
      if (L.m == GluteMed || L.m == HipRotators) base += 0.06 * edge * w;
      if (L.m == RectusFemoris || L.m == HamInner || L.m == HamOuter) base += 0.045 * w;
      if (L.m == ShinFront || L.m == ToeLift) base += 0.03 + 0.02 * w;
      if (L.m == Peroneals || L.m == ShinDeep) base += (0.03 + 0.07 * edge) * w;
      if (L.m == HipFlexors) base += 0.02;
      floor[k] = clampd(base, 0.02, 0.6);
      cost[k] = clampd(L.force * L.real / 1800, 0.35, 2.5);
      level[k] = warm[size_t(side + L.m)];
      E.rate[size_t(side + L.m)] = clampd(shorten * 4, -1, 1);
    }
    // Tensing up is not a movement: most of what the stronger side adds is taken by the joint and the boot.
    for (int d = 0; d < 5; d++) for (int k = 0; k < kLegs; k++) nd[d] += 0.8 * floor[k] * pull[k][d];
    share(pull, nd, scale, floor, cost, level);
    for (int k = 0; k < kLegs; k++) E.level[size_t(side + kLeg[k].m)] = level[k];
    // The foot's own arch grips the footbed under the pressure, most when it moves forward.
    E.level[size_t(side + FootArch)] = clampd(0.05 + 0.10 * w * (1 + 2.5 * clampd(f.cop, -.2, .2)) + 0.05 * edge * w, 0, 1);
  }

  // ---- Trunk --------------------------------------------------------------
  const BonePose &low = bone(Spine), &chest = bone(Chest);
  Vec3 back;
  for (int b : {SBelly, SChest, SHead, SArmL, SArmR, SForeL, SForeR}) back += (seg(x, b) - low.p).cross(pushed(b) * mass[size_t(b)]);
  Vec3 polePush[2];
  for (int i = 0; i < 2; i++) {
    double planted = i ? p.plantR : p.plantL;
    const BonePose& pole = bone(i ? PoleR : PoleL);
    polePush[i] = pole.b.Z * (planted * (45 + 45 * sat(load - 0.3)));
    back = back - (pole.p - low.p).cross(polePush[i]);
  }
  // Swinging the shoulders round, and holding them turned against the hips.
  const double inertia = 0.045 * body.mass * 0.32;
  double twist = ang(x, ATwist);
  double nt[3] = {back.dot(chest.b.X), back.dot(chest.b.Y), turning(a, 2).dot(chest.b.Z) * inertia + 22 * twist};
  nt[0] -= 26 * clampd(-ang(x, ABack), 0, 0.6);                      // the spine's own ligaments hold part of a bend
  for (int d = 0; d < 3; d++) E.joint[size_t(10 + d)] = nt[d];
  {
    double pull[2 * kTrunks][3], floor[2 * kTrunks], cost[2 * kTrunks], level[2 * kTrunks];
    const double scale[3] = {45, 40, 25};
    for (int i = 0; i < 2; i++) for (int k = 0; k < kTrunks; k++) {
      const TrunkMuscle& M = kTrunk[k];
      const int n = i * kTrunks + k;
      const double s = i ? 1 : -1;
      double shorten = (M.arm[0] * ang(v, ABack) + s * M.arm[1] * ang(v, ASide) - s * M.arm[2] * ang(v, ATwist)) / 1.2;
      double most = 0.75 * M.force * body.strength * byspeed(shorten);
      pull[n][0] = M.arm[0] * most; pull[n][1] = s * M.arm[1] * most; pull[n][2] = -s * M.arm[2] * most;
      double b = E.brace;
      floor[n] = M.m == Abs ? 0.50 * b : M.m == ObliqueOuter ? 0.62 * b : M.m == ObliqueInner ? 0.72 * b : M.m == BackExtensors ? 0.45 * b : M.m == DeepBack ? 0.80 * b : M.m == SideBack ? 0.45 * b : 0.22 * b;
      cost[n] = clampd(M.force / 1200, 0.5, 2);
      level[n] = warm[size_t(i * MuscleCount + M.m)];
      E.rate[size_t(i * MuscleCount + M.m)] = clampd(shorten * 6, -1, 1);
    }
    share(pull, nt, scale, floor, cost, level);
    for (int i = 0; i < 2; i++) for (int k = 0; k < kTrunks; k++) E.level[size_t(i * MuscleCount + kTrunk[k].m)] = level[i * kTrunks + k];
  }
  // The deep corset has no lever on the spine; it raises the pressure inside that props the spine up.
  const double strain = (std::fabs(nt[0]) + std::fabs(nt[1]) + std::fabs(nt[2])) / 300;
  for (int i = 0; i < 2; i++) {
    const int side = i * MuscleCount;
    E.level[size_t(side + DeepCore)] = clampd(0.92 * E.brace + 0.25 * strain, 0, 1);
    E.level[size_t(side + Diaphragm)] = clampd(0.75 * E.brace + 0.18 * strain, 0, 1);
    E.level[size_t(side + PelvicFloor)] = clampd(0.70 * E.brace + 0.15 * strain + 0.06 * std::max(0.0, load - 1), 0, 1);
  }

  // ---- Arms, shoulders and neck -------------------------------------------
  for (int i = 0; i < 2; i++) {
    const double s = i ? 1 : -1;
    const int side = i * MuscleCount;
    auto set = [&](Muscle m, double v0, double r = 0) { E.level[size_t(side + m)] = clampd(v0, 0.01, 1); E.rate[size_t(side + m)] = clampd(r, -1, 1); };
    const BonePose &up = bone(i ? UpperArmR : UpperArmL), &fore = bone(i ? ForearmR : ForearmL), &hand = bone(i ? HandR : HandL);
    Vec3 mS, mE = (seg(x, SForeL + i) - fore.p).cross(pushed(SForeL + i) * mass[size_t(SForeL + i)]) - (hand.p - fore.p).cross(polePush[i]);
    for (int b : {SArmL + i, SForeL + i}) mS += (seg(x, b) - up.p).cross(pushed(b) * mass[size_t(b)]);
    mS = mS - (hand.p - up.p).cross(polePush[i]);
    double lift = mS.dot(chest.b.X), out = -s * mS.dot(chest.b.Y), in = s * mS.dot(chest.b.Z), curl = mE.dot(fore.b.X);
    double rs = ang(v, AShoulder + i) / 4, re = ang(v, AElbow + i) / 6, plant = i ? p.plantR : p.plantL, wob = 0.03 + 0.03 * std::min(3.0, load), str = body.strength;
    set(DeltFront, wob + std::max(0.0, lift) / (58 * str) + std::max(0.0, in) / 140, rs);
    set(DeltSide, wob + std::max(0.0, out) / (62 * str));
    set(DeltBack, wob * 0.8 + std::max(0.0, -lift) / (75 * str) + std::max(0.0, -in) / 90, -rs);
    set(Pecs, wob * 0.8 + std::max(0.0, in) / (80 * str) + std::max(0.0, -out) / 160 + 0.18 * E.brace, rs);
    set(Serratus, wob + std::max(0.0, lift) / 90 + 0.10 * plant + 0.2 * E.brace, rs);
    set(MidBack, wob + std::max(0.0, -in) / 80 + std::max(0.0, lift) / 170 + 0.2 * E.brace);
    set(RotatorCuff, wob + mS.len() / 130 + 0.08 * plant);
    set(Traps, wob + std::max(0.0, out) / 110 + std::max(0.0, load - 1) * 0.06 + 0.12 * E.brace);
    set(Biceps, 0.03 + std::max(0.0, curl) / (62 * str) + 0.03 * plant, re);
    set(Triceps, 0.03 + std::max(0.0, -curl) / (48 * str) + 0.04 * plant, -re);
    set(Grip, 0.13 + 0.22 * plant + 0.05 * std::max(0.0, load - 1) + 0.10 * ready);
    set(WristBack, 0.10 + 0.12 * plant + std::max(0.0, curl) / 160);
    E.level[size_t(side + Lats)] = clampd(E.level[size_t(side + Lats)] + std::max(0.0, -lift) / (95 * str) + 0.05 * plant, 0, 1);
  }
  const BonePose& head = bone(Head);
  Vec3 mN = (seg(x, SHead) - head.p).cross(pushed(SHead) * mass[SHead]);
  double nod = mN.dot(chest.b.X), tip = mN.dot(chest.b.Y), look = std::fabs(between(reject(chest.b.Y, chest.b.Z).norm(), reject(p.gaze, chest.b.Z).norm(), chest.b.Z));
  // The eyes stay level while the trunk tips, so the back of the neck holds the head up.
  double raise = sat(p.trunk / 60) * 0.07;
  for (int i = 0; i < 2; i++) {
    double s = i ? 1 : -1;
    E.level[size_t(i * MuscleCount + NeckBack)] = clampd(0.04 + std::max(0.0, nod) / 55 + std::max(0.0, s * tip) / 70 + raise + 0.12 * E.brace, 0, 1);
    E.level[size_t(i * MuscleCount + NeckFront)] = clampd(0.03 + std::max(0.0, -nod) / 28 + std::max(0.0, s * tip) / 90 + 0.05 * look + 0.18 * E.brace, 0, 1);
  }
  warm = E.level;
  return E;
}

std::vector<Effort> Muscles::run(const Run& r, const std::vector<Pose>& p) {
  const int n = int(std::min(r.frames.size(), p.size()));
  const double dt = 1.0 / 120;
  std::vector<Effort> out;
  if (n < 8) return std::vector<Effort>(size_t(n));
  std::vector<State> raw, x(static_cast<size_t>(n));
  for (int i = 0; i < n; i++) raw.push_back(sample(r.frames[size_t(i)], p[size_t(i)]));
  // Motion eased over about a twentieth of a second, so that speed and force can be read from it.
  constexpr int kWide = 14;
  double w[kWide], sum = 0;
  for (int k = 0; k < kWide; k++) { w[k] = std::exp(-0.5 * k * k / (5.0 * 5.0)); sum += k ? 2 * w[k] : w[k]; }
  // Nothing is blended across a takeoff or a landing: the snow lets go, and hits, all at once.
  std::vector<int> from(static_cast<size_t>(n)), to(static_cast<size_t>(n));
  for (int i = 0; i < n;) {
    int j = i;
    while (j < n && r.frames[size_t(j)].contact == r.frames[size_t(i)].contact) j++;
    if (j - i < 10 && i) { for (int k = i; k < j; k++) from[size_t(k)] = from[size_t(i - 1)], to[size_t(k)] = j - 1; for (int k = i - 1; k >= from[size_t(i - 1)]; k--) to[size_t(k)] = j - 1; }
    else for (int k = i; k < j; k++) from[size_t(k)] = i, to[size_t(k)] = j - 1;
    i = j;
  }
  for (int i = 0; i < n; i++) {
    const int lo = from[size_t(i)], hi = to[size_t(i)];
    for (int s = 0; s < kState; s++) {
      // Past an edge the motion is carried on in a straight line rather than stopped.
      const double a0 = raw[size_t(lo)][size_t(s)], a1 = raw[size_t(hi)][size_t(s)];
      const double d0 = (raw[size_t(std::min(hi, lo + 4))][size_t(s)] - a0) / 4, d1 = (a1 - raw[size_t(std::max(lo, hi - 4))][size_t(s)]) / 4;
      double v = 0;
      for (int k = 1 - kWide; k < kWide; k++) { int j = i + k; v += w[std::abs(k)] * (j < lo ? a0 + d0 * (j - lo) : j > hi ? a1 + d1 * (j - hi) : raw[size_t(j)][size_t(s)]); }
      x[size_t(i)][size_t(s)] = v / sum;
    }
  }
  // The hardest moment within the next quarter second, felt more the closer it is.
  std::vector<double> lands(static_cast<size_t>(n), 9.0);
  for (int i = n - 2; i >= 0; i--) lands[size_t(i)] = r.frames[size_t(i)].contact ? 9 : r.frames[size_t(i + 1)].contact ? dt : lands[size_t(i + 1)] + dt;
  fresh = true; warm.fill(0.05);
  for (int i = 0; i < n; i++) {
    State v, a;
    const int lo = from[size_t(i)], hi = to[size_t(i)];
    int k = hi - lo < 14 ? std::max(3, std::min(n - 4, i)) : std::max(lo + 5, std::min(hi - 5, i));
    for (int s = 0; s < kState; s++) {
      double m = x[size_t(k - 3)][size_t(s)], c = x[size_t(k)][size_t(s)], q = x[size_t(k + 3)][size_t(s)];
      v[size_t(s)] = (q - m) / (6 * dt);
      a[size_t(s)] = (q - 2 * c + m) / (9 * dt * dt);
    }
    Ahead next;
    next.load = r.frames[size_t(i)].load; next.landing = lands[size_t(i)];
    for (int j = i; j < std::min(n, i + 42); j++) next.load = std::max(next.load, r.frames[size_t(j)].load * std::exp(-std::max(0.0, (j - i) * dt - 0.10) / 0.12));
    for (int j = i; j > std::max(0, i - 10); j--) next.load = std::max(next.load, r.frames[size_t(j)].load * std::exp(-(i - j) * dt / 0.05));
    out.push_back(solve(r.frames[size_t(i)], p[size_t(i)], x[size_t(i)], v, a, next));
  }
  // Muscle force builds in about 40 ms and fades a little slower.
  std::vector<Effort> even = out;
  for (int i = 0; i < n; i++) for (size_t m = 0; m < size_t(2 * MuscleCount); m++) {
    double v = 0, t = 0, q = 0;
    for (int k = -9; k <= 9; k++) { double g = std::exp(-0.5 * k * k / 12.0); const Effort& e = out[size_t(clampd(i + k, 0, n - 1))]; v += g * e.level[m]; q += g * e.rate[m]; t += g; }
    even[size_t(i)].level[m] = v / t; even[size_t(i)].rate[m] = q / t;
  }
  return even;
}

Effort Muscles::step(const Frame& f, const Pose& p, double dt) {
  State x = sample(f, p), v{}, a{};
  dt = clampd(dt, 0.004, 0.05);
  if (!fresh) for (size_t s = 0; s < size_t(kState); s++) {
    v[s] = approach(lastV[s], (x[s] - lastX[s]) / dt, 0.035, dt);
    a[s] = approach(lastA[s], (v[s] - lastV[s]) / dt, 0.045, dt);
  }
  lastX = x; lastV = v; lastA = a;
  Ahead next;
  next.load = f.load;
  if (!f.contact) {
    double drop = std::max(0.0, f.foot.z - T.height(f.foot.x, f.foot.y)), fall = -(f.vel.z - f.vel.y * (T.height(f.foot.x, f.foot.y + 1) - T.height(f.foot.x, f.foot.y)));
    next.landing = fall > 0.2 ? drop / fall : 9;
    if (next.landing < 0.3) next.load = 1.5 + 0.35 * fall;
  } else {
    // The eyes read the snow ahead: where it curves up it is about to press the skier down.
    const double d = 0.07;
    auto rise = [&](double s) { double x1 = f.foot.x + f.vel.x * s, y1 = f.foot.y + f.vel.y * s; return 0.7 * T.meanHeight(x1, y1) + 0.3 * T.height(x1, y1); };
    for (double s = 0.05; s < 0.50; s += 0.05) {
      double g = 1 + (rise(s + d) - 2 * rise(s) + rise(s - d)) / (d * d) / kG;
      next.load = std::max(next.load, std::min(4.0, g) * std::exp(-std::max(0.0, s - 0.12) / 0.16));
    }
  }
  if (fresh) { shown = Effort(); warm.fill(0.05); }
  Effort e = solve(f, p, x, v, a, next);
  for (size_t m = 0; m < size_t(2 * MuscleCount); m++) {
    shown.level[m] = approach(shown.level[m], e.level[m], e.level[m] > shown.level[m] ? 0.035 : 0.07, dt);
    shown.rate[m] = approach(shown.rate[m], e.rate[m], 0.06, dt);
  }
  shown.joint = e.joint; shown.brace = e.brace;
  fresh = false;
  return shown;
}

}  // namespace ski
