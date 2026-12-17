const agents = [];

let minrange = 0;
let maxrange = 0;

let backgroundOpacity = 0;
let canvas;

// Easter egg: whenever an agent passes over the middle of the page, its colour
// drifts from the rainbow toward a certain crying basketball legend. The pull
// starts at zero and creeps up to full over a few minutes, so he fades in
// slowly and people go "wait, what is that in the background?"
// #rick or #badapple in the address: show that one, fast (for testing).
// Changing the hash doesn't reload the page, so we also listen for hashchange
// and swap the picture on the spot.
// Two minutes after a picture is fully painted, it moves on to the next one, so
// whoever found one gets to see the other too.
const EGG_HASHES = ["#rick", "#badapple"];
const EGGS = ["images/egg-rick.webp", "images/egg-badapple.webp"];
const IMAGE_MIX = 1; // where the ramp ends: 1 = the picture's own colours
const CYCLE_AFTER_MS = 2 * 60 * 1000; // how long a finished picture stays before the next
let rampMs = 2 * 60 * 1000;
let rampStart = 0;
let loadId = 0; // so a slow, older image load can't replace a newer one
let eggIndex = -1; // which of EGGS is showing
let cycleTimer = null;

function imageMix() {
  const t = constrain((millis() - rampStart) / rampMs, 0, 1);
  return IMAGE_MIX * t * t; // eases in, so it stays invisible for the first minute or so
}
let face = null; // { rgb, w, h } once sadjordan.png has loaded

window.addEventListener("hashchange", () => {
  if (EGG_HASHES.includes(location.hash)) startPainting();
});

function startPainting() {
  // the hashed picture if there is one, otherwise a different picture on each visit
  const egg = EGG_HASHES.indexOf(location.hash);
  rampMs = egg >= 0 ? 10 * 1000 : 2 * 60 * 1000;
  paintEgg(egg >= 0 ? egg : floor(random(EGGS.length)));
}

// load picture i and start fading it in; the new picture's ramp starts from zero,
// so the old one gets painted over by the rainbow as the new one comes through
function paintEgg(i) {
  clearTimeout(cycleTimer);
  eggIndex = i;
  const id = ++loadId;
  loadImage(EGGS[i], (img) => {
    if (id !== loadId) return;
    cycleTimer = setTimeout(() => paintEgg((eggIndex + 1) % EGGS.length), rampMs + CYCLE_AFTER_MS);
    img.resize(480, 0);
    img.loadPixels();
    // a blurred copy of the outline, so the picture feathers into the rainbow at its edge
    const w = img.width, h = img.height, R = 10;
    let soft = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) soft[i] = img.pixels[i * 4 + 3] / 255;
    soft = boxBlur(boxBlur(soft, w, h, R), w, h, R);
    face = { px: img.pixels, soft, w, h };
    rampStart = millis();
  });
}

// cheap blur: average over a (2R+1) square, done as two passes
function boxBlur(src, w, h, R) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -R; x <= R; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * R + 1);
      acc += src[y * w + Math.min(w - 1, x + R + 1)] - src[y * w + Math.max(0, x - R)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -R; y <= R; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * R + 1);
      acc += tmp[Math.min(h - 1, y + R + 1) * w + x] - tmp[Math.max(0, y - R) * w + x];
    }
  }
  return out;
}

// where the face sits on the canvas: centred, about 60% of the short side tall
function faceBox() {
  const h = min(width, height) * 0.6;
  const w = (h * face.w) / face.h;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

// the picture's colour under (x, y), or null outside it
function faceColourAt(x, y) {
  if (!face) return null;
  const b = faceBox();
  const u = floor(((x - b.x) / b.w) * face.w);
  const v = floor(((y - b.y) / b.h) * face.h);
  if (u < 0 || v < 0 || u >= face.w || v >= face.h) return null;
  const i = v * face.w + u;
  const edge = face.soft[i] * face.soft[i]; // 0 outside, 1 well inside, soft in between
  if (edge < 0.02) return null;
  const k = i * 4;
  return [face.px[k], face.px[k + 1], face.px[k + 2], edge];
}

function setup() {
  canvas = createCanvas(windowWidth, windowHeight);
  // First thing in <body> and sticky rather than fixed: it still stays put while
  // scrolling, but during iOS Safari's pull-to-refresh bounce it slides down with
  // the glass card instead of staying behind. (p5 puts it inside <main> otherwise.)
  document.body.prepend(canvas.elt);
  canvas.style("position", "sticky");
  canvas.style("top", "0");
  canvas.style("z-index", 0);
  pullUpUnderCanvas();
  for (let i = 0; i < 20; i++) {
    agents.push(new Person(width / 2, height / 2));
  }

  function switchItUp() {
    if (minrange === 0 && maxrange === 0) {
      minrange = random(-10, 0);
      maxrange = random(0, 10);
    } else {
      minrange = 0;
      maxrange = 0;
    }
  }

  setInterval(switchItUp, 5000);
  setTimeout(startPainting, 2000); // the picture loads quietly after the page does

  // calmer for people who ask their OS for less motion
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    frameRate(12);
  }
}

function draw() {
  background(255, 255, 255, backgroundOpacity);
  for (let i = 0; i < agents.length; i++) {
    agents[i].update();
    agents[i].borders();
    agents[i].render();
  }
}

// a new agent swoops in from a random edge of the screen
function spawnFromEdge() {
  const side = floor(random(4));
  const x = side === 0 ? -20 : side === 1 ? width + 20 : random(width);
  const y = side === 2 ? -20 : side === 3 ? height + 20 : random(height);
  const p = new Person(x, y);
  p.velocity = p5.Vector.sub(createVector(mouseX, mouseY), p.position).setMag(10);
  p.strokeCol = floor(random(360));
  p.entering = 60; // frames before it starts wrapping around the edges
  agents.push(p);
}

// right-click (or a two-finger hold on touch screens) switches trails on and off
function toggleBackground() {
  backgroundOpacity = backgroundOpacity === 0 ? 255 : 0;
}

function mousePressed(e) {
  // the second finger of a two-finger hold shouldn't also add a triangle
  if (e && e.touches && e.touches.length > 1) return;
  // left click on empty space adds an agent; clicks on links, buttons and cards stay theirs
  if (mouseButton === "left") {
    const t = e && e.target;
    if (t && t.closest && t.closest("a, button, summary, .card, .archive-list li")) return;
    if (agents.length < 150) spawnFromEdge();
    return;
  }
  if (mouseButton === "right") toggleBackground();
}

// Holding two fingers down for a quarter second = right-click. It fires while the fingers
// are still down; lifting early, a third finger, or moving (pinch, two-finger scroll) cancels.
const HOLD_MS = 250;
let twoHold = null; // { timer, pts } while a two-finger hold is in progress
function cancelTwoHold() {
  if (twoHold) clearTimeout(twoHold.timer);
  twoHold = null;
}
document.addEventListener("touchstart", (e) => {
  cancelTwoHold();
  if (e.touches.length !== 2) return;
  twoHold = {
    pts: [...e.touches].map((p) => [p.clientX, p.clientY]),
    timer: setTimeout(() => { toggleBackground(); twoHold = null; }, HOLD_MS),
  };
}, { passive: true });
document.addEventListener("touchmove", (e) => {
  if (!twoHold) return;
  for (const p of e.touches) {
    const moved = twoHold.pts.every(([x, y]) => Math.hypot(p.clientX - x, p.clientY - y) > 12);
    if (moved) return cancelTwoHold();
  }
}, { passive: true });
document.addEventListener("touchend", cancelTwoHold, { passive: true });
document.addEventListener("touchcancel", cancelTwoHold, { passive: true });

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  pullUpUnderCanvas();
}

// a negative bottom margin as tall as the canvas, so the page sits on top of it
// instead of starting below it
function pullUpUnderCanvas() {
  canvas.style("margin-bottom", `-${height}px`);
}

class Person {
  constructor(x, y) {
    this.acceleration = createVector(0, 0);
    this.velocity = createVector(random(-1, 1), random(-1, 1));
    this.position = createVector(x, y);
    this.r = 3.0;
    this.maxspeed = 15; // Maximum speed
    this.maxforce = 0.05; // Maximum steering force
    this.strokeCol = 0;
  }

  applyForce(force) {
    this.acceleration.add(force);
  }

  update() {
    // Update velocity
    this.velocity.add(this.seek(createVector(mouseX, mouseY)));
    this.r = this.velocity.mag() + random(minrange, maxrange);
    // Limit speed
    this.velocity.limit(this.maxspeed);
    this.position.add(this.velocity);
    // Reset accelertion to 0 each cycle
    this.acceleration.mult(0);
    this.strokeCol += 1;
    if (this.strokeCol > 360) {
      this.strokeCol = 0;
    }
  }

  // A method that calculates and applies a steering force towards a target
  // STEER = DESIRED MINUS VELOCITY
  seek(target) {
    let desired = p5.Vector.sub(target, this.position); // A vector pointing from the location to the target
    // Normalize desired and scale to maximum speed
    desired.normalize();
    desired.mult(this.maxspeed);
    // Steering = Desired minus Velocity
    let steer = p5.Vector.sub(desired, this.velocity);
    steer.limit(this.maxforce); // Limit to maximum steering force
    return steer;
  }

  render() {
    // Draw a triangle rotated in the direction of velocity
    let theta = this.velocity.heading() + radians(90);
    let col = color(`hsl(${this.strokeCol},100%, 68%)`);
    const pic = faceColourAt(this.position.x, this.position.y);
    // over the picture the triangles shrink as the mix ramps up, like a finer brush,
    // so the face comes out sharper instead of in big blocks
    let size = 1;
    if (pic) {
      const m = imageMix();
      col = lerpColor(col, color(pic[0], pic[1], pic[2]), m * pic[3]);
      size = 1 - 0.75 * m * pic[3];
    }
    let r = this.r * size;
    let weight = (sin(millis() / 5000) * 5 + 5) * size;
    fill(col);
    stroke(col);
    strokeWeight(weight);
    push();
    translate(this.position.x, this.position.y);
    rotate(theta);
    beginShape();
    vertex(0, -r * 2);
    vertex(-r, r * 2);
    vertex(r, r * 2);
    endShape(CLOSE);
    pop();
  }

  borders() {
    if (this.entering > 0) {
      this.entering--;
      return;
    }
    if (this.position.x < -this.r) this.position.x = width + this.r;
    if (this.position.y < -this.r) this.position.y = height + this.r;
    if (this.position.x > width + this.r) this.position.x = -this.r;
    if (this.position.y > height + this.r) this.position.y = -this.r;
  }
}

document.oncontextmenu = function () {
  return false;
};
