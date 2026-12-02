/* Part 1: "Worlds built from rules" (reference cards) → "Rooms, connected with purpose"
   → "2D Dungeon Generator" (saved outputs, one flipping map card per seed).
   Every visual state is a function of (scene, step) so page / full / notes stay in sync. */
(() => {
  "use strict";
  const MAPS = window.PITCH_MAPS;
  const PAGE = Deck.MODE === "page";
  const el = (html) => {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };

  // Buttons that carry a step jump to it (choices, seed picker).
  document.querySelectorAll(".scene button[data-step]").forEach((b) =>
    b.addEventListener("click", () => Deck.goto(b.closest(".scene").id, +b.dataset.step)),
  );
  const markActive = (scene, s) =>
    scene.querySelectorAll("button[data-step]").forEach((b) => b.classList.toggle("is-active", +b.dataset.step === s));

  /* ===================================================================
     Inspiration → the question
     =================================================================== */
  const intro = document.getElementById("intro");
  const CARDS = [["realm", "Realm"], ["city", "City"], ["village", "Village"], ["cave", "Cave / Glade"], ["dungeon", "Dungeon"], ["dwelling", "Dwelling"]];
  const PINS = [[39, 21], [84, 34], [77, 48]]; // room geometry, circulation, spatial hierarchy (% of the image)
  const wdeck = intro.querySelector(".wdeck");
  const cards = CARDS.map(([k, name]) => {
    const pins = k === "dungeon"
      ? PINS.map(([x, y], i) => `<span class="pin" data-step="${i + 1}" style="--x:${x}%;--y:${y}%"></span>`).join("")
      : "";
    const c = el(`<div class="wcard" data-k="${k}">
        <div class="wcard-body tilt" data-tilt="12">
          <div class="wcard-img"><img alt="${name}" draggable="false" src="assets/ref.local/watabou/card_${k}.jpg">${pins}</div>
          <div class="wcard-name">${name}</div>
        </div>
      </div>`);
    c.querySelector("img").addEventListener("error", () => c.classList.add("is-missing"));
    wdeck.appendChild(c);
    return c;
  });
  const hero = cards[4];
  let CW = 270, CH = 470;

  function place(c, x, y, r, s, o, delay) {
    c.style.transitionDelay = `${delay}ms, ${delay}ms`;
    c.style.transform = `translate(${x - CW / 2}px, ${y - CH / 2}px) rotate(${r}deg) scale(${s})`;
    c.style.opacity = o;
    c.style.pointerEvents = o > 0.5 ? "" : "none";
  }
  function layoutCards(s, dealing) {
    CW = hero.offsetWidth || CW;
    CH = hero.offsetHeight || CH;
    cards.forEach((c, i) => {
      const k = i - 2.5;
      const fan = { x: 960 + k * (CW + 28), y: 716 + k * k * 6, r: k * 2 };
      if (s === 0) place(c, fan.x, fan.y, fan.r, 1, 1, dealing ? i * 110 + 250 : Math.abs(k) * 40);
      else if (c === hero) place(c, 500, 560, -2, 1.5, 1, 0);
      else place(c, fan.x, fan.y + 180, fan.r * 1.8, 0.9, 0, (2.5 - Math.abs(k)) * 50);
    });
    hero.querySelectorAll(".pin").forEach((p) => p.classList.toggle("is-active", +p.dataset.step === s));
    markActive(intro, s);
  }
  function withoutTransition(fn) {
    cards.forEach((c) => (c.style.transition = "none"));
    fn();
    wdeck.getBoundingClientRect();
    cards.forEach((c) => (c.style.transition = ""));
  }
  const stackCards = () => cards.forEach((c, i) => place(c, 960 + (i - 2.5) * 14, 1500, (i - 2.5) * 10, 0.92, 1, 0));
  withoutTransition(stackCards);

  Deck.register("intro", {
    enter(_, s, dir) {
      if (dir > 0 && s === 0) {
        withoutTransition(stackCards);
        layoutCards(0, true);
      } else withoutTransition(() => layoutCards(s, false));
    },
    step(_, s) { layoutCards(s, false); },
    reset() { withoutTransition(stackCards); },
  });

  /* ===================================================================
     2D Dungeon Generator — one map card, flipped to each seed
     =================================================================== */
  const project = document.getElementById("project");
  const SEEDS = ["1473", "5660", "2306"];
  const HALL = { octagon: "octagonal hall", hexagon: "hexagonal hall", circle: "round hall" };
  const faces = Array.from(project.querySelectorAll(".mc-face"));
  const inner = project.querySelector(".mc-inner");
  const facts = project.querySelector(".facts");
  const hover = project.querySelector(".map-hover");
  let shown = null, angle = 0, current = null, walkRaf = 0, walkT0 = 0, timers = [], leaveTimer = 0;

  const factsHTML = (m) => {
    const s = m.stats;
    const extra = [s.hall && HALL[s.hall], s.diagonals ? "45° shortcut" : s.arcs ? "curved link" : null].filter(Boolean).join(" · ");
    return `<span class="discipline-card">Graphic<br>Design</span><span class="discipline-card">Architecture</span><span class="discipline-card">Game<br>Design</span>`;
  };
  function onHover(info) {
    hover.classList.toggle("is-on", !!info);
    if (info) hover.innerHTML = `<b>${info.name}</b>${info.blurb}`;
  }
  function walk(now) {
    if (!walkT0) walkT0 = now;
    if (current) current.walk(((now - walkT0) / 15000) % 1);
    walkRaf = requestAnimationFrame(walk);
  }
  function startWalk() {
    if (!walkRaf) { walkT0 = 0; walkRaf = requestAnimationFrame(walk); }
  }
  function stopWalk() {
    cancelAnimationFrame(walkRaf);
    walkRaf = 0;
  }

  function showSeed(s, dir, instant) {
    const seed = SEEDS[s];
    markActive(project, s);
    if (seed === shown) return;
    timers.forEach(clearTimeout);
    timers = [];
    const first = shown === null;
    shown = seed;
    if (!first) angle += dir >= 0 ? 180 : -180;
    const visible = ((angle / 180) % 2 + 2) % 2;
    const face = faces[visible];
    face.innerHTML = "";
    const mv = MapView.render(MAPS[seed], { aspect: 974 / 704, route: true, interactive: true, links: true, parts: true, onHover });
    face.appendChild(mv.svg);
    faces.forEach((f, i) => f.classList.toggle("is-hidden", i !== visible));
    inner.style.transition = instant || first ? "none" : "";
    inner.style.transform = `rotateY(${angle}deg)`;
    current = mv;
    walkT0 = 0;
    if (instant) mv.draw(true);
    else timers.push(setTimeout(() => mv.draw(), first ? 500 : 420));
    if (instant || first) facts.innerHTML = factsHTML(MAPS[seed]);
    else {
      facts.classList.add("is-swapping");
      timers.push(setTimeout(() => {
        facts.innerHTML = factsHTML(MAPS[seed]);
        facts.classList.remove("is-swapping");
      }, 300));
    }
    onHover(null);
    startWalk();
  }
  function resetProject() {
    stopWalk();
    timers.forEach(clearTimeout);
    timers = [];
    shown = null;
    current = null;
    angle = 0;
    faces.forEach((f) => (f.innerHTML = ""));
    inner.style.transition = "none";
    inner.style.transform = "";
    onHover(null);
  }

  Deck.register("project", {
    enter(_, s, dir) {
      clearTimeout(leaveTimer);
      showSeed(s, dir, dir < 0);
    },
    step(_, s, from) { showSeed(s, s > from ? 1 : -1, false); },
    leave() {
      if (!PAGE) leaveTimer = setTimeout(resetProject, 1000);
    },
    reset: resetProject,
  });
})();

/* Inspiration screenshots are added by hand; show the expected file name until they exist. */
document.querySelectorAll(".shot-frame img").forEach((img) => {
  const missing = () => img.closest(".shot-frame").classList.add("is-missing");
  img.addEventListener("error", missing);
  if (img.complete && img.naturalWidth === 0) missing();
});
