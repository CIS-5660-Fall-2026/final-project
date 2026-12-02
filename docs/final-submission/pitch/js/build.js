/* How I built it — static pages drawn from the saved generator outputs:
   where the doors go, and the clusters around a hall. */
(() => {
  "use strict";
  const MAPS = window.PITCH_MAPS;
  const NS = "http://www.w3.org/2000/svg";
  const f = (n) => Math.round(n * 1000) / 1000;
  const svg = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };

  /* ---------- Where the doors go ---------- */
  // Position of each door along its wall (0..1), measured on the room outline.
  function doorSpots(room, doors) {
    const spots = [];
    for (const d of doors) {
      let best = null;
      for (const ring of room.rings)
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const t = ((d.at[0] - a[0]) * (b[0] - a[0]) + (d.at[1] - a[1]) * (b[1] - a[1])) / (len * len);
          const dist = Math.hypot(a[0] + t * (b[0] - a[0]) - d.at[0], a[1] + t * (b[1] - a[1]) - d.at[1]);
          if (t > -0.01 && t < 1.01 && (!best || dist < best.dist)) best = { dist, t, len };
        });
      if (best) spots.push({ door: d, frac: Math.min(best.t, 1 - best.t), len: best.len });
    }
    return spots;
  }
  const rectangular = (r) => !/^(octagon|hexagon|circle)$/.test(r.shape);
  function pickRoom(test) {
    for (const seed of ["1473", "5660", "2306"]) {
      const m = MAPS[seed];
      for (const r of m.rooms) {
        if (!rectangular(r) || r.circulation === "passage") continue;
        const spots = doorSpots(r, m.doors.filter((d) => d.room === r.id));
        if (test(spots, r)) return { m, r, spots };
      }
    }
    return null;
  }
  const mid = (s) => Math.abs(s.frac - 0.5) < 0.03;
  const quarter = (s) => s.frac > 0.15 && s.frac < 0.32;
  const specimens = [
    pickRoom((sp, r) => sp.length >= 4 && sp.every(mid) && r.parts.length <= 1),
    pickRoom((sp) => sp.some(quarter) && sp.length >= 2),
  ].filter(Boolean);

  const panels = document.querySelector("#doors .door-panels");
  specimens.forEach(({ m, r }, index) => {
    const color = (MapView.ROLE[r.role] || {}).color || "#aab5bd";
    const doors = m.doors.filter((d) => d.room === r.id);
    const pts = r.rings.flat();
    const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
    const y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const pad = 3.4;
    const panel = document.createElement("div");
    panel.className = "dpanel";
    const root = svg("svg", { viewBox: [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2].map(f).join(" "), preserveAspectRatio: "xMidYMid meet" }, panel);
    const id = "dp" + index;
    const ringD = r.rings.map((ring) => "M" + ring.map((p) => p.join(" ")).join("L") + "Z").join("");
    const pat = svg("pattern", { id: id + "g", width: 1, height: 1, patternUnits: "userSpaceOnUse" }, svg("defs", null, root));
    svg("path", { d: "M1 0H0V1", class: "dp-grid" }, pat);
    svg("path", { d: ringD, class: "dp-floor" }, root);
    svg("path", { d: ringD, class: "dp-fill", fill: color }, root);
    const clip = svg("clipPath", { id: id + "c" }, root.querySelector("defs"));
    svg("path", { d: ringD }, clip);
    svg("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: `url(#${id}g)`, "clip-path": `url(#${id}c)` }, root);
    svg("path", { d: ringD, class: "dp-wall" }, root);
    // Marks at the middle and the quarter points of every straight wall.
    for (const ring of r.rings)
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 3.9) return;
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        const marks = len >= 7 ? [0.25, 0.5, 0.75] : [0.5];
        for (const t of marks) {
          const px = a[0] + ux * len * t, py = a[1] + uy * len * t;
          svg("path", { d: `M${f(px + uy * 0.6)} ${f(py - ux * 0.6)}L${f(px - uy * 0.6)} ${f(py + ux * 0.6)}`, class: "dp-tick" + (t === 0.5 ? " half" : "") }, root);
        }
      });
    for (const d of doors) {
      const [x, y] = d.at, [nx, ny] = d.normal, tx = -ny, ty = nx;
      svg("path", { d: `M${x - tx} ${y - ty}L${x + tx} ${y + ty}`, class: "dp-gap" }, root);
      svg("path", { d: `M${x - tx} ${y - ty}l${nx * 1.4} ${ny * 1.4}M${x + tx} ${y + ty}l${nx * 1.4} ${ny * 1.4}`, class: "dp-jamb" }, root);
      svg("circle", { cx: f(x + nx * 0.7), cy: f(y + ny * 0.7), r: 0.45, class: "dp-door" }, root);
    }
    panels.appendChild(panel);
  });

  /* ---------- Clusters around a hall ---------- */
  const CM = MAPS["2306"];
  const clusterMap = MapView.render(CM, { aspect: 884 / 704, links: false, parts: false });
  document.querySelector("#clusters .cluster-map").appendChild(clusterMap.svg);
  const sizes = {};
  CM.rooms.forEach((r) => (sizes[r.district] = (sizes[r.district] || 0) + 1));
  const big = Object.keys(sizes).filter((k) => sizes[k] > 2).sort((a, b) => sizes[b] - sizes[a]);
  const PALETTE = ["#74a99d", "#ba91ba", "#d6b677", "#93a7b5"];
  clusterMap.roomEls.forEach((el, id) => {
    const r = CM.rooms[id];
    const k = big.indexOf(r.district);
    el.style.setProperty("--c", r.role === "Hall" ? "#d38a67" : k >= 0 ? PALETTE[k % PALETTE.length] : "#c9c4ba");
  });

  Deck.register("clusters", {
    enter() { clusterMap.draw(true); },
    reset() { clusterMap.reset(); },
  });
})();

/* Noise and variables: the seed in the middle, the six parameters the engine reads around it. */
(() => {
  "use strict";
  const root = document.querySelector("#variables .radial");
  if (!root) return;
  const NS = "http://www.w3.org/2000/svg";
  // The diagram fills the whole slide, centred (stage coordinates).
  const cx = 960, cy = 580, rx = 400, ry = 330, core = 185;
  // Same names as the generator's controls (src/ui.ts).
  const PARAMS = [
    ["Rooms", -60],
    ["Compactness", 0],
    ["Shortcut connections", 60],
    ["Hall shape", 120],
    ["Curved shortcuts", 180],
    ["45° shortcuts", 240],
  ];
  const lines = document.createElementNS(NS, "svg");
  lines.setAttribute("class", "rad-lines");
  lines.setAttribute("viewBox", "0 0 1920 1080");
  root.appendChild(lines);

  const coreEl = document.createElement("div");
  coreEl.className = "rad-core";
  coreEl.style.left = cx + "px";
  coreEl.style.top = cy + "px";
  root.appendChild(coreEl);
  const map = MapView.render(window.PITCH_MAPS["1473"], { aspect: 1, links: false, parts: false });
  coreEl.appendChild(map.svg);

  const seed = document.createElement("div");
  seed.className = "rad-seed";
  seed.textContent = "Seed";
  seed.style.left = cx + "px";
  seed.style.top = cy + core + "px";
  root.appendChild(seed);

  PARAMS.forEach(([name, deg], i) => {
    const a = (deg * Math.PI) / 180;
    const x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a);
    const sx = cx + core * Math.cos(a), sy = cy + core * Math.sin(a);
    const d = `M${sx.toFixed(1)} ${sy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
    const spoke = document.createElementNS(NS, "path");
    spoke.setAttribute("d", d);
    spoke.setAttribute("pathLength", "1");
    spoke.setAttribute("class", "rad-spoke");
    spoke.style.setProperty("--i", i);
    lines.appendChild(spoke);
    // A small light keeps flowing out from the seed along every spoke.
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", "5");
    dot.setAttribute("class", "rad-dot");
    const motion = document.createElementNS(NS, "animateMotion");
    motion.setAttribute("dur", "2.4s");
    motion.setAttribute("repeatCount", "indefinite");
    motion.setAttribute("begin", (i * 0.4).toFixed(1) + "s");
    motion.setAttribute("path", d);
    dot.appendChild(motion);
    lines.appendChild(dot);

    const node = document.createElement("div");
    node.className = "rad-node";
    node.textContent = name;
    node.style.left = x + "px";
    node.style.top = y + "px";
    node.style.setProperty("--i", i);
    node.addEventListener("pointerenter", () => spoke.classList.add("is-hot"));
    node.addEventListener("pointerleave", () => spoke.classList.remove("is-hot"));
    root.appendChild(node);
  });

  Deck.register("variables", {
    enter(_, __, dir) { map.draw(dir < 0); },
    leave() { if (Deck.MODE !== "page") setTimeout(() => map.reset(), 900); },
    reset() { map.reset(); },
  });
})();
