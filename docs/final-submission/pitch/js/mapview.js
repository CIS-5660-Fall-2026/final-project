/* MapView: draws a saved generator output (window.PITCH_MAPS[seed]) as SVG.
   Layers: shadow, floor union, role fills, rectangle parts, tile grid,
   graph links, walls (one path per floor ring), route walker, markers.
   Colours follow src/renderer.ts so the deck matches the app. */
(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";

  const ROLE = {
    "Terminal room": { color: "#93a7b5", name: "Terminal room", blurb: "A destination off the route." },
    "Through room": { color: "#74a99d", name: "Through room", blurb: "The route passes straight through it." },
    "Turning room": { color: "#74a99d", name: "Turning room", blurb: "The route turns inside it." },
    "Offset room": { color: "#74a99d", name: "Offset room", blurb: "Its doorways sit on offset bays." },
    Junction: { color: "#ba91ba", name: "Junction", blurb: "Splits the route toward several spaces." },
    Corridor: { color: "#d6b677", name: "Gallery", blurb: "Shared circulation; rooms open off both sides." },
    Passage: { color: "#d6b677", name: "Passage", blurb: "A narrow link between room groups." },
    Hall: { color: "#d38a67", name: "Focal hall", blurb: "The main distributor of the floor." },
  };
  const SHAPE = {
    rectangle: "Rectangle", L: "L-shape", Z: "Z-shape", U: "U-shape", C: "C-shape",
    octagon: "Octagon", hexagon: "Hexagon", circle: "Circle",
  };
  const LEGEND = [
    ["Focal hall", "#d38a67"],
    ["Junction", "#ba91ba"],
    ["Through / turning / offset", "#74a99d"],
    ["Gallery / passage", "#d6b677"],
    ["Terminal room", "#93a7b5"],
  ];

  let uid = 0;
  const f = (n) => Math.round(n * 1000) / 1000;
  function node(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function describe(map, room) {
    const role = ROLE[room.role] || { name: room.role, color: "#aab5bd", blurb: "" };
    const links = map.connections.filter((c) => c.from === room.id || c.to === room.id);
    return {
      id: room.id,
      label: room.label,
      name: role.name,
      color: role.color,
      blurb: role.blurb,
      shape: SHAPE[room.shape] || room.shape,
      parts: room.parts.map((p) => p.use),
      doors: links.length,
      loops: links.filter((c) => c.kind === "loop").length,
      isEntry: room.id === map.rooms[0].id,
      isGoal: room.id === map.exitRoom,
    };
  }

  /**
   * @param map   one entry of window.PITCH_MAPS
   * @param opts  { pad, rotate: "auto"|0|90, aspect, interactive, onHover(info|null),
   *               route, links, parts, markers }
   */
  function render(map, opts) {
    const o = Object.assign(
      { pad: 2.2, rotate: "auto", aspect: null, interactive: false, onHover: null, route: false, links: true, parts: true, markers: true },
      opts,
    );
    const id = "mv" + ++uid;
    const b = map.bounds;

    let rot = 0;
    if (o.rotate === "auto" && o.aspect) {
      const a = (b.maxX - b.minX) / (b.maxY - b.minY);
      if (Math.abs(Math.log(1 / a / o.aspect)) + 0.05 < Math.abs(Math.log(a / o.aspect))) rot = 90;
    } else if (typeof o.rotate === "number") rot = o.rotate;
    const T = rot === 90 ? (p) => [-p[1], p[0]] : (p) => p;
    const ringD = (ring) => "M" + ring.map((p) => { const q = T(p); return f(q[0]) + " " + f(q[1]); }).join("L") + "Z";
    const lineD = (pts) => "M" + pts.map((p) => { const q = T(p); return f(q[0]) + " " + f(q[1]); }).join("L");

    const c0 = T([b.minX, b.minY]), c1 = T([b.maxX, b.maxY]);
    const minX = Math.min(c0[0], c1[0]) - o.pad, maxX = Math.max(c0[0], c1[0]) + o.pad;
    const minY = Math.min(c0[1], c1[1]) - o.pad, maxY = Math.max(c0[1], c1[1]) + o.pad;
    const w = maxX - minX, h = maxY - minY;

    const svg = node("svg", {
      viewBox: `${f(minX)} ${f(minY)} ${f(w)} ${f(h)}`,
      class: "mapview" + (o.interactive ? " is-interactive" : ""),
      preserveAspectRatio: "xMidYMid meet",
      role: "img",
      "aria-label": `Generated dungeon floor, seed ${map.seed}`,
    });
    const defs = node("defs", null, svg);
    const floorD = map.floor.map(ringD).join("");
    const pat = node("pattern", { id: id + "-grid", width: 1, height: 1, patternUnits: "userSpaceOnUse", x: 0, y: 0 }, defs);
    node("path", { d: "M1 0H0V1", class: "mv-gridline" }, pat);
    const clip = node("clipPath", { id: id + "-clip" }, defs);
    node("path", { d: floorD, "clip-rule": "evenodd" }, clip);

    node("path", { d: floorD, class: "mv-shadow", "fill-rule": "evenodd", transform: "translate(.5 .65)" }, svg);
    node("path", { d: floorD, class: "mv-floor", "fill-rule": "evenodd" }, svg);

    // Rooms appear in plan order: entrance first, then by depth in the program tree.
    const roomsG = node("g", { class: "mv-rooms", "clip-path": `url(#${id}-clip)` }, svg);
    const roomEls = new Map();
    [...map.rooms]
      .sort((a, c) => a.depth - c.depth || a.id - c.id)
      .forEach((r, i) => {
        const p = node("path", { d: r.rings.map(ringD).join(""), class: "mv-room", "data-room": r.id, "fill-rule": "evenodd" }, roomsG);
        p.style.setProperty("--c", (ROLE[r.role] || {}).color || "#aab5bd");
        p.style.setProperty("--i", i);
        roomEls.set(r.id, p);
      });

    const partEls = [];
    if (o.parts) {
      const g = node("g", { class: "mv-parts" }, svg);
      for (const r of map.rooms)
        for (const part of r.parts) {
          const a = T([part.x, part.y]), c = T([part.x + part.w, part.y + part.h]);
          const el = node("rect", {
            x: f(Math.min(a[0], c[0]) + 0.12), y: f(Math.min(a[1], c[1]) + 0.12),
            width: f(Math.abs(c[0] - a[0]) - 0.24), height: f(Math.abs(c[1] - a[1]) - 0.24),
            rx: 0.15, class: "mv-part",
          }, g);
          el.style.setProperty("--c", (ROLE[r.role] || {}).color || "#788b98");
          partEls.push({ room: r.id, el });
        }
    }

    node("rect", { x: f(minX), y: f(minY), width: f(w), height: f(h), fill: `url(#${id}-grid)`, class: "mv-grid", "clip-path": `url(#${id}-clip)` }, svg);

    const linkEls = [];
    if (o.links) {
      const g = node("g", { class: "mv-links" }, svg);
      const anchor = new Map(map.rooms.map((r) => [r.id, r.anchor]));
      for (const c of map.connections) {
        const pts = [anchor.get(c.from), ...c.path, anchor.get(c.to)].filter(Boolean);
        linkEls.push({ from: c.from, to: c.to, el: node("path", { d: lineD(pts), class: "mv-link" }, g) });
      }
    }

    const wallsG = node("g", { class: "mv-walls" }, svg);
    map.floor.forEach((ring, k) => {
      const p = node("path", { d: ringD(ring), class: "mv-wall", pathLength: 1 }, wallsG);
      p.style.setProperty("--k", k);
    });

    let routeEl = null, trailEl = null, walkerEl = null, routeLen = 0;
    if (o.route) {
      const g = node("g", { class: "mv-walk" }, svg);
      routeEl = node("path", { d: lineD(map.route), class: "mv-route" }, g);
      trailEl = node("path", { d: lineD(map.route), class: "mv-trail" }, g);
      walkerEl = node("g", { class: "mv-walker" }, g);
      node("circle", { r: 1.7, class: "glow" }, walkerEl);
      node("circle", { r: 0.6, class: "core" }, walkerEl);
    }

    if (o.markers) {
      const g = node("g", { class: "mv-markers" }, svg);
      const [ex, ey] = T(map.entrance), [gx, gy] = T(map.exit);
      const entry = node("g", { class: "mv-pop mv-entry" }, node("g", { transform: `translate(${f(ex)} ${f(ey)})` }, g));
      node("circle", { r: 1.35 }, entry);
      node("path", { d: "M-.5 -.72L.78 0L-.5 .72Z" }, entry);
      const goal = node("g", { class: "mv-pop mv-goal" }, node("g", { transform: `translate(${f(gx)} ${f(gy)})` }, g));
      node("rect", { x: -1.05, y: -1.05, width: 2.1, height: 2.1, transform: "rotate(45)" }, goal);
      node("circle", { r: 0.42 }, goal);
    }

    let settleTimer = 0, drawTimer = 0, focused = null;

    function settleInstantly(fn) {
      svg.classList.add("no-anim");
      fn();
      svg.getBoundingClientRect();
      requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.remove("no-anim")));
    }

    const api = {
      svg, map, rot, roomEls,
      /** Animate the floor into place (or show it immediately). */
      draw(instant) {
        clearTimeout(settleTimer); clearTimeout(drawTimer);
        if (instant) {
          settleInstantly(() => svg.classList.add("is-drawn", "is-settled"));
          return;
        }
        if (svg.classList.contains("is-drawn")) settleInstantly(() => svg.classList.remove("is-drawn", "is-settled"));
        drawTimer = setTimeout(() => {
          svg.classList.add("is-drawn");
          settleTimer = setTimeout(() => svg.classList.add("is-settled"), 3000);
        }, 40);
      },
      reset() {
        clearTimeout(settleTimer); clearTimeout(drawTimer);
        api.focus(null);
        settleInstantly(() => svg.classList.remove("is-drawn", "is-settled"));
      },
      /** Highlight a room, its neighbours, links and rectangle parts. */
      focus(roomId) {
        if (roomId === focused) return;
        focused = roomId;
        svg.classList.toggle("has-focus", roomId != null);
        roomEls.forEach((p) => p.classList.remove("is-focus", "is-near"));
        linkEls.forEach((l) => l.el.classList.remove("is-on"));
        partEls.forEach((p) => p.el.classList.remove("is-on"));
        if (roomId == null) return;
        roomEls.get(roomId)?.classList.add("is-focus");
        for (const l of linkEls)
          if (l.from === roomId || l.to === roomId) {
            l.el.classList.add("is-on");
            roomEls.get(l.from === roomId ? l.to : l.from)?.classList.add("is-near");
          }
        partEls.forEach((p) => p.room === roomId && p.el.classList.add("is-on"));
      },
      /** Move the route walker to fraction t (0..1) of the entrance→goal route. */
      walk(t) {
        if (!routeEl) return;
        if (!routeLen) routeLen = routeEl.getTotalLength();
        const at = routeEl.getPointAtLength(t * routeLen);
        walkerEl.setAttribute("transform", `translate(${f(at.x)} ${f(at.y)})`);
        const tail = Math.min(9, t * routeLen);
        trailEl.style.strokeDasharray = `${f(tail)} ${f(routeLen + 10)}`;
        trailEl.style.strokeDashoffset = f(tail - t * routeLen);
      },
      describe: (roomId) => describe(map, map.rooms.find((r) => r.id === roomId)),
    };

    if (o.interactive) {
      svg.addEventListener("pointerover", (e) => {
        if (!svg.classList.contains("is-drawn")) return;
        const p = e.target.closest(".mv-room");
        if (!p) {
          api.focus(null);
          o.onHover && o.onHover(null);
          return;
        }
        const rid = +p.dataset.room;
        api.focus(rid);
        o.onHover && o.onHover(api.describe(rid));
      });
      svg.addEventListener("pointerleave", () => {
        api.focus(null);
        o.onHover && o.onHover(null);
      });
    }
    return api;
  }

  window.MapView = { render, ROLE, SHAPE, LEGEND, describe };
})();
