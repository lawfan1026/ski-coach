// Small math helpers shared by the whole engine. World axes: x = across the
// slope (+x is the skier's right when facing downhill), y = downhill, z = up. SI units.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace ski {

constexpr double kPi = 3.14159265358979323846;
constexpr double kG = 9.81;
inline double deg(double r) { return r * 180.0 / kPi; }
inline double rad(double d) { return d * kPi / 180.0; }
inline double clampd(double v, double lo, double hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline double sat(double v) { return clampd(v, 0.0, 1.0); }
inline double lerp(double a, double b, double t) { return a + (b - a) * t; }
inline double smooth01(double t) { t = sat(t); return t * t * (3 - 2 * t); }
inline double smoothstep(double a, double b, double x) { return smooth01((x - a) / (b - a)); }
inline double sgn(double v) { return v < 0 ? -1.0 : 1.0; }
inline double wrapPi(double a) {
  while (a > kPi) a -= 2 * kPi;
  while (a < -kPi) a += 2 * kPi;
  return a;
}
// First-order approach that is stable for any step size.
inline double approach(double v, double target, double tau, double dt) {
  return tau <= 1e-6 ? target : target + (v - target) * std::exp(-dt / tau);
}

struct Vec2 {
  double x = 0, y = 0;
  Vec2 operator+(const Vec2& o) const { return {x + o.x, y + o.y}; }
  Vec2 operator-(const Vec2& o) const { return {x - o.x, y - o.y}; }
  Vec2 operator*(double s) const { return {x * s, y * s}; }
  double dot(const Vec2& o) const { return x * o.x + y * o.y; }
  double cross(const Vec2& o) const { return x * o.y - y * o.x; }
  double len() const { return std::sqrt(x * x + y * y); }
  Vec2 norm() const { double l = len(); return l > 1e-12 ? Vec2{x / l, y / l} : Vec2{0, 1}; }
};

struct Vec3 {
  double x = 0, y = 0, z = 0;
  Vec3() = default;
  Vec3(double a, double b, double c) : x(a), y(b), z(c) {}
  Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
  Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
  Vec3 operator*(double s) const { return {x * s, y * s, z * s}; }
  Vec3 operator/(double s) const { return {x / s, y / s, z / s}; }
  Vec3 operator-() const { return {-x, -y, -z}; }
  Vec3& operator+=(const Vec3& o) { x += o.x; y += o.y; z += o.z; return *this; }
  double dot(const Vec3& o) const { return x * o.x + y * o.y + z * o.z; }
  Vec3 cross(const Vec3& o) const { return {y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x}; }
  double len() const { return std::sqrt(dot(*this)); }
  Vec3 norm() const { double l = len(); return l > 1e-12 ? *this / l : Vec3{0, 0, 1}; }
};
inline Vec3 lerp(const Vec3& a, const Vec3& b, double t) { return a + (b - a) * t; }
// v with its component along the unit vector n removed.
inline Vec3 reject(const Vec3& v, const Vec3& n) { return v - n * v.dot(n); }
// Rotate v about unit axis k by angle a (Rodrigues).
inline Vec3 rotate(const Vec3& v, const Vec3& k, double a) {
  double c = std::cos(a), s = std::sin(a);
  return v * c + k.cross(v) * s + k * (k.dot(v) * (1 - c));
}

struct Quat {
  double x = 0, y = 0, z = 0, w = 1;
};
// Columns are the images of the local X, Y and Z axes.
struct Basis {
  Vec3 X{1, 0, 0}, Y{0, 1, 0}, Z{0, 0, 1};
  Vec3 mul(const Vec3& v) const { return X * v.x + Y * v.y + Z * v.z; }
  Quat quat() const {
    double m00 = X.x, m10 = X.y, m20 = X.z, m01 = Y.x, m11 = Y.y, m21 = Y.z, m02 = Z.x, m12 = Z.y, m22 = Z.z;
    double t = m00 + m11 + m22;
    Quat q;
    if (t > 0) {
      double s = std::sqrt(t + 1.0) * 2;
      q = {(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s};
    } else if (m00 > m11 && m00 > m22) {
      double s = std::sqrt(1.0 + m00 - m11 - m22) * 2;
      q = {0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s};
    } else if (m11 > m22) {
      double s = std::sqrt(1.0 + m11 - m00 - m22) * 2;
      q = {(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s};
    } else {
      double s = std::sqrt(1.0 + m22 - m00 - m11) * 2;
      q = {(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s};
    }
    return q;
  }
};
// Z is exact; Y is as close to `fwd` as possible.
inline Basis basisZY(const Vec3& z, const Vec3& fwd) {
  Basis b;
  b.Z = z.norm();
  b.Y = reject(fwd, b.Z).norm();
  b.X = b.Y.cross(b.Z);
  return b;
}
inline Basis basisYZ(const Vec3& y, const Vec3& up) {
  Basis b;
  b.Y = y.norm();
  b.Z = reject(up, b.Y).norm();
  b.X = b.Y.cross(b.Z);
  return b;
}
inline Basis rotateBasis(const Basis& b, const Vec3& k, double a) {
  return {rotate(b.X, k, a), rotate(b.Y, k, a), rotate(b.Z, k, a)};
}

// Repeatable random numbers and smooth noise, so a seed always gives the same hill.
struct Rng {
  uint64_t s;
  explicit Rng(uint64_t seed = 1) : s(seed * 0x9E3779B97F4A7C15ull + 0x1234567ull) {}
  uint64_t next() {
    uint64_t z = (s += 0x9E3779B97F4A7C15ull);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
    return z ^ (z >> 31);
  }
  double uni() { return double(next() >> 11) / 9007199254740992.0; }
  double range(double a, double b) { return a + (b - a) * uni(); }
};
inline double hash2(int64_t x, int64_t y, uint64_t seed) {
  Rng r(uint64_t(x) * 73856093ull ^ uint64_t(y) * 19349663ull ^ seed * 83492791ull);
  r.next();
  return r.uni() * 2 - 1;
}
// C2-continuous value noise in [-1, 1].
inline double noise2(double x, double y, uint64_t seed) {
  double fx = std::floor(x), fy = std::floor(y);
  int64_t ix = int64_t(fx), iy = int64_t(fy);
  double u = x - fx, v = y - fy;
  u = u * u * u * (u * (u * 6 - 15) + 10);
  v = v * v * v * (v * (v * 6 - 15) + 10);
  double a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

}  // namespace ski
