/* Part 2 — How it works, told as floor-plan design:
   sort the rooms → give each job a shape → corridors first, rooms last.
   All pictures are drawn from the saved generator outputs in window.PITCH_MAPS. */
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
  const html = (s) => {
    const t = document.createElement("template");
    t.innerHTML = s.trim();
    return t.content.firstElementChild;
  };
  const markActive = (scene, s) =>
    scene.querySelectorAll(".choice[data-step]").forEach((b) => b.classList.toggle("is-active", +b.dataset.step === s));
  const instantly = (root, fn) => {
    root.classList.add("no-anim");
    fn();
    root.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("no-anim")));
  };
  const ROLE = MapView.ROLE;

  /* ===================================================================
     1 · First, sort the rooms
     =================================================================== */
  const sortScene = document.getElementById("sort");
  const sortVis = sortScene.querySelector(".how-visual");
  const SM = MAPS["1473"];
  const plan = SM.plan;
  const isPassage = (r) => r.construction === "passage";
  const upTo = (id) => {
    let p = plan[id].parent;
    while (p !== null && isPassage(plan[p])) p = plan[p].parent;
    return p;
  };
  // Narrow passages are corridors (next page); here we sort the rooms themselves.
  const nodes = plan.filter((r) => !isPassage(r)).map((r) => ({ id: r.id, parent: upTo(r.id), spec: r }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  nodes.forEach((n) => (n.children = nodes.filter((c) => c.parent === n.id)));
  // Five room types: end rooms, rooms you pass through, junctions, the hall,
  // and offset rooms / shared corridors that fill in the rest.
  const jobOf = (r) =>
    r.access === "private" || r.id === 0 ? "terminal"
      : r.purpose === "Hall" ? "hall"
      : r.purpose === "Junction" ? "junction"
      : r.purpose === "Offset room" || r.construction === "gallery" ? "offset"
      : "through";
  const GROUPS = [
    { key: "terminal", name: "Terminal room", color: "#93a7b5" },
    { key: "through", name: "Through room", color: "#74a99d" },
    { key: "junction", name: "Junction", color: "#ba91ba" },
    { key: "hall", name: "Hall", color: "#d38a67" },
    { key: "offset", name: "Offset room", color: "#d6b677" },
  ];
  const groupOf = new Map(GROUPS.map((g) => [g.key, g]));

  // Group layout (step 0)
  GROUPS.forEach((g, gi) => {
    const members = nodes.filter((n) => jobOf(n.spec) === g.key);
    const cx = 94 + gi * 188, cols = members.length > 4 ? 2 : 1, rows = Math.ceil(members.length / cols);
    members.forEach((n, k) => {
      const col = k % cols, row = Math.floor(k / cols);
      n.gx = cx + (col - (cols - 1) / 2) * 70;
      n.gy = 370 + (row - (rows - 1) / 2) * 70;
      n.gk = k;
    });
    g.count = members.length;
    g.label = html(`<div class="group-label" style="left:${cx}px;--i:${gi}">${g.name}<small></small></div>`);
    sortVis.appendChild(g.label);
  });

  // Family-tree layout (step 1): entrance on the left, each room beside the room it hangs from.
  let leafCount = 0, maxDepth = 1;
  (function lay(n, depth) {
    n.depth = depth;
    maxDepth = Math.max(maxDepth, depth);
    if (!n.children.length) n.leaf = leafCount++;
    else {
      n.children.forEach((c) => lay(c, depth + 1));
      n.leaf = n.children.reduce((a, c) => a + c.leaf, 0) / n.children.length;
    }
  })(byId.get(0), 0);
  nodes.forEach((n) => {
    n.tx = 50 + n.depth * (840 / maxDepth);
    n.ty = 70 + (leafCount > 1 ? n.leaf * (700 / (leafCount - 1)) : 350);
  });

  // How many trips between two rooms pass through each crossroads (the busiest becomes the hall).
  const sub = (n) => 1 + n.children.reduce((a, c) => a + sub(c), 0);
  const total = nodes.length;
  nodes.forEach((n) => {
    const parts = n.children.map(sub);
    if (n.parent !== null) parts.push(total - sub(n));
    let trips = 0;
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) trips += parts[i] * parts[j];
    n.trips = trips;
  });
  const maxTrips = Math.max(...nodes.map((n) => n.trips));
  const hallNode = nodes.find((n) => n.spec.purpose === "Hall");
  const goalNode = nodes.find((n) => n.spec.goal);

  // Tree lines + trip dots
  const lines = svg("svg", { class: "tree-lines", viewBox: "0 0 940 840" }, sortVis);
  nodes.forEach((n, i) => {
    if (n.parent === null) return;
    const p = byId.get(n.parent), mx = (p.tx + n.tx) / 2;
    const path = svg("path", { d: `M${p.tx} ${p.ty}C${mx} ${p.ty} ${mx} ${n.ty} ${n.tx} ${n.ty}`, pathLength: 1, class: "edge" }, lines);
    path.style.setProperty("--i", n.depth * 3 + (i % 3));
  });
  const tripLayer = svg("g", { class: "trips" }, lines);

  // Tokens
  nodes.forEach((n, i) => {
    const area = (n.spec.area[0] + n.spec.area[1]) / 2;
    const size = Math.max(30, Math.min(56, Math.sqrt(area) * 4.8));
    n.el = html(`<div class="tok" style="--s:${size.toFixed(0)}px"><i></i></div>`);
    n.scatter = { x: 70 + ((i * 197) % 800), y: 90 + ((i * 131 + 40) % 600) };
    sortVis.appendChild(n.el);
  });
  const labels = {
    entrance: html(`<div class="node-label">Entrance</div>`),
    goal: html(`<div class="node-label">Goal</div>`),
    hall: html(`<div class="node-label" style="--delay:0.5s">Hall</div>`),
  };
  Object.values(labels).forEach((l) => sortVis.appendChild(l));
  const rootNode = byId.get(0);
  labels.entrance.style.cssText += `;left:${rootNode.tx - 40}px;top:${rootNode.ty + 34}px`;
  labels.goal.style.cssText += `;left:${goalNode.tx - 22}px;top:${goalNode.ty + 30}px`;
  labels.hall.style.cssText += `;left:${hallNode.tx - 50}px;top:${hallNode.ty - 86}px`;

  function setTok(n, x, y, color, k, delay) {
    const s = n.el.style;
    s.setProperty("--x", x + "px");
    s.setProperty("--y", y + "px");
    if (color) s.setProperty("--c", color);
    else s.removeProperty("--c");
    s.setProperty("--k", k);
    s.setProperty("--delay", delay + "ms");
  }

  let tripRaf = 0, sortTimers = [];
  const clearSort = () => {
    sortTimers.forEach(clearTimeout);
    sortTimers = [];
    cancelAnimationFrame(tripRaf);
    tripRaf = 0;
    tripLayer.replaceChildren();
  };
  function pathBetween(a, b) {
    const up = (n) => { const out = []; for (let at = n; at; at = at.parent === null ? null : byId.get(at.parent)) out.push(at); return out; };
    const A = up(a), B = up(b), lca = A.find((x) => B.includes(x));
    return [...A.slice(0, A.indexOf(lca) + 1), ...B.slice(0, B.indexOf(lca)).reverse()];
  }
  function playTrips() {
    // A sample of trips between rooms, drawn along the tree; glows settle on the true trip counts.
    const trips = [];
    for (let k = 0; k < 44; k++) {
      const a = nodes[(k * 7 + 3) % total], b = nodes[(k * 11 + 5) % total];
      if (a === b) continue;
      const route = pathBetween(a, b);
      if (route.length < 3) continue;
      const d = route.map((n, i) => `${i ? "L" : "M"}${n.tx} ${n.ty}`).join("");
      const guide = svg("path", { d, fill: "none", stroke: "none" }, tripLayer);
      const dot = svg("circle", { r: 4.5, opacity: 0 }, tripLayer);
      trips.push({ guide, dot, len: guide.getTotalLength(), start: k * 55 });
    }
    const t0 = performance.now();
    (function frame(now) {
      let alive = false;
      for (const t of trips) {
        const u = (now - t0 - t.start) / 1100;
        if (u < 0) { alive = true; continue; }
        if (u > 1) { t.dot.setAttribute("opacity", 0); continue; }
        alive = true;
        const p = t.guide.getPointAtLength(u * t.len);
        t.dot.setAttribute("cx", f(p.x));
        t.dot.setAttribute("cy", f(p.y));
        t.dot.setAttribute("opacity", Math.sin(u * Math.PI).toFixed(2));
      }
      tripRaf = alive ? requestAnimationFrame(frame) : 0;
    })(t0);
  }

  // Step 0: a tree of rooms (no types yet). Step 1: each room gets its type from where it sits
  // in the tree; the room most routes pass through becomes the hall. Step 2: rooms gather by type.
  function renderSort(s, instant) {
    clearSort();
    const apply = () => {
      nodes.forEach((n) => {
        const g = groupOf.get(jobOf(n.spec));
        const hall = s >= 1 && n === hallNode;
        if (s === 0) setTok(n, n.tx, n.ty, null, 1, instant ? 0 : n.depth * 70);
        else if (s === 1) setTok(n, n.tx, n.ty, g.color, hall ? 1.75 : 1, instant ? 0 : n.depth * 90);
        else setTok(n, n.gx, n.gy, g.color, hall ? 1.3 : 1, instant ? 0 : n.gk * 45 + GROUPS.indexOf(g) * 60);
        n.el.style.setProperty("--g", s === 1 ? (n.trips / maxTrips) ** 2 * (n === hallNode ? 1 : 0.55) : 0);
        n.el.classList.toggle("is-hall", hall);
      });
      GROUPS.forEach((g) => g.label.classList.toggle("is-in", s === 2));
      labels.entrance.classList.toggle("is-in", s <= 1);
      labels.goal.classList.toggle("is-in", s <= 1);
      labels.hall.classList.toggle("is-in", s === 1);
    };
    if (instant) return instantly(sortVis, apply);
    if (s === 1) {
      // Routes run through the tree first, then the types appear and the hall grows.
      nodes.forEach((n) => {
        setTok(n, n.tx, n.ty, null, 1, 0);
        n.el.classList.remove("is-hall");
      });
      playTrips();
      nodes.forEach((n) => n.el.style.setProperty("--g", (n.trips / maxTrips) ** 2 * 0.55));
      sortTimers.push(setTimeout(apply, 2000));
      return;
    }
    apply();
  }
  function introSort() {
    clearSort();
    instantly(sortVis, () => {
      nodes.forEach((n, i) => {
        setTok(n, n.scatter.x, n.scatter.y, null, 0.7, 0);
        n.el.style.setProperty("--g", 0);
        n.el.classList.remove("is-hall");
      });
      GROUPS.forEach((g) => g.label.classList.remove("is-in"));
      Object.values(labels).forEach((l) => l.classList.remove("is-in"));
    });
    sortTimers.push(setTimeout(() => renderSort(0, false), 1100));
  }

  Deck.register("sort", {
    enter(el, s, dir) {
      markActive(el, s);
      if (dir > 0 && s === 0) introSort();
      else renderSort(s, true);
    },
    step(el, s) {
      markActive(el, s);
      renderSort(s, false);
    },
    leave() { if (!PAGE) clearSort(); },
    reset() { clearSort(); },
  });

  /* ===================================================================
     2 · Give each job a shape
     =================================================================== */
  const shapeScene = document.getElementById("shape");
  const panelsEl = shapeScene.querySelector(".panels");
  const pick = (seed, test) => {
    const m = MAPS[seed];
    const room = m.rooms.find((r) => test(r, m.doors.filter((d) => d.room === r.id)));
    return { m, room, doors: m.doors.filter((d) => d.room === room.id) };
  };
  const SPECIMENS = [
    { tag: "L", ...pick("1473", (r) => r.shape === "L" && r.role === "Turning room") },
    { tag: "Z", ...pick("1473", (r, d) => r.shape === "Z" && d.length === 2) },
    { tag: "U", ...pick("2306", (r) => r.shape === "U") },
    { tag: "Hall", ...pick("1473", (r) => r.role === "Hall") },
  ];

  const walkers = [];
  SPECIMENS.forEach((sp, index) => {
    const { room, doors } = sp;
    const color = (ROLE[room.role] || {}).color || "#aab5bd";
    const pts = room.rings.flat();
    const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
    const pad = 3.4, vb = [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2];
    const panel = html(`<div class="panel"><p class="panel-tag">${sp.tag}</p></div>`);
    const root = svg("svg", { viewBox: vb.map(f).join(" "), preserveAspectRatio: "xMidYMid meet" }, panel);
    const id = "sp" + index;
    const ringD = room.rings.map((r) => "M" + r.map((p) => `${p[0]} ${p[1]}`).join("L") + "Z").join("");
    const defs = svg("defs", null, root);
    const pat = svg("pattern", { id: id + "g", width: 1, height: 1, patternUnits: "userSpaceOnUse" }, defs);
    svg("path", { d: "M1 0H0V1", class: "sp-grid" }, pat);
    const clip = svg("clipPath", { id: id + "c" }, defs);
    svg("path", { d: ringD }, clip);
    svg("path", { d: ringD, class: "sp-floor" }, root);
    svg("rect", { x: vb[0], y: vb[1], width: vb[2], height: vb[3], fill: `url(#${id}g)`, "clip-path": `url(#${id}c)` }, root);

    // Rectangles fly in from outside and lock together (the hall is one regular polygon).
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const parts = room.parts.length ? room.parts : [null];
    parts.forEach((c, i) => {
      const px = c ? c.x + c.w / 2 : cx, py = c ? c.y + c.h / 2 : cy;
      let dx = px - cx, dy = py - cy;
      const len = Math.hypot(dx, dy) || 1;
      if (!c || len < 0.5) { dx = 0; dy = -1; } else { dx /= len; dy /= len; }
      const g = svg("g", { class: "sp-part" }, root);
      g.style.cssText = `--c:${color};--dx:${f(dx * 4)}px;--dy:${f(dy * 4)}px;--i:${i}`;
      if (c) svg("rect", { x: c.x, y: c.y, width: c.w, height: c.h, rx: 0.12 }, g);
      else svg("path", { d: ringD }, g).style.cssText = `fill:${color};fill-opacity:.32;stroke:${color};stroke-width:.16;stroke-dasharray:.5 .3`;
    });
    svg("path", { d: ringD, class: "sp-wall", pathLength: 1 }, root);

    // Doors: an opening in the wall with two short jambs pointing outwards.
    doors.forEach((d, i) => {
      const [x, y] = d.at, [nx, ny] = d.normal, tx = -ny, ty = nx;
      const g = svg("g", { class: "sp-door" }, root);
      g.style.setProperty("--i", i);
      svg("path", { d: `M${x - tx} ${y - ty}L${x + tx} ${y + ty}`, class: "gap" }, g);
      svg("path", { d: `M${x - tx} ${y - ty}l${nx * 1.4} ${ny * 1.4}M${x + tx} ${y + ty}l${nx * 1.4} ${ny * 1.4}`, class: "jamb" }, g);
    });

    // A walker shows how the route uses the shape.
    const inside = (c, p) => p[0] >= c.x - 0.01 && p[0] <= c.x + c.w + 0.01 && p[1] >= c.y - 0.01 && p[1] <= c.y + c.h + 0.01;
    const compOf = (d) => Math.max(0, room.parts.findIndex((c) => inside(c, d.inside)));
    const centerOf = (i) => (room.parts[i] ? [room.parts[i].x + room.parts[i].w / 2, room.parts[i].y + room.parts[i].h / 2] : [cx, cy]);
    const out = (d, k = 1.8) => [d.at[0] + d.normal[0] * k, d.at[1] + d.normal[1] * k];
    const routes = [];
    if (!room.parts.length) {
      doors.forEach((d) => routes.push([out(d), d.at, [cx, cy]]));
    } else {
      const sorted = [...doors].sort((a, b) => compOf(a) - compOf(b));
      const entry = sorted[0];
      sorted.slice(1).forEach((d) => {
        const a = compOf(entry), b = compOf(d);
        const chain = room.shape === "Z" ? Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => a + Math.sign(b - a) * k) : [a, b];
        routes.push([out(entry), entry.at, ...[...new Set(chain)].map(centerOf), d.at, out(d)]);
      });
    }
    const layer = svg("g", { class: "sp-walkers" }, root);
    routes.forEach((r, k) => {
      const guide = svg("path", { d: "M" + r.map((p) => `${f(p[0])} ${f(p[1])}`).join("L"), fill: "none", stroke: "none" }, layer);
      const g = svg("g", null, layer);
      svg("circle", { r: 0.95, class: "halo" }, g);
      svg("circle", { r: 0.45 }, g);
      walkers.push({ panel: index, guide, g, len: 0, offset: k / Math.max(1, routes.length) });
    });
    sp.panel = panel;
    panelsEl.appendChild(panel);
  });

  let walkRaf = 0;
  function walk(now) {
    for (const w of walkers) {
      if (!SPECIMENS[w.panel].panel.classList.contains("is-built")) continue;
      if (!w.len) w.len = w.guide.getTotalLength();
      const t = ((now / 2600 + w.offset) % 1);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const p = w.guide.getPointAtLength(e * w.len);
      w.g.setAttribute("transform", `translate(${f(p.x)} ${f(p.y)})`);
      w.g.setAttribute("opacity", Math.min(1, Math.sin(t * Math.PI) * 2.2).toFixed(2));
    }
    walkRaf = requestAnimationFrame(walk);
  }
  const startWalk = () => { if (!walkRaf) walkRaf = requestAnimationFrame(walk); };
  const stopWalk = () => { cancelAnimationFrame(walkRaf); walkRaf = 0; };
  function renderShape(s, instant) {
    const apply = () => SPECIMENS.forEach((sp, i) => sp.panel.classList.toggle("is-built", i <= s));
    if (instant) SPECIMENS.forEach((sp) => instantly(sp.panel, apply));
    else apply();
    startWalk();
  }
  Deck.register("shape", {
    enter(el, s, dir) {
      markActive(el, s);
      if (dir > 0 && s === 0) {
        SPECIMENS.forEach((sp) => instantly(sp.panel, () => sp.panel.classList.remove("is-built")));
        setTimeout(() => renderShape(currentShapeStep, false), 350);
      } else renderShape(s, true);
      currentShapeStep = s;
    },
    step(el, s) {
      markActive(el, s);
      currentShapeStep = s;
      renderShape(s, false);
    },
    leave() { if (!PAGE) stopWalk(); },
    reset() {
      stopWalk();
      SPECIMENS.forEach((sp) => instantly(sp.panel, () => sp.panel.classList.remove("is-built")));
    },
  });
  let currentShapeStep = 0;

  /* ===================================================================
     3 · Corridors first, rooms last
     =================================================================== */
  const connectScene = document.getElementById("connect");
  const site = connectScene.querySelector(".site");
  const CM = MAPS["1473"];
  const rooms = CM.rooms;
  const B = CM.bounds;
  const aspect = 884 / 784, a = (B.maxX - B.minX) / (B.maxY - B.minY);
  const rot = Math.abs(Math.log(1 / a / aspect)) + 0.05 < Math.abs(Math.log(a / aspect)) ? 90 : 0;
  const T = rot ? (p) => [-p[1], p[0]] : (p) => p;
  const P = (p) => { const q = T(Array.isArray(p) ? p : [p.x, p.y]); return `${f(q[0])} ${f(q[1])}`; };
  const ringD = (ring) => "M" + ring.map(P).join("L") + "Z";
  const lineD = (pts) => "M" + pts.map(P).join("L");
  const c0 = T([B.minX, B.minY]), c1 = T([B.maxX, B.maxY]), pad = 2;
  const vx = Math.min(c0[0], c1[0]) - pad, vy = Math.min(c0[1], c1[1]) - pad;
  const vw = Math.abs(c1[0] - c0[0]) + pad * 2, vh = Math.abs(c1[1] - c0[1]) + pad * 2;
  const siteSvg = svg("svg", { viewBox: [vx, vy, vw, vh].map(f).join(" "), preserveAspectRatio: "xMidYMid meet" }, site);
  const defs = svg("defs", null, siteSvg);
  const grid = svg("pattern", { id: "bv-grid", width: 1, height: 1, patternUnits: "userSpaceOnUse" }, defs);
  svg("path", { d: "M1 0H0V1", class: "bv-gridline" }, grid);
  const floorD = CM.floor.map(ringD).join("");
  svg("path", { d: floorD, "clip-rule": "evenodd" }, svg("clipPath", { id: "bv-clip" }, defs));
  const mask = svg("mask", { id: "bv-mask", maskUnits: "userSpaceOnUse", x: vx, y: vy, width: vw, height: vh }, defs);

  // Which design step each piece belongs to.
  const roomStage = (r) =>
    r.id === 0 ? 0 : r.access === "private" ? 3 : r.circulation === "passage" || r.circulation === "gallery" ? 1 : 0;
  const access = new Map(CM.plan.map((r) => [r.id, r.access]));
  rooms.forEach((r) => (r.access = access.get(r.id)));
  const linkStage = (c) =>
    c.planned ? 2 : c.kind === "loop" ? 4 : Math.max(1, roomStage(rooms[c.from]), roomStage(rooms[c.to]));
  const masks = [];
  const counter = [0, 0, 0, 0, 0];
  rooms.forEach((r) => {
    const st = roomStage(r);
    const el = svg("path", { d: r.rings.map(ringD).join(""), fill: "#fff", stroke: "#fff", "stroke-width": 1, class: "bv-m" }, mask);
    el.style.setProperty("--i", counter[st]++);
    masks.push({ el, stage: st });
  });
  CM.connections.forEach((c) => {
    const st = linkStage(c);
    const el = svg("path", { d: lineD(c.path), fill: "none", stroke: "#fff", "stroke-width": 3, class: "bv-m" }, mask);
    el.style.setProperty("--i", st === 1 ? counter[1]++ : counter[st]++);
    masks.push({ el, stage: st });
  });

  const drawn = svg("g", { mask: "url(#bv-mask)" }, siteSvg);
  svg("path", { d: floorD, class: "bv-floor", "fill-rule": "evenodd" }, drawn);
  const fills = svg("g", { "clip-path": "url(#bv-clip)" }, drawn);
  rooms.forEach((r) => svg("path", { d: r.rings.map(ringD).join(""), class: "bv-fill", fill: (ROLE[r.role] || {}).color || "#aab5bd" }, fills));
  svg("rect", { x: vx, y: vy, width: vw, height: vh, fill: "url(#bv-grid)", class: "bv-grid", "clip-path": "url(#bv-clip)" }, drawn);
  svg("path", { d: floorD, class: "bv-wall" }, drawn);

  // The planned loop: a second way round, traced through the rooms it links.
  const planned = CM.connections.find((c) => c.planned);
  let loopEl = null, loopDot = null, loopLen = 0;
  if (planned) {
    const alt = CM.returns.find((r) => (r.from === planned.from && r.to === planned.to) || (r.from === planned.to && r.to === planned.from));
    const anchor = (id) => rooms[id].anchor;
    const linkOf = (u, v) => CM.connections.find((c) => c.kind === "tree" && ((c.from === u && c.to === v) || (c.from === v && c.to === u)));
    const oriented = (c, u) => (c.from === u ? c.path : [...c.path].reverse());
    if (alt) {
      const route = alt.path, pts = [];
      route.forEach((u, i) => {
        pts.push(anchor(u));
        const next = route[i + 1];
        const l = next !== undefined && linkOf(u, next);
        if (l) pts.push(...oriented(l, u));
      });
      pts.push(...oriented(planned, route.at(-1)), anchor(route[0]));
      loopEl = svg("path", { d: lineD(pts), class: "bv-loop" }, siteSvg);
      loopDot = svg("g", { class: "bv-dot" }, siteSvg);
      svg("circle", { r: 1.5, class: "halo" }, loopDot);
      svg("circle", { r: 0.6, class: "core" }, loopDot);
    }
  }
  const flashes = CM.connections.filter((c) => c.kind === "loop" && !c.planned).map((c) => svg("path", { d: lineD(c.path), class: "bv-flash" }, siteSvg));
  const mark = (cls, p, build) => {
    const outer = svg("g", { transform: `translate(${P(p)})` }, siteSvg);
    const g = svg("g", { class: "bv-mark " + cls }, outer);
    build(g);
    return g;
  };
  const entryMark = mark("entry", CM.entrance, (g) => { svg("circle", { r: 1.35 }, g); svg("path", { d: "M-.5 -.72L.78 0L-.5 .72Z" }, g); });
  const goalMark = mark("goal", CM.exit, (g) => { svg("rect", { x: -1.05, y: -1.05, width: 2.1, height: 2.1, transform: "rotate(45)" }, g); svg("circle", { r: 0.42 }, g); });

  let loopRaf = 0;
  function loopFrame(now) {
    if (!loopLen) loopLen = loopEl.getTotalLength();
    const p = loopEl.getPointAtLength(((now / 7000) % 1) * loopLen);
    loopDot.setAttribute("transform", `translate(${f(p.x)} ${f(p.y)})`);
    loopRaf = requestAnimationFrame(loopFrame);
  }
  const stopLoop = () => { cancelAnimationFrame(loopRaf); loopRaf = 0; };
  function renderConnect(s, instant) {
    const apply = () => {
      masks.forEach((m) => m.el.classList.toggle("is-in", m.stage <= s));
      entryMark.classList.toggle("is-in", s >= 0);
      goalMark.classList.toggle("is-in", s >= 3);
      if (loopEl) {
        loopEl.classList.toggle("is-in", s >= 2);
        loopDot.classList.toggle("is-in", s >= 2);
      }
      flashes.forEach((fl) => fl.classList.toggle("is-in", s >= 4));
    };
    if (instant) instantly(siteSvg, apply);
    else apply();
    if (loopEl && s >= 2 && !loopRaf) loopRaf = requestAnimationFrame(loopFrame);
    if (s < 2) stopLoop();
  }
  Deck.register("connect", {
    enter(el, s, dir) {
      markActive(el, s);
      if (dir > 0 && s === 0) {
        instantly(siteSvg, () => renderConnect(-1, true));
        setTimeout(() => renderConnect(Math.max(0, +connectScene.dataset.step || 0), false), 250);
      } else renderConnect(s, true);
    },
    step(el, s) {
      markActive(el, s);
      renderConnect(s, false);
    },
    leave() { if (!PAGE) stopLoop(); },
    reset() {
      stopLoop();
      instantly(siteSvg, () => renderConnect(-1, true));
    },
  });
})();
