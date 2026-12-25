/* Turns belt movement into one slow number, "level":
     -1 stirred   0 ordinary   +1 settled
   Everything is compared with this person's own first breaths, never with a fixed ideal.
   No page code in here, so it can be tested on its own (test.mjs). */
(function (root) {
  const HZ = 10;
  const LEARN = 8;     // breaths used to learn what is ordinary for this person
  const LOOK = 5;      // recent breaths compared with it; the middle one decides, so 1 or 2 odd breaths change nothing
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  // Finds breaths in a wave that swings round zero. Top of one breath to top of the next.
  class Cycles {
    constructor(onBreath) { this.onBreath = onBreath; this.power = 0; this.n = 0; this.up = true; this.hi = this.lo = null; this.lastTop = null; this.wave = []; }
    push(t, y) {
      this.n++;
      this.power += (y * y - this.power) * Math.max(1 / this.n, 1 / (20 * HZ));
      this.amp = Math.sqrt(this.power * 2) || 1e-6;
      this.wave.push(y); if (this.wave.length > 60 * HZ) this.wave.shift();
      if (!this.hi || y > this.hi.y) this.hi = { t, y };
      if (!this.lo || y < this.lo.y) this.lo = { t, y };
      const turn = this.amp * 0.6;
      if (this.up && this.hi.y - y > turn) {
        this.up = false;
        const top = this.hi; this.lo = { t, y };
        if (this.lastTop) {
          const sec = top.t - this.lastTop.t, seg = this.wave.slice(-Math.max(8, Math.round((t - this.lastTop.t) * HZ)));
          const steps = seg.slice(1).map((v, i) => Math.abs(v - seg[i]));
          const avg = steps.reduce((a, b) => a + b, 0) / steps.length;
          if (sec > 1.4 && sec < 45) this.onBreath({ t: top.t, sec, size: top.y - this.bottom, sharp: Math.max(...steps) / (avg || 1) });
        }
        this.lastTop = top;
      } else if (!this.up && y - this.lo.y > turn) { this.up = true; this.bottom = this.lo.y; this.hi = { t, y }; }
    }
  }

  class Breath {
    constructor() { this.sensitivity = 1; this.sign = 1; this.manual = false; this.reset(); }
    reset() {
      this.t = 0; this.block = [0, 0, 0, 0]; this.fast = null; this.mid = null; this.slow = null;
      this.axes = [[], [], []]; this.axis = -1; this.locked = false; this.nextCheck = 15;
      this.breaths = []; this.usual = null; this.level = 0; this.target = 0; this.lastPush = -9;
      this.cycles = new Cycles((b) => this.breath(b));
    }
    // Belt samples: {x, y, z} in thousandths of gravity.
    pushBelt(samples, hz = 50) {
      const per = Math.round(hz / HZ);
      for (const s of samples) {
        const b = this.block; b[0] += s.x; b[1] += s.y; b[2] += s.z;
        if (++b[3] < per) continue;
        const v = [b[0] / per, b[1] / per, b[2] / per]; this.block = [0, 0, 0, 0]; this.t += 1 / HZ;
        if (!this.slow) { this.fast = [...v]; this.mid = [...v]; this.slow = [...v]; }
        for (let a = 0; a < 3; a++) {
          this.fast[a] += (v[a] - this.fast[a]) * 0.33;                 // drops heartbeat and tremor
          this.mid[a] += (this.fast[a] - this.mid[a]) * 0.33;
          this.slow[a] += (v[a] - this.slow[a]) / (Math.min(this.t, 12) * HZ + 1); // follows gravity and posture
          this.axes[a].push(this.mid[a] - this.slow[a]);
          if (this.axes[a].length > 45 * HZ) this.axes[a].shift();
        }
        if (!this.locked && this.t >= this.nextCheck) this.choose();
        if (this.axis >= 0) this.wave(this.t, this.axes[this.axis].at(-1));
      }
    }
    /* Which direction of movement carries the breath. The biggest is not always right: an axis can swing twice
       per breath (seen on a real sit), so when a clear one is much slower, the slower one is the real breath. */
    choose() {
      this.nextCheck = this.t + 5;
      const seen = this.axes.map((xs, a) => {
        const w = xs.slice(-40 * HZ).slice(30), rms = Math.sqrt(w.reduce((s, v) => s + v * v, 0) / w.length);
        const p = root.Polar.dominantPeriod(w, { minLag: 2 * HZ, maxLag: Math.min(16 * HZ, w.length - 10), minCorrelation: 0.3 });
        return { a, rms, sec: p && p.lag / HZ };
      }).filter((s) => s.sec && s.rms > 1.2);
      if (!seen.length) return;
      const top = Math.max(...seen.map((s) => s.rms));
      const good = seen.filter((s) => s.rms > top * 0.25).sort((p, q) => q.rms - p.rms);
      const best = good.find((s) => s.sec > good[0].sec * 1.6) || good[0];
      if (best.a === this.axis) return;
      this.axis = best.a; this.breaths = []; this.usual = null;
      this.cycles = new Cycles((b) => this.breath(b));
      const xs = this.axes[best.a], n = xs.length;                      // go back over what was already recorded
      for (let i = 30; i < n - 1; i++) this.wave(this.t - (n - 1 - i) / HZ, xs[i]);
    }
    // Any ready-made breath wave (the finger), 10 times a second.
    pushWave(y) { this.t += 1 / HZ; this.wave(this.t, y); }
    wave(t, y) { this.lastPush = t; this.cycles.push(t, y); }
    breath(b) {
      const u = this.usual;
      if (u && u.size && b.size > u.size * 3.5) return;                 // shifting on the cushion, not breathing
      this.breaths.push(b); if (this.breaths.length > 400) this.breaths.shift();
      if (!u) {
        const f = this.breaths.slice(-LEARN);
        if (f.length < LEARN) return;
        const sec = median(f.map((x) => x.sec));
        this.usual = { sec, sharp: median(f.map((x) => x.sharp)), size: median(f.map((x) => x.size)),
          spread: clamp(2 * median(f.map((x) => Math.abs(Math.log(x.sec / sec)))), 0.09, 0.24) };
        this.locked = true; this.breaths = []; return;
      }
      const r = this.breaths.slice(-LOOK);
      if (r.length < 3) return;
      const longer = Math.log(median(r.map((x) => x.sec)) / u.sec) / u.spread;
      const smoother = u.sharp ? clamp(Math.log(u.sharp / median(r.map((x) => x.sharp))) / 0.35, -1, 1) : 0;
      const change = longer + 0.25 * smoother, real = Math.sign(change) * Math.max(0, Math.abs(change) - 0.4); // near ordinary counts as ordinary
      this.target = Math.tanh(this.sensitivity * real * 1.3);
    }
    tick(dt) {
      const goal = this.quiet ? 0 : this.target;
      this.level += (goal - this.level) * (1 - Math.exp(-dt / (goal < this.level ? 6 : 9)));
      return this.level;
    }
    get learned() { return this.usual ? LEARN : Math.min(LEARN, this.breaths.length); }
    get now() { const y = this.cycles.wave.at(-1) || 0; return this.cycles.n < 20 ? 0 : Math.tanh(this.sign * y / (this.cycles.amp * 0.9)); }
    get recentSec() { const r = this.breaths.slice(-LOOK); return r.length ? median(r.map((x) => x.sec)) : null; }
    // The heart speeds up on the in-breath, which tells which way round the belt is.
    orient(heart) {
      if (this.manual || this.axis < 0 || !heart || heart.length < 150) return;
      const own = this.axes[this.axis], n = Math.min(own.length, heart.length), a = own.slice(-n), h = heart.slice(-n);
      const p = root.Polar.dominantPeriod(a, { minLag: 20, maxLag: 160, minCorrelation: 0.3 });
      if (!p) return;
      let best = 0;
      for (let k = 0; k <= Math.min(25, p.lag * 0.25); k++) {
        let s = 0, x = 0, y = 0;
        for (let i = 0; i + k < n; i++) { s += a[i] * h[i + k]; x += a[i] ** 2; y += h[i + k] ** 2; }
        const r = s / Math.sqrt(x * y || 1); if (Math.abs(r) > Math.abs(best)) best = r;
      }
      if (Math.abs(best) > (Math.sign(best) === this.sign ? 0.3 : 0.5)) this.sign = Math.sign(best);
    }
  }

  // A made-up belt, so the whole path can be watched and tested without wearing one.
  class SampleBelt {
    constructor() { this.phase = 0; this.sec = 4.4; this.mood = "ordinary"; this.t = 0; this.next(); }
    next() { const m = { ordinary: [4.4, 0.04], softer: [6.2, 0.04], abrupt: [2.9, 0.16] }[this.mood]; this.sec = m[0] * (1 + (Math.random() * 2 - 1) * m[1]); }
    read(n) {
      const out = [];
      for (let i = 0; i < n; i++) {
        this.t += 0.02; this.phase += 0.02 / this.sec;
        if (this.phase >= 1) { this.phase -= 1; this.next(); }
        const p = this.phase, up = this.mood === "abrupt" ? 0.3 : 0.42;
        const w = p < up ? -Math.cos(Math.PI * p / up) : Math.cos(Math.PI * (p - up) / (1 - up));
        const e = () => (Math.random() - 0.5) * 3;
        out.push({ x: 120 + 9 * w + e(), y: -60 + 3 * w + e(), z: 985 + 11 * Math.cos(4 * Math.PI * p) + e() + 1.5 * Math.sin(this.t * 7) });
      }
      return out;
    }
  }
  root.Settle = { Breath, SampleBelt, HZ, LEARN, LOOK };
})(globalThis);
