// Plain C interface used by the web app (through WebAssembly), and by anything else
// that can load a library. Settings are passed as arrays of doubles whose order is
// given by sk_schema().
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include "skicore/coach.h"
#include "skicore/muscles.h"
#include "skicore/pose.h"

#if defined(__wasm__)
#define API(name) extern "C" __attribute__((export_name(#name)))
#else
#define API(name) extern "C" __attribute__((visibility("default")))
#endif

using namespace ski;

namespace {

template <class T> struct Field { const char* name; double T::*at; };
const Field<Technique> kTech[] = {
  {"speed", &Technique::speed}, {"turn", &Technique::turn}, {"completion", &Technique::completion}, {"line", &Technique::line},
  {"stance", &Technique::stance}, {"absorb", &Technique::absorb}, {"absorbLag", &Technique::absorbLag}, {"unweight", &Technique::unweight},
  {"angulation", &Technique::angulation}, {"outside", &Technique::outside}, {"foreaft", &Technique::foreaft}, {"foreaftLag", &Technique::foreaftLag},
  {"counter", &Technique::counter}, {"skid", &Technique::skid}, {"skidMax", &Technique::skidMax}, {"skidEarly", &Technique::skidEarly},
  {"width", &Technique::width}, {"toeIn", &Technique::toeIn}, {"look", &Technique::look}, {"hands", &Technique::hands},
  {"pop", &Technique::pop}, {"popEarly", &Technique::popEarly}, {"spin", &Technique::spin}, {"spinDrive", &Technique::spinDrive},
  {"tuck", &Technique::tuck}, {"boxTurn", &Technique::boxTurn}, {"boxEdge", &Technique::boxEdge}, {"boxLean", &Technique::boxLean}};
const Field<Body> kBody[] = {{"height", &Body::height}, {"mass", &Body::mass}, {"gear", &Body::gear}, {"strength", &Body::strength}};
const Field<SkiGear> kGear[] = {{"length", &SkiGear::length}, {"radius", &SkiGear::radius}, {"tip", &SkiGear::tip}, {"waist", &SkiGear::waist}, {"tail", &SkiGear::tail}, {"mass", &SkiGear::mass}, {"binding", &SkiGear::binding}};
const Field<Metrics> kMetrics[] = {
  {"time", &Metrics::time}, {"distance", &Metrics::distance}, {"speedMean", &Metrics::speedMean}, {"speedMax", &Metrics::speedMax}, {"speedEnd", &Metrics::speedEnd},
  {"speedStart", &Metrics::speedStart}, {"contact", &Metrics::contact}, {"loadPeak", &Metrics::loadPeak}, {"loadMean", &Metrics::loadMean}, {"brakeMean", &Metrics::brakeMean},
  {"legMin", &Metrics::legMin}, {"legMax", &Metrics::legMax}, {"legTravel", &Metrics::legTravel}, {"edgePeak", &Metrics::edgePeak}, {"slipMean", &Metrics::slipMean},
  {"leanPeak", &Metrics::leanPeak}, {"gripPeak", &Metrics::gripPeak}, {"washout", &Metrics::washout}, {"copBack", &Metrics::copBack}, {"copFront", &Metrics::copFront},
  {"backseat", &Metrics::backseat}, {"jolt", &Metrics::jolt}, {"offLine", &Metrics::offLine}, {"turnTime", &Metrics::turnTime}, {"turnRadius", &Metrics::turnRadius},
  {"lipSpeed", &Metrics::lipSpeed}, {"popSpeed", &Metrics::popSpeed}, {"air", &Metrics::air}, {"airHeight", &Metrics::airHeight}, {"distanceAir", &Metrics::distanceAir},
  {"landDrop", &Metrics::landDrop}, {"landLoad", &Metrics::landLoad}, {"landLegs", &Metrics::landLegs}, {"landOver", &Metrics::landOver}, {"spinDone", &Metrics::spinDone},
  {"spinRate", &Metrics::spinRate}, {"spinNeed", &Metrics::spinNeed}, {"inertia", &Metrics::inertia}, {"boxSpeed", &Metrics::boxSpeed}, {"boxTime", &Metrics::boxTime}, {"boxOff", &Metrics::boxOff}};

// The hill's settings live in nested structs, so they are listed by hand.
#define SPEC(X) \
  X(width, s.width) X(length, s.length) X(cell, s.cell) X(pitch, s.pitch) X(pitch2, s.pitch2) X(sideTilt, s.sideTilt) \
  X(mogulHeight, s.mogulHeight) X(mogulSpacing, s.mogulSpacing) X(mogulIrregular, s.mogulIrregular) \
  X(rollerHeight, s.rollerHeight) X(rollerLength, s.rollerLength) X(roughness, s.roughness) X(treeSpacing, s.treeSpacing) X(treeCorridor, s.treeCorridor) \
  X(jumpY, s.jump.y) X(jumpTakeoff, s.jump.takeoff) X(jumpLip, s.jump.lip) X(jumpTable, s.jump.table) X(jumpLanding, s.jump.landing) X(jumpWidth, s.jump.width) \
  X(boxY, s.box.y) X(boxLength, s.box.length) X(boxWidth, s.box.width) X(boxHeight, s.box.height) X(boxHop, s.box.hop) X(boxPitch, s.box.pitch) \
  X(gateSpacing, s.gates.spacing) X(gateOffset, s.gates.offset) \
  X(hardness, s.snow.hardness) X(powder, s.snow.powder) X(crud, s.snow.crud) X(wet, s.snow.wet)
#define FLAGS(X) X(jump, s.jump.on) X(box, s.box.on) X(gates, s.gates.on)

const char* const kFrame[] = {
  "t", "comX", "comY", "comZ", "velX", "velY", "velZ", "footX", "footY", "footZ", "heading", "speed", "leg", "lean", "tilt", "edge", "slip", "yaw", "yawBody",
  "load", "side", "outside", "cop", "grip", "bump", "phase", "brake", "offLine", "airTime", "pathS", "turn", "turnSide", "contact", "box", "crashed",
  "kneeL", "kneeR", "hip", "shinL", "shinR", "trunk", "angulation", "counter", "plantL", "plantR", "gazeX", "gazeY", "gazeZ", "comError", "snowNX", "snowNY", "snowNZ"};
constexpr int kFixed = int(sizeof(kFrame) / sizeof(kFrame[0]));
constexpr int kStride = kFixed + BoneCount * 7;
// Effort of every muscle (left, then right), then whether each is shortening or being stretched, joint forces and bracing.
constexpr int kEffort = 4 * MuscleCount + kJoints + 1;

struct Slot { Technique tech; Run run; std::vector<float> data; std::vector<double> metrics; std::vector<float> line, effort; };

struct State {
  Terrain terrain;
  Body body;
  SkiGear gear;
  Slot slot[4];
  std::unique_ptr<Search> search;
  std::unique_ptr<Sim> live;
  std::unique_ptr<Poser> livePoser;
  std::unique_ptr<Muscles> liveMuscles;
  Technique liveTech;
  double liveTrunk = -1;
  std::vector<double> scratch;
  std::vector<float> out, trees, gates, effort;
  std::string text;
} G;

void write(const Frame& f, const Pose& p, float* o) {
  int i = 0;
  auto put = [&](double v) { o[i++] = float(v); };
  auto vec = [&](const Vec3& v) { put(v.x); put(v.y); put(v.z); };
  put(f.t); vec(f.com); vec(f.vel); vec(f.foot);
  for (double v : {f.heading, f.speed, f.leg, f.lean, f.tilt, f.edge, f.slip, f.yaw, f.yawBody, f.load, f.side, f.outside, f.cop, f.grip, f.bump, f.phase, f.brake, f.offLine, f.airTime, f.pathS}) put(v);
  put(f.turn); put(f.turnSide); put(f.contact); put(f.box); put(f.crashed);
  for (double v : {p.kneeL, p.kneeR, p.hip, p.shinL, p.shinR, p.trunk, p.angulation, p.counter, p.plantL, p.plantR}) put(v);
  vec(p.gaze); put(p.comError); vec(f.snowN);
  for (const BonePose& b : p.bone) {
    vec(b.p);
    Quat q = b.b.quat();
    put(q.x); put(q.y); put(q.z); put(q.w);
  }
}

void write(const Effort& e, float* o) {
  for (double v : e.level) *o++ = float(v);
  for (double v : e.rate) *o++ = float(v);
  for (double v : e.joint) *o++ = float(v);
  *o = float(e.brace);
}

template <class T, size_t N> void load(T& t, const Field<T> (&f)[N], const double* v) { for (size_t i = 0; i < N; i++) t.*(f[i].at) = v[i]; }
template <class T, size_t N> const double* save(const T& t, const Field<T> (&f)[N], std::vector<double>& o) {
  o.resize(N);
  for (size_t i = 0; i < N; i++) o[i] = t.*(f[i].at);
  return o.data();
}
template <class T, size_t N> void names(std::string& s, const char* key, const Field<T> (&f)[N]) {
  s += std::string("\"") + key + "\":[";
  for (size_t i = 0; i < N; i++) s += (i ? ",\"" : "\"") + std::string(f[i].name) + "\"";
  s += "],";
}

Goal goalOf(int skill, double pace, double spin, double boxTurn, int sw) {
  Goal g;
  g.skill = Skill(skill); g.pace = pace; g.spin = spin; g.boxTurn = boxTurn; g.switchStance = sw != 0;
  return g;
}

}  // namespace

API(sk_alloc) void* sk_alloc(int bytes) { return std::malloc(size_t(bytes)); }
API(sk_free) void sk_free(void* p) { std::free(p); }

// Names and order of every setting and output, as JSON.
API(sk_schema) const char* sk_schema() {
  std::string& s = G.text;
  s = "{";
  names(s, "tech", kTech); names(s, "body", kBody); names(s, "gear", kGear); names(s, "metrics", kMetrics);
  s += "\"spec\":[";
#define X(n, f) s += "\"" #n "\",";
  SPEC(X) FLAGS(X)
#undef X
  s += "\"seed\"],\"frame\":[";
  for (int i = 0; i < kFixed; i++) s += (i ? ",\"" : "\"") + std::string(kFrame[i]) + "\"";
  s += "],\"stride\":" + std::to_string(kStride) + ",\"bones\":" + std::to_string(int(BoneCount)) + ",\"faults\":[";
  bool first = true;
  for (auto& f : faults()) { s += std::string(first ? "" : ",") + "{\"id\":\"" + f.id + "\",\"skills\":" + std::to_string(f.skills) + "}"; first = false; }
  s += "],\"muscles\":[";
  for (int i = 0; i < MuscleCount; i++) s += (i ? ",\"" : "\"") + std::string(muscleId(i)) + "\"";
  s += "],\"joints\":[";
  for (int i = 0; i < kJoints; i++) s += (i ? ",\"" : "\"") + std::string(jointId(i)) + "\"";
  s += "],\"effort\":" + std::to_string(kEffort) + ",\"skeleton\":{";
  Skeleton k(1.78);
  auto kv = [&](const char* n, double v, bool last = false) { char b[64]; std::snprintf(b, 64, "\"%s\":%.5f%s", n, v, last ? "" : ","); s += b; };
  kv("thigh", k.thigh); kv("shin", k.shin); kv("ankle", k.ankle); kv("hipHalf", k.hipHalf); kv("pelvisUp", k.pelvisUp); kv("spine", k.spine); kv("chest", k.chest);
  kv("shoulderHalf", k.shoulderHalf); kv("shoulderUp", k.shoulderUp); kv("upperArm", k.upperArm); kv("forearm", k.forearm); kv("neck", k.neck); kv("pole", k.pole, true);
  s += "}}";
  return s.c_str();
}

API(sk_spec) void sk_spec(const double* v) {
  TerrainSpec s;
#define X(n, f) f = *v++;
  SPEC(X)
#undef X
#define X(n, f) f = *v++ != 0;
  FLAGS(X)
#undef X
  s.seed = uint32_t(*v++);
  G.search.reset(); G.live.reset(); G.livePoser.reset(); G.liveMuscles.reset();
  G.terrain.build(s);
}
API(sk_import) void sk_import(const float* h, int w, int l) { if (w > 1 && l > 1) G.terrain.importHeights(h, w, l); else G.terrain.clearImport(); }
API(sk_rebuild) void sk_rebuild() { TerrainSpec s = G.terrain.spec; G.terrain.build(s); }
API(sk_nx) int sk_nx() { return G.terrain.nx; }
API(sk_ny) int sk_ny() { return G.terrain.ny; }
API(sk_heights) const float* sk_heights() { return G.terrain.h.data(); }
API(sk_mean) const float* sk_mean() { return G.terrain.mean.data(); }
API(sk_sculpt) float* sk_sculpt() { return G.terrain.sculpt.data(); }
API(sk_height) double sk_height(double x, double y) { return G.terrain.height(x, y); }
API(sk_info) const double* sk_info() {
  const Terrain& t = G.terrain;
  G.scratch = {t.x0, t.spec.cell, t.maxY(), t.jumpStart, t.jumpKnuckle, t.jumpEnd, t.lipZ, t.boxZ0, t.snow.hold, t.snow.glide, t.snow.skid, t.snow.sink, t.bumpHeight, t.bumpSpacing};
  return G.scratch.data();
}
API(sk_trees) const float* sk_trees() {
  G.trees.clear();
  for (auto& t : G.terrain.trees) { G.trees.push_back(float(t.x)); G.trees.push_back(float(t.y)); G.trees.push_back(float(t.r)); G.trees.push_back(float(t.h)); }
  return G.trees.data();
}
API(sk_tree_count) int sk_tree_count() { return int(G.terrain.trees.size()); }
// Replace the generated trees with a given set: x, y, trunk radius, height for each.
API(sk_set_trees) void sk_set_trees(const float* v, int n) {
  G.terrain.trees.clear();
  for (int i = 0; i < n; i++) G.terrain.trees.push_back({v[4 * i], v[4 * i + 1], v[4 * i + 2], v[4 * i + 3]});
}
API(sk_gates) const float* sk_gates() {
  G.gates.clear();
  for (auto& g : G.terrain.gates) { G.gates.push_back(float(g.x)); G.gates.push_back(float(g.y)); G.gates.push_back(float(g.side)); }
  return G.gates.data();
}
API(sk_gate_count) int sk_gate_count() { return int(G.terrain.gates.size()); }

API(sk_body) void sk_body(const double* v) { load(G.body, kBody, v); }
API(sk_gear) void sk_gear(const double* v) { load(G.gear, kGear, v); }
API(sk_set_tech) void sk_set_tech(int slot, const double* v) { load(G.slot[slot & 3].tech, kTech, v); }
API(sk_get_tech) const double* sk_get_tech(int slot) { return save(G.slot[slot & 3].tech, kTech, G.scratch); }

API(sk_guess) void sk_guess(int slot, int skill, double pace, double spin, double boxTurn, int sw) {
  G.slot[slot & 3].tech = guess(G.terrain, G.body, G.gear, goalOf(skill, pace, spin, boxTurn, sw));
}
API(sk_fault) int sk_fault(int slot, int index, double severity) {
  if (index < 0 || index >= int(faults().size())) return 0;
  faults()[size_t(index)].apply(G.slot[slot & 3].tech, severity, G.terrain);
  return 1;
}

API(sk_search_begin) void sk_search_begin(int skill, double pace, double spin, double boxTurn, int sw) {
  G.search = std::make_unique<Search>(G.terrain, G.body, G.gear, goalOf(skill, pace, spin, boxTurn, sw));
}
// Returns progress from 0 to 1, and 2 when finished. The best so far is copied to the slot.
API(sk_search_step) double sk_search_step(int slot, int tries) {
  if (!G.search) return 2;
  bool done = G.search->step(tries);
  G.slot[slot & 3].tech = G.search->best;
  return done ? 2 : G.search->progress();
}
API(sk_search_cost) double sk_search_cost() { return G.search ? G.search->cost : 0; }

// Skis the whole hill and poses every frame. Returns the number of frames.
API(sk_run) int sk_run(int slot, int skill, double pace, double spin, double boxTurn, int sw) {
  Slot& s = G.slot[slot & 3];
  RunOptions o = options(G.terrain, goalOf(skill, pace, spin, boxTurn, sw));
  s.run = simulate(G.terrain, G.body, G.gear, s.tech, o);
  Poser p(G.terrain, G.body, G.gear, s.tech);
  p.plan(s.run);
  s.data.resize(s.run.frames.size() * size_t(kStride));
  std::vector<Pose> all = p.poses(s.run);
  for (size_t i = 0; i < all.size(); i++) write(s.run.frames[i], all[i], s.data.data() + i * size_t(kStride));
  std::vector<Effort> work = Muscles(G.terrain, G.body, G.gear).run(s.run, all);
  s.effort.resize(work.size() * size_t(kEffort));
  for (size_t i = 0; i < work.size(); i++) write(work[i], s.effort.data() + i * size_t(kEffort));
  save(s.run.m, kMetrics, s.metrics);
  s.metrics.push_back(s.run.m.turns);
  s.metrics.push_back(s.run.m.finished);
  s.metrics.push_back(s.run.m.crashed);
  s.line.clear();
  for (size_t i = 0; i < s.run.line.p.size(); i += 2) { s.line.push_back(float(s.run.line.p[i].x)); s.line.push_back(float(s.run.line.p[i].y)); }
  return int(s.run.frames.size());
}
API(sk_frames) const float* sk_frames(int slot) { return G.slot[slot & 3].data.data(); }
API(sk_effort) const float* sk_effort(int slot) { return G.slot[slot & 3].effort.data(); }
API(sk_metrics) const double* sk_metrics(int slot) { return G.slot[slot & 3].metrics.data(); }
API(sk_crash) const char* sk_crash(int slot) { return G.slot[slot & 3].run.m.crash; }
API(sk_line) const float* sk_line(int slot) { return G.slot[slot & 3].line.data(); }
API(sk_line_count) int sk_line_count(int slot) { return int(G.slot[slot & 3].line.size() / 2); }

// Riding live from the keyboard, with slot 0's technique as the base.
API(sk_live_start) void sk_live_start(double x, double y, double speed, double heading, int sw) {
  G.liveTech = G.slot[0].tech;
  G.liveTrunk = -1;
  G.liveTech.speed = std::max(4.0, G.liveTech.speed);
  RunOptions o;
  o.switchStance = sw != 0;
  G.live = std::make_unique<Sim>(G.terrain, G.body, G.gear, G.liveTech, o);
  G.live->setLine(nullptr, nullptr);
  G.live->reset(x, y, speed, heading);
  G.livePoser = std::make_unique<Poser>(G.terrain, G.body, G.gear, G.liveTech);
  G.liveMuscles = std::make_unique<Muscles>(G.terrain, G.body, G.gear);
}
API(sk_live_step) const float* sk_live_step(double dt, double steer, double brake, double crouch, int pop, double spin) {
  G.out.assign(size_t(kStride), 0.f);
  if (!G.live) return G.out.data();
  Input in;
  in.steer = steer; in.brake = brake; in.crouch = crouch; in.pop = pop != 0; in.spin = spin;
  Frame f = G.live->step(clampd(dt, 0.001, 0.05), &in);
  G.livePoser->track(f);
  double lean = G.livePoser->pose(f, nullptr).trunk;
  G.liveTrunk = G.liveTrunk < 0 ? lean : G.liveTrunk + (lean - G.liveTrunk) * (1 - std::exp(-dt / 0.12));
  Pose p = G.livePoser->pose(f, nullptr, G.liveTrunk);
  write(f, p, G.out.data());
  G.effort.resize(size_t(kEffort));
  write(G.liveMuscles->step(f, p, dt), G.effort.data());
  return G.out.data();
}
API(sk_live_effort) const float* sk_live_effort() { return G.effort.data(); }
API(sk_live_crash) const char* sk_live_crash() { G.text = G.live ? G.live->live.crash : ""; return G.text.c_str(); }
