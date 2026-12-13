// Cosmovision.o 
// Irregular composition: lines, scattered letters, stairs, columns, waves and spirals.
// Letters appear one by one, and every fragment comes into focus and goes out of it.

let phrases = [];   // every line of the .txt file
let fragments = []; // the fragments currently on screen

// Rhythm: everything follows a slow "breath"
const BREATH = 600;          // frames per breath (600 ≈ 10 seconds)
const BEATS_PER_BREATH = 8;  // a new fragment is born on every beat
const BEAT = BREATH / BEATS_PER_BREATH;
const MAX_FRAGMENTS = 12;    // never more than this on screen
let clock = 0;               // our own time, so we can pause it
let frozen = false;          // click to freeze / unfreeze

// Camera: the viewer's stillness freezes the piece (press C to turn it on/off)
let cam = null;              // the webcam
let camOn = false;
let motionCanvas;            // tiny copy of the camera image, to compare frames
const MOTION_W = 64, MOTION_H = 48;
let prevPixels = null;       // the previous camera frame, in brightness values
let lastMotion = -100000;    // last time (ms) someone moved in front of the camera
const STILL_TIME = 1500;     // ms without moving before the piece freezes
const AWAY_TIME = 12000;     // ms without moving = nobody is there, keep flowing

// Fonts. Temporary Google Fonts stand-ins: swap the names when you get the real ones.
const FONTS = [
  "Cormorant Garamond", // stand-in for Begum
  "Newsreader",         // stand-in for Freight Text
  "Fraunces",           // stand-in for Jovie
];

// Background
let paper;              // soft mist, computed small and scaled up
let grain;              // fine paper grain, drawn on top of everything
let glints = [];        // tiny lights (brillitos) that switch on and off
let glintSprite;        // one soft point of light, drawn once and reused
const GLINT_DENSITY = 2600; // one tiny light every 1800 px² (smaller number = more lights)
// Blur layers: instead of blurring every letter one by one (slow),
// letters are sorted into a few layers by how blurry they are,
// and each layer is blurred only once per frame (fast).
const BLUR_LEVELS = [1.2, 2.5, 4, 6.5];
let blurLayers = [];
let blurUsed = [];    // which layers have letters this frame
let sharpGlyphs = []; // letters in focus, drawn last, on top
let camMessage = "";  // short text that explains the camera when you turn it on
let camMessageTime = -100000;

// Welcome text at the bottom: shows at the start, fades away when you interact,
// and comes back if nobody touches the piece for a while
const INTRO_LINES = [
  "the cosmovision.o world",
  "to bring in movement, turn on the camera: press C",
  "to freeze the words, rest the mouse on them",
  "immerse yourself in the lost world of interaction and movement, of ideas and feelings",
];
const INTRO_MIN_TIME = 7000;  // ms it stays at the start, at least
const INTRO_RETURN = 25000;   // ms without interaction before it comes back
let lastInteraction = 0;
let introAlpha = 1;
let agitation = 0;      // 0 = still, 1 = a lot of movement in front of the camera
const PAPER_SCALE = 8;
const PAPER_MARGIN = 40;

// ─────────────────────────────────────────────
// SETUP & DRAW
// ─────────────────────────────────────────────

function setup() {
  createCanvas(windowWidth, windowHeight);
  makePaper();
  makeGrain();
  makeGlints();
  makeBlurLayers();

  // Wait for the fonts before loading the text:
  // letter positions are measured with the real font, so it must be ready first.
  let fontRequests = [];
  for (let f of FONTS) {
    fontRequests.push(document.fonts.load(`300 16px "${f}"`));
    fontRequests.push(document.fonts.load(`italic 300 16px "${f}"`));
  }
  Promise.all(fontRequests)
    .catch(() => {}) // if a font fails, keep going with the fallback
    .then(() => loadStrings("cosmovision.txt", parsePhrases));
}

function parsePhrases(rawLines) {
  for (let row of rawLines) {
    row = row.trim();
    if (row === "" || row.startsWith("#")) continue; // skip empty lines and notes
    phrases.push(row);
  }

  // start with two thoughts already arriving, so the screen is never empty
  if (phrases.length > 0) {
    spawnFragment();
    spawnFragment();
  } else {
    console.warn("No phrases found: check that cosmovision.txt is in the sketch files");
  }
}

function spawnFragment() {
  let f = new Fragment(random(phrases));
  f.place(fragments); // find the emptiest spot on the screen
  fragments.push(f);
}

function draw() {
  updateCamera();
  drawPaper();
  drawGlints(); // light on the paper, behind the words

  if (!isFrozen()) {
    clock++; // time only moves when not frozen

    // On every beat, a new fragment is born (if there's room)
    if (phrases.length > 0 && clock % BEAT === 0 && fragments.length < MAX_FRAGMENTS) {
      spawnFragment();
    }
  }

  // clear the blur layers before the fragments draw into them
  blurLayers.forEach((L, i) => {
    if (blurUsed[i]) L.drawingContext.clearRect(0, 0, L.width, L.height);
    blurUsed[i] = false;
  });
  sharpGlyphs = [];

  for (let f of fragments) {
    f.hovered = f.contains(mouseX, mouseY);   // the mouse holds a fragment still
    if (!isFrozen() && !f.hovered) f.update(); // frozen = they stop moving and aging
    f.display();             // but they're always drawn
  }

  drawLetters(); // blurred layers first (far), sharp letters on top (near)

  // Remove the fragments that finished their life
  fragments = fragments.filter((f) => !f.isDead());

  image(grain, 0, 0, width, height); // grain on top, like ink on paper
  drawIntro();
  drawCameraMessage();
}

// Click anywhere to freeze the thoughts; click again to let them flow
function mouseMoved() {
  lastInteraction = millis();
}

function mousePressed() {
  lastInteraction = millis();
  frozen = !frozen; // the ! flips it: true becomes false, false becomes true
}

// The piece is frozen by the click OR by a viewer standing still
function isFrozen() {
  return frozen || cameraStill();
}

function keyPressed() {
  lastInteraction = millis();
  if (key === "c" || key === "C") toggleCamera();
  if (key === "f" || key === "F") fullscreen(!fullscreen()); // fullscreen for the installation
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  makePaper();
  makeGrain();
  makeGlints();
  makeBlurLayers();
}

// ─────────────────────────────────────────────
// BACKGROUND
// ─────────────────────────────────────────────

// Warm, misty paper: soft creams with a hint of honey, a little darker at the edges
function makePaper() {
  let w = ceil(width / PAPER_SCALE) + PAPER_MARGIN;
  let h = ceil(height / PAPER_SCALE) + PAPER_MARGIN;
  paper = createGraphics(w, h);
  paper.pixelDensity(1);

  noiseSeed(floor(random(100000))); // a different sky every time
  noiseDetail(5, 0.5);

  paper.loadPixels();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = noise(x * 0.02, y * 0.03);
      let dx = x / w - 0.5;
      let dy = y / h - 0.5;
      let edge = sqrt(dx * dx + dy * dy); // 0 in the center, ~0.7 in the corners
      let v = map(n, 0.3, 0.7, 228, 248, true) - edge * 18;
      let i = 4 * (x + y * w);
      paper.pixels[i] = v + 4;      // more red…
      paper.pixels[i + 1] = v - 2;
      paper.pixels[i + 2] = v - 12; // …less blue = warm
      paper.pixels[i + 3] = 255;
    }
  }
  paper.updatePixels();
  paper.filter(BLUR, 3);

  noiseDetail(4, 0.5); // back to the default for the movement
}

function drawPaper() {
  let range = (PAPER_MARGIN / 2) * PAPER_SCALE;
  let x = -range + sin(frameCount * 0.0005) * range;
  let y = -range + cos(frameCount * 0.0003) * range;
  image(paper, x, y, paper.width * PAPER_SCALE, paper.height * PAPER_SCALE);
}

// Paper texture: fine grain + tiny fibers, like cotton paper
function makeGrain() {
  grain = createGraphics(width, height);
  grain.pixelDensity(1);
  let ctx = grain.drawingContext;

  // 1. grain: random warm-grey dots, a bit stronger than before
  let img = ctx.createImageData(grain.width, grain.height);
  let d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let g = Math.random() * 255;
    d[i] = g + 6;     // a touch warm
    d[i + 1] = g;
    d[i + 2] = g - 8;
    d[i + 3] = 10 + Math.random() * 18;
  }
  ctx.putImageData(img, 0, 0);

  // 2. fibers: short, thin, slightly curved strokes in every direction
  let fibers = floor((width * height) / 700);
  ctx.lineCap = "round";
  for (let i = 0; i < fibers; i++) {
    let x = Math.random() * width;
    let y = Math.random() * height;
    let len = 3 + Math.random() * 14;
    let ang = Math.random() * TWO_PI;
    let bend = (Math.random() - 0.5) * len * 0.6;
    let light = Math.random() < 0.55; // light fibers catch the light, dark ones are shadows
    ctx.strokeStyle = light
      ? `rgba(255, 252, 244, ${0.18 + Math.random() * 0.22})`
      : `rgba(120, 104, 88, ${0.05 + Math.random() * 0.08})`;
    ctx.lineWidth = 0.4 + Math.random() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang) * len * 0.5 - Math.sin(ang) * bend,
      y + Math.sin(ang) * len * 0.5 + Math.cos(ang) * bend,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len
    );
    ctx.stroke();
  }
}

// ─────────────────────────────────────────────
// CAMERA: motion detection by comparing frames
// ─────────────────────────────────────────────

function toggleCamera() {
  if (camOn) {
    cam.remove(); // turn the webcam off
    cam = null;
    camOn = false;
    prevPixels = null;
    agitation = 0;
    showCameraMessage("cámara apagada · camera off");
    return;
  }
  cam = createCapture(VIDEO); // the browser asks for permission the first time
  cam.hide();                 // we never show the image: we only read movement
  camOn = true;
  showCameraMessage("cámara activa — movete: las palabras tiemblan · quedate quieta: se enfocan");
  if (!motionCanvas) {
    motionCanvas = document.createElement("canvas");
    motionCanvas.width = MOTION_W;
    motionCanvas.height = MOTION_H;
  }
}

// Each frame: shrink the camera image to 64×48 and count how many pixels
// changed brightness since the last frame. Many changes = someone is moving.
function updateCamera() {
  if (!camOn || !cam || cam.elt.readyState < 2) return;

  let ctx = motionCanvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(cam.elt, 0, 0, MOTION_W, MOTION_H);
  let px = ctx.getImageData(0, 0, MOTION_W, MOTION_H).data;

  let current = new Float32Array(MOTION_W * MOTION_H);
  let changed = 0;
  for (let i = 0; i < current.length; i++) {
    let r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    current[i] = r * 0.299 + g * 0.587 + b * 0.114; // brightness
    if (prevPixels && abs(current[i] - prevPixels[i]) > 30) changed++;
  }
  prevPixels = current;

  // more than ~0.5% of the image changed = real movement (not camera noise)
  if (changed > current.length * 0.005) {
    lastMotion = millis();
    lastInteraction = millis();
  }

  // how much movement: a big gesture shakes the letters, stillness calms them
  let target = constrain((changed / current.length) * 8, 0, 1);
  agitation += (target - agitation) * (target > agitation ? 0.25 : 0.04);
}

function drawIntro() {
  let now = millis();
  let idle = now - lastInteraction;
  // visible at the very start, or after a long time without interaction;
  // hidden while the camera message is on screen
  let show = (now < INTRO_MIN_TIME || idle > INTRO_RETURN) && now - camMessageTime > 5000;
  introAlpha = lerp(introAlpha, show ? 1 : 0, 0.03); // slow fade in and out
  if (introAlpha < 0.01) return;

  let ctx = drawingContext;
  ctx.save();
  ctx.filter = "none";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgb(90, 78, 66)";

  let y = height - 34 - (INTRO_LINES.length - 1) * 22;
  INTRO_LINES.forEach((line, i) => {
    if (i === 0) {
      // the title: upright and spaced out
      ctx.globalAlpha = introAlpha * 0.85;
      ctx.font = `300 13px "${FONTS[0]}"`;
      ctx.letterSpacing = "3px";
      ctx.fillText(line.toUpperCase(), width / 2, y);
      ctx.letterSpacing = "0px";
    } else {
      ctx.globalAlpha = introAlpha * (i === INTRO_LINES.length - 1 ? 0.6 : 0.75);
      ctx.font = `italic 300 15px "${FONTS[0]}"`;
      ctx.fillText(line, width / 2, y + i * 22 + 4);
    }
  });
  ctx.restore();
}

function showCameraMessage(msg) {
  camMessage = msg;
  camMessageTime = millis();
}

// A quiet line of text at the bottom that fades away after a few seconds
function drawCameraMessage() {
  let t = millis() - camMessageTime;
  if (t > 5000) return;
  let a = t < 400 ? t / 400 : 1 - ease((t - 3500) / 1500);
  let ctx = drawingContext;
  ctx.save();
  ctx.filter = "none";
  ctx.globalAlpha = a * 0.75;
  ctx.font = `italic 300 15px "${FONTS[0]}"`;
  ctx.fillStyle = "rgb(90, 78, 66)";
  ctx.textAlign = "center";
  ctx.fillText(camMessage, width / 2, height - 36);
  ctx.restore();
}

// Someone moved recently, and now has been still for a moment
function cameraStill() {
  if (!camOn) return false;
  let still = millis() - lastMotion;
  return still > STILL_TIME && still < AWAY_TIME;
}

// ─────────────────────────────────────────────
// GLINTS (brillitos)
// ─────────────────────────────────────────────

// A texture of very small lights scattered on the paper. They don't move:
// each one just switches on and off at its own rhythm, like fairy lights.
// They keep twinkling even when the words are frozen, so the paper is always alive.
function makeGlints() {
  // tiny sprite: a white point of light with four thin rays, like a glint on glitter
  glintSprite = createGraphics(32, 32);
  glintSprite.pixelDensity(1);
  let ctx = glintSprite.drawingContext;
  let g = ctx.createRadialGradient(16, 16, 0, 16, 16, 9);
  g.addColorStop(0, "rgba(255, 255, 255, 1)");
  g.addColorStop(0.35, "rgba(255, 255, 255, 0.55)");
  g.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  // the rays: thin lines that fade toward the ends
  for (let [w, h] of [[32, 1.2], [1.2, 32]]) {
    let r = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    r.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = r;
    ctx.fillRect(16 - w / 2, 16 - h / 2, w, h);
  }

  glints = [];
  let count = floor((width * height) / GLINT_DENSITY);
  for (let i = 0; i < count; i++) {
    glints.push({
      x: random(width),
      y: random(height),
      size: random() < 0.1 ? random(12, 16) : random(6, 10), // a few a bit brighter
      phase: random(TWO_PI),
      rate: random(0.0008, 0.0025), // how fast it switches on/off (per ms)
      sharp: random([3, 5, 8]),     // higher = shorter blink
    });
  }
}

function drawGlints() {
  let ctx = drawingContext;
  let now = millis();

  // fragments that are appearing light up the tiny lights around them
  let halos = [];
  for (let f of fragments) {
    let glow = sin(PI * constrain(f.age / (f.spreadIn + f.fadeIn), 0, 1));
    if (glow < 0.02) continue;
    let b = f.box();
    halos.push({
      x: (b.x1 + b.x2) / 2,
      y: (b.y1 + b.y2) / 2,
      r: dist(b.x1, b.y1, b.x2, b.y2) / 2 + 80,
      glow,
    });
  }

  let img = glintSprite.canvas || glintSprite.elt;
  ctx.save();
  for (let p of glints) {
    // on/off: mostly dark, then a quick soft blink
    let on = pow(max(0, sin(now * p.rate * (1 + agitation * 2) + p.phase)), p.sharp);
    for (let h of halos) {
      let d = dist(p.x, p.y, h.x, h.y);
      if (d < h.r) {
        let flicker = 0.5 + 0.5 * sin(now * 0.012 + p.phase * 7); // nervous, quick blinking
        on = max(on, h.glow * (1 - d / h.r) * flicker);
      }
    }
    if (on < 0.03) continue;
    let s = p.size * (0.6 + on * 0.5);
    ctx.globalAlpha = min(1, on * (0.8 + agitation * 0.4));
    ctx.drawImage(img, p.x - s / 2, p.y - s / 2, s, s);
  }
  ctx.restore();
}

// ─────────────────────────────────────────────
// LETTERS: blur layers
// ─────────────────────────────────────────────

// One transparent layer per blur level. They are blurred anyway,
// so they can be low resolution (pixelDensity 1): much faster.
function makeBlurLayers() {
  blurLayers = [];
  for (let i = 0; i < BLUR_LEVELS.length; i++) {
    let L = createGraphics(width, height);
    L.pixelDensity(1);
    blurLayers.push(L);
  }
}

// Draw one letter with the plain canvas API (faster than push/pop for hundreds of letters)
function drawGlyph(ctx, g) {
  ctx.save();
  ctx.globalAlpha = g.alpha;
  ctx.fillStyle = g.color;
  ctx.font = g.font;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.translate(g.x, g.y);
  ctx.rotate(g.angle);
  ctx.scale(g.scale, g.scale);
  ctx.fillText(g.ch, 0, 0);
  ctx.restore();
}

function drawLetters() {
  let ctx = drawingContext;
  // Most blurred (farthest) first. Written with forEach instead of a for loop:
  // a blur can take a moment, and the p5 editor stops "for" loops that seem slow.
  [...blurLayers.keys()].reverse().forEach((i) => {
    if (!blurUsed[i]) return; // nothing was drawn in this layer: skip the blur
    ctx.save();
    ctx.filter = `blur(${BLUR_LEVELS[i]}px)`;
    ctx.drawImage(blurLayers[i].canvas || blurLayers[i].elt, 0, 0, width, height);
    ctx.restore();
  });
  sharpGlyphs.forEach((g) => drawGlyph(ctx, g));
}

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

// Smooth S-curve: slow start, fast middle, slow end. Takes and returns 0–1.
function ease(p) {
  p = constrain(p, 0, 1);
  return p * p * (3 - 2 * p);
}

// The global breath: goes smoothly between 0.82 and 1
function breath() {
  return 0.91 + 0.09 * sin((clock * TWO_PI) / BREATH);
}

// How much two rectangles overlap (0 if they don't touch)
function overlapArea(a, b) {
  let w = min(a.x2, b.x2) - max(a.x1, b.x1);
  let h = min(a.y2, b.y2) - max(a.y1, b.y1);
  return w > 0 && h > 0 ? w * h : 0;
}

// ─────────────────────────────────────────────
// FRAGMENT
// ─────────────────────────────────────────────

class Fragment {
  constructor(txt) {
    this.txt = txt;
    this.font = random(FONTS);
    this.italic = random() < 0.55;

    // Depth: 0 = close (dark, sharp, faster), 1 = far (light, small, blurry, slower)
    this.depth = random();
    let n = txt.length;
    this.size = lerp(17, 11, this.depth) * map(n, 10, 120, 1.1, 0.85, true);
    this.gray = lerp(78, 148, this.depth); // softer, muted ink (was 40 → 140)
    this.maxAlpha = lerp(235, 150, this.depth);
    this.baseBlur = this.depth > 0.7 ? map(this.depth, 0.7, 1, 0, 1.5) : 0;
    this.speed = lerp(0.18, 0.06, this.depth);

    // Life, in frames (60 frames ≈ 1 second)
    this.age = 0;
    this.fadeIn = 110;          // how long each letter takes to appear
    this.fadeOut = 130;         // how long each letter takes to disappear
    this.hold = map(n, 10, 120, 180, 480, true); // longer text = more time to read

    // Movement
    this.x = 0;
    this.y = 0;
    this.seed = random(1000);   // each fragment gets its own path through noise

    this.layout = this.chooseLayout();
    this.build();
  }

  // Which shapes make sense for this text length?
  chooseLayout() {
    let n = this.txt.length;
    let options = ["line", "line", "scatter"]; // "line" twice = a bit more common
    if (n <= 40) options.push("stair");
    if (n <= 18) options.push("column");
    if (n <= 70) options.push("wave");
    if (n >= 20 && n <= 140) options.push("spiral");
    return random(options);
  }

  // Creates the list of letters with their position, angle and timing
  build() {
    // The font as the browser describes it, used to measure letters
    this.cssFont = `${this.italic ? "italic " : ""}300 ${this.size}px "${this.font}"`;

    if (this.layout === "scatter") this.glyphs = this.layoutScatter();
    else if (this.layout === "stair") this.glyphs = this.layoutStair();
    else if (this.layout === "column") this.glyphs = this.layoutColumn();
    else if (this.layout === "wave") this.glyphs = this.layoutWave();
    else if (this.layout === "spiral") this.glyphs = this.layoutSpiral();
    else this.glyphs = this.layoutLine(random(220, 360), 0);

    // Letters arrive like a wave passing through the phrase, and leave the same way.
    // order = where each letter is in the wave (0 = first, 1 = last)
    let n = this.glyphs.length;
    this.spreadIn = min(n * 3, 150);
    this.spreadOut = this.spreadIn;
    let wave = random(["forward", "forward", "center", "backward"]);
    for (let i = 0; i < n; i++) {
      let order = n > 1 ? i / (n - 1) : 0;
      if (wave === "backward") order = 1 - order;
      if (wave === "center") order = abs(order - 0.5) * 2; // from the middle outward
      let jitter = random(-0.04, 0.04); // a tiny bit of irregularity, so it's alive
      let g = this.glyphs[i];
      g.delayIn = constrain(order + jitter, 0, 1) * this.spreadIn;
      g.delayOut = constrain(order + jitter, 0, 1) * this.spreadOut;
      // where each letter comes from when it appears (a random direction)
      let dir = random(TWO_PI);
      g.dx = cos(dir);
      g.dy = sin(dir);
      g.seed = random(1000);
    }
    this.lifespan =
      this.spreadIn + this.fadeIn + this.hold + this.spreadOut + this.fadeOut;

    this.computeBounds();
  }

  // Width of one letter (or a space), measured directly by the browser.
  // (p5's textWidth() can measure spaces as 0 in p5 2.x, which glued words together.)
  w(ch) {
    drawingContext.font = this.cssFont;
    return drawingContext.measureText(ch).width;
  }

  // ── Layouts: every letter gets an x, y (relative to the fragment) and an angle ──

  // Normal reading, wrapped at maxW. tracking = extra space between letters.
  layoutLine(maxW, tracking) {
    let glyphs = [];
    let x = 0;
    let y = 0;
    let lineH = this.size * 1.4;
    let space = this.w(" ") + tracking;

    for (let word of this.txt.split(" ")) {
      let wordW = 0;
      for (let ch of word) wordW += this.w(ch) + tracking;
      if (x > 0 && x + wordW > maxW) {
        x = 0;
        y += lineH;
      }
      for (let ch of word) {
        glyphs.push({ ch, x, y, angle: 0 });
        x += this.w(ch) + tracking;
      }
      x += space;
    }
    return glyphs;
  }

  // Wide letter spacing and letters slightly out of line (like Gappmayr)
  layoutScatter() {
    let glyphs = this.layoutLine(random(280, 440), this.size * random(0.5, 1.1));
    for (let g of glyphs) {
      g.y += random(-0.5, 0.5) * this.size;
    }
    return glyphs;
  }

  // Small chunks of 1–3 letters going down like stairs ("uni / qu / e / hu / ma…")
  layoutStair() {
    let glyphs = [];
    let chars = [...this.txt];
    let lineH = this.size * 1.25;
    let xOffset = 0;
    let y = 0;
    let i = 0;

    while (i < chars.length) {
      if (chars[i] === " ") {
        i++;
        continue;
      }
      let chunkLen = floor(random(1, 4));
      let x = xOffset;
      for (let k = 0; k < chunkLen && i < chars.length && chars[i] !== " "; k++) {
        glyphs.push({ ch: chars[i], x, y, angle: 0 });
        x += this.w(chars[i]);
        i++;
      }
      y += lineH;
      xOffset += random([-1, 0, 1, 1]) * this.size * 0.6; // drifts, mostly to the right
    }
    return glyphs;
  }

  // One letter under the other
  layoutColumn() {
    let glyphs = [];
    let y = 0;
    for (let ch of this.txt) {
      if (ch === " ") {
        y += this.size * 0.6; // spaces become small gaps
        continue;
      }
      glyphs.push({ ch, x: -this.w(ch) / 2, y, angle: 0 });
      y += this.size * 1.05;
    }
    return glyphs;
  }

  // Letters following a sine wave ("it comes in waves")
  layoutWave() {
    let glyphs = [];
    let amp = this.size * random(0.8, 1.8);
    let freq = TWO_PI / random(120, 260);
    let phase = random(TWO_PI);
    let x = 0;

    for (let ch of this.txt) {
      let y = amp * sin(x * freq + phase);
      let slope = amp * freq * cos(x * freq + phase); // how steep the wave is here
      glyphs.push({ ch, x, y, angle: atan(slope) });
      x += this.w(ch) * 1.05;
    }
    return glyphs;
  }

  // Letters along a spiral that opens outward
  layoutSpiral() {
    let glyphs = [];
    let gap = this.size * random(1.3, 1.8);   // distance between turns
    let growth = gap / TWO_PI;
    let r0 = this.size * random(1.5, 3);
    let theta = random(TWO_PI);

    for (let ch of this.txt) {
      let r = r0 + growth * theta;
      glyphs.push({
        ch,
        x: r * cos(theta),
        y: r * sin(theta),
        angle: theta + HALF_PI, // rotate the letter so it follows the curve
      });
      theta += (this.w(ch) * 1.1) / r; // move forward along the curve by one letter
    }
    return glyphs;
  }

  // ── Placement ──

  // The rectangle that contains all the letters (relative to the fragment)
  computeBounds() {
    let pad = this.size;
    let b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
    for (let g of this.glyphs) {
      b.x1 = min(b.x1, g.x - pad);
      b.y1 = min(b.y1, g.y - pad);
      b.x2 = max(b.x2, g.x + pad);
      b.y2 = max(b.y2, g.y + pad * 0.5);
    }
    this.bounds = b;
  }

  // The same rectangle, but where the fragment actually is on screen
  box(x = this.x, y = this.y) {
    let b = this.bounds;
    return { x1: x + b.x1, y1: y + b.y1, x2: x + b.x2, y2: y + b.y2 };
  }

  // Tries 30 random spots and keeps the one that is farthest from everything else.
  // (This idea is called "best-candidate sampling": it spreads things out evenly.)
  place(others) {
    let margin = 30;
    let b = this.bounds;

    // Too big for the screen? Fall back to a simple line
    if (b.x2 - b.x1 > width - margin * 2 || b.y2 - b.y1 > height - margin * 2) {
      this.layout = "line";
      this.build();
      b = this.bounds;
    }

    let best = { x: width / 2, y: height / 2 };
    let bestScore = -Infinity;

    for (let tries = 0; tries < 30; tries++) {
      let x = random(margin - b.x1, width - margin - b.x2);
      let y = random(margin - b.y1, height - margin - b.y2);
      let me = this.box(x, y);
      let cx = (me.x1 + me.x2) / 2;
      let cy = (me.y1 + me.y2) / 2;

      // The edges count as "neighbors" too, so things don't pile up on the borders
      let nearest = min(cx, width - cx, cy, height - cy) * 2;
      let overlap = 0;

      for (let other of others) {
        let o = other.box();
        let ox = (o.x1 + o.x2) / 2;
        let oy = (o.y1 + o.y2) / 2;
        nearest = min(nearest, dist(cx, cy, ox, oy));
        overlap += overlapArea(me, o);
      }

      let score = nearest - sqrt(overlap) * 2; // far from others = good, overlapping = bad
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    this.x = best.x;
    this.y = best.y;
  }

  // ── Life ──

  update() {
    this.age++;
    // noise() gives a direction that changes slowly and smoothly: an organic drift
    let angle = noise(this.seed, this.age * 0.004) * TWO_PI * 2;
    this.x += cos(angle) * this.speed;
    this.y += sin(angle) * this.speed;
  }

  // Each letter has its own fade in and fade out
  glyphAlpha(g) {
    let pIn = ease((this.age - g.delayIn) / this.fadeIn);
    let outStart = this.spreadIn + this.fadeIn + this.hold + g.delayOut;
    let pOut = ease((this.age - outStart) / this.fadeOut);
    return this.maxAlpha * pIn * (1 - pOut) * breath();
  }

  // Blurry when it arrives, sharp in the middle of its life, blurry again when it leaves
  currentBlur() {
    let appear = ease(this.age / (this.spreadIn + this.fadeIn));
    let vanishStart = this.spreadIn + this.fadeIn + this.hold;
    let vanish = ease((this.age - vanishStart) / (this.spreadOut + this.fadeOut));
    let focus = appear * (1 - vanish); // 0 = out of focus, 1 = in focus
    return this.baseBlur + (1 - focus) * 3;
  }

  // Is the mouse over this fragment?
  contains(mx, my) {
    let b = this.box();
    return mx > b.x1 && mx < b.x2 && my > b.y1 && my < b.y2;
  }

  display() {
    let baseBlur = this.currentBlur();
    if (this.hovered) baseBlur *= 0.4; // held by the mouse = more in focus

    for (let g of this.glyphs) {
      let a = this.glyphAlpha(g);
      if (a < 1) continue; // invisible letters: don't draw them

      // ARRIVAL: each letter flies in from a scattered spot, bigger and blurry,
      // and lands in place. arrive = 1 when it starts appearing, 0 when it has landed.
      let pIn = ease((this.age - g.delayIn) / this.fadeIn);
      let arrive = 1 - pIn;
      let ox = g.dx * arrive * this.size * 3;
      let oy = g.dy * arrive * this.size * 3;
      let sc = 1 + arrive * 1.2;

      // CAMERA: when the viewer moves, letters tremble
      let shake = agitation * this.size * 0.9;
      let jx = (noise(g.seed, millis() * 0.003) - 0.5) * 2 * shake;
      let jy = (noise(g.seed + 99, millis() * 0.003) - 0.5) * 2 * shake;

      let blur = baseBlur + arrive * 4 + agitation * 2.5;
      let px = this.x + g.x + ox + jx;
      let py = this.y + g.y + oy + jy;

      let glyph = {
        ch: g.ch, x: px, y: py, angle: g.angle, scale: sc,
        font: this.cssFont,
        alpha: a / 255,
        color: `rgb(${this.gray + 8}, ${this.gray + 2}, ${this.gray - 6})`, // warm grey-brown
      };

      if (blur < 0.6) {
        sharpGlyphs.push(glyph); // in focus: drawn last, crisp
      } else {
        // pick the closest blur layer
        let k = 0;
        for (let i = 1; i < BLUR_LEVELS.length; i++) {
          if (abs(BLUR_LEVELS[i] - blur) < abs(BLUR_LEVELS[k] - blur)) k = i;
        }
        drawGlyph(blurLayers[k].drawingContext, glyph);
        blurUsed[k] = true;
      }
    }
  }


  isDead() {
    return this.age > this.lifespan;
  }
}