(() => {
"use strict";
const $ = id => document.getElementById(id);
const rand = n => Math.floor(Math.random() * n);
const pick = a => a[rand(a.length)];
const KEY = "mindTwist";
const SHAPES = ["circle", "square", "triangle", "diamond", "star", "arrow"];
// [min objects, max objects, seconds, odd hue gap]
const TIERS = [[6, 9, 20, 140], [9, 12, 18, 65], [12, 16, 15, 38], [16, 20, 12, 28]];

const save = { best: 0, unlocked: 1, done: 0, sound: true };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

const s = { level: 1, round: 1, score: 0, lives: 3, correct: 0, snap: null,
  left: 0, total: 0, odd: 0, locked: true, paused: false };
let tick = null, later = null, audio = null, anim = null, shown = 0;

/* ---------- sound ---------- */
function sound(type) {
  if (!save.sound) return;
  const notes = { click: [440], good: [523, 784], bad: [200, 130], level: [523, 659, 784, 1047], over: [330, 262, 196, 131] };
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    notes[type].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.11;
      o.frequency.value = f;
      o.type = type === "bad" || type === "over" ? "sawtooth" : "triangle";
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.16);
    });
  } catch (e) {}
}

/* ---------- puzzle: all tiles equal except exactly one ---------- */
function makePuzzle(level) {
  const tier = Math.floor((level - 1) / 5);
  const [min, max, secs, gap] = TIERS[tier];
  const count = min + Math.round((max - min) * ((level - 1) % 5) / 4);
  const types = [["color", "shape"], ["color", "shape", "size", "combo"],
    ["color", "size", "rotation", "combo"], ["color", "size", "rotation", "combo"]][tier];
  const type = pick(types);
  const base = { shape: pick(SHAPES), hue: rand(360), scale: 1, rot: 0 };
  if (type === "rotation") base.shape = pick(["triangle", "arrow"]);
  const odd = { ...base };
  if (type === "color") odd.hue += gap;
  if (type === "shape") odd.shape = pick(SHAPES.filter(x => x !== base.shape));
  if (type === "size") odd.scale = tier < 2 ? 0.65 : 0.75;
  if (type === "rotation") odd.rot = tier === 2 ? 180 : pick([-35, 35]);
  if (type === "combo") {
    odd.hue += gap;
    odd.scale = 0.82;
  }
  const items = Array(count).fill(base);
  const index = rand(count);
  items[index] = odd;
  return { items, index, secs };
}

/* ---------- tricky puzzles: still exactly one correct tile ---------- */
function isTricky() {
  return s.round === 3 || (s.level > 10 && s.round === 2);
}
function makeTricky(level) {
  const normal = makePuzzle(level), n = normal.items.length;
  const hue = rand(360), index = rand(n);
  const base = { shape: pick(SHAPES), hue, scale: 1, rot: 0 };
  const types = ["mix"];
  if (level > 5) types.push("ring", "mirror");
  if (level > 10) types.push("spin", "spin");
  const type = pick(types);
  let items;
  if (type === "mix") {
    // half are shape A in colour 1, half shape B in colour 2; odd is A in colour 2
    const [a, b] = [...SHAPES].sort(() => Math.random() - 0.5);
    const A = { ...base, shape: a }, B = { ...base, shape: b, hue: hue + 140 };
    items = Array.from({ length: n - 1 }, (_, i) => i % 2 ? B : A).sort(() => Math.random() - 0.5);
    items.splice(index, 0, { ...A, hue: B.hue });
  } else if (type === "ring") {
    const ring = { ...base, shape: pick(["circle", "square"]), hole: 24 };
    items = Array(n).fill(ring);
    items[index] = { ...ring, hole: level > 15 ? 34 : 40 };
  } else {
    // mirror: one L shape is flipped. spin: the same, but every tile is also rotated
    const turn = () => type === "spin" ? rand(4) * 90 : 0;
    items = Array.from({ length: n }, (_, i) => ({ ...base, shape: "bent", rot: turn(), flip: i === index }));
  }
  return { items, index, secs: normal.secs + 5 };
}

function renderGrid() {
  const p = isTricky() ? makeTricky(s.level) : makePuzzle(s.level), n = p.items.length, grid = $("grid");
  s.odd = p.index;
  document.querySelector("#game h2").style.cssText = "";
  document.querySelector("#game h2").textContent = isTricky() ? "🧩 Tricky round! Look closely" : "Which one is different?";
  s.total = s.left = p.secs * 1000;
  grid.style.gridTemplateColumns = `repeat(${n <= 9 ? 3 : n <= 16 ? 4 : 5}, minmax(0, 1fr))`;
  grid.replaceChildren(...p.items.map((it, i) => {
    const b = document.createElement("button");
    b.className = "tile";
    b.dataset.index = i;
    b.style.animationDelay = i * 15 + "ms";
    b.setAttribute("aria-label", "Shape " + (i + 1));
    const shape = document.createElement("span");
    shape.className = "shape " + it.shape;
    shape.style.background = `hsl(${it.hue} 85% 62%)`;
    shape.style.transform = `rotate(${it.rot}deg) scale(${it.flip ? -it.scale : it.scale}, ${it.scale})`;
    if (it.hole) {
      const mask = `radial-gradient(circle, transparent ${it.hole}%, #000 ${it.hole + 1}%)`;
      shape.style.maskImage = shape.style.webkitMaskImage = mask;
    }
    b.append(shape);
    return b;
  }));
}

/* ---------- other puzzle types: one type per level, repeating every 5 levels ---------- */
const TYPES = ["odd", "memory", "colour", "biggest", "scramble", "maths", "order", "slide", "sequence"];
const levelType = () => TYPES[(s.level - 1) % TYPES.length];
const shuffle = a => a.sort(() => Math.random() - 0.5);

function setup(title, hint, cols, secs) {
  document.querySelector("#game h2").style.cssText = "";
  document.querySelector("#game h2").textContent = title;
  $("hint").textContent = hint;
  $("grid").style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  $("grid").replaceChildren();
  s.total = s.left = secs * 1000;
}
function card(text, onTap) {
  const b = document.createElement("button");
  b.className = "mtile";
  b.textContent = text;
  b.onclick = () => { if (!s.locked && !s.paused) onTap(b); };
  $("grid").append(b);
  return b;
}
const stage = () => Math.floor((s.level - 1) / 5); // 0 to 3

function memory() {
  const pairs = [3, 4, 6, 8][stage()];
  const icons = shuffle(["🍎", "🚀", "⭐", "🐱", "🎵", "⚽", "🌙", "🔥"]).slice(0, pairs);
  setup("Memory Match", "Find all the matching pairs.", pairs === 3 ? 3 : 4, 20 + pairs * 4);
  let open = [], found = 0;
  shuffle([...icons, ...icons]).forEach(icon => {
    const c = card("?", () => {
      if (open.length === 2 || c.textContent !== "?") return;
      c.textContent = icon;
      sound("click");
      open.push(c);
      if (open.length < 2) return;
      if (open[0].textContent === open[1].textContent) {
        open = [];
        if (++found === pairs) finish(true);
      } else {
        setTimeout(() => { open.forEach(x => x.textContent = "?"); open = []; }, 800);
      }
    });
    c.dataset.v = icon;
  });
}

function colour() {
  const all = [["RED", "#ff4d4d"], ["BLUE", "#4d8dff"], ["GREEN", "#3ddc6d"], ["YELLOW", "#ffe14d"], ["PINK", "#ff6ec7"], ["WHITE", "#ffffff"]];
  const list = shuffle(all.slice()).slice(0, [4, 4, 6, 6][stage()]);
  const [word, ink] = list; // the word and the ink are always different colours
  setup(word[0], "Tap the COLOUR of the letters, not the word.", list.length > 4 ? 3 : 2, [12, 10, 8, 7][stage()]);
  document.querySelector("#game h2").style.cssText = `color:${ink[1]};font-size:clamp(3rem,14vw,5rem)`;
  shuffle(list.slice()).forEach(([name]) => card(name, c => {
    const right = name === ink[0];
    c.classList.add(right ? "good" : "bad");
    finish(right);
  }).style.fontSize = "clamp(1rem, 5vw, 1.6rem)");
}

function biggest() {
  const max = [20, 50, 100, 200][stage()];
  const numbers = new Set();
  while (numbers.size < 4) numbers.add(rand(max) + 1);
  const top = Math.max(...numbers);
  setup("Biggest Number", "Tap the biggest number.", 2, 15);
  [...numbers].forEach(v => card(v, c => {
    c.classList.add(v === top ? "good" : "bad");
    finish(v === top);
  }));
}

function scramble() {
  const lists = [
    [["MANGO", "Fruit"], ["CLOUD", "In the sky"], ["HOUSE", "You live in it"], ["ROBOT", "Machine"], ["MUSIC", "You hear it"], ["CHAIR", "Furniture"]],
    [["ROCKET", "Goes to space"], ["PUZZLE", "You solve it"], ["GUITAR", "Instrument"], ["MONKEY", "Animal"], ["RAINBOW", "Seen after rain"], ["PENGUIN", "Bird"]]
  ];
  const [word, clue] = pick(lists[stage() < 2 ? 0 : 1]);
  setup("Word Scramble", "", 4, stage() < 2 ? 30 : 40);
  let letters = [...word];
  while (letters.join("") === word) letters = shuffle(letters);
  let typed = "", used = [];
  const show = () => $("hint").textContent =
    `Clue: ${clue}. Your word: ${[...word].map((_, i) => typed[i] || "_").join(" ")}`;
  letters.forEach(letter => card(letter, c => {
    typed += letter;
    used.push(c);
    c.style.visibility = "hidden";
    sound("click");
    show();
    if (typed.length < word.length) return;
    if (typed !== word) $("hint").textContent = "Wrong! The word was " + word;
    finish(typed === word);
  }));
  card("⌫", () => {
    if (!used.length) return;
    used.pop().style.visibility = "visible";
    typed = typed.slice(0, -1);
    show();
  }).setAttribute("aria-label", "Delete last letter");
  show();
}

function sequence() {
  const start = rand(5) + 1, step = rand(stage() < 1 ? 3 : 8) + 2;
  const double = stage() >= 2 && Math.random() < 0.5;
  const term = i => double ? start * 2 ** i : start + step * i;
  const answerValue = term(4);
  const options = new Set([answerValue]);
  while (options.size < 4) options.add(Math.max(1, answerValue + rand(11) - 5));
  setup([0, 1, 2, 3].map(term).join(", ") + ", ?", "Which number comes next?", 2, 20);
  shuffle([...options]).forEach(v => card(v, c => {
    c.classList.add(v === answerValue ? "good" : "bad");
    finish(v === answerValue);
  }));
}

function maths() {
  const max = [10, 20, 40, 60][stage()];
  let a = rand(max) + 2, b = rand(max) + 2, op = pick(stage() < 2 ? ["+", "-"] : ["+", "-", "×"]);
  if (op === "-" && b > a) [a, b] = [b, a];
  if (op === "×") { a = rand(11) + 2; b = rand(8) + 2; }
  const result = op === "+" ? a + b : op === "-" ? a - b : a * b;
  const options = new Set([result]);
  while (options.size < 4) options.add(Math.max(0, result + rand(13) - 6));
  setup(`${a} ${op} ${b} = ?`, "Tap the correct answer.", 2, 15);
  shuffle([...options]).forEach(v => card(v, c => {
    c.classList.add(v === result ? "good" : "bad");
    finish(v === result);
  }));
}

function order() {
  const n = [6, 9, 12, 16][stage()];
  setup("Number Order", `Tap the numbers from 1 to ${n}.`, n <= 9 ? 3 : 4, 10 + n);
  let next = 1;
  shuffle(Array.from({ length: n }, (_, i) => i + 1)).forEach(v => card(v, c => {
    if (v !== next) { c.classList.add("bad"); return finish(false); }
    c.style.visibility = "hidden";
    sound("click");
    if (++next > n) finish(true);
  }));
}

function slide() {
  const cells = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  const near = (a, b) => Math.abs(a % 3 - b % 3) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) === 1;
  const swap = i => { const g = cells.indexOf(0); [cells[g], cells[i]] = [cells[i], cells[g]]; };
  setup("Number Slide", "Tap a tile next to the gap. Arrange 1 to 8 in order.", 3, 60);
  // real moves only (no undoing the last one), so it is always solvable
  for (let k = 0, last = -1; k < [4, 8, 14, 20][stage()]; k++) {
    const gap = cells.indexOf(0);
    const i = pick(cells.map((_, j) => j).filter(j => near(j, gap) && j !== last));
    swap(i);
    last = gap;
  }
  const draw = () => {
    $("grid").replaceChildren();
    cells.forEach((v, i) => {
      const c = card(v || "", () => {
        if (!near(i, cells.indexOf(0))) return;
        swap(i);
        sound("click");
        draw();
        if (cells.every((x, j) => x === (j + 1) % 9)) finish(true);
      });
      if (!v) c.style.visibility = "hidden";
    });
  };
  draw();
}

function showPuzzle() {
  const type = levelType();
  if (type === "odd") {
    renderGrid();
    $("hint").textContent = "Find the odd one out!";
  } else {
    ({ memory, colour, biggest, scramble, maths, order, slide, sequence })[type]();
  }
}

/* ---------- timer ---------- */
function stopTimers() {
  clearInterval(tick);
  clearTimeout(later);
  tick = later = null;
}
function runTimer() {
  clearInterval(tick);
  let last = performance.now();
  tick = setInterval(() => {
    const now = performance.now();
    s.left = Math.max(0, s.left - (now - last));
    last = now;
    drawTimer();
    if (s.left === 0) answer(-1);
  }, 100);
}
function drawTimer() {
  $("time").textContent = Math.ceil(s.left / 1000);
  $("bar").style.width = (s.left / s.total * 100) + "%";
  $("game").classList.toggle("low", s.left <= 5000);
}

/* ---------- HUD ---------- */
function countScore() {
  cancelAnimationFrame(anim);
  const from = shown, start = performance.now();
  const step = now => {
    const k = Math.max(0, Math.min(1, (now - start) / 400));
    shown = Math.round(from + (s.score - from) * k);
    $("score").textContent = shown;
    if (k < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}
function hud() {
  if (s.score > save.best) { save.best = s.score; persist(); }
  $("level").textContent = s.level;
  $("round").textContent = s.round;
  $("best").textContent = save.best;
  $("correct").textContent = s.correct;
  $("done").textContent = save.done;
  $("lives").textContent = "♥".repeat(s.lives) + "♡".repeat(3 - s.lives);
  countScore();
}

/* ---------- flow ---------- */
function nextRound() {
  stopTimers();
  closeModal();
  s.locked = s.paused = false;
  showPuzzle();
  hud();
  drawTimer();
  runTimer();
}
function startLevel(level) {
  s.level = level;
  s.round = 1;
  s.snap = { score: s.score, lives: s.lives, correct: s.correct };
  nextRound();
}
function newRun(level) {
  Object.assign(s, { score: 0, lives: 3, correct: 0 });
  shown = 0;
  $("home").hidden = true;
  $("game").hidden = false;
  startLevel(level);
}
function answer(i) {
  if (s.locked || s.paused) return;
  const tiles = $("grid").children;
  if (levelType() !== "odd") return finish(false); // time ran out
  const right = i === s.odd && s.left > 0;
  if (i >= 0 && !right) tiles[i].classList.add("bad");
  tiles[s.odd].classList.add("good");
  finish(right);
}
function finish(right) {
  if (s.locked) return;
  s.locked = true;
  stopTimers();
  if (right) {
    s.score += 100 + Math.round(50 * s.left / s.total);
    s.correct++;
    confetti(14);
    sound("good");
  } else {
    s.lives--;
    sound("bad");
  }
  hud();
  later = setTimeout(() => {
    if (s.lives <= 0) return gameOver();
    if (!right) return nextRound();   // same round, new puzzle
    if (s.round < 3) { s.round++; return nextRound(); }
    levelDone();
  }, 1000);
}
function levelDone() {
  s.score += 200;
  save.done = Math.max(save.done, s.level);
  save.unlocked = Math.max(save.unlocked, Math.min(20, s.level + 1));
  persist();
  hud();
  confetti(60);
  sound("level");
  if (s.level === 20) {
    modal("YOU DID IT!", `Brain Master Unlocked!<br>Final Score: ${s.score}<br>Total Levels Completed: ${save.done}`,
      [["Play Again", () => newRun(1)], ["Main Menu", goHome]]);
  } else {
    modal("Level " + s.level + " complete!", "+200 bonus<br>Score: " + s.score,
      [["Next Level", () => startLevel(s.level + 1)], ["Main Menu", goHome]]);
  }
}
function gameOver() {
  stopTimers();
  sound("over");
  modal("Game Over", `Score: ${s.score}<br>Best: ${save.best}<br>Level reached: ${s.level}`,
    [["Try Again", () => newRun(s.level)], ["Main Menu", goHome]]);
}
function pause() {
  if (s.locked || s.paused || $("game").hidden) return;
  s.left = Math.max(0, s.left);
  s.paused = true;
  stopTimers();
  modal("Paused", "Timer is stopped.", [
    ["Resume", () => { closeModal(); s.paused = false; runTimer(); }],
    ["Restart Level", () => { Object.assign(s, s.snap); shown = s.score; startLevel(s.level); }],
    ["Main Menu", goHome]
  ]);
}
function goHome() {
  stopTimers();
  closeModal();
  s.locked = true;
  s.paused = false;
  $("game").hidden = true;
  $("home").hidden = false;
  $("homeBest").textContent = save.best;
  $("homeDone").textContent = save.done;
  $("levelSelect").replaceChildren(...Array.from({ length: save.unlocked }, (_, i) => new Option("Level " + (i + 1), i + 1)));
  $("levelSelect").value = save.unlocked;
}

/* ---------- UI ---------- */
function modal(title, html, buttons) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = html; // only our own fixed text
  $("modalButtons").replaceChildren(...buttons.map(([text, fn]) => {
    const b = document.createElement("button");
    b.className = "btn";
    b.textContent = text;
    b.onclick = () => { sound("click"); fn(); };
    return b;
  }));
  $("overlay").hidden = false;
  $("modalButtons").firstChild.focus();
}
function closeModal() { $("overlay").hidden = true; }
function confetti(n) {
  for (let i = 0; i < n; i++) {
    const c = document.createElement("span");
    c.className = "confetti";
    c.style.left = rand(100) + "vw";
    c.style.background = pick(["#A855F7", "#EC4899", "#22D3EE"]);
    c.style.animationDelay = rand(400) + "ms";
    c.onanimationend = () => c.remove();
    document.body.append(c);
  }
}
function soundLabels() {
  document.querySelectorAll('[data-action="sound"]').forEach(b => b.textContent = save.sound ? "🔊 Sound On" : "🔇 Sound Off");
}

const actions = {
  play: () => newRun(Number($("levelSelect").value)),
  how: () => modal("How to Play", "<ol><li>Every level has a puzzle type: Odd One Out, Memory Match, Color Trap, Biggest Number, Word Scramble, Maths, Number Order Number Slide or Next in Sequence.</li><li>Read the line under the board.</li><li>Complete 3 rounds to finish a level.</li><li>Avoid wrong answers and timeouts.</li><li>Complete all 20 levels.</li></ol>", [["Got it", closeModal]]),
  sound: () => { save.sound = !save.sound; persist(); soundLabels(); },
  pause
};
document.addEventListener("click", e => {
  const tile = e.target.closest(".tile");
  if (tile) return answer(Number(tile.dataset.index));
  const b = e.target.closest("[data-action]");
  if (b) { actions[b.dataset.action](); sound("click"); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

for (let i = 0; i < 12; i++) {
  const f = document.createElement("i");
  const size = 20 + rand(50);
  f.style.cssText = `width:${size}px;height:${size}px;left:${rand(100)}%;top:${rand(100)}%;border-radius:${pick(["50%", "8px"])};animation-delay:-${rand(12)}s`;
  $("bg").append(f);
}
soundLabels();
goHome();
})();
