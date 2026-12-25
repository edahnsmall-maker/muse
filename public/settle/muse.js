/* The Muse headband. It never decides how settled the dust is; the breath does. It adds two things:
     fidget  0..1   the head moved just now. Close to a direct measurement.
     busy   -1..1   fast brain and face-muscle activity against this person's own first minute. A loose guess.
   With no belt on, its pulse sensor also gives a rougher breath. */
class Head {
  constructor() { this.reset(); }
  reset() {
    this.fidget = 0; this.steps = []; this.pos = null; this.moved = false; this.heard = { imu: false, eeg: false, ppg: false };
    this.eeg = [[], [], [], []]; this.fresh = 0; this.first = []; this.base = null; this.aim = 0; this.busy = 0; this.good = 0;
    this.pulse = []; this.count = 0; this.newPulse = 0; this.beat = null; this.rate = null; this.odd = 0; this.sent = 0; this.out = [];
  }
  onMove(samples) {
    this.heard.imu = true;
    for (const s of samples) {
      if (!this.pos) { this.pos = { ...s }; continue; }
      const step = Math.hypot(s.x - this.pos.x, s.y - this.pos.y, s.z - this.pos.z);
      for (const k of ["x", "y", "z"]) this.pos[k] += (s[k] - this.pos[k]) * 0.25;
      this.steps.push(step); if (this.steps.length > 1000) this.steps.shift();
      if (this.steps.length % 50 === 1 || !this.still) this.still = Math.max(3, [...this.steps].sort((a, b) => a - b)[this.steps.length >> 1]);
      // Still is whatever this head usually does, so the sensor's exact scale doesn't matter.
      if (this.steps.length > 100) this.fidget = Math.max(this.fidget, Math.min(1, Math.max(0, step / this.still - 4.5) / 12));
    }
  }
  onBrain(ch, uv) {
    this.heard.eeg = true;
    const e = this.eeg[ch]; e.push(...uv); if (e.length > 256) e.splice(0, e.length - 256);
    if (ch !== 2 || (this.fresh += uv.length) < 128 || e.length < 256 || this.eeg[1].length < 256) return;
    this.fresh = 0;
    const a = this.eeg[1], b = this.eeg[2], ok = [a, b].filter((x) => !DSP.isFlat(x) && !DSP.isArtifact(x));
    this.good += ((ok.length ? 1 : 0) - this.good) * 0.1;
    const jaw = DSP.isFlat(a) || DSP.isFlat(b) ? 0 : DSP.classifyArtifact(a, b, 256).jaw;
    if (!ok.length) { if (jaw > 0.4 && this.base) this.aim = 0.8; return; }           // blinks and bumps are left out
    const x = ok.reduce((s, w) => { const p = DSP.bandPowers(w, 256); return s + Math.log((p.beta + 1e-9) / (p.alpha + p.theta + 1e-9)); }, 0) / ok.length;
    this.mean = this.mean == null ? x : this.mean + (x - this.mean) * 0.08;
    if (!this.base) {
      this.first.push(x); if (this.first.length < 80) return;
      const s = [...this.first].sort((p, q) => p - q), mid = s[40];
      this.base = { mid, spread: Math.max(0.15, s.map((v) => Math.abs(v - mid)).sort((p, q) => p - q)[40]) };
    }
    this.aim = Math.max(-1, Math.min(1, Math.tanh((this.mean - this.base.mid) / (1.5 * this.base.spread)) + jaw * 0.6));
  }
  // Pulse in, heart rate out 10 times a second: it rises on the in-breath and falls on the out-breath.
  onPulse(v) {
    this.heard.ppg = true; this.pulse.push(...v); this.count += v.length; this.newPulse += v.length;
    if (this.pulse.length > 512) this.pulse.splice(0, this.pulse.length - 512);
    if (this.newPulse < 32 || this.pulse.length < 256) return;
    this.newPulse = 0;
    const from = (this.count - this.pulse.length) / 64;
    for (const b of DSP.detectBeats(this.pulse, 64)) {
      const t = from + b;
      if (t > this.count / 64 - 0.5 || (this.beat != null && t < this.beat + 0.3)) continue;
      if (this.beat == null) { this.beat = this.sent = t; continue; }
      const gap = t - this.beat, was = this.rate, r = 60 / gap; this.beat = t;
      if (gap > 2 || (was && Math.abs(r - was) / was > 0.25 && ++this.odd < 4)) { this.fill(t, was); continue; }   // a missed or doubled beat
      this.odd = 0; this.rate = r; this.fill(t, was || r, r);
    }
  }
  fill(t, a, b = a) { const from = this.sent; while (this.sent + 0.1 <= t) { this.sent += 0.1; if (a) this.out.push({ x: 10 * (a + (b - a) * (this.sent - from) / (t - from)), y: 0, z: 0 }); } }
  take() { const o = this.out; this.out = []; return o; }
  tick(dt) { this.fidget *= Math.exp(-dt / 1.6); this.busy += (this.aim - this.busy) * (1 - Math.exp(-dt / 5)); }
}

class Muse {
  constructor(head, on) { this.head = head; this.on = on; this.wanted = false; }
  async pick() {
    this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [DSP.MUSE_SERVICE] }] });
    this.wanted = true;
    this.device.addEventListener("gattserverdisconnected", () => { if (this.wanted) { this.on.lost(); this.retry(1); } });
    await this.open();
  }
  retry(n) {
    if (!this.wanted) return;
    if (n > 8) return this.on.gone();
    setTimeout(() => this.wanted && this.open().then(() => this.on.back(), () => this.retry(n + 1)), 1500 * n);
  }
  async open() {
    const svc = await (await this.device.gatt.connect()).getPrimaryService(DSP.MUSE_SERVICE);
    const ctl = await svc.getCharacteristic(DSP.CONTROL_CHARACTERISTIC); await ctl.startNotifications();
    // One at a time: the headband refuses requests that overlap.
    const listen = async (id, use) => { const c = await svc.getCharacteristic(id); await c.startNotifications(); c.oncharacteristicvaluechanged = (e) => { const v = e.target.value; use(new Uint8Array(v.buffer, v.byteOffset + 2, v.byteLength - 2)); }; };
    for (let i = 0; i < 4; i++) await listen(DSP.EEG_CHARACTERISTICS[i], (b) => this.head.onBrain(i, DSP.samplesToMicrovolts(DSP.decode12Bit(b))));
    let pulse = true;
    try { await listen(DSP.PPG_CHARACTERISTICS[1], (b) => this.head.onPulse(DSP.decode24Bit(b))); } catch (e) { pulse = false; }
    for (const id of DSP.MUSE_IMU_CANDIDATES) { try { await listen(id, (b) => this.head.onMove(DSP.decodeMuseImu(b))); break; } catch (e) { /* try the next, or do without */ } }
    const go = async (preset) => { for (const c of ["h", preset, "s", "d"]) await ctl.writeValue(DSP.encodeCommand(c)); };
    if (pulse) { try { await go("p50"); return; } catch (e) { /* older headband: brain sensors only */ } }
    await go("p21");
  }
  stop() { this.wanted = false; try { this.device.gatt.disconnect(); } catch (e) { /* already closed */ } }
}
