/* Deck engine — one set of scenes, three modes (?mode=page|full|notes):
   page  : vertical web page. Each scene pins (sticky) while scrolling steps through it.
   full  : 16:9 slides driven by keyboard / clicker.
   notes : presenter console — live preview, talking points, timer. Syncs with a slides window.
   Scenes register hooks: Deck.register(id, { enter(el, step, dir), step(el, step, from), leave(el, dir), reset(el) }). */
(() => {
  "use strict";
  const W = 1920, H = 1080;
  const root = document.documentElement;
  const MODES = ["page", "full", "notes"];
  const params = new URLSearchParams(location.search);
  const MODE = MODES.includes(params.get("mode")) ? params.get("mode") : "page";
  root.dataset.mode = MODE;

  const deck = document.getElementById("deck");
  const scenes = Array.from(deck.querySelectorAll(":scope > .scene"));
  const hooks = new Map();
  const escapeHandlers = [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = (n) => String(n).padStart(2, "0");
  const stepsOf = (i) => Math.max(1, parseInt(scenes[i].dataset.steps || "1", 10));
  const hook = (i) => (scenes[i] && hooks.get(scenes[i].id)) || {};
  let cur = -1, step = 0, timerStart = null;

  /* Wrap every scene: .slot (scroll track in page mode) > .frame (sticky viewport) > .scene (1920×1080). */
  const slots = scenes.map((sc, i) => {
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.style.setProperty("--steps", stepsOf(i));
    const frame = document.createElement("div");
    frame.className = "frame";
    sc.before(slot);
    slot.appendChild(frame);
    frame.appendChild(sc);
    return slot;
  });

  const Deck = (window.Deck = {
    W, H, MODE,
    register(id, h) { hooks.set(id, h); },
    onEscape(fn) { escapeHandlers.push(fn); },
    next, prev,
    /** Jump to a scene/step by id (scrolls in page mode). */
    goto(id, s) {
      const i = scenes.findIndex((el) => el.id === id);
      if (i < 0) return;
      if (MODE === "page") scrollToState(i, s);
      else go(i, s, i > cur || (i === cur && s > step) ? 1 : -1);
    },
    /** Pointer position in a scene's 1920×1080 coordinates. */
    toStage(e, el) {
      const r = el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
    },
  });

  /* ---------- Viewport + scale ---------- */
  const topbar = document.getElementById("topbar");
  const conBox = document.querySelector("#console .con-box");
  let barH = 0;
  function layout() {
    let r;
    if (MODE === "notes") {
      const b = conBox.getBoundingClientRect();
      r = { x: b.left, y: b.top, w: b.width, h: b.height };
    } else if (MODE === "page") {
      barH = topbar.offsetHeight;
      r = { x: 0, y: barH, w: innerWidth, h: innerHeight - barH };
    } else r = { x: 0, y: 0, w: innerWidth, h: innerHeight };
    root.style.setProperty("--bar", barH + "px");
    root.style.setProperty("--scale", Math.min(r.w / W, r.h / H));
    root.style.setProperty("--vx", r.x + "px");
    root.style.setProperty("--vy", r.y + "px");
    root.style.setProperty("--vw", r.w + "px");
    root.style.setProperty("--vh", r.h + "px");
    const o = MODE === "page" ? { w: innerWidth, h: innerHeight } : r;
    root.style.setProperty("--oscale", Math.min(o.w / W, o.h / H));
  }

  /* ---------- Steps ---------- */
  function applyStep(el, n) {
    for (let k = 0; k <= 12; k++) el.classList.toggle("at-" + k, k <= n);
    el.dataset.step = n;
    el.querySelectorAll(".reveal").forEach((r) => {
      const at = r.dataset.at ? +r.dataset.at : 0;
      const until = r.dataset.until != null ? +r.dataset.until : Infinity;
      r.classList.toggle("is-in", n >= at && n <= until);
    });
  }

  function go(i, s = 0, dir = 1) {
    i = clamp(i, 0, scenes.length - 1);
    s = clamp(s, 0, stepsOf(i) - 1);
    const el = scenes[i];
    if (i !== cur) {
      const old = cur;
      if (old >= 0) {
        hook(old).leave && hook(old).leave(scenes[old], dir);
        scenes[old].classList.remove("is-active");
        if (MODE !== "page") {
          const o = scenes[old];
          o.classList.remove("is-on");
          o.classList.add(dir > 0 ? "was-fwd" : "was-back");
          setTimeout(() => o.classList.remove("was-fwd", "was-back"), 1000);
        }
      }
      cur = i;
      step = s;
      applyStep(el, s);
      el.classList.add("is-active", "is-on");
      hook(i).enter && hook(i).enter(el, s, dir);
    } else if (s !== step) {
      const from = step;
      step = s;
      applyStep(el, s);
      hook(i).step && hook(i).step(el, s, from);
    } else return;
    afterChange();
  }

  function next() {
    if (timerStart == null && MODE !== "page") timerStart = Date.now();
    if (MODE === "page") {
      if (step < stepsOf(cur) - 1) scrollToState(cur, step + 1);
      else if (cur < scenes.length - 1) scrollToState(cur + 1, 0);
      return;
    }
    if (step < stepsOf(cur) - 1) go(cur, step + 1, 1);
    else if (cur < scenes.length - 1) go(cur + 1, 0, 1);
  }
  function prev() {
    if (MODE === "page") {
      if (step > 0) scrollToState(cur, step - 1);
      else if (cur > 0) scrollToState(cur - 1, stepsOf(cur - 1) - 1);
      return;
    }
    if (step > 0) go(cur, step - 1, -1);
    else if (cur > 0) go(cur - 1, stepsOf(cur - 1) - 1, -1);
  }

  /* ---------- Page mode: scroll drives scene + step ---------- */
  const slotTop = (i) => slots[i].getBoundingClientRect().top + scrollY;
  const slotSpan = (i) => Math.max(0, slots[i].offsetHeight - (innerHeight - barH));
  function scrollToState(i, s) {
    const n = stepsOf(i);
    scrollTo({ top: slotTop(i) - barH + slotSpan(i) * ((s + 0.35) / n), behavior: "smooth" });
  }
  let lastY = scrollY, scrollQueued = false;
  function onScroll() {
    scrollQueued = false;
    const vh = innerHeight;
    let ci = 0;
    for (let i = 0; i < slots.length; i++) if (slotTop(i) <= scrollY + vh * 0.5) ci = i;
    const span = slotSpan(ci);
    const p = span > 0 ? clamp((scrollY + barH - slotTop(ci)) / span, 0, 0.9999) : 0;
    const dir = scrollY >= lastY ? 1 : -1;
    lastY = scrollY;
    go(ci, Math.floor(p * stepsOf(ci)), dir);
    // Scenes fully out of view return to their unplayed state, so they re-animate when reached again.
    slots.forEach((slot, i) => {
      if (i === cur || !scenes[i].classList.contains("is-on")) return;
      const r = slot.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) {
        scenes[i].classList.remove("is-on");
        hook(i).reset && hook(i).reset(scenes[i]);
      }
    });
    updateProgress();
  }

  /* ---------- Progress + chrome ---------- */
  const bar = document.querySelector("#progress i");
  function updateProgress() {
    let f;
    if (MODE === "page") {
      const max = document.documentElement.scrollHeight - innerHeight;
      f = max > 0 ? scrollY / max : 0;
    } else {
      const total = scenes.reduce((a, _, i) => a + stepsOf(i), 0);
      let done = step;
      for (let i = 0; i < cur; i++) done += stepsOf(i);
      f = total > 1 ? done / (total - 1) : 1;
    }
    bar.style.width = (f * 100).toFixed(2) + "%";
  }
  function modeHref(mode) {
    // Present goes fullscreen on the first key or click after it opens (browsers need a user action).
    const url = new URL(location.href);
    url.searchParams.set("mode", mode);
    if (mode === "full") url.searchParams.set("fs", "1");
    else url.searchParams.delete("fs");
    url.hash = `${scenes[cur] ? scenes[cur].id : ""}/${step}`;
    return url.href;
  }
  let exitingPresent = false, wasFullscreen = Boolean(document.fullscreenElement);
  async function exitPresent() {
    if (MODE !== "full" || exitingPresent) return;
    exitingPresent = true;
    const destination = modeHref("page");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch (_) { /* Returning to Page still works when fullscreen is unavailable. */ }
    location.assign(destination);
  }
  function updateModeLinks() {
    document.querySelectorAll("a[data-mode]").forEach((a) => {
      a.href = modeHref(a.dataset.mode);
      a.classList.toggle("is-on", a.dataset.mode === MODE);
    });
  }
  function afterChange() {
    updateProgress();
    updateConsole();
    updateModeLinks();
    broadcast();
    try { history.replaceState(null, "", `#${scenes[cur].id}/${step}`); } catch (_) { /* ignore */ }
  }

  let idle = 0;
  function wake() {
    document.body.classList.add("hud-on");
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.remove("hud-on"), 2200);
  }

  /* ---------- Notes console ---------- */
  const con = document.getElementById("console");
  const $ = (sel) => con.querySelector(sel);
  function updateConsole() {
    if (MODE !== "notes" || cur < 0) return;
    const el = scenes[cur], n = stepsOf(cur);
    $(".con-num").textContent = `${pad(cur + 1)} / ${pad(scenes.length)}`;
    $(".con-title").textContent = el.dataset.title || el.id;
    $(".con-dots").innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k < step ? "done" : k === step ? "now" : ""}"></i>`).join("");
    const notes = el.querySelector(".notes");
    const now = notes && notes.querySelector(`[data-step="${step}"]`);
    $(".con-now").innerHTML = now ? now.outerHTML : `<p class="con-empty">(no notes)</p>`;
    let nextText = "End of talk";
    if (step < n - 1) {
      const nx = notes && notes.querySelector(`[data-step="${step + 1}"] li`);
      nextText = nx ? nx.innerHTML : "Next step";
    } else if (cur < scenes.length - 1) nextText = `Next slide — ${scenes[cur + 1].dataset.title}`;
    $(".con-next p").innerHTML = nextText;
  }
  setInterval(() => {
    if (MODE !== "notes") return;
    const s = timerStart == null ? 0 : Math.floor((Date.now() - timerStart) / 1000);
    const t = $(".con-timer");
    t.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
    t.classList.toggle("is-late", s >= 330);
    const d = new Date();
    $(".con-clock").textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }, 500);

  /* ---------- Sync between a notes window and a slides window ---------- */
  const peers = new Set();
  if (window.opener) peers.add(window.opener);
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("rooms-pitch") : null;
  let applyingRemote = false;
  function broadcast() {
    if (MODE === "page" || applyingRemote || cur < 0) return;
    const msg = { type: "rooms-pitch", id: scenes[cur].id, step, t: timerStart };
    channel && channel.postMessage(msg);
    peers.forEach((w) => {
      try { if (w && !w.closed) w.postMessage(msg, "*"); } catch (_) { /* ignore */ }
    });
  }
  function receive(msg) {
    if (MODE === "page" || !msg || msg.type !== "rooms-pitch") return;
    const i = scenes.findIndex((el) => el.id === msg.id);
    if (i < 0) return;
    if (msg.t && timerStart == null) timerStart = msg.t;
    applyingRemote = true;
    go(i, msg.step, i > cur || (i === cur && msg.step > step) ? 1 : -1);
    applyingRemote = false;
  }
  if (channel) channel.onmessage = (e) => receive(e.data);
  addEventListener("message", (e) => receive(e.data));
  function openPeer(mode, name, features) {
    const w = window.open(modeHref(mode), name, features);
    if (w) peers.add(w);
  }

  /* ---------- Input ---------- */
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-act]");
    if (!a) return;
    const act = a.dataset.act;
    if (act === "next") next();
    else if (act === "prev") prev();
    else if (act === "fullscreen") toggleFullscreen();
    else if (act === "exit") exitPresent();
    else if (act === "reset-timer") timerStart = Date.now();
    else if (act === "open-slides") openPeer("full", "rooms-pitch-slides", "popup,width=1280,height=720");
    else if (act === "open-notes") openPeer("notes", "rooms-pitch-notes", "popup,width=1280,height=800");
  });
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        wasFullscreen = false; // F changes the browser viewport, without leaving the slide mode.
        await document.exitFullscreen();
      } else if (root.requestFullscreen) await root.requestFullscreen();
    } catch (_) { wake(); }
  }
  document.addEventListener("fullscreenchange", () => {
    const fullscreen = Boolean(document.fullscreenElement);
    const browserExited = wasFullscreen && !fullscreen;
    wasFullscreen = fullscreen;
    // Browsers can consume Esc themselves without sending a keydown to the page.
    if (browserExited && MODE === "full") exitPresent();
  });
  if (MODE === "full" && params.get("fs") === "1") {
    const arm = (e) => {
      if (e.type === "keydown" && (e.key === "Escape" || e.ctrlKey || e.metaKey || e.altKey)) return;
      if (e.target.closest && e.target.closest("#corner")) return;
      removeEventListener("keydown", arm, true);
      removeEventListener("pointerdown", arm, true);
      if (e.type === "keydown" && (e.key === "f" || e.key === "F")) return;
      if (!document.fullscreenElement && root.requestFullscreen) root.requestFullscreen().catch(() => {});
    };
    addEventListener("keydown", arm, true);
    addEventListener("pointerdown", arm, true);
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      // Close an inspector/video first; a subsequent Esc leaves Present.
      if (escapeHandlers.some((fn) => fn())) e.preventDefault();
      else if (MODE === "full") { e.preventDefault(); exitPresent(); }
      return;
    }
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    // Enter/Space must activate focused controls instead of advancing the slide.
    if ((k === "Enter" || k === " ") && e.target.closest?.("a, button, [role='button']")) return;
    if (k === "f" || k === "F") return toggleFullscreen();
    if (MODE === "page") {
      if (k === "ArrowRight") { e.preventDefault(); next(); }
      else if (k === "ArrowLeft") { e.preventDefault(); prev(); }
      return;
    }
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) { e.preventDefault(); next(); }
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) { e.preventDefault(); prev(); }
    else if (k === "Home") go(0, 0, -1);
    else if (k === "End") go(scenes.length - 1, stepsOf(scenes.length - 1) - 1, 1);
    else if ((k === "n" || k === "N") && MODE === "full") openPeer("notes", "rooms-pitch-notes", "popup,width=1280,height=800");
    else if ((k === "t" || k === "T") && MODE === "notes") timerStart = Date.now();
    else if (/^[1-9]$/.test(k) && +k <= scenes.length) go(+k - 1, 0, +k - 1 >= cur ? 1 : -1);
  });

  /* Torch light follows the pointer (smoothed). */
  const backdrop = document.getElementById("backdrop");
  const torch = { x: innerWidth * 0.5, y: innerHeight * 0.42, tx: innerWidth * 0.5, ty: innerHeight * 0.42 };
  addEventListener("pointermove", (e) => {
    torch.tx = e.clientX;
    torch.ty = e.clientY;
    wake();
  }, { passive: true });
  (function loop() {
    torch.x += (torch.tx - torch.x) * 0.08;
    torch.y += (torch.ty - torch.y) * 0.08;
    backdrop.style.setProperty("--mx", torch.x.toFixed(1) + "px");
    backdrop.style.setProperty("--my", torch.y.toFixed(1) + "px");
    requestAnimationFrame(loop);
  })();

  /* 3D tilt + glare for any .tilt element. */
  document.addEventListener("pointermove", (e) => {
    const t = e.target.closest && e.target.closest(".tilt");
    if (!t) return;
    const r = t.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
    const max = +(t.dataset.tilt || 10);
    t.style.setProperty("--ry", (nx * max).toFixed(2) + "deg");
    t.style.setProperty("--rx", (-ny * max).toFixed(2) + "deg");
    t.style.setProperty("--gx", ((nx + 0.5) * 100).toFixed(1) + "%");
    t.style.setProperty("--gy", ((ny + 0.5) * 100).toFixed(1) + "%");
  }, { passive: true });
  document.addEventListener("pointerout", (e) => {
    const t = e.target.closest && e.target.closest(".tilt");
    if (t && !t.contains(e.relatedTarget)) {
      t.style.setProperty("--rx", "0deg");
      t.style.setProperty("--ry", "0deg");
    }
  });

  /* ---------- Start ---------- */
  addEventListener("resize", () => {
    layout();
    if (MODE === "page") onScroll();
  });
  addEventListener("DOMContentLoaded", () => {
    layout();
    const [id, s] = decodeURIComponent(location.hash.slice(1)).split("/");
    const i = Math.max(0, scenes.findIndex((el) => el.id === id));
    if (MODE === "page") {
      addEventListener("scroll", () => {
        if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(onScroll); }
      }, { passive: true });
      if (i > 0 || +s > 0) {
        const n = stepsOf(i);
        scrollTo(0, slotTop(i) - barH + slotSpan(i) * ((Math.min(+s || 0, n - 1) + 0.35) / n));
      }
      onScroll();
    } else go(i, +s || 0, 1);
    updateModeLinks();
    wake();
  });
})();
