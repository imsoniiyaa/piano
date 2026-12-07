import {
  HandLandmarker,
  FaceLandmarker,
  FilesetResolver,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

// ===== Settings =====
const CFG = {
  fingerOut: 1.1, // a finger is "up" when its tip is this much farther from the wrist than its middle joint
  thumbOut: 0.7, // the thumb is "up" when its tip is this far from the palm center (x hand size)
  holdFrames: 4, // frames a shape must be held before it plays (higher = fewer accidental notes)
  resetFrames: 8, // frames with no known shape before the note stops
  flickSpeed: 1.6, // flick your hand down this fast to repeat the same note
  flickRearm: 0.3,
  cooldown: 220, // minimum ms between flick repeats
  sustain: true, // true = note rings while you hold the shape; false = one piano strike
  sustainLevel: 0.2, // loudness of the held part of the note (0-0.5)
  release: 0.35, // seconds for the note to fade after you change or drop your hand
  snowflakes: 160, // how many snowflakes (0 = no snow)
  cameraDim: 0.2, // darkness over the camera (0 = none, 1 = black)
  countdown: 3, // seconds of countdown before recording starts
  orbitCount: 6, // how many emoji circle your head
  orbitSpeed: 1.4, // how fast they circle
  orbitSize: 0.24, // emoji size compared to your face width
  orbitHeight: 0.35, // how far above your forehead the ring floats (bigger = higher above your head)

  // Beauty (face retouch)
  beauty: true, // start with beauty on (the Beauty button turns it on/off)
  eyeSize: 0.22, // bigger eyes   (0 = off, 0.4 = very big)
  faceSlim: 0.1, // slimmer jaw / sharper V-line chin (0 = off, 0.25 = strong)
  skinSmooth: 0.6, // smoother skin (0 = off, 1 = max)
};

// ===== Effects (shown as a 3 x 3 grid, in this order) =====
// filter: any CSS filter, e.g. 'sepia(1)', 'grayscale(1)', 'hue-rotate(90deg)', 'blur(2px)'
// glow:   true adds a soft dreamy glow
// orbit:  a list of emoji that circle around your head (any emoji works: '⭐', '🦋', '❄️', '🎁' ...)
// facing: 'left' or 'right' = which way the emoji looks by default; it then turns to face the way it flies
//         (if your birds fly backwards, switch this between 'left' and 'right')
const EFFECTS = [
  { name: "Sepia", filter: "sepia(1) contrast(1.05)" },
  { name: "Black & White", filter: "grayscale(1) contrast(1.1)" },
  { name: "Pop", filter: "saturate(2.2) contrast(1.15)" },
  { name: "X-Ray", filter: "grayscale(1) invert(1) contrast(1.3)" },
  { name: "Normal", filter: "none" },
  { name: "Glow", filter: "brightness(1.05)", glow: true },
  { name: "Lovestruck", filter: "none", orbit: ["💖", "💗", "❤️"] },
  { name: "Dizzy", filter: "none", orbit: ["🦋"], facing: "left" },
  { name: "Comic", filter: "grayscale(1) contrast(2.6) brightness(1.1)" },
];
let effectIndex = 4; // starts on Normal

// ===== Notes (C4 to C5) =====
const NOTES = [
  { name: "Do", f: 261.63, key: "a" },
  { name: "Re", f: 293.66, key: "s" },
  { name: "Mi", f: 329.63, key: "d" },
  { name: "Fa", f: 349.23, key: "f" },
  { name: "Sol", f: 392.0, key: "g" },
  { name: "La", f: 440.0, key: "h" },
  { name: "Si", f: 493.88, key: "j" },
  { name: "Do (high)", f: 523.25, key: "k" },
];

// ===== Hand shapes, one per note =====
// [thumb, index, middle, ring, pinky], 1 = up, 0 = folded
const SHAPES = [
  [0, 0, 0, 0, 0], // Do        - fist
  [0, 1, 0, 0, 0], // Re        - 1 finger
  [0, 1, 1, 0, 0], // Mi        - 2 fingers
  [0, 1, 1, 1, 0], // Fa        - 3 fingers
  [1, 1, 1, 1, 1], // Sol       - open hand
  [0, 1, 0, 0, 1], // La        - index + pinky (rock sign)
  [1, 0, 0, 0, 1], // Si        - thumb + pinky
  [1, 1, 0, 0, 0], // Do (high) - L shape (thumb + index)
];

const $ = (id) => document.getElementById(id);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const setStatus = (text) => {
  $("status").textContent = text;
};

// ===== Piano sound (Web Audio synth) =====
let audio,
  master,
  audioOut = null;
function initAudio() {
  if (audio) return;
  audio = new (window.AudioContext || window.webkitAudioContext)();
  const comp = audio.createDynamicsCompressor();
  master = audio.createGain();
  master.gain.value = 0.6;
  master.connect(comp).connect(audio.destination);
  audioOut = audio.createMediaStreamDestination(); // lets the recorder capture the piano sound
  comp.connect(audioOut);
  audio.onstatechange = updateSoundHint;
}

// Browsers keep sound off until you click or press a key once
function unlockAudio() {
  initAudio();
  if (audio.state !== "running") audio.resume().then(updateSoundHint);
}
function updateSoundHint() {
  if (!tracking) return;
  setStatus(
    audio && audio.state === "running" ? "" : "Click anywhere to turn on sound",
  );
}
window.addEventListener("pointerdown", unlockAudio);
window.addEventListener("keydown", unlockAudio);

// Starts a piano-like note and returns a voice with stop().
function pianoTone(freq) {
  if (!audio || audio.state !== "running") return null;
  const t = audio.currentTime;
  const out = audio.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(0.5, t + 0.008);
  if (CFG.sustain) out.gain.setTargetAtTime(CFG.sustainLevel, t + 0.01, 0.4);
  else out.gain.exponentialRampToValueAtTime(0.001, t + 2.4);

  const lp = audio.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(freq * 8, t);
  lp.frequency.exponentialRampToValueAtTime(freq * 2.5, t + 1.2);
  lp.connect(out).connect(master);

  const oscs = [];
  [
    [1, 1],
    [2, 0.45],
    [3, 0.22],
    [4, 0.12],
    [5, 0.06],
  ].forEach(([h, g]) => {
    const o = audio.createOscillator(),
      gn = audio.createGain();
    o.type = h === 1 ? "triangle" : "sine";
    o.frequency.value = freq * h;
    o.detune.value = (Math.random() - 0.5) * 4;
    gn.gain.setValueAtTime(g, t);
    if (CFG.sustain)
      gn.gain.setTargetAtTime(g * (h === 1 ? 1 : 0.35), t + 0.01, 0.6);
    else gn.gain.exponentialRampToValueAtTime(0.0001, t + 2.4 / h);
    o.connect(gn).connect(lp);
    o.start(t);
    if (!CFG.sustain) o.stop(t + 2.5);
    oscs.push(o);
  });

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      const now = audio.currentTime,
        g = out.gain;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
      else {
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
      }
      g.setTargetAtTime(0, now, CFG.release / 4);
      oscs.forEach((o) => {
        try {
          o.stop(now + CFG.release + 0.1);
        } catch (e) {}
      });
    },
  };
}

let heldVoice = null;
function stopHeld() {
  if (heldVoice) heldVoice.stop();
  heldVoice = null;
}

// ===== Scene canvas =====
const canvas = $("scene"),
  ctx = canvas.getContext("2d");
const viewport = $("viewport");
let W = 0,
  H = 0;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = viewport.clientWidth;
  H = viewport.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
new ResizeObserver(resize).observe(viewport);
resize();

// ===== Snow =====
function makeFlake(anywhere) {
  return {
    x: Math.random() * W,
    y: anywhere ? Math.random() * H : -8,
    r: 0.8 + Math.random() * 2.4,
    vy: 18 + Math.random() * 45,
    phase: Math.random() * Math.PI * 2,
    sway: 6 + Math.random() * 20,
    a: 0.3 + Math.random() * 0.6,
  };
}
const flakes = Array.from({ length: CFG.snowflakes }, () => makeFlake(true));
function drawSnow(dt) {
  ctx.fillStyle = "#fff";
  for (const f of flakes) {
    f.y += f.vy * dt;
    f.phase += dt * 0.8;
    if (f.y > H + 8) Object.assign(f, makeFlake(false));
    ctx.globalAlpha = f.a;
    ctx.beginPath();
    ctx.arc(f.x + Math.sin(f.phase) * f.sway, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ===== Camera drawing with an effect =====
const video = document.createElement("video");
video.autoplay = true;
video.playsInline = true;
video.muted = true;

// Draws the mirrored camera into any canvas context (main view or effect tiles)
function drawCamera(c, w, h, fx, time, dim, src) {
  const vw = video.videoWidth,
    vh = video.videoHeight;
  const s = Math.max(w / vw, h / vh);
  const dw = vw * s,
    dh = vh * s,
    ox = (w - dw) / 2,
    oy = (h - dh) / 2;

  c.save();
  c.translate(w, 0);
  c.scale(-1, 1);
  c.filter = fx.filter || "none";
  c.drawImage(src, ox, oy, dw, dh);
  if (fx.glow) {
    c.filter = "blur(14px) brightness(1.5)";
    c.globalAlpha = 0.55;
    c.globalCompositeOperation = "screen";
    c.drawImage(src, ox, oy, dw, dh);
  }
  c.restore();

  if (dim) {
    c.fillStyle = `rgba(0, 0, 0, ${dim})`;
    c.fillRect(0, 0, w, h);
  }

  if (fx.orbit && face) {
    // face box (camera pixels) -> mirrored screen position
    const cx = w - (ox + (face.originX + face.width / 2) * s);
    const top = oy + face.originY * s;
    const fw = face.width * s;
    drawOrbit(c, fx, cx, top - fw * CFG.orbitHeight, fw, time);
  }
}

// ===== Emoji circling your head =====
// Emoji are drawn once into a big sharp image, then reused every frame
const spriteCache = {};
function sprite(ch) {
  if (spriteCache[ch]) return spriteCache[ch];
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const g = c.getContext("2d");
  g.font =
    '128px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(ch, 80, 90);
  return (spriteCache[ch] = c);
}

function drawOrbit(c, fx, cx, cy, faceW, time) {
  const n = CFG.orbitCount,
    rx = faceW * 0.8,
    ry = faceW * 0.2;
  const items = [];
  for (let i = 0; i < n; i++) {
    const a = time * CFG.orbitSpeed + (i * Math.PI * 2) / n;
    items.push({
      x: cx + Math.cos(a) * rx,
      y: cy + Math.sin(a) * ry + Math.sin(time * 5 + i) * faceW * 0.03, // little bob
      depth: Math.sin(a), // -1 = behind your head, 1 = in front
      movingRight: Math.sin(a) < 0,
      i,
    });
  }
  items.sort((p, q) => p.depth - q.depth); // draw far ones first
  for (const p of items) {
    const size = faceW * CFG.orbitSize * (0.8 + 0.2 * p.depth);
    const img = sprite(fx.orbit[p.i % fx.orbit.length]);
    c.save();
    c.translate(p.x, p.y);
    c.rotate(Math.sin(time * 3 + p.i) * 0.15); // gentle wobble
    // turn the emoji to face the way it is flying
    if (fx.facing && (fx.facing === "left") === p.movingRight) c.scale(-1, 1);
    c.globalAlpha = 0.7 + (0.3 * (p.depth + 1)) / 2;
    c.shadowColor = "rgba(0, 0, 0, .35)";
    c.shadowBlur = size * 0.15;
    c.shadowOffsetY = size * 0.05;
    c.drawImage(img, -size / 2, -size / 2, size, size);
    c.restore();
  }
}

// ===== Beauty: bigger eyes, slimmer jaw, smoother skin =====
// Runs on the graphics card (WebGL). It bends the camera image around points on your face.
const glCanvas = document.createElement("canvas");
const gl = glCanvas.getContext("webgl", { preserveDrawingBuffer: true });
let beautyOn = CFG.beauty && !!gl;
let glProg = null,
  glTex = null,
  U = {};

const FRAG = `
precision mediump float;
varying vec2 uv;
uniform sampler2D tex;
uniform vec2 res;
uniform float aspect;
uniform vec2 eyeL, eyeR;
uniform float eyeRad, eyeAmt;
uniform vec2 jaw0, jaw1, jaw2, jaw3, center;
uniform float jawRad, slimAmt;
uniform vec2 faceRad;
uniform float smoothAmt;

// magnify around c (bigger eyes)
vec2 bulge(vec2 p, vec2 c, float r, float k) {
  vec2 d = p - c; d.x *= aspect;
  float dist = length(d);
  if (dist < r) { float t = dist / r; d *= 1.0 - k * (1.0 - t * t); }
  d.x /= aspect;
  return c + d;
}
// push the jaw inward (slimmer face)
vec2 pull(vec2 p, vec2 c, float r, float k) {
  vec2 dir = c - center; dir.x *= aspect; dir = normalize(dir);
  vec2 d = p - c; d.x *= aspect;
  float dist = length(d);
  if (dist < r) { float t = 1.0 - dist / r; vec2 o = dir * k * r * t * t; o.x /= aspect; p += o; }
  return p;
}

void main() {
  vec2 p = uv;
  p = bulge(p, eyeL, eyeRad, eyeAmt);
  p = bulge(p, eyeR, eyeRad, eyeAmt);
  p = pull(p, jaw0, jawRad, slimAmt);
  p = pull(p, jaw1, jawRad, slimAmt);
  p = pull(p, jaw2, jawRad, slimAmt);
  p = pull(p, jaw3, jawRad, slimAmt);
  vec4 col = texture2D(tex, p);

  // skin smoothing: blur similar colors only, so edges (eyes, lips) stay sharp
  if (smoothAmt > 0.0) {
    vec2 q = (p - center) / faceRad;
    float mask = 1.0 - smoothstep(0.75, 1.0, length(q));
    if (mask > 0.0) {
      vec2 px = 2.5 / res;
      vec4 sum = col; float wsum = 1.0;
      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          vec4 s = texture2D(tex, p + vec2(float(x), float(y)) * px);
          vec3 diff = s.rgb - col.rgb;
          float w = exp(-dot(diff, diff) * 60.0);
          sum += s * w; wsum += w;
        }
      }
      col = mix(col, sum / wsum, smoothAmt * mask);
    }
  }
  gl_FragColor = col;
}`;

const VERT = `
attribute vec2 pos;
varying vec2 uv;
void main() { uv = vec2(pos.x * 0.5 + 0.5, 0.5 - pos.y * 0.5); gl_Position = vec4(pos, 0.0, 1.0); }`;

function initGL() {
  if (!gl) return;
  const sh = (type, src) => {
    const x = gl.createShader(type);
    gl.shaderSource(x, src);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS))
      console.error(gl.getShaderInfoLog(x));
    return x;
  };
  glProg = gl.createProgram();
  gl.attachShader(glProg, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(glProg, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(glProg);
  gl.useProgram(glProg);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const loc = gl.getAttribLocation(glProg, "pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  glTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, glTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  [
    "tex",
    "res",
    "aspect",
    "eyeL",
    "eyeR",
    "eyeRad",
    "eyeAmt",
    "jaw0",
    "jaw1",
    "jaw2",
    "jaw3",
    "center",
    "jawRad",
    "slimAmt",
    "faceRad",
    "smoothAmt",
  ].forEach((n) => {
    U[n] = gl.getUniformLocation(glProg, n);
  });
}
initGL();

// Face mesh point numbers (MediaPipe face landmarker)
const P = {
  eyeL: [33, 133],
  eyeR: [362, 263],
  jaw: [172, 136, 397, 365],
  nose: 1,
  sideL: 234,
  sideR: 454,
  top: 10,
  chin: 152,
};

function renderBeauty() {
  const vw = video.videoWidth,
    vh = video.videoHeight;
  if (glCanvas.width !== vw || glCanvas.height !== vh) {
    glCanvas.width = vw;
    glCanvas.height = vh;
    gl.viewport(0, 0, vw, vh);
  }
  gl.bindTexture(gl.TEXTURE_2D, glTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

  const aspect = vw / vh;
  gl.uniform1i(U.tex, 0);
  gl.uniform2f(U.res, vw, vh);
  gl.uniform1f(U.aspect, aspect);

  const lm = faceLm;
  if (!lm) {
    gl.uniform1f(U.eyeAmt, 0);
    gl.uniform1f(U.slimAmt, 0);
    gl.uniform1f(U.smoothAmt, 0);
  } else {
    const mid = ([a, b]) => [(lm[a].x + lm[b].x) / 2, (lm[a].y + lm[b].y) / 2];
    const eL = mid(P.eyeL),
      eR = mid(P.eyeR);
    const eyeGap = Math.hypot((eR[0] - eL[0]) * aspect, eR[1] - eL[1]);
    const faceW = Math.hypot(
      (lm[P.sideR].x - lm[P.sideL].x) * aspect,
      lm[P.sideR].y - lm[P.sideL].y,
    );
    const faceH = Math.abs(lm[P.chin].y - lm[P.top].y);
    gl.uniform2f(U.eyeL, eL[0], eL[1]);
    gl.uniform2f(U.eyeR, eR[0], eR[1]);
    gl.uniform1f(U.eyeRad, eyeGap * 0.42);
    gl.uniform1f(U.eyeAmt, CFG.eyeSize);
    P.jaw.forEach((k, i) => gl.uniform2f(U["jaw" + i], lm[k].x, lm[k].y));
    gl.uniform2f(U.center, lm[P.nose].x, lm[P.nose].y);
    gl.uniform1f(U.jawRad, faceW * 0.35);
    gl.uniform1f(U.slimAmt, CFG.faceSlim);
    gl.uniform2f(U.faceRad, (faceW / aspect) * 0.6, faceH * 0.6);
    gl.uniform1f(U.smoothAmt, CFG.skinSmooth);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  return glCanvas;
}

const beautyBtn = $("beautyBtn");
beautyBtn.classList.toggle("on", beautyOn);
if (!gl) beautyBtn.disabled = true;
beautyBtn.addEventListener("click", () => {
  beautyOn = !beautyOn;
  beautyBtn.classList.toggle("on", beautyOn);
});

// ===== Effects picker =====
const fxPanel = $("effects"),
  fxBtn = $("effectsBtn");
fxPanel.innerHTML = EFFECTS.map(
  (fx, i) =>
    `<button class="fx${i === effectIndex ? " selected" : ""}" data-i="${i}"><canvas width="320" height="180"></canvas><span>${fx.name}</span></button>`,
).join("");
const tiles = [...fxPanel.querySelectorAll(".fx")].map((b) => ({
  btn: b,
  c: b.querySelector("canvas").getContext("2d"),
}));

fxBtn.addEventListener("click", () => {
  const open = fxPanel.classList.toggle("open");
  fxBtn.classList.toggle("on", open);
});
fxPanel.addEventListener("click", (e) => {
  const b = e.target.closest(".fx");
  if (!b) return;
  effectIndex = +b.dataset.i;
  tiles.forEach((t, i) =>
    t.btn.classList.toggle("selected", i === effectIndex),
  );
  fxPanel.classList.remove("open");
  fxBtn.classList.remove("on");
});

// ===== Finger reading =====
function readFingers(lm) {
  const size = dist(lm[0], lm[9]) || 1e-3;
  const thumb = dist(lm[4], lm[9]) / size > CFG.thumbOut ? 1 : 0;
  const others = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ].map(([tip, pip]) =>
    dist(lm[0], lm[tip]) > dist(lm[0], lm[pip]) * CFG.fingerOut ? 1 : 0,
  );
  return [thumb, ...others];
}
const matchShape = (f) =>
  SHAPES.findIndex((s) => s.every((v, i) => v === f[i]));

// ===== Shape -> note =====
const st = { cand: -2, count: 0, lastPlayed: -1, armed: true, lastFlick: 0 };
let prevY = null,
  prevT = 0,
  vDown = 0;

function handleHand(lm, now) {
  let n = -1;
  if (lm) {
    n = matchShape(readFingers(lm));
    const y = lm[9].y;
    if (prevY !== null) {
      const dt = (now - prevT) / 1000;
      if (dt > 0) vDown = vDown * 0.5 + ((y - prevY) / dt) * 0.5;
    }
    prevY = y;
    prevT = now;
  } else {
    prevY = null;
    vDown = 0;
  }

  if (n === st.cand) st.count++;
  else {
    st.cand = n;
    st.count = 1;
  }

  if (n >= 0 && st.count === CFG.holdFrames && n !== st.lastPlayed)
    playShape(n);
  if (n < 0 && st.count === CFG.resetFrames) {
    st.lastPlayed = -1;
    stopHeld();
  }

  if (n >= 0 && st.count >= CFG.holdFrames) {
    if (
      st.armed &&
      vDown >= CFG.flickSpeed &&
      now - st.lastFlick > CFG.cooldown
    ) {
      st.armed = false;
      st.lastFlick = now;
      playShape(n);
    } else if (!st.armed && vDown < CFG.flickRearm) st.armed = true;
  }
}
function playShape(n) {
  st.lastPlayed = n;
  stopHeld();
  heldVoice = pianoTone(NOTES[n].f);
}

// ===== Keyboard: hold a key to hold the note =====
const keyVoices = {};
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (e.repeat || keyVoices[k]) return;
  const i = NOTES.findIndex((n) => n.key === k);
  if (i >= 0) keyVoices[k] = pianoTone(NOTES[i].f);
});
window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (keyVoices[k]) {
    keyVoices[k].stop();
    delete keyVoices[k];
  }
});

// ===== Recording (camera + effects + snow + piano sound) =====
const shutter = $("shutter");
let recorder = null,
  chunks = [],
  recStart = 0,
  recTimer = null,
  counting = false;

const FORMATS = [
  ["video/mp4;codecs=avc1,mp4a.40.2", "mp4"],
  ["video/mp4", "mp4"],
  ["video/webm;codecs=vp9,opus", "webm"],
  ["video/webm", "webm"],
];
const FORMAT = FORMATS.find(
  ([m]) => window.MediaRecorder && MediaRecorder.isTypeSupported(m),
) || ["", "webm"];

shutter.addEventListener("click", () => {
  if (counting) return;
  if (recorder && recorder.state === "recording") {
    recorder.stop();
    return;
  }
  if (!tracking) return;
  fxPanel.classList.remove("open");
  fxBtn.classList.remove("on");
  counting = true;
  let left = CFG.countdown;
  $("countdown").textContent = left;
  const timer = setInterval(() => {
    left--;
    if (left > 0) {
      $("countdown").textContent = left;
      return;
    }
    clearInterval(timer);
    $("countdown").textContent = "";
    counting = false;
    startRecording();
  }, 1000);
});

function startRecording() {
  const stream = canvas.captureStream(30);
  if (audioOut)
    audioOut.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  try {
    recorder = new MediaRecorder(
      stream,
      FORMAT[0] ? { mimeType: FORMAT[0] } : undefined,
    );
  } catch (e) {
    setStatus("Recording is not supported in this browser");
    return;
  }
  chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  recorder.onstop = saveRecording;
  recorder.start(250);

  recStart = performance.now();
  shutter.classList.add("recording");
  shutter.title = "Stop recording";
  $("rec").classList.add("on");
  const tick = () => {
    const sec = Math.floor((performance.now() - recStart) / 1000);
    $("recTime").textContent =
      `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  };
  tick();
  recTimer = setInterval(tick, 250);
}

function saveRecording() {
  clearInterval(recTimer);
  shutter.classList.remove("recording");
  shutter.title = "Record";
  $("rec").classList.remove("on");
  const flash = $("flash");
  flash.classList.remove("go");
  void flash.offsetWidth;
  flash.classList.add("go");

  const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
  const url = URL.createObjectURL(blob);
  const ext = (recorder.mimeType || "").includes("mp4") ? "mp4" : FORMAT[1];
  recorder = null;

  const clip = document.createElement("div");
  clip.className = "clip new";
  clip.innerHTML = `<video muted loop playsinline title="Click to save"></video><button class="del" title="Delete">×</button>`;
  const v = clip.querySelector("video");
  v.src = url;
  v.addEventListener("mouseenter", () => v.play());
  v.addEventListener("mouseleave", () => {
    v.pause();
    v.currentTime = 0;
  });
  v.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = url;
    a.download = `snowfall-${Date.now()}.${ext}`;
    a.click();
  });
  clip.querySelector(".del").addEventListener("click", () => {
    URL.revokeObjectURL(url);
    clip.remove();
    if (!$("clips").children.length) $("stripHint").classList.remove("hidden");
  });
  $("clips").prepend(clip);
  $("stripHint").classList.add("hidden");
}

// ===== Camera + hand + face models =====
let landmarker = null,
  faceLandmarker = null,
  tracking = false,
  lastVideoTime = -1;
let face = null,
  faceLm = null,
  faceSeen = 0;

async function start() {
  try {
    setStatus("Starting camera…");
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: 1280, height: 720 },
    });
    await video.play();
    tracking = "camera";
    setStatus("Loading…");
    const files = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
    );
    landmarker = await HandLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numHands: 1,
    });
    faceLandmarker = await FaceLandmarker.createFromOptions(files, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numFaces: 1,
    });
    tracking = true;
    initAudio();
    updateSoundHint();
  } catch (err) {
    console.error(err);
    setStatus("Camera error: " + err.message);
  }
}

// ===== Main loop =====
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  ctx.clearRect(0, 0, W, H);

  if (tracking && video.readyState >= 2) {
    const fx = EFFECTS[effectIndex];
    const pickerOpen = fxPanel.classList.contains("open");

    if (tracking === true && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const res = landmarker.detectForVideo(video, now);
      handleHand((res.landmarks && res.landmarks[0]) || null, now);
      // only look for your face when beauty or an orbit effect needs it
      if (beautyOn || fx.orbit || pickerOpen) {
        const r = faceLandmarker.detectForVideo(video, now);
        const lm = r.faceLandmarks && r.faceLandmarks[0];
        if (lm) {
          faceLm = lm;
          faceSeen = now;
          let minX = 1,
            maxX = 0,
            minY = 1;
          for (const p of lm) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
          }
          const vw = video.videoWidth,
            vh = video.videoHeight;
          face = {
            originX: minX * vw,
            originY: minY * vh,
            width: (maxX - minX) * vw,
          };
        } else if (now - faceSeen > 500) {
          face = null;
          faceLm = null;
        }
      }
    }

    const src = beautyOn ? renderBeauty() : video;
    drawCamera(ctx, W, H, fx, time, CFG.cameraDim, src);
    if (pickerOpen)
      tiles.forEach((t, i) =>
        drawCamera(t.c, 320, 180, EFFECTS[i], time, 0, src),
      );
  }

  drawSnow(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

start();
