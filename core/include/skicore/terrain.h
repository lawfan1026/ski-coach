// The hill: a height grid built from a spec (steepness, moguls, rollers, jump,
// box, trees, gates), optionally over imported heights, plus a hand-sculpted layer.
#pragma once
#include <string>
#include <vector>
#include "math.h"

namespace ski {

// Continuous snow description, so sliders can move between conditions.
struct SnowSpec {
  double hardness = 0.55;  // 0 soft, 0.55 groomed packed snow, 1 blue ice
  double powder = 0.0;     // depth of loose snow in metres
  double crud = 0.0;       // 0 even, 1 heavily chopped up
  double wet = 0.0;        // 0 cold and dry, 1 slush
};

struct SnowModel {
  double glide;   // friction of a flat, straight ski
  double hold;    // most sideways force the edges hold, as a multiple of the load
  double skid;    // braking of a ski turned fully across its travel, multiple of load
  double plow;    // drag from pushing through loose snow, per (m/s)^2, per kg
  double sink;    // how deep the skis ride below the surface, m
  double jolt;    // strength of uneven drag from chopped snow, multiple of g
  static SnowModel from(const SnowSpec& s);
};

struct JumpSpec {
  bool on = false;
  double y = 40;           // where the lip is
  double takeoff = 14;     // lip angle above horizontal, degrees
  double lip = 1.0;        // lip height above the slope, m
  double table = 6;        // lip to knuckle, m
  double landing = 26;     // landing pitch, degrees
  double width = 7;
};

struct BoxSpec {
  bool on = false;
  double y = 30;
  double length = 6;
  double width = 0.6;      // a thin box is about 0.3
  double height = 0.35;    // top above the snow
  double hop = 0.10;       // step up from the ramp onto the box
  double pitch = 8;        // slope of the top, degrees
};

struct GateSpec {
  bool on = false;
  double spacing = 9;      // down the hill, m
  double offset = 2.2;     // side to side, m
};

struct TerrainSpec {
  double width = 40, length = 140, cell = 0.2;
  double pitch = 20;        // degrees
  double pitch2 = 20;       // pitch at the bottom
  double sideTilt = 0;      // double fall line, degrees, positive falls to the skier's right
  double mogulHeight = 0;   // trough to top, m
  double mogulSpacing = 3.6;  // from one bump to the next down the line, m
  double mogulIrregular = 0.3;
  double rollerHeight = 0, rollerLength = 14;
  double roughness = 0;     // random chop, m
  double treeSpacing = 0;   // average distance between trees, m; 0 is none
  double treeCorridor = 0;  // half width of a cleared run through the trees, m
  JumpSpec jump;
  BoxSpec box;
  GateSpec gates;
  SnowSpec snow;
  uint32_t seed = 7;
};

struct Tree { double x, y, r, h; };
struct Gate { double x, y; int side; };

enum class Surface : uint8_t { Snow = 0, Box = 1 };

struct Hit {
  double z;
  Vec3 n;
  Surface kind;
};

class Terrain {
 public:
  TerrainSpec spec;
  SnowModel snow;
  int nx = 0, ny = 0;
  double x0 = 0;            // x of column 0; row 0 is y = 0
  std::vector<float> h;     // final heights
  std::vector<float> mean;  // the same hill with everything a skier absorbs smoothed out
  std::vector<float> relief;  // bumps a ski actually feels, above the smoothed hill
  std::vector<float> sculpt;  // edits by hand, added on top
  std::vector<float> base;  // imported heights; empty when unused
  std::vector<Tree> trees;
  std::vector<Gate> gates;
  double jumpStart = 0, jumpKnuckle = 0, jumpEnd = 0, lipZ = 0;
  double boxZ0 = 0;         // height of the start of the box top

  void measureBumps();
  void build(const TerrainSpec& s);
  // Replace the plain slope with imported heights on their own grid (row 0 at the top).
  void importHeights(const float* src, int w, int l);
  void clearImport() { base.clear(); }

  double height(double x, double y) const { return sample(h, x, y); }
  double meanHeight(double x, double y) const { return sample(mean, x, y); }
  Vec3 normal(double x, double y) const { return normalOf(h, x, y); }
  Vec3 meanNormal(double x, double y) const { return normalOf(mean, x, y); }
  /// Height and spacing of the bumps, from the settings or measured on ground shaped by hand or from a photo.
  double bumpHeight = 0, bumpSpacing = 3.6;
  double reliefAt(double x, double y) const;
  Hit surface(double x, double y) const;
  bool onBox(double x, double y) const;
  double boxTop(double y) const;
  double minX() const { return x0; }
  double maxX() const { return x0 + (nx - 1) * spec.cell; }
  double maxY() const { return (ny - 1) * spec.cell; }

 private:
  double sample(const std::vector<float>& g, double x, double y) const;
  Vec3 normalOf(const std::vector<float>& g, double x, double y) const;
  double mogul(double x, double y) const;
};

}  // namespace ski
