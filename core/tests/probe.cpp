// Prints key numbers for a set of standard hills, for tuning by eye.
#include <cstdio>
#include <cstring>
#include "skicore/sim.h"
using namespace ski;
static void show(const char* n, const Run& r) {
  const Metrics& m = r.m;
  printf("%-26s t%5.1f v %4.1f/%4.1f end%5.1f | contact %.2f load %.2f pk %.2f | leg %.2f-%.2f jolt %.2f | ed%2.0f ln%2.0f sl%2.0f gr%.2f w%.2f | cop%+.2f%+.2f b%.2f | off %.2f n%d R%.1f %s%s\n",
         n, m.time, m.speedMean, m.speedMax, m.speedEnd, m.contact, m.loadMean, m.loadPeak, m.legMin, m.legMax, m.jolt, m.edgePeak, m.leanPeak, m.slipMean, m.gripPeak, m.washout, m.copBack, m.copFront, m.backseat, m.offLine, m.turns, m.turnRadius, m.finished ? "" : "UNFINISHED ", m.crash);
}
int main() {
  Body b; SkiGear g; Terrain t;
  { TerrainSpec s; s.pitch = s.pitch2 = 15; s.length = 160; t.build(s); Technique q; q.speed = 12; q.turn = 30; q.completion = 55; q.skid = .3; RunOptions o; o.endY = 150; show("carve 15deg", simulate(t, b, g, q, o)); }
  { TerrainSpec s; s.pitch = s.pitch2 = 30; s.length = 120; t.build(s); Technique q; q.speed = 6.5; q.turn = 8; q.completion = 65; q.skid = 1; RunOptions o; o.skill = Skill::ShortTurns; o.endY = 110; show("steep 30 packed", simulate(t, b, g, q, o)); }
  { TerrainSpec s; s.pitch = s.pitch2 = 34; s.length = 120; s.snow.hardness = .95; t.build(s); Technique q; q.speed = 6; q.turn = 7; q.completion = 78; q.skid = 1; q.skidMax = 60; RunOptions o; o.skill = Skill::ShortTurns; o.endY = 110; show("steep 34 ice", simulate(t, b, g, q, o)); }
  for (double H : {0.4, 0.6, 0.8}) for (double A : {1.0, 0.8, 0.5, 0.2}) {
    TerrainSpec s; s.pitch = s.pitch2 = 24; s.length = 110; s.mogulHeight = H; t.build(s); Technique q; q.speed = 5.5; q.completion = 45; q.absorb = A; q.stance = .78; q.skid = 1; RunOptions o; o.skill = Skill::Moguls; o.endY = 100; char n[40]; snprintf(n, 40, "moguls H%.1f absorb %.1f", H, A); show(n, simulate(t, b, g, q, o)); }
  { TerrainSpec s; s.pitch = s.pitch2 = 22; s.length = 110; s.treeSpacing = 4.5; s.snow.powder = .25; s.snow.hardness = .2; t.build(s); Technique q; q.speed = 5; q.turn = 5; q.completion = 50; q.skid = 1; RunOptions o; o.skill = Skill::Trees; o.endY = 100; show("trees powder", simulate(t, b, g, q, o)); }
  { TerrainSpec s; s.pitch = s.pitch2 = 14; s.length = 110; t.build(s); Technique q; q.speed = 5; q.turn = 11; q.completion = 40; RunOptions o; o.skill = Skill::Switch; o.switchStance = true; o.endY = 100; show("switch", simulate(t, b, g, q, o)); }
  { TerrainSpec s; s.pitch = s.pitch2 = 16; s.length = 150; s.gates.on = true; t.build(s); Technique q; q.speed = 9; RunOptions o; o.skill = Skill::Gates; o.endY = 140; show("slalom", simulate(t, b, g, q, o)); }
  for (double v : {6.0, 8.0, 10.0}) for (double pop : {0.2, 0.9}) for (double sp : {0.0, -180.0, -360.0}) {
    TerrainSpec s; s.pitch = s.pitch2 = 12; s.length = 90; s.cell = .15; s.width = 16; s.jump.on = true; s.jump.lip = 1.1; s.jump.table = 5; t.build(s);
    Technique q;  q.pop = pop; q.spin = sp; RunOptions o; o.skill = Skill::Spin; o.startSpeed = v; o.startY = 22; o.endY = 75; Run r = simulate(t, b, g, q, o); const Metrics& m = r.m;
    printf("jump v%4.1f pop %.1f spin %4.0f: lip %.1f popv %.2f air %.2fs h %.2f dist %.1f over %+.1f drop %.2f load %.1f legs %.2f spun %.0f rate %.0f need %.2f I %.2f %s%s\n", v, pop, sp, m.lipSpeed, m.popSpeed, m.air, m.airHeight, m.distanceAir, m.landOver, m.landDrop, m.landLoad, m.landLegs, m.spinDone, m.spinRate, m.spinNeed, m.inertia, m.finished ? "" : "UNF ", m.crash);
  }
  { TerrainSpec s; s.pitch = s.pitch2 = 10; s.length = 70; s.width = 16; s.box.on = true; t.build(s); for (double tr : {0.0, 90.0}) { Technique q;  q.boxTurn = tr; RunOptions o; o.skill = Skill::Box; o.startSpeed = 6; o.startY = 14; o.endY = 60; Run r = simulate(t, b, g, q, o); char n[40]; snprintf(n, 40, "box %.0f", tr); show(n, r); printf("   boxV %.1f boxT %.2f air %.2f\n", r.m.boxSpeed, r.m.boxTime, r.m.air); } }
}
