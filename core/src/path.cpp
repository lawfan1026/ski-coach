#include "skicore/path.h"

namespace ski {

PathPoint Path::at(double s) const {
  if (p.empty()) return {};
  double f = clampd(s / ds, 0, double(p.size() - 1));
  size_t i = std::min(size_t(f), p.size() - 1), j = std::min(i + 1, p.size() - 1);
  double t = f - double(i);
  PathPoint r = p[i];
  r.x = lerp(p[i].x, p[j].x, t);
  r.y = lerp(p[i].y, p[j].y, t);
  r.s = s;
  r.heading = lerp(p[i].heading, p[j].heading, t);
  r.kappa = lerp(p[i].kappa, p[j].kappa, t);
  if (p[j].turn == p[i].turn) r.phase = lerp(p[i].phase, p[j].phase, t);
  return r;
}

// Even spacing, then headings, curvature and turn numbering.
static Path finish(const std::vector<Vec2>& pts, double ds, double kappaSmooth) {
  Path out;
  out.ds = ds;
  std::vector<Vec2> q;
  double carry = 0;
  for (size_t i = 0; i + 1 < pts.size(); i++) {
    Vec2 a = pts[i], b = pts[i + 1];
    double l = (b - a).len();
    if (l < 1e-9) continue;
    for (; carry < l; carry += ds) q.push_back(a + (b - a) * (carry / l));
    carry -= l;
  }
  size_t n = q.size();
  if (n < 5) return out;
  std::vector<double> head(n), kap(n);
  for (size_t i = 0; i < n; i++) {
    Vec2 d = q[std::min(i + 1, n - 1)] - q[i ? i - 1 : 0];
    head[i] = std::atan2(d.x, d.y);
  }
  int w = std::max(1, int(kappaSmooth / ds));
  for (size_t i = 0; i < n; i++) {
    size_t a = i > size_t(w) ? i - w : 0, b = std::min(n - 1, i + w);
    kap[i] = wrapPi(head[b] - head[a]) / (double(b - a) * ds);
  }
  out.p.resize(n);
  for (size_t i = 0; i < n; i++) out.p[i] = {q[i].x, q[i].y, i * ds, head[i], kap[i], 0, 0, 0};
  // A turn runs between changes of curvature sign.
  size_t start = 0;
  int turn = 0;
  auto close = [&](size_t end) {
    double peak = 0;
    for (size_t k = start; k < end; k++) if (std::fabs(kap[k]) > std::fabs(peak)) peak = kap[k];
    int side = std::fabs(peak) < 0.008 ? 0 : (peak > 0 ? 1 : -1);
    for (size_t k = start; k < end; k++) {
      out.p[k].turn = turn;
      out.p[k].side = side;
      out.p[k].phase = double(k - start) / std::max<size_t>(1, end - start);
    }
    turn++;
    start = end;
  };
  for (size_t i = 1; i < n; i++)
    if ((kap[i] > 0) != (kap[i - 1] > 0) && (i - start) * ds > 0.8) close(i);
  close(n);
  return out;
}

Path Path::bodyPath(double lag, const Terrain& t, double legs) const {
  size_t n = p.size();
  if (n < 5 || lag < ds) return *this;
  // Two-sided exponential: forward then backward pass.
  double a = std::exp(-ds / lag);
  std::vector<Vec2> f(n), b(n), pts(n), in(n);
  // Crossing the hill, the body has to sit uphill of the feet to stay in balance.
  for (size_t i = 0; i < n; i++) {
    Vec3 up = t.meanNormal(p[i].x, p[i].y);
    double c = std::cos(p[i].heading), s = std::sin(p[i].heading);
    double pull = (up.x * c - up.y * s) / up.z;  // downhill pull to the skier's right
    in[i] = {p[i].x - c * pull * legs, p[i].y + s * pull * legs};
  }
  f[0] = in[0];
  for (size_t i = 1; i < n; i++) f[i] = f[i - 1] * a + in[i] * (1 - a);
  b[n - 1] = in[n - 1];
  for (size_t i = n - 1; i-- > 0;) b[i] = b[i + 1] * a + in[i] * (1 - a);
  for (size_t i = 0; i < n; i++) {
    pts[i] = (f[i] + b[i] - in[i] * (1 - a)) * (1 / (1 + a));
  }
  return finish(pts, ds, std::max(0.4, lag * 0.35));
}

// Smooth weave through a list of turn apexes, where the skier points straight downhill.
static std::vector<Vec2> weave(const std::vector<Vec2>& w) {
  std::vector<Vec2> out;
  for (size_t i = 0; i + 1 < w.size(); i++) {
    int n = std::max(8, int((w[i + 1].y - w[i].y) / 0.1));
    for (int k = 0; k < n; k++) {
      double t = double(k) / n;
      out.push_back({lerp(w[i].x, w[i + 1].x, 0.5 - 0.5 * std::cos(kPi * t)), lerp(w[i].y, w[i + 1].y, t)});
    }
  }
  out.push_back(w.back());
  // Turns of unequal size meet with a small jump in curvature; round it off.
  std::vector<Vec2> s = out;
  int r = 5;
  for (size_t i = 0; i < out.size(); i++) {
    double sx = 0, c = 0;
    for (int k = -r; k <= r; k++) {
      long j = long(i) + k;
      if (j < 0 || j >= long(out.size())) continue;
      double g = std::exp(-0.5 * k * k / 6.0);
      sx += out[size_t(j)].x * g;
      c += g;
    }
    s[i].x = sx / c;
  }
  return s;
}

// Look several turns ahead and keep the best few candidate lines at each step.
static std::vector<Vec2> search(const Terrain& t, const Technique& q, LineKind kind, double y0, double y1) {
  struct Node { double x, y, cost; int side, prev; };
  std::vector<std::vector<Node>> layer(1);
  double lim = t.maxX() - 2.0;
  double drop = kind == LineKind::Bumps && t.bumpHeight > 0 ? t.bumpSpacing : q.turn;
  double want = (2 / kPi) * std::tan(rad(std::min(q.completion, 68.0))) * drop;
  // In bumps the skis pivot more than they travel sideways, so the track itself is straighter.
  if (kind == LineKind::Bumps) want *= 0.5;
  double relief = t.bumpHeight > 0.05 ? t.bumpHeight : 0.35;
  for (int s = -1; s <= 1; s += 2)
    for (double x = -1.5; x <= 1.5; x += 0.5) layer[0].push_back({x, y0, 0.05 * std::fabs(x), s, -1});
  // Eyes far ahead can weigh several lines against each other; eyes on the ski tips see only the next gap.
  const double turnsAhead = q.look * std::max(2.0, q.speed) / std::max(2.0, drop);
  const size_t beam = turnsAhead > 1.1 ? 48 : turnsAhead > 0.6 ? 6 : 1;
  std::vector<Tree> near = t.trees;
  std::sort(near.begin(), near.end(), [](const Tree& a, const Tree& b) { return a.y < b.y; });
  while (true) {
    const auto& L = layer.back();
    std::vector<Node> next;
    bool done = true;
    for (size_t i = 0; i < L.size(); i++) {
      if (L[i].y >= y1) continue;
      done = false;
      for (double fy : {0.78, 0.9, 1.0, 1.1, 1.25})
        for (double fx : {0.35, 0.6, 0.8, 1.0, 1.2, 1.5}) {
          double dx = want * fx * L[i].side, dy = drop * fy, x = L[i].x + dx, y = L[i].y + dy;
          if (std::fabs(x) > lim) continue;
          double c = 0.9 * std::pow(fx - 1, 2) + 2.2 * std::pow(fy - 1, 2) + 0.0035 * x * x;
          // Tighter than a skier can steer a pair of skis.
          double bend = 0.5 * std::fabs(dx) * std::pow(kPi / dy, 2);
          if (kind == LineKind::Trees) c += 30 * std::pow(std::max(0.0, bend - 0.42), 2);
          double prevR = 0;
          for (int k = 0; k <= 7; k++) {
            double u = k / 7.0, px = lerp(L[i].x, x, 0.5 - 0.5 * std::cos(kPi * u)), py = lerp(L[i].y, y, u);
            double r = t.reliefAt(px, py) / relief;
            if (k) c += (kind == LineKind::Bumps ? 0.2 : 1.6) * (r - prevR) * (r - prevR);
            prevR = r;
            if (kind == LineKind::Bumps) {
              // Skis point down the hill in the trough beside a bump, at the chosen height, and swap edges over the shoulder between two troughs.
              const double trough = (q.line - 0.5) * 0.9;
              if (k == 7) c += 1.8 * std::pow(r - trough, 2);
              if (k == 3 || k == 4) c += 1.5 * std::pow(r - trough - 0.6, 2);
            }
            for (auto it = std::lower_bound(near.begin(), near.end(), py - 2.5, [](const Tree& a, double v) { return a.y < v; }); it != near.end() && it->y < py + 2.5; ++it) {
              const Tree& tr = *it;
              double ddx = tr.x - px, ddy = tr.y - py;
              if (std::fabs(ddx) > 2.5) continue;
              double d = std::sqrt(ddx * ddx + ddy * ddy) - tr.r;
              if (d < 0.75) c += 40 + 60 * (0.75 - d);
              else if (d < 1.6) c += 0.9 * (1.6 - d);
            }
          }
          next.push_back({x, y, L[i].cost + c, -L[i].side, int(i)});
        }
    }
    if (done || next.empty()) break;
    std::sort(next.begin(), next.end(), [](const Node& a, const Node& b) { return a.cost / a.y < b.cost / b.y; });
    // Keep variety: drop near-duplicates of better lines.
    std::vector<Node> keep;
    for (auto& n : next) {
      bool dup = false;
      for (auto& k : keep)
        if (k.side == n.side && std::fabs(k.x - n.x) < 0.25 && std::fabs(k.y - n.y) < 0.35) { dup = true; break; }
      if (!dup) keep.push_back(n);
      if (keep.size() >= beam) break;
    }
    layer.push_back(keep);
    if (layer.size() > 400) break;
  }
  std::vector<Vec2> w;
  int best = 0;
  for (size_t i = 0; i < layer.back().size(); i++)
    if (layer.back()[i].cost / layer.back()[i].y < layer.back()[size_t(best)].cost / layer.back()[size_t(best)].y) best = int(i);
  for (size_t l = layer.size(); l-- > 0;) {
    const Node& n = layer[l][size_t(best)];
    w.push_back({n.x, n.y});
    best = n.prev;
    if (best < 0) break;
  }
  std::reverse(w.begin(), w.end());
  return w;
}

Path planPath(const Terrain& t, const Technique& q, LineKind kind, double y0, double y1) {
  std::vector<Vec2> pts;
  if (kind == LineKind::Straight) {
    for (double y = y0; y <= y1; y += 0.1) pts.push_back({0, y});
  } else if (kind == LineKind::Turns) {
    // Heading swings like a sine along the track, which gives round, linked turns.
    double cm = rad(clampd(q.completion, 5, 88)), down = 0;
    for (int i = 0; i < 200; i++) down += std::cos(cm * std::cos(kPi * (i + 0.5) / 200)) / 200;
    double S = q.turn / std::max(0.2, down), x = 0, y = y0, s = 0, ds = 0.05;
    // Start pointing downhill and ease into the first turn.
    for (double l = 0; l < 3; l += ds) { pts.push_back({x, y}); y += ds; }
    double grow = S;
    x = 0;
    s = S / 2;
    while (y < y1) {
      double g = smooth01((s - S / 2) / grow);
      double a = cm * std::cos(kPi * s / S) * g;
      pts.push_back({x, y});
      x += std::sin(a) * ds;
      y += std::cos(a) * ds;
      s += ds;
      if (pts.size() > 60000) break;
    }
    // Keep the run centred on the slope.
    double mx = 0;
    for (auto& p : pts) mx += p.x / double(pts.size());
    for (auto& p : pts) p.x -= mx * smoothstep(y0, y0 + 25, p.y);
  } else if (kind == LineKind::Gates && !t.gates.empty()) {
    std::vector<Vec2> w{{0, y0}, {0, std::max(y0 + 1, t.gates[0].y - t.spec.gates.spacing)}};
    for (auto& g : t.gates) w.push_back({g.x + g.side * 0.55, g.y});
    w.push_back({0, t.gates.back().y + t.spec.gates.spacing});
    w.push_back({0, std::max(y1, w.back().y + 5)});
    pts = weave(w);
  } else {
    pts = weave(search(t, q, kind, y0, y1));
  }
  return finish(pts, 0.1, 0.35);
}

}  // namespace ski
