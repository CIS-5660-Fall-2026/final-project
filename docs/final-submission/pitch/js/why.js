/* What makes it different:
   "Connected is not enough" — first version vs final, same seed, with a draggable divider.
   "Drawn like a plan, played like a level" — the plan, a zoom into the playable floor, new floors per seed. */
(() => {
  "use strict";
  const MAPS = window.PITCH_MAPS;
  const PAGE = Deck.MODE === "page";
  const NS = "http://www.w3.org/2000/svg";
  const f = (n) => Math.round(n * 1000) / 1000;
  const svg = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const markActive = (scene, s) =>
    scene.querySelectorAll(".choice[data-step]").forEach((b) => b.classList.toggle("is-active", +b.dataset.step === s));
  const rotator = (rot) => (rot === 90 ? (p) => [-p[1], p[0]] : (p) => p);

  /* ===================================================================
     Connected is not enough
     =================================================================== */
  const contrast = document.getElementById("contrast");
  const wipe = contrast.querySelector(".wipe");
  const WIPE_ASPECT = (940 - 52) / (760 - 80);
  const before = MapView.render(window.PITCH_FIRST, { aspect: WIPE_ASPECT, links: false, parts: false });
  contrast.querySelector(".wipe-layer.before").appendChild(before.svg);
  const FM = MAPS["1473"];
  const after = MapView.render(FM, { aspect: WIPE_ASPECT, interactive: true });
  contrast.querySelector(".wipe-layer.after").appendChild(after.svg);

  // Steps 1–3 point at problems in the first version; step 4 sweeps to the final version.
  const FIRST = window.PITCH_FIRST;
  const allRooms = FIRST.rooms.map((r) => r.id);
  const deadEnds = FIRST.rooms.filter((r) => r.id !== 0 && !FIRST.rooms.some((q) => q.parent === r.id)).map((r) => r.id);
  const FINAL_STEP = 4;
  function highlight(s) {
    const ids = s === 1 ? allRooms : s === 3 ? deadEnds : [];
    before.focus(null);
    before.svg.classList.toggle("has-focus", ids.length > 0);
    before.roomEls.forEach((el, id) => el.classList.toggle("is-focus", ids.includes(id)));
  }
  function setCut(pct, animate) {
    wipe.classList.toggle("no-ease", !animate);
    wipe.style.setProperty("--cut", pct + "%");
  }
  function renderContrast(s, instant) {
    setCut(s >= FINAL_STEP ? 0 : 100, !instant);
    highlight(s);
  }
  // Drag the divider to compare the two versions directly.
  let dragging = false;
  const dragTo = (e) => {
    const r = wipe.getBoundingClientRect();
    setCut(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)), false);
  };
  wipe.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    dragging = true;
    wipe.classList.add("is-dragging");
    wipe.setPointerCapture(e.pointerId);
    dragTo(e);
  });
  wipe.addEventListener("pointermove", (e) => dragging && dragTo(e));
  const endDrag = () => {
    dragging = false;
    wipe.classList.remove("is-dragging");
  };
  wipe.addEventListener("pointerup", endDrag);
  wipe.addEventListener("pointercancel", endDrag);

  Deck.register("contrast", {
    enter(el, s, dir) {
      markActive(el, s);
      const fresh = dir > 0 && s === 0;
      before.draw(!fresh);
      after.draw(true);
      renderContrast(s, true);
    },
    step(el, s) {
      markActive(el, s);
      renderContrast(s, false);
    },
    leave() {},
    reset() {
      before.reset();
      after.reset();
      setCut(100, false);
    },
  });

  /* ===================================================================
     Drawn like a plan, played like a level
     =================================================================== */
  const ctx = document.getElementById("context");
  const faces = Array.from(ctx.querySelectorAll(".pc-face"));
  const inner = ctx.querySelector(".pc-inner");
  const seedLabel = ctx.querySelector(".pc-seed");
  const callout = ctx.querySelector(".callout");
  const visual = ctx.querySelector(".how-visual");
  const game = ctx.querySelector(".game-card");
  const SEEDS = ["1473", "5660", "2306"];
  const PLAN_ASPECT = (560 - 52) / (700 - 52);
  let shown = null, angle = 0, current = null, lens = null, walkRaf = 0, cycle = 0, timers = [], mapDrawTimer = 0;

  function cancelMapDraw() {
    clearTimeout(mapDrawTimer);
    mapDrawTimer = 0;
  }

  function showSeed(seed, dir, instant) {
    if (seed === shown && current) {
      if (!mapDrawTimer && !current.svg.classList.contains("is-drawn")) current.draw(instant);
      if (!walkRaf) walkRaf = requestAnimationFrame(walk);
      return;
    }
    cancelMapDraw();
    const first = shown === null;
    shown = seed;
    if (!first) angle += dir >= 0 ? 180 : -180;
    const visible = ((angle / 180) % 2 + 2) % 2;
    const face = faces[visible];
    face.innerHTML = "";
    // North stays up so the plan lines up with the game view.
    const mv = MapView.render(MAPS[seed], { rotate: 0, aspect: PLAN_ASPECT, route: true, links: false, parts: false });
    face.appendChild(mv.svg);
    lens = null;
    if (seed === "1473") {
      // The game capture shows the curved passage of seed 1473; outline that part of the plan.
      const curve = MAPS[seed].connections.find((c) => c.type === "curved");
      if (curve) {
        const xs = curve.path.map((p) => p[0]), ys = curve.path.map((p) => p[1]);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const w = 22, h = w / 1.595;
        lens = svg("rect", { x: f(cx - w / 2), y: f(cy - h / 2), width: w, height: f(h), rx: 0.6, class: "lens" }, mv.svg);
      }
    }
    faces.forEach((fc, i) => fc.classList.toggle("is-hidden", i !== visible));
    inner.style.transition = instant || first ? "none" : "";
    inner.style.transform = `rotateY(${angle}deg)`;
    seedLabel.textContent = "";
    current = mv;
    if (instant) mv.draw(true);
    else mapDrawTimer = setTimeout(() => {
      mapDrawTimer = 0;
      mv.draw();
    }, first ? 300 : 420);
    if (!walkRaf) walkRaf = requestAnimationFrame(walk);
  }
  function walk(now) {
    if (current) current.walk(((now / 16000) % 1));
    walkRaf = requestAnimationFrame(walk);
  }
  // Zoom callout from the outlined part of the plan to the game view.
  function drawCallout() {
    if (!lens) return;
    const box = visual.getBoundingClientRect(), k = box.width / 940;
    const local = (r) => ({ l: (r.left - box.left) / k, t: (r.top - box.top) / k, r: (r.right - box.left) / k, b: (r.bottom - box.top) / k });
    const a = local(lens.getBoundingClientRect()), g = local(game.getBoundingClientRect());
    callout.setAttribute("viewBox", "0 0 940 840");
    // The game view sits below the outlined area: join the lens's lower edge to the view's upper edge.
    callout.innerHTML = `<path d="M${f(a.l)} ${f(a.b)}L${f(g.l)} ${f(g.t)}L${f(g.r)} ${f(g.t)}L${f(a.r)} ${f(a.b)}Z"/>`;
    callout.classList.add("is-on");
  }
  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
    clearInterval(cycle);
    cycle = 0;
  }
  function renderContext(s, dir, instant) {
    clearTimers();
    callout.classList.remove("is-on");
    if (s <= 1) showSeed("1473", -1, instant);
    if (s === 1) timers.push(setTimeout(drawCallout, instant ? 60 : 1500));
    if (s === 2) {
      showSeed(shown || SEEDS[0], 1, instant);
      let i = SEEDS.indexOf(shown);
      cycle = setInterval(() => {
        i = (i + 1) % SEEDS.length;
        showSeed(SEEDS[i], 1, false);
      }, 2600);
    }
  }
  Deck.register("context", {
    enter(el, s, dir) {
      markActive(el, s);
      renderContext(s, dir, !(dir > 0 && s === 0));
    },
    step(el, s, from) {
      markActive(el, s);
      renderContext(s, s > from ? 1 : -1, false);
    },
    leave() {
      if (!PAGE) {
        clearTimers();
        cancelMapDraw();
        cancelAnimationFrame(walkRaf);
        walkRaf = 0;
      }
    },
    reset() {
      clearTimers();
      cancelMapDraw();
      cancelAnimationFrame(walkRaf);
      walkRaf = 0;
      shown = null;
      angle = 0;
      current = null;
      lens = null;
      faces.forEach((fc) => (fc.innerHTML = ""));
      inner.style.transition = "none";
      inner.style.transform = "";
    },
  });
  addEventListener("resize", () => ctx.dataset.step === "1" && drawCallout());
})();
