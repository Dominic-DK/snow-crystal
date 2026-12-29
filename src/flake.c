// 눈송이 성장 계산.
// 옆으로(납작하게) 자라는 규칙은 Gravner & Griffeath, "Modeling Snow Crystal Growth II"(Physica D 237, 2008)를 그대로 따른다.
//   육각 격자의 칸마다 수증기(d), 표면의 물막(b), 얼음(c)을 두고 확산 → 얼기 → 붙기 → 녹기를 되풀이한다.
// 위아래로 자라는 것은 칸마다 얼음이 찬 높이(zt 위, zb 아래)로 다룬다. 얼마나 자라는지는 바깥(climate.js)에서 정해 준다.
// 여섯 팔이 같은 공기를 겪으므로 1/12 조각만 계산하고 나머지는 되비춘다.
#include <stdint.h>
#include <stddef.h>
#ifdef __wasm__
#define EXPORT(n) __attribute__((export_name(#n)))
extern uint8_t __heap_base; static uint32_t brk_;
static void *grab(size_t n) {
  if (!brk_) brk_ = ((uint32_t)&__heap_base + 63) & ~63u;
  uint32_t p = brk_; brk_ += (uint32_t)((n + 63) & ~63u);
  uint32_t need = (brk_ + 65535) >> 16, have = (uint32_t)__builtin_wasm_memory_size(0);
  if (need > have && __builtin_wasm_memory_grow(0, need - have) == (size_t)-1) return 0;
  return (void *)p;
}
#else
#define EXPORT(n)
#include <stdlib.h>
static void *grab(size_t n) { return calloc(1, n); }
#endif

// THIN: 1이면 얇은 판으로, 0이면 옆면 전체로 자란다. EDGE: 얇은 판의 두께 절반(칸)
enum { RHO, BETA, ALPHA, THETA, KAPPA, MU, GAMMA, BOOST, THIN, EDGE, NPAR };
static float P[16];
EXPORT(param) float *param(void) { return P; }

static int R, S, H, NC, nl, ng, tip, steps_, RA;            // RA: 지금 푸는 범위. 결정이 작을 때는 가까운 공기만 푼다
static float *d, *e, *nb, *open_, *bm, *cm, *zt, *zb, *fx, *wt;
static uint8_t *at, *inl, *dst; static int *list, *gdst, *gsrc, *que, *add; static float *addT, *addB; static int cap;
static float *born, off, split;                      // 붙은 순간까지 자란 길이(끝 반지름 + off). 자라는 과정을 되돌려 볼 때 쓴다. split: 판이 위아래로 갈라진 순간
static float *gz, *gb, *gm, *gn, slim; static uint8_t *gone; static int ngone, reach;    // 이번 묶음에서 사라진 칸과 그 높이, 아래 높이, 무늬, 붙은 때. 화면에서 서서히 지우는 데 쓴다. slim: 그동안 얇아진 비율, reach: 사라진 칸까지의 폭
#define ID(a, b) (((b) + 2) * S + (a) + 3)
static const int D6[6][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, -1}, {-1, 1}};
static inline int iabs(int a) { return a < 0 ? -a : a; }
static inline int fold(int a, int b) {               // 어느 자리든 대칭 조각 안의 자리로
  int s = iabs(a + b); a = iabs(a), b = iabs(b);
  int hi = a > b ? a : b, lo = a < b ? a : b;
  if (s > hi) hi = s; if (s < lo) lo = s;
  return ID(hi - lo, lo);
}
static inline int A_(int i) { return i % S - 3; }
static inline int B_(int i) { return i / S - 2; }
static inline int ring(int i) { return A_(i) + B_(i); }
static inline float sq(float v) { return __builtin_sqrtf(v < 0 ? 0 : v); }
static float ex_(float x) {
  if (x < -80.f) return 0.f;
  float t = x * 1.44269504f, f = __builtin_floorf(t), r = (t - f) * 0.693147181f, p = 1.f + r * (1.f + r * (.5f + r * (.166666667f + r * (.0416666667f + r * .00833333f))));
  union { int32_t i; float f; } u = {.i = ((int32_t)f + 127) << 23}; return p * u.f;
}
static float ln_(float x) {
  union { float f; int32_t i; } u = {.f = x}; int k = ((u.i >> 23) & 255) - 127; u.i = (u.i & 0x7fffff) | 0x3f800000;
  float s = (u.f - 1.f) / (u.f + 1.f), q = s * s; return 2.f * s * (1.f + q * (.333333f + q * (.2f + q * (.142857f + q * .111111f)))) + k * .693147181f;
}

EXPORT(create) int create(int r) {
  R = r, H = R / 2, S = (R + 10 + 7) & ~7, NC = (H + 5) * S; cap = R * 16;
  size_t f = NC * 4;
  d = grab(f), e = grab(f), nb = grab(f), open_ = grab(f), bm = grab(f), cm = grab(f), born = grab(f), zt = grab(f), zb = grab(f), fx = grab(f), wt = grab(f), que = grab(f), gz = grab(f), gb = grab(f), gm = grab(f), gn = grab(f);
  at = grab(NC), inl = grab(NC), dst = grab(NC), gone = grab(NC), list = grab(f), gdst = grab(R * 32), gsrc = grab(R * 32), add = grab(cap * 4), addT = grab(cap * 4), addB = grab(cap * 4);
  ng = 0;
  for (int b = -1; b <= H + 1; b++) for (int a = b - 2; a <= R + 2 - b; a++) {
    if (a < -2 || (a >= b && b >= 0)) continue;
    int s = fold(a, b); if (s == ID(a, b) || ring(s) > R) continue;
    gdst[ng] = ID(a, b), gsrc[ng++] = s;
  }
  return addB != 0;
}
static void count_(int i) {
  int b = B_(i), a = A_(i), n = 0;
  for (int k = 0; k < 6; k++) n += at[fold(a + D6[k][0], b + D6[k][1])];
  nb[i] = n;
}
// 새로 붙는 칸의 높이: 얇은 판이면 얇은 가장자리로 이어지고, 두꺼운 옆면에 얇은 판이 붙으면 위아래 두 장으로 갈라진다
static void height(int i, float *T, float *B) {
  int b = B_(i), a = A_(i); float top = 0, bot = 0, w = P[EDGE]; int any = 0;
  for (int k = 0; k < 6; k++) { int j = fold(a + D6[k][0], b + D6[k][1]); if (at[j] && zt[j] > top) top = zt[j], bot = zb[j], any = 1; }
  if (!any) top = w;
  else if (P[THIN] > .5f) {
    if (bot > 0 || top > 2.4f * w + 2) { if (bot <= 0 && split > 1e8f) split = tip + off + .5f, off += 1; bot = top - 2 * w; }
    else { float v = w - top; top += v > .12f ? .12f : v < -.12f ? -.12f : v; }
  }
  *T = top, *B = bot;
}
static void join(int i, float T, float B) {
  int b = B_(i), a = A_(i);
  at[i] = 1, open_[i] = 0, d[i] = 0, cm[i] += bm[i], bm[i] = 0, zt[i] = T, zb[i] = B; if (gone[i]) gone[i] = 0, ngone--;
  if (a + b > tip) tip = a + b;
  born[i] = tip + off;
  for (int k = 0; k < 6; k++) {
    int j = fold(a + D6[k][0], b + D6[k][1]);
    if (at[j] || ring(j) > R) continue;
    count_(j);
    if (!inl[j]) inl[j] = 1, list[nl++] = j;
  }
}
EXPORT(reset) void reset(void) {
  for (int i = 0; i < NC; i++) d[i] = e[i] = P[RHO], nb[i] = 0, open_[i] = 1, bm[i] = cm[i] = fx[i] = zt[i] = zb[i] = 0, at[i] = inl[i] = 0, born[i] = 0;
  nl = tip = steps_ = RA = 0, off = 0, split = 1e9f; cm[ID(0, 0)] = 1; join(ID(0, 0), P[EDGE], 0);
}
EXPORT(scale_vapor) void scale_vapor(float k) { for (int i = 0; i < NC; i++) d[i] *= k, e[i] *= k; }   // 바깥 공기가 통째로 바뀔 때

// 수증기가 한 번 퍼진다. 얼음 속으로는 퍼지지 않는다
static inline void flow(void) {
  for (int g = 0; g < ng; g++) d[gdst[g]] = d[gsrc[g]];
  for (int b = 0; b <= RA / 2; b++) {
    const float *restrict q = d + ID(0, b), *restrict up = q + S, *restrict dn = q - S, *restrict N = nb + ID(0, b), *restrict O = open_ + ID(0, b);
    float *restrict w = e + ID(0, b); const int a1 = RA - b;
    for (int a = b; a <= a1; a++) w[a] = O[a] * (1.f / 7.f) * (q[a] * (1.f + N[a]) + q[a - 1] + q[a + 1] + up[a] + up[a - 1] + dn[a] + dn[a + 1]);
  }
  float *z = d; d = e, e = z;
}

// ---------- 옆으로 자라기 ----------
EXPORT(grow) int grow(int n, int until) {
  int ra = (int)(1.42f * tip) + 64; if (ra < 130) ra = 130; if (ra > R) ra = R; if (ra > RA) RA = ra;
  for (int t = 0; t < n && tip < until; t++) {
    steps_++; flow();
    const float k = P[KAPPA], mu = P[MU], ga = P[GAMMA];
    for (int l = 0; l < nl; l++) { int i = list[l]; float v = d[i]; fx[i] += .05f * (v - fx[i]), bm[i] += (1 - k) * v, cm[i] += k * v, d[i] = 0; }
    int m = nl, joined = 0;
    for (int l = 0; l < m; l++) {
      int i = list[l], c = (int)nb[i], go = 0;
      if (c >= 4) go = 1;
      else if (c == 3) {
        if (bm[i] >= 1) go = 1;
        else if (bm[i] >= P[ALPHA] && P[THETA] > 0) {
          int b = B_(i), a = A_(i); float s = 0;
          for (int g = 0; g < 6; g++) s += d[fold(a + D6[g][0], b + D6[g][1])];
          go = s < P[THETA];
        }
      } else go = bm[i] >= P[BETA];
      if (go && joined < cap) add[joined++] = i;
    }
    for (int j = 0; j < joined; j++) height(add[j], addT + j, addB + j);
    for (int j = 0; j < joined; j++) join(add[j], addT[j], addB[j]);
    for (int l = 0; l < nl; l++) {
      int i = list[l];
      if (at[i]) { list[l--] = list[--nl]; continue; }
      d[i] += mu * bm[i] + ga * cm[i], bm[i] *= 1 - mu, cm[i] *= 1 - ga;
    }
    if (P[BOOST] != 0) { float s = 1 + P[BOOST]; for (int i = 0; i < NC; i++) d[i] *= s; }
  }
  return tip;
}

// ---------- 위아래로 자라기 ----------
// 가장자리에 닿는 수증기(fx)가 안쪽으로 lam 칸쯤까지만 미친다고 보고 그만큼 높인다. lam 이 크면 속이 찬 기둥, 작으면 속이 빈 기둥이 된다
// k: 모서리에 몰리는 정도. 크면 모서리마다 바늘이 솟는다. 수증기가 거의 닿지 않는 골(가장 많이 닿는 곳의 몇 %)은 솟지 않는다
EXPORT(lift) float lift(float dz, float lam, float k) {
  float mx = 0;
  if (lam > 500) { for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (at[i]) { zt[i] += dz; if (zb[i] > 0) { zb[i] -= .35f * dz; if (zb[i] < .01f) zb[i] = .01f; } if (zt[i] > mx) mx = zt[i]; } } return mx; }
  int qh = 0, qt = 0; float fm = 1e-12f; for (int i = 0; i < NC; i++) dst[i] = 0, wt[i] = 0;
  for (int l = 0; l < nl; l++) if (fx[list[l]] > fm) fm = fx[list[l]];
  #define SEE(j, L, w) { if (at[j]) { if (!dst[j]) dst[j] = (L), wt[j] = (w), que[qt++] = (j); else if (dst[j] == (L) && wt[j] < (w)) wt[j] = (w); } }
  for (int l = 0; l < nl; l++) { int i = list[l], b = B_(i), a = A_(i); float w = fx[i] / fm; for (int g = 0; g < 6; g++) { int j = fold(a + D6[g][0], b + D6[g][1]); SEE(j, 1, w) } }
  // 격자의 톱니 때문에 칸마다 번갈아 달라지는 것을 가장자리를 따라 고르게 한다. 그대로 두면 벽 끝이 빗살이 된다
  for (int p = 0; p < 6; p++) { for (int l = 0; l < qt; l++) { int i = que[l], b = B_(i), a = A_(i); float s = 2 * wt[i], n = 2; for (int g = 0; g < 6; g++) { int j = fold(a + D6[g][0], b + D6[g][1]); if (dst[j] == 1) s += wt[j], n++; } addT[l < cap ? l : cap - 1] = s / n; } for (int l = 0; l < qt && l < cap; l++) wt[que[l]] = addT[l]; }
  int far = (int)(lam * 2.6f) + 1; if (far > 250) far = 250;
  while (qh < qt) {
    int i = que[qh++], L = dst[i], b = B_(i), a = A_(i); float w = wt[i], x = (L - 1) / lam, u = w < .35f ? w / .35f : 1, g = u * u * (3 - 2 * u) * ex_(-x * x + (k > 0 ? k * ln_(w > 1e-6f ? w : 1e-6f) : 0));
    zt[i] += dz * g; if (zb[i] > 0) { zb[i] -= .35f * dz * g; if (zb[i] < .01f) zb[i] = .01f; }
    if (L < far) for (int c = 0; c < 6; c++) { int j = fold(a + D6[c][0], b + D6[c][1]); SEE(j, L + 1, w) }
  }
  for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (at[i] && zt[i] > mx) mx = zt[i]; }
  return mx;
}

// ---------- 줄어들기(승화) ----------
// 마른 공기에서는 얼음에 닿은 공기는 포화되어 있고 먼 공기는 모자란다. 부호만 뒤집힌 같은 확산 문제이므로(Libbrecht, arXiv:1910.06389 3장),
// d 를 "포화에서 모자란 정도"로 읽고 자랄 때와 똑같이 퍼뜨린다. 표면 자리에 닿은 만큼 그 곁의 얼음이 떠난다. 마를 때는 면마다 붙고 떠나는 버릇이 다르지 않아,
// 밖으로 나온 끝과 모서리일수록 많이 잃어 먼저 짧아지고 둥글어진다. 얼음 칸의 bm 에는 그 칸이 잃은 몫(0-1)을 적는다
// 가장 많이 잃는 칸이 되풀이 열여섯 번마다 RATE 만큼 잃게 맞춘다. 칸끼리의 비율은 퍼지는 양이 정하고, 물러나는 빠르기는 크기와 모양이 달라도 비슷하다
#define RATE .09f
static int pop[2048];                                // 고리(끝까지의 칸 수)마다 남은 얼음 칸의 수
static void rebuild(void) {                          // 이웃 수와 표면 목록을 처음부터 다시 센다
  nl = tip = 0; for (int i = 0; i < NC; i++) inl[i] = 0;
  for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) {
    int i = ID(a, b); open_[i] = !at[i]; if (at[i]) { nb[i] = 0; if (a + b > tip) tip = a + b; continue; }
    count_(i); if (nb[i] > 0) inl[i] = 1, list[nl++] = i;
  }
}
static void lose(int i) { ngone += !gone[i], gone[i] = 1; if (ring(i) > reach) reach = ring(i); gz[i] = zt[i] / slim, gb[i] = zb[i] / slim, gm[i] = cm[i], gn[i] = born[i]; at[i] = inl[i] = 0, open_[i] = 1, bm[i] = cm[i] = zt[i] = zb[i] = fx[i] = d[i] = 0, pop[ring(i)]--; }
EXPORT(fresh) void fresh(void) { if (ngone) for (int i = 0; i < NC; i++) gone[i] = 0; ngone = reach = 0, slim = 1; }      // 새 묶음을 시작한다
// 끝이 until 까지 물러날 때까지 말린다. 푸는 범위도 자랄 때와 같은 넓이로 따라 줄인다
EXPORT(dry) int dry(int n, int until) {
  int ra = (int)(1.42f * tip) + 64; if (ra < 130) ra = 130; if (ra < RA) { for (int b = 0; b <= H; b++) for (int a = b > ra - b ? b : ra - b + 1; a <= R - b; a++) d[ID(a, b)] = e[ID(a, b)] = P[RHO]; RA = ra; }
  for (int r = 0; r <= R; r++) pop[r] = 0; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) pop[a + b] += at[ID(a, b)];
  for (int i = 0; i < NC; i++) { wt[i] = 0, dst[i] = 0; if (!at[i]) bm[i] = cm[i] = 0; }      // 아직 얼지 않은 표면의 물막이 먼저 날아간다
  float crest = 0;
  for (int t = 1; t <= n && tip > until; t++) {
    steps_++; flow(); for (int l = 0; l < nl; l++) { int i = list[l]; float v = d[i]; fx[i] += .05f * (v - fx[i]), wt[i] += v, d[i] = 0; }
    if (t & 15) continue;
    // 모아서 얼음에서 덜어 낸다. 대칭선 위의 칸은 접힌 이웃이 겹치므로 얼음 쪽에서 둘레를 센다
    int m = 0, lost = 0; float top = 1e-12f;
    for (int l = 0; l < nl; l++) { int i = list[l], b = B_(i), a = A_(i); for (int g = 0; g < 6; g++) { int j = fold(a + D6[g][0], b + D6[g][1]); if (at[j] && !dst[j]) dst[j] = 1, que[m++] = j; } }
    for (int l = 0; l < m; l++) { int j = que[l], b = B_(j), a = A_(j); float s = 0; for (int g = 0; g < 6; g++) { int i = fold(a + D6[g][0], b + D6[g][1]); if (!at[i] && nb[i] > 0) s += wt[i] / nb[i]; } dst[j] = 0, e[j] = s; if (s > top) top = s; }
    for (int l = 0; l < nl; l++) wt[list[l]] = 0;
    crest = crest > 0 ? .7f * crest + .3f * top : top; const float k = RATE / crest;
    for (int l = 0; l < m; l++) { int j = que[l]; bm[j] += k * e[j]; if (bm[j] >= 1) que[lost++] = j; }
    if (!lost) continue;
    for (int l = 0; l < lost; l++) lose(que[l]);
    for (int l = 0; l < lost; l++) { int j = que[l], b = B_(j), a = A_(j); count_(j); if (!inl[j]) inl[j] = 1, list[nl++] = j; for (int g = 0; g < 6; g++) { int i = fold(a + D6[g][0], b + D6[g][1]); if (!at[i] && ring(i) <= R) count_(i); } }
    for (int l = 0; l < nl; l++) { int i = list[l]; if (at[i] || nb[i] < 1) inl[i] = 0, list[l--] = list[--nl]; }
    const int was = tip; while (tip > 0 && !pop[tip]) tip--; off += 2 * (was - tip);
  }
  return tip;
}
// 위아래로 얇아지고, 떨어져 나간 조각을 치운다. k: 가장 높은 곳이 높이에서 잃는 몫, lam: 테두리에서 이만큼 안쪽까지는 더 많이 잃어 모서리가 둥글어진다
EXPORT(thin) float thin(float k, float lam) {
  int qh = 0, qt = 0, m = 0; float cap_ = 0, mx = 0; for (int i = 0; i < NC; i++) dst[i] = 0;
  for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (at[i] && zb[i] > 0) cap_ += zt[i] - zb[i], m++; } if (m) cap_ /= m;      // 기둥 끝에 판이 붙어 있으면 기둥의 윗면도 판과 함께 내려간다
  for (int l = 0; l < nl; l++) { int i = list[l], b = B_(i), a = A_(i); for (int g = 0; g < 6; g++) { int j = fold(a + D6[g][0], b + D6[g][1]); if (at[j] && !dst[j]) dst[j] = 1, que[qt++] = j; } }
  int far = (int)(2.6f * lam) + 1; if (far > 250) far = 250;
  while (qh < qt) { int i = que[qh++], L = dst[i], b = B_(i), a = A_(i); if (L < far) for (int g = 0; g < 6; g++) { int j = fold(a + D6[g][0], b + D6[g][1]); if (at[j] && !dst[j]) dst[j] = L + 1, que[qt++] = j; } }
  #define BARE(i) ({ const float x_ = (dst[i] - 1) / lam; 1 + (dst[i] ? 1.2f * ex_(-x_ * x_) : 0); })      // 테두리에 가까울수록 더 드러나 있다
  int top = ID(0, 0); for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (at[i] && zt[i] > zt[top]) top = i; } const float was_ = zt[top]; k /= BARE(top);
  for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) {
    int i = ID(a, b); if (!at[i]) continue; const float w = k * BARE(i);
    if (zb[i] > 0) { const float h = zt[i] - zb[i]; if (h > .6f) zt[i] -= .7f * w * h, zb[i] += .3f * w * h; } else { zt[i] -= w * (m ? cap_ : zt[i]); if (zt[i] < .45f) zt[i] = .45f; }
    if (zt[i] > mx) mx = zt[i];
  }
  if (was_ > 0) slim *= zt[top] / was_;
  // 가운데에서 이어져 있는 얼음만 남긴다. 밑동이 끊긴 가지는 떨어져 나간다
  for (int i = 0; i < NC; i++) dst[i] = 0; qh = qt = 0; const int c = ID(0, 0); if (at[c]) dst[c] = 1, que[qt++] = c;
  while (qh < qt) { int i = que[qh++], b = B_(i), a = A_(i); for (int g = 0; g < 6; g++) { int j = fold(a + D6[g][0], b + D6[g][1]); if (at[j] && !dst[j]) dst[j] = 1, que[qt++] = j; } }
  int cut = 0; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (at[i] && !dst[i]) lose(i), cut++; }
  if (cut) { const int was = tip; rebuild(); off += 2 * (was - tip); }
  return mx;
}
// 마지막 남은 얼음까지 모두 날아간다
EXPORT(vanish) void vanish(void) { const int was = tip; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) if (at[ID(a, b)]) lose(ID(a, b)); rebuild(); off += 2 * (was - tip); }

EXPORT(stat) double stat(int i) {
  switch (i) { case 0: return tip; case 1: return steps_; case 2: return nl; case 3: return R; case 4: return S; case 5: return tip + off; case 6: return split; case 11: return reach > tip ? reach : tip; case 12: return slim; case 13: return ngone;
    case 7: case 8: case 9: { double v = 0, n = 0, z = 0; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int c = ID(a, b); if (!at[c]) continue; int m = a + b == 0 ? 1 : (b == 0 || a == b) ? 6 : 12; n += m, v += m * (double)(zt[c] - (zb[c] > 0 ? zb[c] : 0)); if (zt[c] > z) z = zt[c]; } return i == 7 ? v : i == 8 ? n : z; }
    case 10: { float z = 1e9f; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int c = ID(a, b); if (at[c] && zt[c] < z) z = zt[c]; } return z; } }
  return 0;
}
// 그 자리에 닿는 수증기가 먼 곳의 몇 배인지. 결정 위를 고르면 거기서 가장 가까운 공기를 잰다
EXPORT(vapor) float vapor(int a, int b) {
  static const int W[6][2] = {{0, 1}, {-1, 1}, {-1, 0}, {0, -1}, {1, -1}, {1, 0}};
  for (int k = 0; k <= R; k++) { float s = 0; int n = 0, u = a + k, v = b - k; for (int g = 0; g < 6; g++) for (int q = 0; q < (k ? k : g < 1); q++) { int i = fold(u, v); if (ring(i) >= R) s += P[RHO], n++; else if (!at[i] && !inl[i]) s += d[i], n++; u += W[g][0], v += W[g][1]; } if (n) return s / n / P[RHO]; }
  return 1;
}

// ---------- 되돌리기 ----------
// 지금 모습을 한 덩어리로 적어 둔다: 머리 16칸, 수증기 전부, 얼음과 표면 칸마다 6개 값
static float *box; static int boxn;
EXPORT(pack) float *pack(void) {
  if (!box) box = grab((16 + NC * 7) * 4); float *o = box + 16; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) *o++ = d[ID(a, b)];
  int n = 0; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (!at[i] && !inl[i]) continue; o[0] = at[i] ? i : -i, o[1] = bm[i], o[2] = cm[i], o[3] = at[i] ? born[i] : fx[i], o[4] = zt[i], o[5] = zb[i]; o += 6, n++; }
  box[0] = n, box[1] = off, box[2] = split, box[3] = steps_, box[4] = d[ID(R + 1, 0)], box[5] = RA; boxn = o - box; return box;
}
EXPORT(packed) int packed(void) { return boxn; }
EXPORT(unpack) void unpack(void) {
  if (!box) box = grab((16 + NC * 7) * 4); for (int i = 0; i < NC; i++) at[i] = inl[i] = 0, bm[i] = cm[i] = born[i] = fx[i] = zt[i] = zb[i] = nb[i] = 0, open_[i] = 1, d[i] = e[i] = box[4];
  float *o = box + 16; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) d[ID(a, b)] = *o++;
  int n = (int)box[0]; for (int l = 0; l < n; l++, o += 6) { int s = o[0] > 0, i = (int)(s ? o[0] : -o[0]); at[i] = s, bm[i] = o[1], cm[i] = o[2], zt[i] = o[4], zb[i] = o[5]; if (s) born[i] = o[3]; else fx[i] = o[3]; }
  off = box[1], split = box[2], steps_ = (int)box[3], RA = (int)box[5]; rebuild();
}

// ---------- 그리기용 지도 ----------
// 격자를 매끈한 면으로 바꾼다. 한 팔의 반쪽(30도)만 만들고 나머지는 그리는 쪽에서 되비춘다.
// 가로는 팔을 따라간 거리, 세로는 팔에서 떨어진 거리. 칸마다 반정밀도 실수 넷:
//   [가장자리까지 거리, 두께 비율, 가장 높은 곳에서 내려온 깊이, 붙은 뒤 자란 길이]
// 높낮이가 큰 결정은 셋 더: [갈라진 판의 아래쪽 면 높이, 그 자리 비탈에서 나아가도 되는 정도], 그리고 절반 크기로 [둘레의 가장 높은 곳 넷], [둘레의 가장 낮은 곳 넷]
#define MG 4
static float S_[16];                                 // [0] 높낮이가 큰지 [1] 능선 [2] 볼록함 [3] 볼록함의 너비 [4] 잔무늬의 높이 [6] 능선을 섞는 너비 [7] 윤곽을 섞는 너비
EXPORT(shape) float *shape(void) { return S_; }
static inline uint16_t h16(float f) { union { float f; uint32_t i; } u = {.f = (f < 0 ? -f : f) * 1.92592994438723585e-34f}; return (uint16_t)(((u.i + 0x1000) >> 13) | (f < 0 ? 0x8000 : 0)); }
enum { C7, N7, W1, M1, O1, Z1, Q1, V1, E7, NCH };    // 윤곽, 윤곽의 무게, 얼음의 무게, 양, 붙은 때, 높이, 아래 높이, 붙은 때의 무게, 지금 남은 얼음의 윤곽
static float *rows, *sum, *cv, *ce, *ms, *bo, *zz, *qq, *own, *pm, *pd, *pt, *vx, *vy, *gw7, *gw1, *low, *low2; static uint16_t *T0_, *T1_, *T2_, *T3_, *T4_, *T5_; static int UM, VM; static float zmax;
#define X0(y) ({ int v_ = (int)((y - MG) * 1.7320508f) + MG - 9; v_ < 1 ? 1 : v_; })
// 둘레에서 가장 높은 곳: 2, 8, 32, 128칸 안의 가장 큰 값을 절반 크기의 지도에 담는다. 그리는 쪽은 빛이 벽을 뛰어넘지 않게 나아갈 거리를 여기서 정한다.
// 가까운 곳은 잘게, 먼 곳은 큰 덩이의 가장 큰 값으로 본다. sg 가 -1 이면 부호를 뒤집어 가장 낮은 곳을 담는다
static void wide_max(float *o, const float *m, int W, int V, int n) {
  for (int y = 0; y < V; y++) { const float *restrict r = m + y * W; float *restrict q = pt + y * W; for (int x = 0; x < W; x++) q[x] = r[x]; for (int k = 1; k <= n; k++) { for (int x = k; x < W; x++) q[x] = q[x] > r[x - k] ? q[x] : r[x - k]; for (int x = 0; x < W - k; x++) q[x] = q[x] > r[x + k] ? q[x] : r[x + k]; } }
  for (int y = 0; y < V; y++) { float *restrict q = o + y * W; const float *restrict r = pt + y * W; for (int x = 0; x < W; x++) q[x] = r[x]; for (int k = -n; k <= n; k++) { if (!k || y + k < 0 || y + k >= V) continue; const float *restrict z = pt + (y + k) * W; for (int x = 0; x < W; x++) q[x] = q[x] > z[x] ? q[x] : z[x]; } }
}
static void around(uint16_t *o, int NU, int NV, float sg) {
  const int W2 = (NU + 1) / 2, V2 = (NV + 1) / 2; int W = NU, V = NV; float *m = own;
  for (int c = 0, s = 0; c < 4; c++) {
    for (int z = 0; z < (c ? c > 1 ? 2 : 1 : 1); z++) {   // 덩이의 크기: 2, 4, 16, 64
      const int w = (W + 1) / 2, v = (V + 1) / 2; for (int y = 0; y < v; y++) for (int x = 0; x < w; x++) { const int a = 2 * x, b = 2 * y, e_ = a + 1 < W ? a + 1 : a, d_ = b + 1 < V ? b + 1 : b; float p = m[b * W + a], q = m[b * W + e_]; p = p > q ? p : q; q = m[d_ * W + a]; p = p > q ? p : q; q = m[d_ * W + e_]; pm[y * w + x] = p > q ? p : q; } W = w, V = v, m = pm; if (c || z) s++;
    }
    wide_max(pd, pm, W, V, c ? 2 : 1); for (int y = 0; y < V2; y++) { const float *r = pd + (y >> s) * W; uint16_t *q = o + y * W2 * 4 + c; for (int x = 0; x < W2; x++) q[x * 4] = h16(sg * r[x >> s]); }
  }
}
// 경계에 적어 둔 값에서 시작해 자리마다 가장 가까운 경계까지의 화살(vx, vy)을 퍼뜨린다
static void spread(int NU, int NV) {
  #define TRY(j, ox, oy) { float ax = vx[j] + (ox), ay = vy[j] + (oy), l = ax * ax + ay * ay; if (l < bst) bst = l, vx[i] = ax, vy[i] = ay; }
  for (int y = 1; y < NV - 1; y++) {
    for (int x = X0(y); x < NU - 1; x++) { int i = y * NU + x; float bst = vx[i] * vx[i] + vy[i] * vy[i]; TRY(i - 1, -1, 0) TRY(i - NU, 0, -1) TRY(i - NU - 1, -1, -1) TRY(i - NU + 1, 1, -1) }
    for (int x = NU - 2, x1 = X0(y); x >= x1; x--) { int i = y * NU + x; float bst = vx[i] * vx[i] + vy[i] * vy[i]; TRY(i + 1, 1, 0) }
  }
  for (int y = NV - 2; y > 0; y--) {
    for (int x = NU - 2, x1 = X0(y); x >= x1; x--) { int i = y * NU + x; float bst = vx[i] * vx[i] + vy[i] * vy[i]; TRY(i + 1, 1, 0) TRY(i + NU, 0, 1) TRY(i + NU + 1, 1, 1) TRY(i + NU - 1, -1, 1) }
    for (int x = X0(y); x < NU - 1; x++) { int i = y * NU + x; float bst = vx[i] * vx[i] + vy[i] * vy[i]; TRY(i - 1, -1, 0) }
  }
}
// 덮인 정도(c)가 절반을 지나는 곳을 경계로 보고 거리를 퍼뜨린다. 경계 칸의 정확한 위치에서 시작한다. 되비친 쪽의 경계는 언제나 더 멀어서 조각 안만 보면 된다
static void rim(const float *c, int NU, int NV) {
  for (int i = 0; i < NU * NV; i++) vx[i] = vy[i] = 1e4f;
  for (int y = 1; y < NV - 1; y++) for (int x = X0(y); x < NU - 1; x++) {
    int i = y * NU + x; float v = c[i] - .5f;
    if ((v > 0) == (c[i + 1] > .5f) && (v > 0) == (c[i - 1] > .5f) && (v > 0) == (c[i + NU] > .5f) && (v > 0) == (c[i - NU] > .5f)) continue;
    float gx = (c[i + 1] - c[i - 1]) * .5f, gy = (c[i + NU] - c[i - NU]) * .5f, g2 = gx * gx + gy * gy; if (g2 < 1e-8f) continue;
    float q = -v / g2; vx[i] = gx * q, vy[i] = gy * q; float l = vx[i] * vx[i] + vy[i] * vy[i]; if (l > 2) { float z = 1.4f / sq(l); vx[i] *= z, vy[i] *= z; }
  }
  spread(NU, NV);
}
// 그 자리에서 경계까지(안쪽이 양수)
static inline float inside(const float *c, int x, int y, int NU, int NV, float px) {
  const int i = y * NU + x; float r = sq(vx[i] * vx[i] + vy[i] * vy[i]) * px; if (r > 60) r = 60; float D = c[i] > .5f ? r : -r;
  if (r < 1.6f * (px < .5f ? 1 : 2 * px) && y > 0 && y < NV - 1 && x > 0 && x < NU - 1) {   // 가장자리 바로 곁은 덮인 정도에서 거리를 바로 얻어 톱니 없이 잇는다
    float gx = (c[i + 1] - c[i - 1]) * .5f, gy = (c[i + NU] - c[i - NU]) * .5f, g = sq(gx * gx + gy * gy); if (g > 1e-4f) { float v = (c[i] - .5f) / g * px, w = r < .8f ? 1 : (1.6f - r) / .8f; if (w < 0) w = 0; if (v < 3 && v > -3) D += w * (v - D); }
  }
  return D;
}
EXPORT(relief) int relief(int NU, int NV, float px) {
  if (!T1_ || NU > UM || NV > VM) {
    UM = NU, VM = NV; size_t f = (size_t)NU * NV * 4; cv = grab(f), ce = grab(f), ms = grab(f), bo = grab(f), zz = grab(f), qq = grab(f), own = grab(f), pm = grab(f), pd = grab(f), pt = grab(f), vx = grab(f), vy = grab(f);
    rows = grab(16 * NCH * NU * 4), sum = grab(NCH * NU * 4), gw7 = grab(2 * NU * 12 * 4), gw1 = grab(2 * NU * 12 * 4), low = grab(260 * 200 * 4), low2 = grab(260 * 200 * 4), T0_ = grab(f * 2), T1_ = grab(f), T2_ = grab((size_t)(NU + 1) * (NV + 1) * 2 + 64), T3_ = grab((size_t)(NU + 1) * (NV + 1) * 2 + 64), T4_ = grab(f / 2), T5_ = grab(f / 2); if (!T5_) return 0;
  }
  const float s1 = S_[6] > .7f * px ? S_[6] : .7f * px, s7 = S_[7] > s1 ? S_[7] : s1, k1 = 1 / (2 * s1 * s1), k7 = 1 / (2 * s7 * s7); int N = (int)(2.5f * s7) + 1; if (N > 5) N = 5;
  const int Nb = (int)(2.5f * s7 / .8660254f) + 1 > 6 ? 6 : (int)(2.5f * s7 / .8660254f) + 1;
  // 다듬는 창은 끝에서 0이 되게 한다. 뚝 끊으면 평평한 면에 칸마다 잔주름이 남는다
  const float c7 = ex_(-(N + .5f) * (N + .5f) * k7), r7 = ex_(-(Nb + .5f) * (Nb + .5f) * .75f * k7);
  for (int p = 0; p < 2; p++) for (int x = 0; x < NU; x++) { float X = (x + .5f - MG) * px - p * .5f, f = X - __builtin_floorf(X + .5f); for (int n = -N; n <= N; n++) { float q = n - f; const float w7 = ex_(-q * q * k7) - c7; gw7[(p * NU + x) * 12 + n + N] = w7 > 0 ? w7 : 0, gw1[(p * NU + x) * 12 + n + N] = ex_(-q * q * k1); } }
  zmax = 0; for (int b = 0; b <= H; b++) for (int a = b; a <= R - b && a + b <= tip; a++) { int i = ID(a, b); if (at[i] && zt[i] > zmax) zmax = zt[i]; }
  // 마르는 동안: 이번 묶음에서 사라진 칸까지 넣어 그리고, 지금 남은 얼음의 윤곽을 따로 재 둔다. 그리는 쪽은 두 윤곽 사이를 고르게 옮겨 가며 줄어드는 모습을 잇는다
  const float now = tip + off; const int far_ = reach > tip ? reach : tip, nch = ngone ? NCH : NCH - 1;
  if (ngone) for (int b = 0; b <= H; b++) for (int a = b; a <= R - b; a++) { int i = ID(a, b); if (gone[i] && gz[i] * slim > zmax) zmax = gz[i] * slim; }
  static float rb[6][1400]; int have = -100;          // 격자 한 줄을 그림의 가로 칸으로 옮겨 놓은 것을 16줄까지 들고 있는다
  for (int y = 0; y < NV; y++) {
    const float Y = (y + .5f - MG) * px, bf = Y / .8660254f; int b0 = (int)__builtin_floorf(bf + .5f), x0 = (int)(Y * 1.7320508f / px) + MG - 11; if (x0 < 0) x0 = 0;
    for (int b = b0 - Nb > have ? b0 - Nb : have + 1; b <= b0 + Nb; b++) {
      float *o = rows + (((b + 64) & 15) * NCH) * NU; const int par = b & 1, a0 = -8 - (b > 0 ? b / 2 : 0), n = (int)((NU - MG) * px) + 20; int xs = (int)(((b - Nb - 1) * .8660254f * 1.7320508f) / px) + MG - 13; if (xs < 0) xs = 0;
      for (int a = 0; a < n && a < 1400; a++) { int A = a + a0, i = fold(A, b), on = ring(i) <= R && at[i];
        if (ngone && !on && ring(i) <= R && gone[i]) { rb[0][a] = 1, rb[1][a] = gm[i], rb[2][a] = gn[i], rb[3][a] = gz[i] * slim, rb[4][a] = gb[i] * slim, rb[5][a] = 2; continue; }      // 2: 이번에 사라진 칸
        rb[0][a] = on; rb[1][a] = on ? cm[i] : 0; rb[2][a] = on ? born[i] : now + 1; rb[5][a] = on || (ring(i) <= R && inl[i]); rb[3][a] = on ? zt[i] : 0; rb[4][a] = on ? zb[i] : 0; }
      for (int x = xs; x < NU; x++) {
        const float X = (x + .5f - MG) * px - b * .5f; const int c = (int)__builtin_floorf(X + .5f) - a0; const float *g7 = gw7 + (par * NU + x) * 12, *g1 = gw1 + (par * NU + x) * 12; float v[NCH] = {0};
        for (int k = -N; k <= N; k++) { const int j = c + k; v[N7] += g7[k + N]; if (j < 0 || j >= n || rb[5][j] == 0) continue; const float g = g1[k + N] + 1e-9f; v[V1] += g, v[O1] += g * rb[2][j]; if (rb[0][j] == 0) continue; v[C7] += g7[k + N], v[E7] += rb[5][j] == 2 ? 0 : g7[k + N], v[W1] += g, v[M1] += g * rb[1][j], v[Z1] += g * rb[3][j], v[Q1] += g * rb[4][j]; }
        for (int h = 0; h < nch; h++) o[h * NU + x] = v[h];
      }
      have = b;
    }
    for (int i = 0; i < nch * NU; i++) sum[i] = 0;
    for (int b = b0 - Nb; b <= b0 + Nb; b++) { const float dy = b * .8660254f - Y, h7 = ex_(-dy * dy * k7) - r7, g7 = h7 > 0 ? h7 : 0, g1 = ex_(-dy * dy * k1) + 1e-9f, *o = rows + (((b + 64) & 15) * NCH) * NU; for (int h = 0; h < nch; h++) { const float g = h < W1 || h == E7 ? g7 : g1; float *restrict q = sum + h * NU; const float *restrict r = o + h * NU; for (int x = x0; x < NU; x++) q[x] += g * r[x]; } }
    for (int x = 0; x < NU; x++) { int i = y * NU + x; if (x < x0) { cv[i] = ce[i] = 0, ms[i] = bo[i] = zz[i] = qq[i] = 0; continue; } const float w = sum[W1 * NU + x], q = w > 0 ? 1 / w : 0; cv[i] = sum[C7 * NU + x] / (sum[N7 * NU + x] + 1e-20f); if (ngone) ce[i] = sum[E7 * NU + x] / (sum[N7 * NU + x] + 1e-20f); ms[i] = sum[M1 * NU + x] * q, bo[i] = sum[O1 * NU + x] / (sum[V1 * NU + x] + 1e-20f), zz[i] = w > 0 ? sum[Z1 * NU + x] * q : 0, qq[i] = sum[Q1 * NU + x] * q; }
  }
  if (ngone) { rim(ce, NU, NV); for (int y = 0; y < NV; y++) for (int x = 0; x < NU; x++) T5_[y * NU + x] = h16(x < X0(y) - 1 ? -40 : inside(ce, x, y, NU, NV, px)); }
  rim(cv, NU, NV);
  // 볼록함: 얼음이 넓게 찬 정도. 성긴 격자에서 흐려 두고 이어 읽는다
  const float sg = S_[3], st = sg / 3 > (far_ * 1.05f + 6 * sg + 8) / 250 ? sg / 3 : (far_ * 1.05f + 6 * sg + 8) / 250, lo = 3 * sg + 2 * st; int LW = (int)((far_ * 1.05f + 2 * lo) / st) + 3, LH = (int)((far_ * .62f + 2 * lo) / st) + 3; if (LW > 260) LW = 260; if (LH > 200) LH = 200;
  for (int y = 0; y < LH; y++) for (int x = 0; x < LW; x++) { float s = 0; for (int q = 0; q < 9; q++) { float X = (x + (q % 3 - 1) / 3.f) * st - lo, bf = ((y + (q / 3 - 1) / 3.f) * st - lo) / .8660254f, af = X - bf * .5f; int i = fold((int)__builtin_floorf(af + .5f), (int)__builtin_floorf(bf + .5f)); s += ring(i) <= R && (at[i] || gone[i]); } low[y * LW + x] = s / 9; }
  { const float kk = st * st / (2 * sg * sg); const int n = (int)(3 * sg / st) + 1; float g[40]; float t = 0; for (int i = -n; i <= n; i++) t += ex_(-i * i * kk); for (int i = 0; i <= n; i++) g[i] = ex_(-i * i * kk) / t;
    for (int y = 0; y < LH; y++) for (int x = 0; x < LW; x++) { float s = 0; for (int i = -n; i <= n; i++) { int q = x + i; if (q >= 0 && q < LW) s += g[iabs(i)] * low[y * LW + q]; } low2[y * LW + x] = s; }
    for (int y = 0; y < LH; y++) for (int x = 0; x < LW; x++) { float s = 0; for (int i = -n; i <= n; i++) { int q = y + i; if (q >= 0 && q < LH) s += g[iabs(i)] * low2[q * LW + x]; } low[y * LW + x] = s; } }
  float av = 0; int n = 0; for (int y = MG; y < NV; y += 3) for (int x = X0(y); x < NU; x += 3) { int i = y * NU + x; if (cv[i] > .9f) av += ms[i], n++; } av = n ? av / n : 1;
  for (int y = 0; y < NV; y++) for (int x = 0; x < NU; x++) {
    int i = y * NU + x; uint16_t *o = T0_ + i * 4; if (x < X0(y) - 1) { o[0] = h16(-40), o[1] = h16(1), o[2] = o[3] = 0; continue; }
    float m = ms[i] > 0 ? ms[i] / av : 1; m = m > 2.2f ? 2.2f + .3f * (m - 2.2f) : m; if (m > 2.8f) m = 2.8f;
    const float fx_ = ((x + .5f - MG) * px + lo) / st, fy_ = ((y + .5f - MG) * px + lo) / st; int qx = (int)fx_, qy = (int)fy_; if (qx > LW - 2) qx = LW - 2; if (qy > LH - 2) qy = LH - 2; const float ux = fx_ - qx, uy = fy_ - qy, *l = low + qy * LW + qx, t = (l[0] * (1 - ux) + l[1] * ux) * (1 - uy) + (l[LW] * (1 - ux) + l[LW + 1] * ux) * uy;
    float h = 1 + S_[1] * (m - 1) + S_[2] * (t - 1); h = h < .3f ? .3f * ex_((h - .3f) * 2) : h; ms[i] = h;
    const float D = inside(cv, x, y, NU, NV, px);
    o[0] = h16(D), o[1] = h16(h), o[2] = h16(zmax - (zz[i] > 0 ? zz[i] : zmax)), o[3] = h16(bo[i] > 0 ? now - bo[i] : -1);
  }
  if (S_[0] > 0) {
    const float ip = 1 / px; for (int i = 0; i < NU * NV; i++) { const float z = zz[i] + S_[4] * (ms[i] - 1), l = .12f * S_[4]; ms[i] = z > l ? z : l; own[i] = cv[i] > .5f ? ms[i] : 0; }   // 잔무늬까지 넣은 실제 표면의 높이
    for (int y = 0; y < NV; y++) for (int x = 0; x < NU; x++) {
      const int i = y * NU + x, l = x > X0(y) ? i - 1 : i, r = x < NU - 1 ? i + 1 : i, u = y < NV - 1 ? i + NU : i, n = y && x >= X0(y) ? i - NU : i; float k = 0, z = zz[i], b = qq[i];
      #define LEAN(j) if (cv[j] > .5f) { float v = zz[j] - z, w = qq[j] - b; v = v < 0 ? -v : v, w = w < 0 ? -w : w; if (w > v) v = w; if (v > k) k = v; }
      LEAN(l) LEAN(r) LEAN(u) LEAN(n) k *= ip; T1_[i * 2] = h16(b), T1_[i * 2 + 1] = h16(.8f / sq(1.3f + 1.6f * k * k));
    }
    around(T2_, NU, NV, 1); for (int i = 0; i < NU * NV; i++) own[i] = cv[i] > .5f ? -ms[i] : -6e4f; around(T3_, NU, NV, -1);
    // 판이 두 장으로 갈라진 결정: 갈라지기 전에 언 기둥까지의 거리(안쪽은 음수). 한 칸 줄여 적어 실제보다 멀다고 하는 일이 없게 한다
    if (split < 1e8f) {
      #define OLD(i) (cv[i] > .5f && bo[i] > 0 && bo[i] < split)
      for (int y = 0; y < NV; y++) for (int x = 0; x < NU; x++) { const int i = y * NU + x, m = OLD(i); vx[i] = vy[i] = x && y && x < NU - 1 && y < NV - 1 && (OLD(i - 1) != m || OLD(i + 1) != m || OLD(i - NU) != m || OLD(i + NU) != m) ? 0 : 1e4f; }
      spread(NU, NV); for (int i = 0; i < NU * NV; i++) { float r = (sq(vx[i] * vx[i] + vy[i] * vy[i]) - 1) * px; r = r < 0 ? 0 : r > 400 ? 400 : r; T4_[i] = h16(OLD(i) ? -r : r); }
    }
  }
  // 테두리 한 줄은 거리를 재지 못했으므로 바로 안쪽 값을 쓴다. 지도 밖을 읽을 때 이 값이 쓰인다
  for (int y = 0; y < NV; y++) for (int e = 0; e < 2; e++) { int i = (y * NU + (e ? NU - 1 : 0)), j = i + (e ? -1 : 1); for (int k = 0; k < 4; k++) T0_[i * 4 + k] = T0_[j * 4 + k]; T5_[i] = T5_[j]; T1_[i * 2] = T1_[j * 2], T1_[i * 2 + 1] = T1_[j * 2 + 1]; }
  for (int x = 0; x < NU; x++) for (int e = 0; e < 2; e++) { int i = (e ? NV - 1 : 0) * NU + x, j = i + (e ? -NU : NU); for (int k = 0; k < 4; k++) T0_[i * 4 + k] = T0_[j * 4 + k]; T5_[i] = T5_[j]; T1_[i * 2] = T1_[j * 2], T1_[i * 2 + 1] = T1_[j * 2 + 1]; }
  return 1;
}
EXPORT(map0) uint16_t *map0(void) { return T0_; }
EXPORT(map1) uint16_t *map1(void) { return T1_; }
EXPORT(map2) uint16_t *map2(void) { return T2_; }
EXPORT(map3) uint16_t *map3(void) { return T3_; }
EXPORT(map4) uint16_t *map4(void) { return T4_; }
EXPORT(map5) uint16_t *map5(void) { return T5_; }
EXPORT(peak) float peak(void) { return zmax; }
