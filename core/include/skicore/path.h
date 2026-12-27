// Chooses where to ski: linked turns on open slopes, a line through bumps, gaps
// between trees, or a course of gates.
#pragma once
#include <vector>
#include "skier.h"
#include "terrain.h"

namespace ski {

struct PathPoint {
  double x, y;
  double s;        // distance along the path
  double heading;  // from straight downhill, positive to the skier's right
  double kappa;    // curvature, positive when turning right
  double phase;    // 0 at the start of a turn, 1 at its end
  int turn;        // turn number
  int side;        // +1 turning right, -1 turning left, 0 straight
};

struct Path {
  std::vector<PathPoint> p;
  double ds = 0.1;
  double length() const { return p.empty() ? 0 : p.back().s; }
  PathPoint at(double s) const;
  // The body cuts inside the skis' track: it reacts over about a third of a second.
  Path bodyPath(double lag, const Terrain& t, double legs) const;
};

enum class LineKind { Turns, Bumps, Trees, Gates, Straight };

Path planPath(const Terrain& t, const Technique& q, LineKind kind, double startY, double endY);

}  // namespace ski
