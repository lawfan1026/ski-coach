// Finds how to ski a given hill well, and shows what each common mistake does there.
// Nothing here is a stored lesson: every answer comes from running the hill.
#pragma once
#include "sim.h"

namespace ski {

struct Goal {
  Skill skill = Skill::Carve;
  double pace = 0.5;         // 0 cautious, 1 quick
  double spin = 0;           // degrees, negative left
  double boxTurn = 0;        // degrees
  bool switchStance = false;
};

struct Fault {
  const char* id;
  uint32_t skills;           // one bit per Skill
  void (*apply)(Technique&, double severity, const Terrain&);
};

const std::vector<Fault>& faults();

// A sensible start from the hill's own numbers.
Technique guess(const Terrain& t, const Body& b, const SkiGear& g, const Goal& goal);
RunOptions options(const Terrain& t, const Goal& goal);
// Lower is better.
double score(const Run& r, const Technique& q, const Goal& goal, const Terrain& t, const Body& b);

// Improves a technique a few tries at a time, so a page can stay responsive.
class Search {
 public:
  Search(const Terrain& t, const Body& b, const SkiGear& g, const Goal& goal);
  bool step(int tries);      // true once finished
  Technique best;
  double cost = 1e18;
  int tried = 0;
  double progress() const { return double(std::min(tried, total)) / total; }

 private:
  struct Knob { double Technique::*field; double lo, hi, step; };
  const Terrain& T;
  Body body;
  SkiGear gear;
  Goal goal;
  RunOptions opt;
  std::vector<Knob> knobs;
  size_t at = 0;
  int dir = 1, round = 0, misses = 0, total = 120;
  Technique first;                   // sound form for this hill, before any trying
  std::vector<Technique> starts;     // other places to begin from
  double run(const Technique& q);
  double pull(const Technique& q) const;  // cost of straying from sound form and the pace asked for
};

}  // namespace ski
