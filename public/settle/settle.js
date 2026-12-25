{
  const $ = (id) => document.getElementById(id), keep = { get(k) { try { return localStorage.getItem("settle." + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem("settle." + k, v); } catch (e) { /* private window */ } } };
  const breath = new Settle.Breath(), sample = new Settle.SampleBelt(), head = new Head();
  let dust, belt = null, muse = null, mode = null, due = 0, held = 0, press = 0, last = 0, woke = 0, began = 0, note = "", lost = "", lock = null;
  const say = (s) => { if (s !== note) $("line").textContent = note = s; };
  const pressed = (sel, key, v) => document.querySelectorAll(sel).forEach((b) => b.setAttribute("aria-pressed", b.dataset[key] === String(v)));

  const start = (m) => {
    mode = m; breath.reset(); if (m !== "live") head.reset(); lost = ""; due = 0; woke = began = performance.now();
    if (m === "sample") { sample.mood = "ordinary"; pressed("#moods button", "mood", "ordinary"); breath.sign = 1; breath.manual = true; }
    if (m === "finger") { breath.sign = 1; breath.manual = true; held = 0; press = 0; }
    if (m === "live") { const s = belt ? Number(keep.get("sign")) : 1; breath.manual = !!s; if (s) breath.sign = s; }
    document.body.classList.add("on"); $("views").hidden = $("gear").hidden = false; $("moods").hidden = m !== "sample"; $("flip").hidden = !(m === "live" && belt); $("headrow").hidden = m === "finger" || (m === "live" && !muse);
    navigator.wakeLock?.request("screen").then((l) => { lock = l; }, () => {});
  };
  const stop = () => {
    belt?.stop(); muse?.stop(); belt = muse = null; mode = null; ready(); say(""); document.body.classList.remove("on", "quiet"); $("views").hidden = $("gear").hidden = $("moods").hidden = $("panel").hidden = true; $("gear").setAttribute("aria-expanded", "false");
    lock?.release().catch(() => {}); lock = null;
  };

  const where = (t) => { $("where").textContent = t; };
  const ready = () => {
    const can = Belt.possible, any = belt || muse;
    $("belt").hidden = !can || !!belt; $("muse").hidden = !can || !!muse; $("begin").hidden = !any; $("sample").hidden = $("finger").hidden = !!any;
    $("sample").className = can ? "plain" : "";
    where(!can ? "The belt and Muse connect in Chrome on a computer or Android phone, from this page's own web address."
      : belt && muse ? "Belt and Muse connected." : belt ? "Belt connected. Add the Muse, or begin." : muse ? "Muse connected. Add the belt for a much clearer breath, or begin." : "Use the belt, the Muse or both. The belt reads your breath best.");
  };
  $("sample").onclick = () => start("sample"); $("finger").onclick = () => start("finger"); $("begin").onclick = () => start("live"); $("stop").onclick = () => stop();
  const link = async (name, device, set) => {
    for (const b of ["belt", "muse", "begin"]) $(b).disabled = true; where("Connecting…");
    let problem = "";
    try { await device.pick(); set(device); }
    catch (e) { device.stop(); problem = e.name === "NotFoundError" ? `No ${name} was chosen. ${name === "belt" ? "Put it on first, since it only wakes up on skin." : "Turn it on first, and close the Muse app on your phone."}` : e.message; }
    for (const b of ["belt", "muse", "begin"]) $(b).disabled = false; ready(); if (problem) where(problem);
  };
  const on = (name) => ({ lost: () => { lost = name; }, back: () => { if (lost === name) lost = ""; }, gone: () => { stop(); where(`The ${name} stopped answering. Check that it's on snugly, then connect again.`); } });
  $("belt").onclick = () => link("belt", new Belt({ ...on("belt"), data: (s, hz) => { if (mode === "live") breath.pushBelt(s, hz); }, heart: (h) => { if (mode === "live") breath.orient(h); } }), (d) => { belt = d; });
  $("muse").onclick = () => { head.reset(); return link("Muse", new Muse(head, on("Muse")), (d) => { muse = d; }); };
  ready();
  document.querySelectorAll("#moods button").forEach((b) => { b.onclick = () => { sample.mood = b.dataset.mood; pressed("#moods button", "mood", b.dataset.mood); }; });
  const show = (v) => { dust.view = v; pressed("#views button", "view", v); keep.set("view", v); };
  document.querySelectorAll("#views button").forEach((b) => { b.onclick = () => show(+b.dataset.view); });
  $("gear").onclick = () => { const h = $("panel").hidden = !$("panel").hidden; $("gear").setAttribute("aria-expanded", String(!h)); };
  $("sense").value = keep.get("sense") || 1; breath.sensitivity = +$("sense").value;
  $("sense").oninput = (e) => { breath.sensitivity = +e.target.value; keep.set("sense", e.target.value); };
  $("flip").onclick = () => { breath.sign *= -1; breath.manual = true; keep.set("sign", breath.sign); };
  $("again").onclick = () => { breath.reset(); };
  $("full").hidden = !document.fullscreenEnabled; $("full").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

  // Hold while breathing in, let go while breathing out.
  const view = $("view"), down = (on) => (e) => { press = on; if (on && mode === "finger") e.preventDefault(); };
  view.addEventListener("pointerdown", down(1)); for (const k of ["pointerup", "pointercancel", "blur"]) addEventListener(k, down(0));
  addEventListener("keydown", (e) => { if (e.code === "Space" && mode === "finger" && e.target.tagName !== "BUTTON") { press = 1; e.preventDefault(); } }); addEventListener("keyup", (e) => { if (e.code === "Space") press = 0; });
  for (const k of ["pointermove", "pointerdown", "keydown"]) addEventListener(k, () => { woke = performance.now(); });
  view.addEventListener("contextmenu", (e) => e.preventDefault());

  const words = (now_) => {
    if (!mode) return "";
    if (lost) return `Lost the ${lost}. Reconnecting…`;
    if (mode === "live" && breath.axis < 0) {
      if ((now_ - began) / 1000 < (belt ? 30 : 60)) return belt ? "Sit as you normally would. Finding your breath…" : "Finding your breath from your pulse. This takes about half a minute.";
      return belt ? "I can't see your breath yet. Try the belt a little lower or snugger." : "The Muse can't pick out your breath. Your head movement still shows, and the belt would do better.";
    }
    if (!breath.usual) return `${mode === "finger" ? "Hold as you breathe in, let go as you breathe out" : "Learning your usual breath"}: ${breath.learned} of ${Settle.LEARN}`;
    if (mode === "sample") return { ordinary: "A made-up breath. Try changing it.", softer: breath.target > 0.4 ? "Longer, softer breaths. The dust settles." : "Breathing softer. It waits for three breaths.", abrupt: breath.target < -0.4 ? "Short, abrupt breaths. The dust stirs." : "Breathing abruptly. It waits for three breaths." }[sample.mood];
    return "";
  };
  const trace = $("trace").getContext("2d");
  const readings = () => {
    const u = breath.usual, w = trace.canvas.width = trace.canvas.clientWidth * 2, h = trace.canvas.height = 152, xs = breath.cycles.wave.slice(-300), top = breath.cycles.amp * 1.8 || 1;
    trace.strokeStyle = "#ffc36b"; trace.lineWidth = 4; trace.lineJoin = "round"; trace.beginPath(); xs.forEach((v, i) => trace.lineTo(w - (xs.length - i) * w / 300, h / 2 - Math.max(-1, Math.min(1, breath.sign * v / top)) * h * 0.46)); trace.stroke();
    $("usual").textContent = u ? u.sec.toFixed(1) + " s" : "learning"; $("lately").textContent = breath.recentSec ? breath.recentSec.toFixed(1) + " s" : "–";
    if (!$("headrow").hidden) { $("still").textContent = head.fidget > 0.12 ? "moving" : "still"; $("mind").textContent = mode === "live" && head.good < 0.3 ? "poor contact" : mode === "live" && !head.base ? "learning" : head.busy > 0.3 ? "busier" : head.busy < -0.3 ? "quieter" : "usual"; }
    $("state").textContent = breath.level > 0.6 ? "settled" : breath.level > 0.15 ? "settling" : breath.level < -0.15 ? "stirred" : "floating";
  };

  let slow = 0, ticks = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    // Data keeps its own clock, 10 steps a second.
    due += dt; while (due >= 0.1) {
      due -= 0.1;
      if (mode === "sample") { if (!breath.usual) for (let i = 0; i < 1100 && !breath.usual; i++) breath.pushBelt(sample.read(5)); breath.pushBelt(sample.read(5)); head.aim = { ordinary: 0, softer: -0.7, abrupt: 0.8 }[sample.mood]; if (sample.mood === "abrupt" && Math.random() < 0.02) head.fidget = 0.8; }
      if (mode === "live" && muse) { const h = head.take(); if (!belt && h.length) breath.pushBelt(h, Settle.HZ); }
      if (mode === "finger") { held += ((press ? 1 : -1) - held) * 0.09; breath.pushWave(held); }
      if (++ticks % 3 === 0) { say(words(now)); if (!$("panel").hidden) readings(); }
    }
    breath.quiet = !mode || (lost && (lost === "belt" || !belt)); head.tick(dt);
    let level = breath.tick(dt), now_ = mode === "finger" && breath.cycles.n < 20 ? 0 : breath.now;
    if (!mode) { level = 0.5 - 0.62 * Math.cos(now / 9000); now_ = Math.sin(now / 1100); }      // the title screen drifts between the two by itself
    dust.step(dt, level, now_, mode && mode !== "finger" ? head.busy : 0, mode && mode !== "finger" ? head.fidget : 0); dust.paint();
    document.body.classList.toggle("quiet", !!mode && mode !== "sample" && !!breath.usual && !lost && $("panel").hidden && now - woke > 5000);
    // A slower machine gets fewer specks.
    slow = slow * 0.97 + (dt > 0.03 ? 0.03 : 0); if (slow > 0.6 && dust.n > 16000 && !self.testing) { dust.n = Math.round(dust.n * 0.8); slow = 0; }
  };
  try {
    dust = new Dust(view); dust.gentle = matchMedia("(prefers-reduced-motion: reduce)").matches;
    show(Math.min(2, Math.max(0, +keep.get("view") || 0))); addEventListener("resize", () => dust.resize());
    document.addEventListener("visibilitychange", () => { if (!document.hidden && mode) navigator.wakeLock?.request("screen").then((l) => { lock = l; }, () => {}); });
    self.settling = { dust, breath, sample, head, start };
    if (!self.testing) requestAnimationFrame(frame); else self.frame = frame;
  } catch (e) { $("where").textContent = e.message; }
}
