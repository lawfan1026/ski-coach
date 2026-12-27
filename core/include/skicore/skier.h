// The person, their skis, and how they are choosing to ski.
#pragma once
#include "math.h"

namespace ski {

struct Body {
  double height = 1.78;
  double mass = 80;      // body only
  double gear = 9;       // clothing, helmet, boots and pack; skis are counted separately
  double strength = 1.0; // 1 = fit adult
  double total(double skis) const { return mass + gear + skis; }
  // Centre of mass to snow, standing tall in ski boots, and folded as far as it goes.
  double maxLeg() const { return 0.542 * height + 0.065; }
  double minLeg() const { return 0.300 * height; }
};

struct SkiGear {
  double length = 1.72;
  double radius = 15.5;  // sidecut radius, m
  double tip = 0.1275, waist = 0.094, tail = 0.117;
  double mass = 1.85;    // one ski, kg
  double binding = 1.1;  // one binding, kg
};

// Everything a skier chooses. The coach searches these for each hill, and each
// "common mistake" is a change to one or two of them.
struct Technique {
  double speed = 8;          // speed they try to hold, m/s
  double turn = 9;           // distance down the hill per turn, m
  double completion = 55;    // how far across the hill each turn finishes, degrees from straight down
  double line = 0.25;        // moguls: 0 = through the troughs, 1 = over the tops

  double stance = 0.90;      // leg extension in neutral, share of the maximum
  double absorb = 0.9;       // share of each bump taken up by the legs
  double absorbLag = 0.0;    // seconds late (+) or early (-)
  double unweight = 0.10;    // how much the legs flex between turns

  double angulation = 14;    // extra edge from tipping knees and hips, degrees
  double outside = 0.78;     // share of the load on the outside ski
  double foreaft = 0.02;     // where pressure is centred, metres ahead of mid-boot
  double foreaftLag = 0.03;  // seconds behind the slope change
  double counter = 0.7;      // how far the upper body stays facing down the hill, 0 to 1
  double skid = 0.6;         // how readily the skis are turned sideways to brake
  double skidMax = 45;       // degrees
  double skidEarly = 0;      // swinging the skis sideways at the start of the turn, 0 to 1
  double width = 0.30;       // distance between the feet, m
  double toeIn = 0;          // skis converging (+) or spreading at the tips (-), degrees
  double look = 2.0;         // seconds ahead the eyes and plan are
  double hands = 1.0;        // 1 = forward and quiet, 0 = dropped behind

  // Jumps, spins and boxes.
  double pop = 0.85;         // share of full leg extension speed at the lip
  double popEarly = 0;       // seconds before the lip that the pop finishes
  double spin = 0;           // rotation wanted, degrees; negative turns to the left
  double spinDrive = 1.0;    // share of the needed rotation actually set at takeoff
  double tuck = 0.9;         // arms pulled in while spinning
  double boxTurn = 0;        // rotation onto the box, degrees
  double boxEdge = 0;        // edge angle left on while sliding, degrees
  double boxLean = 0;        // body lean behind (-) square to the box, degrees
};

}  // namespace ski
