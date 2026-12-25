/* Connects a Polar H10. The steps are the ones that already work in the muse project: ask the belt what it
   offers, then send back exactly those settings. */
class Belt {
  constructor(on) { this.on = on; this.beats = new Polar.RrBuffer({ windowSec: 60 }); this.wanted = false; }
  static get possible() { return !!navigator.bluetooth && window === window.top; }
  async pick() {
    this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [Polar.HR_SERVICE] }], optionalServices: [Polar.PMD_SERVICE] });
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
    const gatt = await this.device.gatt.connect();
    const heart = await (await gatt.getPrimaryService(Polar.HR_SERVICE)).getCharacteristic(Polar.HR_MEASUREMENT);
    await heart.startNotifications();
    heart.oncharacteristicvaluechanged = (e) => {
      const m = Polar.parseHeartRateMeasurement(e.target.value);
      for (const r of m.rr) this.beats.push(r);
      this.on.heart(Polar.breathSignal(this.beats.values(), { hz: Settle.HZ }));
    };
    const svc = await gatt.getPrimaryService(Polar.PMD_SERVICE);
    const ctl = await svc.getCharacteristic(Polar.PMD_CONTROL), data = await svc.getCharacteristic(Polar.PMD_DATA);
    let waiting = null;
    ctl.oncharacteristicvaluechanged = (e) => {
      const r = Polar.parseControlResponse(e.target.value);
      if (r && r.isResponse && waiting && r.command === waiting.cmd) { waiting.done(r); waiting = null; }
    };
    await ctl.startNotifications();
    const ask = async (cmd, bytes, ms) => {
      const answer = new Promise((done) => { waiting = { cmd, done }; setTimeout(() => done(null), ms); });
      await ctl.writeValue(bytes); return answer;
    };
    const offered = await ask(Polar.PMD_CMD_GET_SETTINGS, Polar.buildGetSettingsCommand(Polar.PMD_TYPE_ACC), 2500);
    const settings = offered && offered.settings, recent = [];
    data.oncharacteristicvaluechanged = (e) => {
      const f = Polar.decodeAccFrame(e.target.value);
      if (!f) return;
      recent.push(...f.samples); recent.splice(0, recent.length - 50);
      const g = Polar.looksLikeGravity(recent);                         // a wrong reading looks smooth; gravity gives it away
      if (g && g.ok) this.on.data(f.samples, this.hz);
    };
    await data.startNotifications();
    try { await ctl.writeValue(Polar.buildStopCommand()); await new Promise((r) => setTimeout(r, 250)); } catch (e) { /* nothing was running */ }
    const include = Polar.accStartSettingIds(settings);
    let code = "no answer";
    for (const p of Polar.accParamCandidates(settings).slice(0, 6)) {
      const r = await ask(Polar.PMD_CMD_START, Polar.buildAccStartCommand({ ...p, include }), 1200);
      if (r && !r.errorCode) { this.hz = p.sampleRate; return; }
      code = r ? r.errorCode : "no answer";
    }
    throw new Error(`The belt connected but wouldn't send movement (code ${code}).`);
  }
  stop() { this.wanted = false; try { this.device.gatt.disconnect(); } catch (e) { /* already closed */ } }
}
