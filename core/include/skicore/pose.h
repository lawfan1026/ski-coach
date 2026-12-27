// Turns the simulated motion into a full body: skis on the snow, boots clamped to
// them, legs, trunk, arms and poles, with the whole body's centre of mass kept where
// the physics put it.
#pragma once
#include <array>
#include "sim.h"

namespace ski {

enum Bone {
  Pelvis, Spine, Chest, Head,
  UpperArmL, ForearmL, HandL, UpperArmR, ForearmR, HandR,
  ThighL, ShinL, BootL, ThighR, ShinR, BootR,
  SkiL, SkiR, PoleL, PoleR,
  BoneCount
};

// Position of the joint nearest the trunk, and the bone's axes in the world. In the rest
// pose every bone has X to the skier's right, Y forward and Z up, with the arms hanging.
struct BonePose { Vec3 p; Basis b; };

struct Pose {
  std::array<BonePose, BoneCount> bone;
  double comError = 0;    // m between the posed body's centre of mass and the simulated one
  double kneeL = 0, kneeR = 0, hip = 0;  // flex in degrees, 0 is straight
  double shinL = 0, shinR = 0;           // forward lean of the shin in the boot, degrees
  double trunk = 0;                      // forward lean of the trunk from the slope's upright, degrees
  double angulation = 0;                 // legs tipped more than the trunk, degrees
  double counter = 0;                    // chest turned from the skis toward the outside, degrees
  double plantL = 0, plantR = 0;         // 1 while that pole is on the snow
  Vec3 gaze;                             // where the eyes point
};

// Lengths of the rest-pose body, also used to build the mesh.
struct Skeleton {
  double H;
  double thigh, shin, ankle, hipHalf, pelvisUp, spine, chest, shoulderHalf, shoulderUp, upperArm, forearm, neck, pole;
  explicit Skeleton(double height);
};

class Poser {
 public:
  Poser(const Terrain& t, const Body& b, const SkiGear& g, const Technique& q);
  // Knowing the whole run lets the poles swing before they are planted.
  void plan(const Run& r);
  // Riding live: plant a pole when a new turn starts.
  void track(const Frame& f);
  // `pitch` is the trunk's forward lean in degrees; leave it out to have it solved.
  Pose pose(const Frame& f, const Path* line, double pitch = -1);
  // Poses a whole run, easing the trunk the way its own weight does.
  std::vector<Pose> poses(const Run& r);
  Technique tech;
  bool gates = false;

 private:
  struct Plant { double t; Vec3 tip; int side; double weight; };
  const Terrain& T;
  Body body;
  SkiGear gear;
  Skeleton S;
  std::vector<Plant> plants;
  int lastSide = 0;
  double lastPlantT = -9;
};

}  // namespace ski
