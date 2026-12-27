// Which muscles do the work, and how hard. The posed run gives the turning force each
// joint needs; the muscles around it then share that force the way bodies tend to, by
// keeping the total effort low. On top of that the trunk and legs stiffen ahead of a hit.
#pragma once
#include <array>
#include <vector>
#include "pose.h"

namespace ski {

// One side of the body, from the feet up.
enum Muscle {
  FootArch, ShinFront, ToeLift, CalfOuter, CalfDeep, Peroneals, ShinDeep,
  RectusFemoris, QuadOuter, QuadInner, QuadDeep, HamOuter, HamInner, Adductors, HipSide,
  GluteMax, GluteMed, HipFlexors, HipRotators, PelvicFloor,
  Abs, ObliqueOuter, ObliqueInner, DeepCore, Diaphragm, BackExtensors, DeepBack, SideBack,
  Lats, Pecs, Serratus, MidBack, Traps, DeltFront, DeltSide, DeltBack, RotatorCuff, Biceps, Triceps, Grip, WristBack,
  NeckFront, NeckBack,
  MuscleCount
};
const char* muscleId(int m);
constexpr int kJoints = 13;
const char* jointId(int j);

struct Effort {
  // Left side first, then right. Share of the most each muscle can give, 0 to 1.
  std::array<double, 2 * MuscleCount> level{};
  // Below 0 the muscle is being stretched while it works, above 0 it is shortening; -1 to 1.
  std::array<double, 2 * MuscleCount> rate{};
  // Turning force the joints ask of the muscles, N m. For each leg: ankle (toes up), knee
  // (straighten), hip (bend), hip (out to the side), hip (turn out). Then the lower back:
  // arch, bend right, turn left.
  std::array<double, kJoints> joint{};
  double brace = 0;    // how hard the core stiffens for what is coming, 0 to 1
};

class Muscles {
 public:
  Muscles(const Terrain& t, const Body& b, const SkiGear& g);
  // Every frame of a finished run.
  std::vector<Effort> run(const Run& r, const std::vector<Pose>& p);
  // Riding live, one frame after another.
  Effort step(const Frame& f, const Pose& p, double dt);

 private:
  static constexpr int kSeg = 16, kAng = 17, kTurn = 3;            // weighed parts, joint angles, parts whose turning matters
  static constexpr int kState = kSeg * 3 + kAng + kTurn * 9 + 3;   // ... and the body's own speed
  using State = std::array<double, kState>;
  // What the body can tell about the next moments: the hardest hit coming, and the time until it.
  struct Ahead { double load = 1, landing = 9, lift = 9; };
  State sample(const Frame& f, const Pose& p) const;
  Effort solve(const Frame& f, const Pose& p, const State& x, const State& v, const State& a, const Ahead& next);

  const Terrain& T;
  Body body;
  SkiGear gear;
  std::array<double, kSeg> mass;
  std::array<double, 2 * MuscleCount> warm{};
  bool fresh = true;
  State lastX{}, lastV{}, lastA{};
  Effort shown;
};

}  // namespace ski
