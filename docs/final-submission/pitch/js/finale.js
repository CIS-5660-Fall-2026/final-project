/* Part 4 · the rest of the deck, Part 5 · everything has to fit at once, and the closing demo page. */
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

  /* ===================================================================
     Part 4 · One card down, five to go
     =================================================================== */
  const next = document.getElementById("next");
  const ICON = {
    realm: `<path d="M12 58C18 30 48 14 76 21S132 18 139 47 112 86 76 80 16 84 12 58Z"/><path d="M44 46L88 36L110 62" stroke-dasharray="4 5"/><circle class="dot" cx="44" cy="46" r="4"/><circle class="dot" cx="88" cy="36" r="5"/><circle class="dot" cx="110" cy="62" r="3.5"/><path d="M58 86C64 70 60 58 70 50"/>`,
    city: `<circle cx="75" cy="46" r="40"/><path d="M47 20V72M75 8V84M103 20V72M38 32H112M38 60H112"/><rect x="66" y="37" width="18" height="18"/>`,
    village: `<path d="M6 76C50 66 92 34 144 24"/><rect x="28" y="50" width="13" height="10"/><rect x="58" y="38" width="13" height="10"/><rect x="92" y="24" width="13" height="10"/><rect x="48" y="68" width="13" height="10"/><rect x="104" y="46" width="13" height="10"/>`,
    cave: `<path d="M18 52C14 32 34 18 52 26S70 50 56 62 22 70 18 52Z"/><path d="M96 30C110 16 140 24 136 46S110 72 96 62 84 42 96 30Z"/><path d="M64 46C74 44 82 44 90 46" stroke-dasharray="4 4"/>`,
    dwelling: `<rect x="20" y="10" width="110" height="72"/><path d="M75 10V40M75 52V82M20 46H58M70 46H130M102 46V82"/><path d="M8 82H142"/>`,
  };
  const CARDS = [
    { k: "realm", name: "Realm", step: 2, title: "Worlds", icon: ICON.realm, how: [["Sort", "capitals, towns and wilds"], ["Shape", "regions and coastlines"], ["Connect", "roads and rivers"]] },
    { k: "city", name: "City", step: 1, title: "Cities", icon: ICON.city, how: [["Sort", "markets, homes and temples"], ["Shape", "blocks and plazas"], ["Connect", "streets and gates"]] },
    { k: "village", name: "Village", step: 1, title: "Villages", icon: ICON.village, how: [["Sort", "a square, farms and homes"], ["Shape", "plots along the road"], ["Connect", "lanes and paths"]] },
    { k: "cave", name: "Cave / Glade", step: 2, title: "Caves", icon: ICON.cave, how: [["Sort", "chambers and dead ends"], ["Shape", "natural outlines"], ["Connect", "tunnels"]] },
    { k: "dungeon", name: "Dungeon", step: 0, ours: true },
    { k: "dwelling", name: "Dwelling", step: 2, title: "Houses", icon: ICON.dwelling, how: [["Sort", "hall, kitchen and bedrooms"], ["Shape", "rooms inside a footprint"], ["Connect", "doors and stairs"]] },
  ];
  const deck6 = next.querySelector(".deck6");
  let oursMap = null;
  const fcards = CARDS.map((c, i) => {
    const back = c.ours
      ? `<div class="fc-face back ours"><div class="fc-map"><span class="fc-check"></span></div><div class="fc-name">${c.name}</div></div>`
      : `<div class="fc-face back plan"><svg class="fc-icon" viewBox="0 0 150 92" aria-hidden="true">${c.icon}</svg>
           <p class="fc-title">${c.title}</p>
           ${c.how.map(([a, b]) => `<p class="fc-step" hidden><b></b></p>`).join("")}</div>`;
    const el = html(`<div class="fcard" style="--i:${i}">
        <div class="fc-inner">
          <div class="fc-face front"><div class="fc-img"><img alt="${c.name}" draggable="false" src="assets/ref.local/watabou/card_${c.k}.jpg"></div><div class="fc-name">${c.name}</div></div>
          ${back}
        </div>
      </div>`);
    el.querySelector("img").addEventListener("error", (e) => (e.target.style.visibility = "hidden"));
    if (c.ours) {
      oursMap = MapView.render(MAPS["1473"], { aspect: 208 / 316, links: false, parts: false });
      el.querySelector(".fc-map").prepend(oursMap.svg);
    }
    deck6.appendChild(el);
    return { ...c, el };
  });
  let nextTimers = [];
  function renderNext(s, instant, delay = 0) {
    nextTimers.forEach(clearTimeout);
    nextTimers = [];
    let k = 0;
    fcards.forEach((c) => {
      const want = c.step <= s, has = c.el.classList.contains("is-flipped");
      if (want === has) return;
      if (instant) {
        c.el.classList.add("no-anim");
        c.el.classList.toggle("is-flipped", want);
        c.el.getBoundingClientRect();
        requestAnimationFrame(() => c.el.classList.remove("no-anim"));
        if (c.ours) want ? oursMap.draw(true) : oursMap.reset();
        return;
      }
      c.el.style.setProperty("--flip-delay", delay + k++ * 180 + "ms");
      c.el.classList.toggle("is-flipped", want);
      if (c.ours) {
        if (want) nextTimers.push(setTimeout(() => oursMap.draw(), delay + 450));
        else oursMap.reset();
      }
    });
  }
  Deck.register("next", {
    enter(el, s, dir) {
      markActive(el, s);
      if (dir > 0 && s === 0) {
        renderNext(-1, true);
        renderNext(0, false, 1000);
      } else renderNext(s, true);
    },
    step(el, s) {
      markActive(el, s);
      renderNext(s, false);
    },
    reset() {
      nextTimers.forEach(clearTimeout);
      renderNext(-1, true);
    },
  });

  /* ===================================================================
     Part 5 · Everything has to fit at once
     =================================================================== */
  const ch = document.getElementById("challenge");

  // A. A room placed too early blocks the corridor the plan needs; it moves and the corridor goes through.
  const block = svg("svg", { viewBox: "0 -3.5 44 35", preserveAspectRatio: "xMidYMid meet" }, ch.querySelector(".ch-block"));
  const defs = svg("defs", null, block);
  const pat = svg("pattern", { id: "cb-grid", width: 1, height: 1, patternUnits: "userSpaceOnUse" }, defs);
  svg("path", { d: "M1 0H0V1", class: "cb-grid" }, pat);
  svg("rect", { x: 0, y: -3.5, width: 44, height: 35, fill: "url(#cb-grid)" }, block);
  const oct = Array.from({ length: 8 }, (_, i) => {
    const a = Math.PI / 8 + (i * Math.PI) / 4, r = 5.6;
    return `${f(9 + r * Math.cos(a))} ${f(14 + r * Math.sin(a))}`;
  });
  const room = (d, color, parent) => {
    const g = svg("g", null, parent);
    svg("path", { d, class: "cb-floor" }, g);
    svg("path", { d, class: "cb-fill", fill: color }, g);
    return g;
  };
  room(`M${oct.join("L")}Z`, "#d38a67", block);
  room("M31 10H38V18H31Z", "#ba91ba", block);
  const right = 9 + 5.6 * Math.cos(Math.PI / 8);
  svg("rect", { x: f(right), y: 13, width: f(31 - right), height: 2, class: "cb-plan" }, block);
  const built = svg("g", { class: "cb-built" }, block);
  svg("rect", { x: f(right - 0.3), y: 13, width: f(31.6 - right), height: 2, fill: "#f8f5ee" }, built);
  svg("path", { d: `M${f(right)} 13H31M${f(right)} 15H31`, stroke: "#24272a", "stroke-width": 0.36 }, built);
  const roomA = svg("g", { class: "cb-a" }, block);
  room("M18 11H25V17H18Z", "#93a7b5", roomA);
  const stub = svg("g", { class: "cb-stub" }, block);
  svg("rect", { x: 20.5, y: 8.7, width: 2, height: 4.6, fill: "#f8f5ee" }, stub);
  svg("path", { d: "M20.5 9V13M22.5 9V13", stroke: "#24272a", "stroke-width": 0.36 }, stub);
  svg("path", { d: "M20.3 12.8L22.7 15.2M22.7 12.8L20.3 15.2", class: "cb-x" }, block);

  const STAGES = [["s-plan", 200], ["s-drop", 900], ["s-bad", 1700], ["s-move", 3000], ["s-built", 3800], ["s-stub", 4400]];
  let blockTimers = [];
  function playBlock() {
    blockTimers.forEach(clearTimeout);
    blockTimers = [];
    block.setAttribute("class", "");
    STAGES.forEach(([cls, at]) =>
      blockTimers.push(setTimeout(() => {
        if (cls === "s-move") block.classList.remove("s-bad");
        block.classList.add(cls);
      }, at)),
    );
    blockTimers.push(setTimeout(() => block.setAttribute("class", ""), 7600));
    blockTimers.push(setTimeout(playBlock, 8600));
  }
  const stopBlock = () => {
    blockTimers.forEach(clearTimeout);
    blockTimers = [];
  };

  // B. Seed 2306: how far each room is from the main route and its loops (the farthest is 33 tiles).
  const HM = MAPS["2306"];
  const heat = MapView.render(HM, { aspect: 884 / 628, links: false, parts: false });
  ch.querySelector(".ch-heat").appendChild(heat.svg);
  const walkInfo = (() => {
    const rooms = HM.rooms, A = (id) => rooms[id].anchor;
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const len = (p) => p.slice(1).reduce((s, q, i) => s + d(p[i], q), 0);
    const adj = rooms.map(() => []);
    HM.connections.forEach((c, e) => {
      const w = d(A(c.from), c.path[0]) + d(A(c.to), c.path.at(-1)) + len(c.path);
      adj[c.from].push({ id: c.to, e, w });
      adj[c.to].push({ id: c.from, e, w });
    });
    // Rooms on a loop are part of the main circulation, like the entrance–goal route.
    const seen = rooms.map(() => -1), low = rooms.map(() => 0), bridges = new Set();
    let clock = 0;
    (function visit(u, pe) {
      seen[u] = low[u] = clock++;
      for (const n of adj[u]) {
        if (n.e === pe) continue;
        if (seen[n.id] < 0) {
          visit(n.id, n.e);
          low[u] = Math.min(low[u], low[n.id]);
          if (low[n.id] > seen[u]) bridges.add(n.e);
        } else low[u] = Math.min(low[u], seen[n.id]);
      }
    })(0, -1);
    const core = new Set();
    for (let at = HM.exitRoom; at !== null && at !== undefined; at = rooms[at].parent) core.add(at);
    HM.connections.forEach((c, e) => { if (!bridges.has(e)) { core.add(c.from); core.add(c.to); } });
    const dist = rooms.map((_, i) => (core.has(i) ? 0 : Infinity)), prev = rooms.map(() => null), done = new Set();
    while (done.size < rooms.length) {
      let u = -1;
      for (let i = 0; i < rooms.length; i++) if (!done.has(i) && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || !Number.isFinite(dist[u])) break;
      done.add(u);
      for (const n of adj[u]) if (dist[u] + n.w < dist[n.id]) { dist[n.id] = dist[u] + n.w; prev[n.id] = { from: u, e: n.e }; }
    }
    let far = 0;
    dist.forEach((v, i) => { if (Number.isFinite(v) && v > dist[far]) far = i; });
    const pts = [];
    let at = far;
    for (; prev[at]; at = prev[at].from) {
      const c = HM.connections[prev[at].e];
      pts.push(A(at), ...(c.from === at ? c.path : [...c.path].reverse()));
    }
    pts.push(A(at));
    return { dist, far, pts, max: dist[far] };
  })();
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const ramp = (t) => {
    const c = t < 0.5 ? mix([143, 193, 174], [214, 186, 124], t * 2) : mix([214, 186, 124], [224, 120, 74], (t - 0.5) * 2);
    return `rgb(${c.join(",")})`;
  };
  heat.roomEls.forEach((el, id) => el.style.setProperty("--c", ramp(Math.min(1, walkInfo.dist[id] / walkInfo.max))));
  const HT = heat.rot === 90 ? (p) => [-p[1], p[0]] : (p) => p;
  const tip = HT(HM.rooms[walkInfo.far].anchor);
  svg("path", { d: "M" + walkInfo.pts.map((p) => HT(p).map(f).join(" ")).join("L"), class: "heat-walk" }, heat.svg);
  svg("circle", { cx: f(tip[0]), cy: f(tip[1]), r: 1.9, class: "heat-pin" }, heat.svg);
  const label = svg("text", { x: f(tip[0]), y: f(tip[1] - 3.2), "text-anchor": "middle", class: "heat-label" }, heat.svg);
  label.textContent = "";
  ch.querySelector(".chip[data-tried]").textContent = "";

  let heatDrawn = false;
  function renderChallenge(s, instant) {
    if (s === 0) playBlock();
    else stopBlock();
    if (s >= 1 && !heatDrawn) {
      heat.draw(instant);
      heatDrawn = true;
    }
  }
  Deck.register("challenge", {
    enter(el, s, dir) {
      markActive(el, s);
      renderChallenge(s, dir < 0);
    },
    step(el, s) {
      markActive(el, s);
      renderChallenge(s, false);
    },
    leave() { if (!PAGE) stopBlock(); },
    reset() {
      stopBlock();
      heat.reset();
      heatDrawn = false;
    },
  });

  /* ===================================================================
     Demo
     =================================================================== */
  const demo = document.getElementById("demo");
  // The published generator on GitHub Pages; ?app=http://127.0.0.1:4173/ switches to the local copy.
  const APP = new URLSearchParams(location.search).get("app") || "https://jingyufu.github.io/final-project/";
  demo.querySelector("[data-app]").href = APP;
  const videoBtn = demo.querySelector("[data-video]");
  const probe = document.createElement("video");
  probe.preload = "metadata";
  probe.addEventListener("loadedmetadata", () => (videoBtn.hidden = false));
  probe.src = "assets/backup-demo.mp4";
  const overlay = document.getElementById("overlay");
  const ovStage = overlay.querySelector(".ov-stage");
  let videoOpen = false;
  function closeVideo() {
    if (!videoOpen) return false;
    videoOpen = false;
    overlay.classList.remove("is-open");
    ovStage.querySelector(".demo-video")?.remove();
    return true;
  }
  videoBtn.addEventListener("click", (e) => {
    e.preventDefault();
    const box = html(`<div class="demo-video"><video controls autoplay src="assets/backup-demo.mp4"></video></div>`);
    ovStage.appendChild(box);
    overlay.classList.add("is-open");
    videoOpen = true;
  });
  overlay.addEventListener("click", (e) => { if (videoOpen && !e.target.closest(".demo-video")) closeVideo(); });
  Deck.onEscape(closeVideo);

  // The generator also lives inside the demo window; the button opens it in a new tab.
  const win = demo.querySelector(".app-window");
  const frame = demo.querySelector(".app-frame");
  const ready = () => frame.classList.contains("is-ready");
  function loadApp() {
    // The notes console only previews the slides; one running copy of the app is enough.
    if (Deck.MODE === "notes" || frame.getAttribute("src")) return;
    fetch(APP, { mode: "no-cors", cache: "no-store" }).then(
      () => {
        frame.addEventListener("load", () => frame.classList.add("is-ready"), { once: true });
        frame.src = APP;
      },
      () => {}, // offline: the screenshot stays
    );
  }
  function goLive() {
    if (!ready()) return false;
    win.classList.add("is-live");
    setTimeout(() => frame.focus(), 850);
    return true;
  }
  function leaveLive() {
    if (!win.classList.contains("is-live")) return false;
    win.classList.remove("is-live");
    if (document.activeElement === frame) frame.blur();
    return true;
  }
  win.addEventListener("click", (e) => { if (!win.classList.contains("is-live") && !e.target.closest(".app-close")) goLive(); });
  win.querySelector(".app-close").addEventListener("click", (e) => {
    e.stopPropagation();
    leaveLive();
  });
  Deck.onEscape(leaveLive);

  Deck.register("demo", {
    enter(el, s) {
      markActive(el, s);
      loadApp();
    },
    step(el, s) {
      markActive(el, s);
      if (s > 0) leaveLive();
    },
    leave() {
      closeVideo();
      leaveLive();
    },
  });
})();
