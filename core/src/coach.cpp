#include "skicore/coach.h"

namespace ski {

namespace {
constexpr uint32_t bit(Skill s) { return 1u << int(s); }
constexpr uint32_t kTurning = bit(Skill::Carve) | bit(Skill::ShortTurns) | bit(Skill::Moguls) | bit(Skill::Trees) | bit(Skill::Powder) | bit(Skill::Gates);
constexpr uint32_t kAir = bit(Skill::Jump) | bit(Skill::Spin);
}  // namespace

const std::vector<Fault>& faults() {
  static const std::vector<Fault> list = {
    {"back_seat", kTurning | kAir | bit(Skill::Switch), [](Technique& q, double s, const Terrain&) { q.foreaft = -0.17 * s; q.foreaftLag += 0.10 * s; q.stance = lerp(q.stance, 0.74, 0.7 * s); q.hands = lerp(q.hands, 0.35, s); }},
    {"stiff_legs", bit(Skill::Moguls) | bit(Skill::ShortTurns) | bit(Skill::Trees), [](Technique& q, double s, const Terrain&) { q.absorb = lerp(q.absorb, 0.0, s); q.absorbLag += 0.06 * s; q.stance = lerp(q.stance, 0.95, s); q.unweight = lerp(q.unweight, 0, s); }},
    {"late_absorb", bit(Skill::Moguls), [](Technique& q, double s, const Terrain&) { q.absorbLag += 0.15 * s; }},
    {"no_extend", bit(Skill::Moguls), [](Technique& q, double s, const Terrain&) { q.stance = lerp(q.stance, 0.62, s); q.absorb = lerp(q.absorb, 0.45, s); }},
    {"leaning_in", bit(Skill::Carve) | bit(Skill::ShortTurns) | bit(Skill::Gates), [](Technique& q, double s, const Terrain&) { q.angulation = lerp(q.angulation, -8, s); q.outside = lerp(q.outside, 0.48, s); }},
    {"upper_body_turn", kTurning, [](Technique& q, double s, const Terrain&) { q.counter = lerp(q.counter, -0.8, s); q.angulation = lerp(q.angulation, 2, s); q.outside = lerp(q.outside, 0.58, s); q.skidEarly = 0.5 * s; }},
    {"rushed_turn", bit(Skill::Carve) | bit(Skill::ShortTurns) | bit(Skill::Gates) | bit(Skill::Trees), [](Technique& q, double s, const Terrain&) { q.skidEarly = 1.0 * s; q.skidMax = lerp(q.skidMax, 50, s); }},
    {"unfinished_turn", bit(Skill::ShortTurns) | bit(Skill::Trees) | bit(Skill::Moguls), [](Technique& q, double s, const Terrain&) { q.completion = lerp(q.completion, 28, s); q.skid = lerp(q.skid, 0.15, s); q.speed += 1.5 * s; }},
    {"late_look", kTurning, [](Technique& q, double s, const Terrain&) { q.look = lerp(q.look, 0.35, s); }},
    {"too_fast", bit(Skill::Moguls) | bit(Skill::Trees) | bit(Skill::ShortTurns), [](Technique& q, double s, const Terrain&) { q.speed *= 1 + 0.55 * s; }},
    {"over_the_tops", bit(Skill::Moguls), [](Technique& q, double s, const Terrain&) { q.line = lerp(q.line, 1.25, s); }},
    {"one_ski", bit(Skill::Powder), [](Technique& q, double s, const Terrain&) { q.outside = lerp(q.outside, 0.96, s); }},
    {"too_slow", bit(Skill::Powder), [](Technique& q, double s, const Terrain&) { q.speed *= 1 - 0.45 * s; q.completion = lerp(q.completion, 70, s); }},
    {"wedge", bit(Skill::Switch), [](Technique& q, double s, const Terrain&) { q.toeIn = -9 * s; q.width = lerp(q.width, 0.5, s); }},
    {"weak_pop", kAir, [](Technique& q, double s, const Terrain&) { q.pop = lerp(q.pop, 0.12, s); }},
    {"early_pop", kAir, [](Technique& q, double s, const Terrain&) { q.popEarly = 0.16 * s; }},
    {"stiff_landing", kAir, [](Technique& q, double s, const Terrain&) { q.absorb = lerp(q.absorb, 0.0, s); }},
    {"too_slow_in", kAir, [](Technique& q, double s, const Terrain&) { q.speed = std::max(1.5, q.speed - 3.0 * s); }},
    {"too_fast_in", kAir, [](Technique& q, double s, const Terrain&) { q.speed += 3.0 * s; }},
    {"wide_landing", kAir, [](Technique& q, double s, const Terrain&) { q.width = lerp(q.width, 0.62, s); q.toeIn = -11 * s; }},
    {"early_shoulders", bit(Skill::Spin), [](Technique& q, double s, const Terrain&) { q.spinDrive *= 1 - 0.38 * s; q.pop = lerp(q.pop, q.pop * 0.6, s); }},
    {"arms_out", bit(Skill::Spin), [](Technique& q, double s, const Terrain&) { q.tuck = lerp(q.tuck, 0.0, s); }},
    {"box_edge", bit(Skill::Box), [](Technique& q, double s, const Terrain&) { q.boxEdge = 8 * s; }},
    {"box_lean_back", bit(Skill::Box), [](Technique& q, double s, const Terrain&) { q.boxLean = -13 * s; q.hands = lerp(q.hands, 0.3, s); }},
    {"box_half_turn", bit(Skill::Box), [](Technique& q, double s, const Terrain&) { q.boxTurn *= 1 - 0.5 * s; }},
  };
  return list;
}

RunOptions options(const Terrain& t, const Goal& g) {
  RunOptions o;
  o.skill = g.skill;
  o.switchStance = g.switchStance || g.skill == Skill::Switch;
  o.startY = 2;
  o.endY = t.maxY() - 8;
  if (t.spec.jump.on) { o.startY = std::max(2.0, t.jumpStart - 13); o.endY = std::min(t.maxY() - 8, t.jumpEnd + 24); }
  if (t.spec.box.on) o.startY = std::max(2.0, t.spec.box.y - 14), o.endY = std::min(t.maxY() - 8, t.spec.box.y + t.spec.box.length + 22);
  return o;
}

namespace {
struct Range { double lo, hi; };
// How far down the hill one turn may reach before it stops being that kind of turn, m.
Range turnRange(Skill s) {
  switch (s) {
    case Skill::ShortTurns: return {5.5, 10.5};
    case Skill::Powder: return {9, 19};
    case Skill::Trees: return {4, 12};
    case Skill::Switch: return {6, 20};
    default: return {4, 50};
  }
}
}  // namespace

Technique guess(const Terrain& t, const Body& b, const SkiGear&, const Goal& g) {
  const TerrainSpec& s = t.spec;
  Technique q;
  double steep = sat((s.pitch - 12) / 26), ice = smoothstep(0.6, 1.0, s.snow.hardness), pow = sat(s.snow.powder / 0.5);
  double p = g.pace;
  switch (g.skill) {
    case Skill::Carve:
      q.speed = lerp(8.5, 14.5, p) * (1 - 0.35 * ice) * (1 - 0.2 * pow);
      q.completion = lerp(48, 66, steep);
      q.skid = lerp(0.15, 0.8, steep);
      q.stance = 0.88;
      break;
    case Skill::ShortTurns:
      q.speed = lerp(4.8, 8.5, p) * (1 - 0.15 * steep);
      q.completion = lerp(52, 66, steep);
      q.skid = 1; q.skidMax = lerp(45, 62, std::max(steep, ice));
      q.stance = 0.84; q.unweight = 0.14;
      break;
    case Skill::Moguls:
      q.speed = std::max(3.2, lerp(3.8, 7.0, p) + 0.35 * (t.bumpSpacing - 3.6) - 1.4 * std::max(0.0, t.bumpHeight - 0.5));
      q.completion = 48; q.skid = 1; q.skidMax = 55;
      q.stance = clampd(0.86 - 0.17 * t.bumpHeight, 0.70, 0.88); q.foreaft = 0.05;  // over the toes, ready for the drop behind each bump
      q.absorb = 1; q.absorbLag = -0.01; q.unweight = 0.02;
      break;
    case Skill::Trees: {
      double gap = std::max(2.5, s.treeSpacing);
      q.speed = std::min(lerp(3.4, 6.5, p) * std::sqrt(gap / 6), 9.0);
      q.turn = clampd(gap * 1.05, 4.0, 11.0);
      q.completion = 50; q.skid = 1; q.skidMax = 55; q.stance = 0.82;
      break;
    }
    case Skill::Powder:
      q.speed = lerp(6.2, 10.2, p);
      q.completion = 44; q.skid = 0.5; q.outside = 0.58; q.width = 0.24; q.stance = 0.84; q.unweight = 0.22; q.foreaft = 0.0;
      break;
    case Skill::Switch:
      q.speed = lerp(3.8, 6.5, p); q.completion = 38; q.skid = 0.8; q.stance = 0.86; q.width = 0.36; q.angulation = 9; q.look = 2.0;
      break;
    case Skill::Gates:
      q.speed = lerp(7, 11, p); q.skid = 0.6; q.stance = 0.86; q.angulation = 20;
      break;
    case Skill::Jump: case Skill::Spin:
      q.speed = 7; q.pop = 0.9; q.spin = g.skill == Skill::Spin ? g.spin : 0; q.stance = 0.88; q.width = 0.32; q.absorb = 1;
      break;
    case Skill::Box:
      q.speed = 4.5; q.boxTurn = g.boxTurn; q.stance = 0.86; q.width = s.box.width < 0.4 ? 0.38 : 0.42;
      break;
  }
  if (g.skill == Skill::Carve || g.skill == Skill::ShortTurns || g.skill == Skill::Powder || g.skill == Skill::Switch) {
    // Turn size follows from the lean a skier can hold at this speed on this snow.
    double hold = std::min(t.snow.hold, 1.6), want = g.skill == Skill::Carve ? 0.78 : g.skill == Skill::Switch ? 0.35 : 0.72;
    double side = std::min(want * 1.0, 0.72 * hold) * kG - 0.5 * kG * std::sin(rad(s.pitch));
    double R = q.speed * q.speed / std::max(1.4, side);
    // For sine-shaped turns the tightest radius is length / (pi * angle).
    double cm = rad(q.completion), len = R * kPi * cm * 0.82;
    q.turn = clampd(len * (1 - 0.18 * cm * cm), g.skill == Skill::Carve ? 12.0 : 5.0, 48.0);
    // Short and powder turns keep a beat instead: a turn every one to two seconds.
    Range r = turnRange(g.skill);
    q.turn = clampd(g.skill == Skill::ShortTurns ? q.speed * lerp(1.25, 1.65, std::max(steep * 0.6, ice)) : g.skill == Skill::Powder ? q.speed * 1.6 : q.turn, r.lo, r.hi);
  }
  double eye = q.speed * 1.2;
  q.look = clampd(1.2 + 2.0 * q.turn / std::max(4.0, eye * 2), 1.4, 2.6);
  (void)b;
  return q;
}

double score(const Run& r, const Technique& q, const Goal& g, const Terrain& t, const Body& b) {
  const Metrics& m = r.m;
  double c = 0;
  bool air = t.spec.jump.on, box = t.spec.box.on;
  if (!m.finished) c += 400 + 6 * std::max(0.0, 100 - m.distance);
  if (m.crashed) c += 200;
  auto over = [](double v, double lim) { return std::max(0.0, v - lim); };
  if (air) {
    // Land a little past the knuckle on the steep part, softly, square to the hill.
    double ideal = 1.6 + 1.2 * g.pace;
    c += 1.5 * std::pow(m.landOver - ideal, 2) + 14 * over(m.landDrop, 0.55) + 3 * over(m.landLoad, 3.5);
    if (m.air < 0.2) c += 60;
    if (g.skill == Skill::Spin) c += 0.02 * std::pow(std::fabs(m.spinDone) - std::fabs(g.spin), 2) + 25 * over(m.spinNeed, 0.92) - 0.0;
    c += 0.05 * m.lipSpeed * m.lipSpeed;
    return c;
  }
  if (box) {
    c += 2.2 * std::pow(m.boxSpeed - lerp(4.5, 6.5, g.pace), 2) + 40 * m.boxOff;
    if (m.boxTime < 0.2) c += 80;
    return c;
  }
  c += 40 * std::pow(over(m.offLine, t.spec.treeSpacing > 0 ? 0.20 : 0.35), 2);
  c += 60 * m.washout + 80 * m.jolt + 25 * (1 - m.contact) + 30 * m.backseat;
  c += 4 * std::pow(over(m.loadPeak, 2.6), 2) + 30 * over(m.gripPeak, 0.92) * (m.gripPeak < 3 ? 1 : 0);
  c += 90 * std::pow(over(-m.copBack, 0.10), 2) + 60 * std::pow(over(m.copFront, 0.16), 2);
  c += 200 * std::pow(over(b.minLeg() + 0.05, m.legMin), 2);
  c += 3.0 * std::pow(over(m.speedMax / std::max(1.0, q.speed), 1.18), 2) * 10;
  c += 1.2 * std::pow((m.speedMean - q.speed), 2);
  c += 0.004 * std::pow(over(m.leanPeak, 50), 2);
  if (g.skill == Skill::Carve) c += 0.35 * m.slipMean;
  if (g.skill == Skill::Gates) c += 1.4 * m.time;
  return c;
}

Search::Search(const Terrain& t, const Body& b, const SkiGear& g, const Goal& gl) : T(t), body(b), gear(g), goal(gl) {
  opt = options(t, gl);
  // A stretch long enough to settle into a rhythm is enough to judge by.
  if (!t.spec.jump.on && !t.spec.box.on) opt.endY = std::min(opt.endY, 62.0);
  opt.maxTime = 26;
  first = best = guess(t, b, g, gl);
  using Q = Technique;
  if (t.spec.jump.on) {
    knobs = {{&Q::speed, 1.5, 16, 1.2}, {&Q::pop, 0.4, 1.0, 0.1}};
    total = 26;
  } else if (t.spec.box.on) {
    knobs = {{&Q::speed, 1.5, 9, 0.8}};
    total = 14;
  } else {
    bool gates = gl.skill == Skill::Gates;
    knobs = {{&Q::speed, 2.6, 22, 0.8}, {&Q::completion, 26, 82, 6}, {&Q::foreaftLag, -0.10, 0.14, 0.035}, {&Q::skidMax, 25, 72, 8},
             {&Q::stance, 0.68, 0.94, 0.03}, {&Q::angulation, 4, 24, 4}, {&Q::skid, 0.05, 1.0, 0.15}};
    if (!gates && gl.skill != Skill::Moguls) knobs.push_back({&Q::turn, turnRange(gl.skill).lo, turnRange(gl.skill).hi, 1.6});
    if (gl.skill == Skill::Moguls) { knobs.push_back({&Q::absorbLag, -0.08, 0.05, 0.02}); knobs.push_back({&Q::line, -0.2, 0.7, 0.15}); knobs.push_back({&Q::foreaft, 0.0, 0.09, 0.02}); }
    total = 84;
    if (gl.skill == Skill::Moguls) {
      // Which bumps a line meets, and when, changes in jumps. Try a few different lines first and improve the best of them.
      for (double pace : {0.86, 1.0}) for (double round : {0.0, 8.0}) for (double line : {0.12, 0.26, 0.40}) {
        Technique q = best;
        q.speed *= pace; q.completion += round; q.line = line;
        starts.push_back(q);
      }
      total += int(starts.size());
    }
  }
}

double Search::run(const Technique& q) {
  tried++;
  return score(simulate(T, body, gear, q, opt), q, goal, T, body);
}

double Search::pull(const Technique& w) const {
  using Q = Technique;
  if (T.spec.jump.on || T.spec.box.on) return 0.0;
  auto far = [&](double Q::*f, double unit) { return std::pow((w.*f - first.*f) / unit, 2); };
  double form = 1.2 * far(&Q::stance, 0.05) + 0.5 * far(&Q::completion, 8) + 0.25 * far(&Q::skidMax, 12) + 0.25 * far(&Q::angulation, 6) + 0.3 * far(&Q::line, 0.25);
  return goal.skill == Skill::Gates ? form : form + 0.3 * far(&Q::turn, 2.5) + 1.6 * far(&Q::speed, 1);
}

bool Search::step(int tries) {
  if (cost > 1e17) cost = run(best);
  while (tries-- > 0) {
    if (tried >= total || round > 4) return true;
    if (!starts.empty()) {
      Technique q = starts.back();
      starts.pop_back();
      double c = run(q);
      if (c + pull(q) < cost + pull(best)) { best = q; cost = c; }
      continue;
    }
    Knob& k = knobs[at];
    Technique q = best;
    double v = clampd(q.*(k.field) + dir * k.step, k.lo, k.hi);
    bool better = false;
    if (v != q.*(k.field)) {
      q.*(k.field) = v;
      double c = run(q);
      if (c + pull(q) < cost + pull(best) - 0.02) { best = q; cost = c; better = true; }
    }
    if (better) { misses = 0; continue; }
    if (dir == 1) { dir = -1; continue; }
    dir = 1;
    k.step *= 0.55;
    if (++at >= knobs.size()) { at = 0; round++; }
  }
  return tried >= total || round > 4;
}

}  // namespace ski
