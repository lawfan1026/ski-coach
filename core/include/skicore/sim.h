// The skier's motion. The centre of mass is pushed only by gravity, air and the
// snow; the legs, edges and balance decide what the snow pushes back with.
#pragma once
#include <functional>
#include <vector>
#include "path.h"
#include "skier.h"
#include "terrain.h"

namespace ski {

enum class Skill { Carve, ShortTurns, Moguls, Trees, Powder, Switch, Gates, Jump, Spin, Box };

struct Frame {
  double t;
  Vec3 com, vel;
  Vec3 foot;            // midpoint between the boots, on the snow (or under the body in the air)
  Vec3 up;              // hill's smoothed normal
  Vec3 snowN;           // snow's normal under the skis
  Vec3 travel;          // direction of travel along the smoothed hill
  double heading;       // direction of travel, from straight downhill
  double speed, leg;    // m/s; body-to-snow distance along the legs, m
  double lean, tilt;    // sideways and fore-aft lean of the legs, radians
  double edge, slip;    // edge angle against the snow; how far skis point across travel, radians
  double yaw;           // rotation of skis from travel: 0 forward, pi switch, half pi on a box
  double yawBody;       // extra rotation of the upper body, winding up or leading
  double load;          // snow force, multiple of body weight
  double side;          // sideways part of the snow force, multiple of body weight
  double outside;       // share on the outside ski
  double cop;           // pressure centre along the boot, m, positive toward the toes
  double grip;          // share of the edge hold in use; above 1 the skis wash out
  double bump;          // height of the snow under the feet above the smoothed hill
  double phase;         // progress through the current turn
  double brake;         // deceleration from the skis, multiple of g
  double offLine;       // distance from the planned line, m
  double airTime;       // seconds since leaving the snow
  double pathS;
  int turn, turnSide;
  bool contact, box, crashed;
};

struct Metrics {
  double time = 0, distance = 0;
  double speedMean = 0, speedMax = 0, speedEnd = 0, speedStart = 0;
  double contact = 1;       // share of time the skis are on the snow
  double loadPeak = 0, loadMean = 0, brakeMean = 0;
  double legMin = 9, legMax = 0, legTravel = 0;  // m
  double edgePeak = 0, slipMean = 0, leanPeak = 0;
  double gripPeak = 0, washout = 0;  // share of time beyond the edges' hold
  double copBack = 0, copFront = 0;  // furthest pressure behind and ahead of centre
  double backseat = 0;               // share of time with pressure behind the heel
  double jolt = 0;                   // share of time the legs run out of travel
  double offLine = 0;
  double turnTime = 0, turnRadius = 0;
  int turns = 0;
  bool crashed = false, finished = false;
  const char* crash = "";
  // Jumps and boxes.
  double lipSpeed = 0, popSpeed = 0, air = 0, airHeight = 0, distanceAir = 0;
  double landDrop = 0;       // equivalent fall height of the landing, m
  double landLoad = 0, landLegs = 0;
  double landOver = 0;       // where it landed past the knuckle, m (negative is short)
  double spinDone = 0, spinRate = 0, spinNeed = 0;  // degrees, degrees per second, momentum share
  double inertia = 0;
  double boxSpeed = 0, boxTime = 0, boxOff = 0;
};

struct RunOptions {
  Skill skill = Skill::Carve;
  double startY = 2, endY = 100, startSpeed = 0;  // startSpeed 0 = begin at the held speed
  double maxTime = 40;
  bool switchStance = false;
  double landSwitch = 0;
};

struct Run {
  std::vector<Frame> frames;  // 120 per second
  Metrics m;
  Path line, body;
};

// Live input for riding with the keyboard; all in the range shown.
struct Input {
  double steer = 0;   // -1 left .. 1 right
  double brake = 0;   // 0 .. 1
  double crouch = 0;  // 0 .. 1
  bool pop = false;
  double spin = 0;    // -1 .. 1, applied at takeoff
};

class Sim {
 public:
  Sim(const Terrain& t, const Body& b, const SkiGear& g, const Technique& q, const RunOptions& o);
  // Follow a planned line, or steer from input when no line is given.
  void setLine(const Path* line, const Path* body);
  void reset(double x, double y, double speed, double heading = 0);
  Frame step(double dt, const Input* in);
  Technique tech;
  RunOptions opt;
  Metrics live;
  double mass, legMax, legMin;

 private:
  const Terrain& T;
  Body body;
  SkiGear gear;
  const Path *line = nullptr, *cpath = nullptr;
  Vec3 p, v;
  double t = 0, phi = 0, dphi = 0, eps = 0, L = 1, slip = 0, edge = 0, force = 1, legForceAvg = 1, brakeG = 0;
  double sLine = 0, heading = 0, steerK = 0, cop = 0, joltNoise = 0;
  double air = 0, yaw = 0, dyaw = 0, spinH = 0, yawBody = 0, airL = 1, crouch = 0, lastBump = 0;
  double yawBase = 0, popTimer = -1, leanPeak = 0;
  double soft = 0, hereR = 0, peakAhead = 0, next[7] = {};  // the snow coming up
  double brakeHold = 0, boxRise = 0, brakeAvg = 0, leanOver = 0;
  bool contact = true, crashed = false, wasOnBox = false, launched = false, landed = false, boxDone = false;
  double boxTurnFrom = 0, boxAirT = 0, landT = 0;
  Vec3 takeoff;
  const char* crashWhy = "";

  Vec3 feetAt(const Vec3& e, double& len, Hit& hit, const Vec3& along) const;
  Hit footing(double x, double y, const Vec3& along) const;
  double reliefAhead(double ds) const;
  double footS(double s) const;
  std::vector<double> toFoot;
  double swing = 1;  // how much of each turn the feet, and not the body, travel sideways
  double spinInertia(double arms) const;
  double flightTime(double leg) const;
  double armsAt(double airNow, double done, double goal) const;
  void crash(const char* why) { if (!crashed) { crashed = true; crashWhy = why; } }
};

Run simulate(const Terrain& t, const Body& b, const SkiGear& g, const Technique& q, const RunOptions& o);
double estimateAir(const Terrain& t, double lipSpeed, double popSpeed);

}  // namespace ski
