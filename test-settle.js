// Settling: breath tracking on a made-up belt, and the belt connection replayed from real H10 recordings.
const assert = require('assert'), fs = require('fs'), path = require('path');
globalThis.Polar = require('./public/polar.js');
const load = (f, tail = '') => (0, eval)(fs.readFileSync(path.join(__dirname, 'public/settle', f), 'utf8') + tail);
load('core.js'); const { Breath, SampleBelt } = globalThis.Settle;
const run = (b, s, mood, sec) => { s.mood = mood; for (let i = 0; i < sec * 10; i++) { b.pushBelt(s.read(5)); b.tick(0.1); } return b.level; };
const b = new Breath(), s = new SampleBelt();
assert(Math.abs(run(b, s, 'ordinary', 120)) < 0.3, 'ordinary breathing leaves the dust alone');
assert.notStrictEqual(b.axis, 2, 'the axis that swings twice per breath is not chosen');
assert(run(b, s, 'softer', 60) > 0.7, 'longer breathing settles');
assert(Math.abs(run(b, s, 'ordinary', 60)) < 0.3, 'and it comes back');
assert(run(b, s, 'abrupt', 40) < -0.6, 'abrupt breathing stirs');
// ---- The Muse: made-up signals in the headband's own packet format, through the real connection code.
async function testMuse(assert, load) {
  globalThis.DSP = require('./public/dsp.js'); const { Head, Muse } = load('muse.js', ';({ Head, Muse })');
  const chars = {}, writes = [];
  const char = (id) => (chars[id] = chars[id] || { id, async startNotifications() { this.on = true; }, async writeValue(v) { writes.push(new TextDecoder().decode(v.slice(1)).trim()); } });
  const svc = { getCharacteristic: async (id) => char(id) }, gatt = { connect: async () => gatt, disconnect() {}, getPrimaryService: async () => svc };
  navigator.bluetooth.requestDevice = async () => ({ gatt, addEventListener() {} });
  const head = new Head(); await new Muse(head, {}).pick();
  assert.deepStrictEqual(writes, ['h', 'p50', 's', 'd']);
  const send = (id, bytes) => char(id).oncharacteristicvaluechanged({ target: { value: new DataView(Uint8Array.from([0, 0, ...bytes]).buffer) } });
  const pack12 = (uv) => { const o = [], r = uv.map((v) => Math.max(0, Math.min(4095, Math.round(v / 0.48828125) + 2048))); for (let i = 0; i < 12; i += 2) o.push(r[i] >> 4, ((r[i] & 15) << 4) | (r[i + 1] >> 8), r[i + 1] & 255); return o; };
  const { Breath } = globalThis.Settle, b = new Breath(); let e = 0, m = 0, p = 0, beatAt = 0, phase = 0, t = 0, ph = 0, most = 0; const noise = (a) => (Math.random() + Math.random() + Math.random() - 1.5) * a;
  // sec: breath length. fast: strength of fast brain waves. shake: is the head moving?
  const go = (len, sec, fast, shake) => {
    most = 0;
    for (const end = t + len; t < end; t += 0.05) {
      while (e < t) { for (let c = 0; c < 4; c++) { const w = []; for (let i = 0; i < 12; i++) { const q = e + i / 256; w.push(8 * Math.sin(63 * q) + 6 * Math.sin(38 * q + c) + fast * Math.sin(126 * q + c) + noise(8)); } send(DSP.EEG_CHARACTERISTICS[c], pack12(w)); } e += 12 / 256; }
      while (p < t) { const o = []; for (let i = 0; i < 6; i++) { ph += 1 / 64 / sec; phase += (1 / 64) * (62 + 4 * Math.sin(2 * Math.PI * ph)) / 60; const f = phase % 1, v = Math.round(60000 + 900 * Math.exp(-(((f - 0.3) / 0.1) ** 2)) + 250 * Math.exp(-(((f - 0.62) / 0.12) ** 2)) + noise(60)); o.push(v >> 16, (v >> 8) & 255, v & 255); } send(DSP.PPG_CHARACTERISTICS[1], o); p += 6 / 64; }
      while (m < t) { const o = []; for (let i = 0; i < 3; i++) for (const g of [0, 0, 1000]) { const v = Math.round((g + noise(4) + (shake ? 120 * Math.sin((m + i / 52) * 14) : 0)) * 16.384) & 65535; o.push(v >> 8, v & 255); } send(DSP.MUSE_IMU_CANDIDATES[0], o); m += 3 / 52; }
      const h = head.take(); if (h.length) b.pushBelt(h, 10); b.tick(0.05); head.tick(0.05); most = Math.max(most, head.fidget);
    }
    return { level: +b.level.toFixed(2), busy: +head.busy.toFixed(2), most: +most.toFixed(2), usual: b.usual && +b.usual.sec.toFixed(1), lately: b.recentSec && +b.recentSec.toFixed(1) };
  };
  const usual = go(150, 6, 6, false), soft = go(100, 9, 2, false), quick = go(80, 4, 14, false), shaken = go(1, 6, 6, true);
  if (process.env.SHOW) console.log({ usual, soft, quick, shaken, good: head.good });
  assert(Math.abs(usual.usual - 6) < 0.6, 'the pulse gives the breath'); assert(usual.most < 0.15, 'a still head reads as still'); assert(Math.abs(usual.level) < 0.4);
  assert(soft.level > 0.6 && soft.busy < -0.3, 'longer breath and quieter mind'); assert(quick.level < -0.5 && quick.busy > 0.3, 'shorter breath and busier mind'); assert(shaken.most > 0.6, 'a fidget shows at once');
}
(async () => {
  globalThis.window = globalThis; globalThis.top = globalThis;
  const Belt = load('belt.js', ';Belt'), fx = require('./fixtures/h10-acc-frames.js'); let data;
  const send = (c, h) => c.oncharacteristicvaluechanged({ target: { value: fx.toView(h) } });
  const ctl = { async startNotifications() {}, async writeValue(v) {
    setTimeout(() => send(ctl, v[0] === 1 ? fx.accSettingsRaw : v[0] === 2 ? fx.startAcceptedRaw : fx.stopNothingRunningRaw), 2);
    if (v[0] === 2) setTimeout(() => fx.frames.forEach((f) => send(data, f)), 10); } };
  data = { async startNotifications() {} };
  const gatt = { connect: async () => gatt, disconnect() {}, getPrimaryService: async (sv) => ({ getCharacteristic: async (c) => (sv === Polar.HR_SERVICE ? { async startNotifications() {} } : c === Polar.PMD_CONTROL ? ctl : data) }) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: { requestDevice: async () => ({ gatt, addEventListener() {} }) } } });
  const got = []; let rate;
  await new Belt({ data: (x, hz) => { got.push(...x); rate = hz; }, heart() {} }).pick(); await new Promise((r) => setTimeout(r, 60));
  assert.strictEqual(rate, 50); assert.strictEqual(got.length, 216); assert(Polar.looksLikeGravity(got).ok);
  await testMuse(assert, load);
  console.log('test-settle: all passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
