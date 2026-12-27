#include "skicore/terrain.h"

namespace ski {

SnowModel SnowModel::from(const SnowSpec& s) {
  SnowModel m;
  double hard = sat(s.hardness), pow = sat(s.powder / 0.5), crud = sat(s.crud), wet = sat(s.wet);
  double ice = smoothstep(0.6, 1.0, hard);
  m.glide = lerp(0.050, 0.028, ice) + 0.035 * pow + 0.015 * crud + 0.035 * wet;
  // Edges on packed snow hold several times body weight. Ice cuts that to about the load itself.
  m.hold = lerp(lerp(1.7, 2.6, smoothstep(0.0, 0.5, hard)), 1.0, ice);
  m.hold = lerp(m.hold, 1.9, pow);
  m.hold *= 1 - 0.15 * wet - 0.15 * crud;
  m.skid = lerp(lerp(0.70, 0.52, hard), 0.20, ice) + 0.22 * pow + 0.12 * wet + 0.08 * crud;
  m.plow = 0.0065 * pow + 0.0015 * wet;
  m.sink = 0.55 * s.powder + 0.02 * (1 - hard);
  m.jolt = 0.22 * crud;
  return m;
}

double Terrain::sample(const std::vector<float>& g, double x, double y) const {
  double fx = clampd((x - x0) / spec.cell, 0, nx - 1.0001), fy = clampd(y / spec.cell, 0, ny - 1.0001);
  int ix = int(fx), iy = int(fy);
  double u = fx - ix, v = fy - iy;
  auto w = [](double t, double* o) {
    double t2 = t * t, t3 = t2 * t;
    o[0] = 0.5 * (-t3 + 2 * t2 - t);
    o[1] = 0.5 * (3 * t3 - 5 * t2 + 2);
    o[2] = 0.5 * (-3 * t3 + 4 * t2 + t);
    o[3] = 0.5 * (t3 - t2);
  };
  double wx[4], wy[4];
  w(u, wx);
  w(v, wy);
  double r = 0;
  for (int j = 0; j < 4; j++) {
    int yy = std::clamp(iy + j - 1, 0, ny - 1);
    double q = 0;
    for (int i = 0; i < 4; i++) q += wx[i] * g[size_t(yy) * nx + std::clamp(ix + i - 1, 0, nx - 1)];
    r += wy[j] * q;
  }
  return r;
}

Vec3 Terrain::normalOf(const std::vector<float>& g, double x, double y) const {
  double e = spec.cell * 0.75;
  double dx = (sample(g, x + e, y) - sample(g, x - e, y)) / (2 * e);
  double dy = (sample(g, x, y + e) - sample(g, x, y - e)) / (2 * e);
  return Vec3(-dx, -dy, 1).norm();
}

// Staggered bumps: rows one spacing apart, each row offset sideways by half a bump.
double Terrain::mogul(double x, double y) const {
  double S = spec.mogulSpacing, W = 1.15 * S, L = 2 * S, irr = spec.mogulIrregular;
  uint64_t sd = spec.seed;
  auto shape = [&](double px, double py) {
    double qx = px + irr * 0.30 * W * noise2(px / (1.7 * W), py / (1.7 * S), sd + 11);
    double qy = py + irr * 0.32 * S * noise2(px / (1.7 * W), py / (1.7 * S), sd + 23);
    double rows = 2 * kPi * qy / L;
    // Bumps on a staggered grid, plus a ridge along each row, so the way between them rises and falls too.
    double b = sat((0.36 + 0.5 * std::cos(2 * kPi * qx / W) * std::cos(rows) + 0.25 * std::cos(2 * rows)) / 1.11);
    return 1 - std::pow(1 - b, 1.35);  // broad round tops, narrower troughs
  };
  double b = shape(x, y);
  b = shape(x, y - 0.10 * S * b);  // tops lean downhill, so the back side is steeper
  double amp = 1 + irr * 0.55 * noise2(x / (1.3 * W) + 40, y / (1.3 * S), sd + 37);
  return spec.mogulHeight * amp * b;
}

void Terrain::importHeights(const float* src, int w, int l) {
  base.assign(size_t(nx) * ny, 0.f);
  for (int j = 0; j < ny; j++)
    for (int i = 0; i < nx; i++) {
      double u = double(i) / (nx - 1) * (w - 1), v = double(j) / (ny - 1) * (l - 1);
      int a = std::min(int(u), w - 2), b = std::min(int(v), l - 2);
      double fu = u - a, fv = v - b;
      auto at = [&](int c, int r) { return double(src[size_t(r) * w + c]); };
      base[size_t(j) * nx + i] = float(lerp(lerp(at(a, b), at(a + 1, b), fu), lerp(at(a, b + 1), at(a + 1, b + 1), fu), fv));
    }
}

static void gaussianBlur(const std::vector<float>& in, std::vector<float>& out, int nx, int ny, double sigma) {
  if (sigma < 0.3) { out = in; return; }
  int r = std::max(1, int(std::ceil(sigma * 3)));
  std::vector<double> k(r + 1);
  double sum = 0;
  for (int i = 0; i <= r; i++) { k[i] = std::exp(-0.5 * i * i / (sigma * sigma)); sum += i ? 2 * k[i] : k[i]; }
  for (auto& v : k) v /= sum;
  // Edges extend the slope in a straight line instead of flattening it.
  auto ext = [](auto get, int i, int n) {
    if (i < 0) return 2 * get(0) - get(std::min(-i, n - 1));
    if (i >= n) return 2 * get(n - 1) - get(std::max(0, 2 * (n - 1) - i));
    return get(i);
  };
  std::vector<float> tmp(in.size());
  for (int j = 0; j < ny; j++) {
    auto g = [&](int i) { return double(in[size_t(j) * nx + i]); };
    for (int i = 0; i < nx; i++) {
      double s = k[0] * g(i);
      for (int q = 1; q <= r; q++) s += k[q] * (ext(g, i - q, nx) + ext(g, i + q, nx));
      tmp[size_t(j) * nx + i] = float(s);
    }
  }
  out.resize(in.size());
  for (int i = 0; i < nx; i++) {
    auto g = [&](int j) { return double(tmp[size_t(j) * nx + i]); };
    for (int j = 0; j < ny; j++) {
      double s = k[0] * g(j);
      for (int q = 1; q <= r; q++) s += k[q] * (ext(g, j - q, ny) + ext(g, j + q, ny));
      out[size_t(j) * nx + i] = float(s);
    }
  }
}

void Terrain::build(const TerrainSpec& s) {
  bool sameGrid = nx == int(s.width / s.cell) + 1 && ny == int(s.length / s.cell) + 1;
  spec = s;
  snow = SnowModel::from(s.snow);
  nx = int(s.width / s.cell) + 1;
  ny = int(s.length / s.cell) + 1;
  x0 = -(nx - 1) * s.cell / 2;
  size_t n = size_t(nx) * ny;
  if (!sameGrid) { sculpt.assign(n, 0.f); if (base.size() != n) base.clear(); }
  if (sculpt.size() != n) sculpt.assign(n, 0.f);
  h.assign(n, 0.f);

  // Centre-line profile: pitch changes smoothly from top to bottom.
  std::vector<double> line(ny);
  double z = 0;
  for (int j = 0; j < ny; j++) {
    line[j] = z;
    double y = (j + 0.5) * s.cell, p = lerp(s.pitch, s.pitch2, smoothstep(0.3, 0.7, y / s.length));
    z -= std::tan(rad(p)) * s.cell;
  }

  // Jump: a curved run-up to the lip, a flat table, then a steep landing back to the slope.
  std::vector<double> lane = line;
  jumpStart = jumpKnuckle = jumpEnd = lipZ = 0;
  if (s.jump.on) {
    const JumpSpec& J = s.jump;
    double slope = std::tan(rad(s.pitch)), up = std::tan(rad(J.takeoff));
    int jl = std::clamp(int(std::round(J.y / s.cell)), 2, ny - 2);
    // Constant-curvature transition whose height gain over the slope is the lip height.
    double run = 2 * J.lip / (slope + up);
    jumpStart = J.y - run;
    for (int j = 0; j <= jl; j++) {
      double y = j * s.cell, t = y - jumpStart;
      if (t > 0) lane[j] = line[j] + 0.5 * (slope + up) * t * t / run;
    }
    lipZ = lane[jl];
    double lp = std::tan(rad(J.landing)), deck = std::tan(rad(2.0)), zc = lipZ - 0.12, sl = deck;
    jumpKnuckle = J.y + J.table;
    jumpEnd = 0;
    double yk = J.y;
    for (int j = jl + 1; j < ny; j++) {
      double y = j * s.cell;
      sl = lerp(deck, lp, smoothstep(jumpKnuckle - 1.2, jumpKnuckle + 1.2, y));
      double nz = zc - sl * (y - yk);
      yk = y;
      zc = nz;
      // Ease back into the slope where the landing meets it.
      double d = zc - line[j], R = 2.5;
      lane[j] = d > R ? zc : line[j] + (d > -R ? (d + R) * (d + R) / (4 * R) : 0.0);
      if (d < -R && jumpEnd == 0) jumpEnd = y;
    }
    if (jumpEnd == 0) jumpEnd = s.length;
  }

  Rng rng(s.seed);
  for (int j = 0; j < ny; j++) {
    double y = j * s.cell;
    double in = smoothstep(4, 12, y);  // features fade in below the start
    for (int i = 0; i < nx; i++) {
      double x = x0 + i * s.cell;
      size_t k = size_t(j) * nx + i;
      double v = base.empty() ? line[j] - std::tan(rad(s.sideTilt)) * x : base[k];
      if (s.jump.on) {
        double w = 1 - smoothstep(s.jump.width / 2, s.jump.width / 2 + 1.6, std::fabs(x));
        v += (lane[j] - line[j]) * w;
      }
      if (s.mogulHeight > 0) v += in * mogul(x, y);
      if (s.rollerHeight > 0) v += in * s.rollerHeight * 0.5 * (1 - std::cos(2 * kPi * (y - 6) / s.rollerLength));
      if (s.roughness > 0)
        v += in * s.roughness * (0.6 * noise2(x / 1.1, y / 1.1, s.seed + 51) + 0.4 * noise2(x / 0.55, y / 0.55, s.seed + 52));
      // Packed runs are never perfectly flat.
      if (!s.jump.on && !s.box.on) v += 0.05 * noise2(x / 9, y / 9, s.seed + 53);
      h[k] = float(v + sculpt[k]);
    }
  }

  // The box sits on the slope; snow is shaped into a ramp just below its start.
  if (s.box.on) {
    double yb = s.box.y;
    boxZ0 = height(0, yb) + s.box.height;
    double run = 5.0;
    for (int j = 0; j < ny; j++) {
      double y = j * s.cell;
      if (y > yb + 0.05 || y < yb - run) continue;
      double t = (y - (yb - run)) / run, lift = (s.box.height - s.box.hop) * smooth01(t);
      for (int i = 0; i < nx; i++) {
        double x = x0 + i * s.cell, w = 1 - smoothstep(0.9, 1.7, std::fabs(x));
        h[size_t(j) * nx + i] += float(lift * w);
      }
    }
  }

  // What the legs can soak up is smoothed away here. Jumps stay, since the body follows them.
  measureBumps();
  double sigma = s.jump.on || s.box.on ? 0.35 : std::max(1.6, 0.62 * bumpSpacing);
  if (bumpHeight <= 0 && !s.jump.on && !s.box.on) sigma = std::max(1.6, s.rollerHeight > 0 ? 0.2 * s.rollerLength : 2.0);
  sigma = std::min(sigma, 3.2);
  gaussianBlur(h, mean, nx, ny, sigma / s.cell);
  std::vector<float> ridden;
  gaussianBlur(h, ridden, nx, ny, 0.32 / s.cell);  // a ski bridges anything smaller
  relief.resize(n);
  for (size_t k = 0; k < n; k++) relief[k] = ridden[k] - mean[k];

  trees.clear();
  if (s.treeSpacing > 0.5) {
    double d = s.treeSpacing;
    for (int tries = 0, target = int(s.width * s.length / (d * d) * 1.3) * 12; tries < target; tries++) {
      double x = rng.range(minX() + 0.5, maxX() - 0.5), y = rng.range(12, maxY() - 4);
      if (std::fabs(x) < s.treeCorridor) continue;
      bool ok = true;
      for (auto& t : trees)
        if (std::hypot(t.x - x, t.y - y) < 0.72 * d) { ok = false; break; }
      if (ok) trees.push_back({x, y, rng.range(0.14, 0.30), rng.range(9, 19)});
    }
  }
  gates.clear();
  if (s.gates.on) {
    int side = 1;
    for (double y = 16; y < maxY() - 14; y += s.gates.spacing, side = -side) gates.push_back({side * s.gates.offset, y, side});
  }
}

void Terrain::measureBumps() {
  const TerrainSpec& s = spec;
  bumpHeight = s.mogulHeight;
  bumpSpacing = s.mogulSpacing;
  bool shaped = !base.empty() || std::any_of(sculpt.begin(), sculpt.end(), [](float v) { return v != 0; });
  if (bumpHeight > 0 || s.jump.on || s.box.on || s.rollerHeight > 0 || !shaped) return;
  // Everything between ripples and rolls counts as a bump. Two rows of bumps, one shifted half a step, repeat every two spacings.
  std::vector<float> fine, wide;
  gaussianBlur(h, fine, nx, ny, 0.3 / s.cell);
  gaussianBlur(h, wide, nx, ny, 2.6 / s.cell);
  int j0 = int(10 / s.cell), j1 = ny - int(6 / s.cell), step = std::max(1, int(0.25 / s.cell));
  auto r = [&](int i, int j) { size_t k = size_t(j) * nx + i; return double(fine[k] - wide[k]); };
  auto together = [&](int lag) {
    double sum = 0;
    int n = 0;
    for (int j = j0; j + lag < j1; j += step)
      for (int i = nx / 6; i < nx - nx / 6; i += step, n++) sum += r(i, j) * r(i, j + lag);
    return n ? sum / n : 0.0;
  };
  double power = together(0), height = 3.7 * std::sqrt(power);
  if (height < 0.15) return;
  bumpHeight = height;
  double best = 0.05 * power;
  for (double lag = 4; lag <= 13; lag += 0.25) {
    double c = together(int(lag / s.cell));
    if (c > best) best = c, bumpSpacing = clampd(lag / 2, 2.6, 6);
  }
}

double Terrain::reliefAt(double x, double y) const {
  double fx = clampd((x - x0) / spec.cell, 0, nx - 1.001), fy = clampd(y / spec.cell, 0, ny - 1.001);
  int i = int(fx), j = int(fy);
  double u = fx - i, v = fy - j;
  const float* p = &relief[size_t(j) * nx + i];
  return lerp(lerp(p[0], p[1], u), lerp(p[nx], p[nx + 1], u), v);
}

bool Terrain::onBox(double x, double y) const {
  return spec.box.on && y >= spec.box.y && y <= spec.box.y + spec.box.length && std::fabs(x) <= spec.box.width / 2 + 0.25;
}
double Terrain::boxTop(double y) const { return boxZ0 - std::tan(rad(spec.box.pitch)) * (y - spec.box.y); }

Hit Terrain::surface(double x, double y) const {
  if (onBox(x, y)) {
    double t = std::tan(rad(spec.box.pitch));
    return {boxTop(y), Vec3(0, t, 1).norm(), Surface::Box};
  }
  return {height(x, y), normal(x, y), Surface::Snow};
}

}  // namespace ski
