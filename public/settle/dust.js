/* The dust. Every speck is moved on the graphics chip. Views: 0 body, 1 garden, 2 circle.
   Screen units: up is y, half the screen's height is 1. */
class Dust {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("This browser can't draw the dust. Try an up-to-date Chrome or Safari.");
    this.n = Math.min(innerWidth, innerHeight) < 500 ? 34000 : 52000;
    this.view = 0; this.t = 0; this.turn = [0, 0, 0]; this.level = 0; this.breath = 0; this.busy = 0; this.fidget = 0;
    this.build(); this.resize();
  }
  program(vs, fs, out) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, "#version 300 es\nprecision highp float;\n" + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    ["aState", "aSeed", "aRest", "aCorner"].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    if (out) gl.transformFeedbackVaryings(p, out, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  build() {
    const gl = this.gl;
    this.move = this.program(`
      in vec4 aState, aSeed, aRest; out vec4 vState;
      uniform float uT, uDt, uSettle, uStir, uBreath, uAspect, uScale, uBusy, uFidget; uniform vec3 uTurn; uniform int uView;
      float stream(vec2 p, float t){ p += 0.35*vec2(sin(p.y*1.9 + t*0.21), cos(p.x*1.7 - t*0.17));
        return sin(p.x*2.1 + t*0.23)*cos(p.y*1.8 - t*0.19) + 0.5*sin(p.x*4.3 - t*0.31 + 1.7)*cos(p.y*4.7 + t*0.27) + 0.25*sin(p.x*9.1 + t*0.5)*sin(p.y*8.3 - t*0.43 + 2.0); }
      vec2 flow(vec2 p, float t){ float e = 0.02, c = stream(p, t); return vec2(stream(p + vec2(0, e), t) - c, c - stream(p + vec2(e, 0), t))/e; }
      void main(){
        vec2 p = aState.xy, v = aState.zw, want = vec2(0); vec4 s = aSeed; float reply = 4.0;
        float mine = smoothstep(s.x*0.62, s.x*0.62 + 0.38, uSettle);           // each speck has its own moment to let go
        float stir = uStir*(0.35 + 0.65*s.w);
        vec2 own = (s.zx - 0.5)*(uView == 1 ? 0.9 : 1.2);                          // specks ride slightly different currents, so they never bunch into ropes
        vec2 air = flow(p*0.8 + own, uT), wild = flow(p*1.9 + 7.0 + own*0.8, uT*2.6);
        if (uView == 0) {
          if (s.y < 0.42) {                                                     // the seated figure
            vec2 h = aRest.xy; float belly = exp(-pow((h.y + 0.12)/0.24, 2.0));
            h.x *= 1.0 + 0.055*uBreath*belly; h.y += 0.008*uBreath*smoothstep(-0.3, 0.3, h.y);
            want = (h*uScale - p)*5.0; want *= min(1.0, 0.9/max(length(want), 1e-3)); want += air*0.006 + wild*0.085*stir; reply = 7.0;
          } else if (s.y < 0.84) {                                              // the light: busy round the head, or resting in the belly
            float a = s.z*6.2832, q = sqrt(s.w), far = (1.0 + stir*(0.4 + 2.0*fract(s.x*37.0)))*(1.0 + max(uBusy, 0.0)*(0.15 + 0.9*fract(s.x*29.0)) + 0.22*min(uBusy, 0.0));
            float r1 = (0.145 + 0.10*q + 0.16*pow(fract(s.x*53.0), 3.0))*far, a1 = a + uTurn.x*(1.25 - q*0.6); vec2 head = vec2(0, 0.53) + r1*vec2(cos(a1), 0.92*sin(a1));
            float r2 = (0.01 + 0.085*sqrt(-log(1.0 - 0.985*s.w)))*(1.0 + 0.24*uBreath), a2 = a - uTurn.y*(1.1 - 0.6*s.w); vec2 belly = vec2(0, -0.17) + r2*vec2(1.12*cos(a2), 0.86*sin(a2));
            vec2 to = mix(head, belly, mine); to.x += sin(mine*3.1416)*0.10*(s.z - 0.5);
            want = (to*uScale - p)*3.2; want *= min(1.0, 0.8/max(length(want), 1e-3)); want += air*0.022*(1.0 - mine) + wild*(0.13*stir + 0.05*max(uBusy, 0.0)*(1.0 - mine)); reply = 5.0;
          } else {                                                              // the air in the room
            vec2 floor_ = vec2((s.z*2.0 - 1.0)*0.95*sqrt(s.w), -0.60 - 0.13*(s.x - 0.5)*sqrt(max(0.0, 1.0 - s.w)))*uScale;
            vec2 d = floor_ - p, up = vec2(0, (s.w*1.7 - 0.7) - p.y);
            want = mix(up*0.10 + air*0.035 + wild*0.22*stir, d*min(1.4, 0.16/max(length(d), 1e-3)), mine); reply = 2.5;
          }
        } else if (uView == 1) {                                                // the garden: dust falls into raked lines
          vec2 d = aRest.xy - p; float l = length(d);
          vec2 fall = d*min(2.0, (0.16 + 0.20*s.w)/max(l, 1e-3)) + air*0.055*smoothstep(0.0, 0.35, l);
          float lift = (s.w*2.1 - 0.95) - p.y;
          vec2 fly = vec2(0, lift*0.28 + 0.045*uBreath) + air*0.055 + wild*0.30*stir;
          want = mix(fly, fall, mine); reply = mix(2.2, 3.5, mine);
        } else {                                                                // the circle: turning outward, or gathered and turning in
          float r = 0.16 + 0.95*pow(s.w, 0.7), a = s.z*6.2832 + uTurn.x*0.42/(0.35 + r); r += 0.05*sin(a*3.0 + uT*0.3) ; r *= 1.0 + 0.05*uBreath + stir*0.35*(s.x - 0.3);
          vec2 loose = r*vec2(cos(a), sin(a)), ring = aRest.xy*(1.0 + 0.055*uBreath);
          vec2 d = mix(loose*max(uScale, 0.62), ring*uScale, mine) - p;
          want = d*2.4; want *= min(1.0, 0.75/max(length(want), 1e-3)); want += air*0.03*(1.0 - 0.9*mine) + wild*0.26*stir; reply = 3.5;
        }
        want += wild*0.42*uFidget*smoothstep(0.35, 1.0, fract(s.w*7.0 + s.x));      // a fidget shakes some of it loose for a moment
        v += (want - v)*(1.0 - exp(-reply*uDt)); p += v*uDt;
        if (uView != 2 && (uView == 1 || s.y >= 0.84) && mine < 0.5) { float w = uAspect + 0.08; if (p.x > w) p.x -= 2.0*w; if (p.x < -w) p.x += 2.0*w; }
        vState = vec4(p, v); }`, `out vec4 c; void main(){ c = vec4(0); }`, ["vState"]);
    this.draw = this.program(`
      in vec4 aState, aSeed, aRest; in vec2 aCorner; uniform float uT, uSettle, uStir, uBusy, uBreath, uAspect, uPixel, uScale; uniform int uView; out vec2 vQ; out vec3 vC;
      void main(){ vec4 s = aSeed; vec2 p = aState.xy, tail = aState.zw*0.05; float len = length(tail); vec2 along = len > 1e-5 ? tail/len : vec2(1, 0), across = vec2(-along.y, along.x);
        float mine = smoothstep(s.x*0.62, s.x*0.62 + 0.38, uSettle), size = 0.0017 + pow(fract(s.x*71.0), 3.0)*0.0030, bright = 0.55, r;
        vec3 gold = mix(vec3(1.0,0.62,0.17), vec3(1.0,0.42,0.22), fract(s.z*13.0)), cool = mix(vec3(0.36,0.80,1.0), vec3(0.66,0.52,1.0), fract(s.z*17.0)), pale = vec3(1.0,0.84,0.62), col = gold;
        float twinkle = 0.7 + 0.3*sin(uT*(1.0 + s.w*3.0) + s.z*90.0);
        if (uView == 0) {
          if (s.y < 0.42) { bright = aRest.z*(0.17 + 0.09*uSettle); col = mix(pale, gold, 0.45); float glow = exp(-dot(p/uScale + vec2(0, 0.17), p/uScale + vec2(0, 0.17))*9.0); bright *= 1.0 + 1.6*glow*uSettle*(1.0 + 0.4*uBreath); }
          else if (s.y < 0.84) { col = mix(cool, gold, smoothstep(0.45, -0.05, p.y/uScale)); bright = mix(0.27*(1.0 + 0.45*uBusy), 0.26*(1.0 + 0.35*uBreath), mine); }
          else { col = mix(cool, gold, 0.55); bright = mix(0.34, 0.42, mine); }
        } else if (uView == 1) { float landed = mine*smoothstep(0.12, 0.0, distance(p, aRest.xy)); col = mix(mix(cool, gold, step(0.3, s.z)), mix(gold, pale, 0.6), landed); bright = mix(0.42, aRest.z*(0.62 + 0.16*uBreath), landed); }
        else { col = mix(mix(cool, gold, smoothstep(0.1, 0.8, s.w)), mix(gold, pale, 0.3), mine); bright = mix(0.36, 0.40*aRest.z*(1.0 + 0.2*uBreath), mine); }
        col = mix(col, vec3(1.0,0.45,0.36), uStir*0.35*step(0.4, s.w));
        r = max(size, uPixel*1.1); vC = col*bright*twinkle*min(1.0, size/r*1.4)*(r*1.7/(r*1.7 + len*0.5))*1.5; vQ = aCorner;
        p += along*aCorner.x*(r*1.7 + len) + across*aCorner.y*r*1.7; gl_Position = vec4(p.x/uAspect, p.y, 0, 1); }`,
      `in vec2 vQ; in vec3 vC; out vec4 c; void main(){ float a = exp(-vQ.y*vQ.y*4.0)*exp(-vQ.x*vQ.x*3.0) - 0.018; c = vec4(vC*max(a, 0.0), 1); }`);
    this.back = this.program(`in vec2 aCorner; uniform float uAspect; out vec2 p; void main(){ p = aCorner*vec2(uAspect, 1); gl_Position = vec4(aCorner, 0, 1); }`,
      `in vec2 p; out vec4 c; uniform float uSettle, uStir, uBreath, uScale; uniform int uView;
       void main(){ vec3 k = mix(vec3(0.098,0.058,0.125), vec3(0.052,0.034,0.080), smoothstep(-0.6, 1.0, p.y)); float b = 1.0 + 0.3*uBreath;
         if (uView == 0) { vec2 h = p/uScale - vec2(0, 0.53), w = p/uScale + vec2(0, 0.17); k += vec3(0.05,0.10,0.17)*exp(-dot(h, h)*7.0)*(1.0 - uSettle)*0.8 + vec3(0.42,0.19,0.05)*exp(-dot(w, w)*11.0)*uSettle*b*0.75; }
         else if (uView == 1) { k += vec3(0.16,0.085,0.045)*exp(-pow((p.y + 0.22)*2.6, 2.0))*(0.35 + 0.5*uSettle); }
         else { float r = length(p/uScale) - 0.62; k += vec3(0.24,0.11,0.035)*exp(-r*r*26.0)*uSettle*b*0.6; }
         k += vec3(0.05,0.0,0.02)*uStir; float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453); c = vec4(k + (n - 0.5)/200.0, 1); }`);
    const seed = new Float32Array(this.n * 4).map(() => Math.random()), state = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) { state[i * 4] = (Math.random() * 2 - 1) * 1.6; state[i * 4 + 1] = Math.random() * 2 - 1; }
    this.seed = seed;
    const buf = (data, how) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, how); return b; };
    const seeds = buf(seed, gl.STATIC_DRAW), corner = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.states = [buf(state, gl.DYNAMIC_COPY), buf(state, gl.DYNAMIC_COPY)]; this.rests = [0, 1, 2].map(() => buf(new Float32Array(this.n * 4), gl.STATIC_DRAW));
    const at = (i, b, size, div) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, div); };
    this.vaos = [0, 1].map((k) => this.rests.map((rest) => [0, 1].map((div) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v); at(0, this.states[k], 4, div); at(1, seeds, 4, div); at(2, rest, 4, div); if (div) at(3, corner, 2, 0); return v; })));
    this.feedback = this.states.map((b) => { const f = gl.createTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, f); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, b); return f; });
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); this.k = 0;
  }
  put(i, rest) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.rests[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rest); gl.bindBuffer(gl.ARRAY_BUFFER, null); }
  resize() {
    const px = Math.min(devicePixelRatio || 1, 2), w = this.canvas.width = Math.round(innerWidth * px), h = this.canvas.height = Math.round(innerHeight * px);
    this.aspect = w / h; this.scale = Math.min(0.96, this.aspect / 0.80); this.pixel = 2 / h;
    this.put(0, this.body()); this.put(1, this.garden()); this.put(2, this.circle());
  }
  // A figure sitting cross-legged, drawn once and turned into points, thickest along its edges.
  body() {
    const S = 640, c = Object.assign(document.createElement("canvas"), { width: S, height: S }).getContext("2d", { willReadFrequently: true });
    c.setTransform(S / 2, 0, 0, -S / 2, S / 2, S / 2); c.lineJoin = c.lineCap = "round";
    const head = new Path2D(), trunk = new Path2D(), legs = new Path2D(), inner = new Path2D();
    head.ellipse(0, 0.53, 0.105, 0.135, 0, 0, 7);
    for (const s of [1, -1]) {
      trunk.moveTo(0, 0.44); trunk.lineTo(s * 0.052, 0.44); trunk.bezierCurveTo(s * 0.055, 0.35, s * 0.075, 0.335, s * 0.17, 0.305);
      trunk.bezierCurveTo(s * 0.28, 0.275, s * 0.295, 0.20, s * 0.31, 0.10); trunk.bezierCurveTo(s * 0.33, -0.02, s * 0.375, -0.10, s * 0.36, -0.17);
      trunk.bezierCurveTo(s * 0.34, -0.25, s * 0.20, -0.31, s * 0.07, -0.345); trunk.lineTo(0, -0.35); trunk.closePath();
      legs.moveTo(0, -0.30); legs.bezierCurveTo(s * 0.20, -0.24, s * 0.34, -0.24, s * 0.46, -0.33); legs.bezierCurveTo(s * 0.62, -0.42, s * 0.68, -0.50, s * 0.60, -0.55);
      legs.bezierCurveTo(s * 0.48, -0.61, s * 0.20, -0.60, 0, -0.575); legs.closePath();
      inner.moveTo(s * 0.215, 0.14); inner.bezierCurveTo(s * 0.205, 0.02, s * 0.24, -0.08, s * 0.215, -0.155); inner.bezierCurveTo(s * 0.17, -0.215, s * 0.10, -0.25, s * 0.055, -0.275);
      inner.moveTo(s * 0.50, -0.50); inner.bezierCurveTo(s * 0.32, -0.42, s * 0.14, -0.43, s * -0.06, -0.52);
    }
    inner.moveTo(0.085, -0.315); inner.ellipse(0, -0.315, 0.085, 0.045, 0, 0, 7);
    c.strokeStyle = "#fff"; c.lineWidth = 0.022; for (const p of [head, trunk, legs]) c.stroke(p);
    c.fillStyle = "#1c1c1c"; for (const p of [head, trunk, legs]) c.fill(p);
    c.strokeStyle = "#777"; c.lineWidth = 0.010; c.stroke(inner);
    const px = c.getImageData(0, 0, S, S).data, out = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      let x = 0, y = 0, v = 0;
      for (let k = 0; k < 400; k++) { x = Math.random() * S; y = Math.random() * S; v = px[((y | 0) * S + (x | 0)) * 4] / 255; if (Math.random() < v * v * 1.05 + (v > 0.05 ? 0.012 : 0)) break; }
      out.set([x / S * 2 - 1, 1 - y / S * 2, 0.55 + v, 0], i * 4);
    }
    return out;
  }
  // Raked gravel seen from the edge, with rings round three stones.
  garden() {
    const A = this.aspect, wide = Math.min(1, A), stones = [[-0.62 * wide, 2.15, 0.30], [0.75 * wide, 1.75, 0.20], [0.42 * wide, 3.3, 0.40]].map(([x, z, r]) => ({ x: x * z * 0.75, z, r: r * Math.max(0.6, wide) }));
    const out = new Float32Array(this.n * 4), top = 0.02, drop = 1.05, see = (x, z, up = 0) => [x / z, top - (drop - up) / z];
    for (let i = 0; i < this.n; i++) {
      let x, y, b;
      if (Math.random() < 0.13) {
        const s = stones[Math.random() * 3 | 0], a = Math.random() * Math.PI, q = Math.random() < 0.45 ? 1 : Math.sqrt(Math.random()), h = s.r * 0.95;
        const gx = Math.cos(a) * q, gy = Math.sin(a) * q * (1 + 0.10 * Math.sin(a * 5 + s.z)); [x, y] = see(s.x + gx * s.r, s.z, gy * h); b = 0.22 + 0.95 * Math.pow(Math.max(0, gy * 0.8 - gx * 0.55), 1.5);
      } else {
        for (let k = 0; k < 30; k++) {
          const z = 1 / (0.13 + Math.random() * 0.90), gx = (Math.random() * 2 - 1) * (A * 1.04) * z; let X = gx, Z = z; b = 0.9;
          const near = stones.map((s) => ({ s, d: Math.hypot(gx - s.x, z - s.z) })).sort((p, q) => p.d / p.s.r - q.d / q.s.r)[0], gap = 0.085;
          if (near.d < near.s.r + 0.62) { const d = near.s.r + Math.max(1, Math.round((near.d - near.s.r) / gap)) * gap, m = d / (near.d || 1); X = near.s.x + (gx - near.s.x) * m; Z = near.s.z + (z - near.s.z) * m; }
          else Z = Math.round(z / gap) * gap;
          if (Z < 0.9) continue;
          X += (Math.random() - 0.5) * 0.02; Z += (Math.random() - 0.5) * 0.022; [x, y] = see(X, Z); b = Math.min(1.1, 0.35 + 1.1 / Z);
          if (!stones.some((s) => Z > s.z && ((x * s.z - s.x) / s.r) ** 2 + (Math.max(0, (y - top) * s.z + drop) / (s.r * 0.95)) ** 2 < 1)) break;
        }
      }
      out.set([x, y, b, 0], i * 4);
    }
    return out;
  }
  // One brush stroke, almost closed.
  circle() {
    const out = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      const u = Math.pow(Math.random(), 1.12), a = -1.9 - u * 5.85, hair = Math.floor(Math.random() * 22) / 22 + Math.random() * 0.022, body = Math.min(1, Math.sqrt(u * 9 + 0.03)) * (1 - 0.72 * u * u);
      const dry = Math.sin(hair * 97) * 0.5 + 0.5 < (u - 0.45) * 1.5, r = 0.62 + (hair - 0.5) * 0.17 * body + 0.012 * Math.sin(a * 2 + 1) + (Math.random() - 0.5) * (Math.random() < 0.12 ? 0.07 : 0.008);
      out.set([Math.cos(a) * r, Math.sin(a) * r * 0.985, dry ? 0.12 : 1 - 0.35 * u, 0], i * 4);
    }
    return out;
  }
  step(dt, level, breath, busy = 0, fidget = 0) {
    this.level = level; this.breath += (breath - this.breath) * (1 - Math.exp(-dt * 5)); this.t += dt; this.fidget = fidget * (this.gentle ? 0.3 : 1);
    const settle = Math.max(0, level), stir = Math.max(0, -level) * (this.gentle ? 0.3 : 1);
    this.turn[0] += dt * (0.75 + 1.5 * stir) * (1 - 0.6 * settle) * (1 + (busy > 0 ? 1.1 : 0.55) * busy); this.turn[1] += dt * 0.32;
    this.u = { uT: this.t, uDt: dt, uSettle: settle, uStir: stir, uBreath: this.breath, uBusy: busy, uFidget: this.fidget, uAspect: this.aspect, uPixel: this.pixel, uScale: this.scale };
    const gl = this.gl; this.use(this.move); gl.uniform3fv(this.move.u.uTurn, this.turn);
    gl.bindVertexArray(this.vaos[this.k][this.view][0]); gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.feedback[1 - this.k]); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, this.n); gl.endTransformFeedback();
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD); this.k = 1 - this.k;
  }
  use(prog) { const gl = this.gl; gl.useProgram(prog.p); for (const k in this.u) if (prog.u[k]) gl.uniform1f(prog.u[k], this.u[k]); gl.uniform1i(prog.u.uView, this.view); }
  paint() {
    const gl = this.gl; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.bindVertexArray(this.vaos[this.k][this.view][1]);
    gl.disable(gl.BLEND); this.use(this.back); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.use(this.draw); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
  }
}
