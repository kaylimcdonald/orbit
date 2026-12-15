/* Orbit presentation deck: the starry sky (two parallax star layers, gentle
   twinkle) + keyboard shortcuts. Each slide sets data-keys on <body>:
   "hub"  -> 1 opens the solution, 2 opens takeaways
   "back" -> Escape or Backspace goes back to the presentation */
(function () {
  "use strict";

  /* ---- Keyboard ---- */
  const mode = document.body.dataset.keys;
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (mode === "hub") {
      if (e.key === "1") { e.preventDefault(); location.href = "/?from=presentation"; }
      else if (e.key === "2") { e.preventDefault(); location.href = "/takeaways.html"; }
    } else if (mode === "back") {
      if (e.key === "Escape" || e.key === "Backspace") { e.preventDefault(); location.href = "/presentation.html"; }
    }
  });

  /* ---- The sky ---- */
  const canvas = document.getElementById("bg-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const BACK = 9, FRONT = 25;            // px of parallax travel, as on the home page
  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  let w = 0, h = 0, back = [], front = [], last = 0, time = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  function makeStars(count, margin, o) {
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({
        x: rand(-margin, w + margin), y: rand(-margin, h + margin),
        r: rand(o.rMin, o.rMax), a: rand(o.aMin, o.aMax),
        speed: rand(0.4, 1.4), phase: rand(0, Math.PI * 2),
        tint: o.tints[Math.floor(Math.random() * o.tints.length)]
      });
    }
    return out;
  }

  function resize() {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const area = w * h;
    back = makeStars(Math.round(area / 1900), BACK + 4, { rMin: 0.35, rMax: 0.85, aMin: 0.2, aMax: 0.55, tints: ["#EDE8FF", "#EDE8FF", "#C9C2F0"] });
    front = makeStars(Math.round(area / 9000), FRONT + 4, { rMin: 0.8, rMax: 1.5, aMin: 0.45, aMax: 0.9, tints: ["#EDE8FF", "#EDE8FF", "#FFE9CC", "#D9D2FF"] });
  }

  function draw(stars, ox, oy, twinkle) {
    for (const s of stars) {
      let a = s.a;
      if (twinkle) a *= 0.55 + 0.45 * Math.sin(time * s.speed + s.phase);
      if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x + ox, s.y + oy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    const still = reduced.matches;
    if (!still) time += dt;
    const k = 1 - Math.exp(-dt * 3);
    const tx = still ? 0 : pointer.tx, ty = still ? 0 : pointer.ty;
    pointer.x += (tx - pointer.x) * k;
    pointer.y += (ty - pointer.y) * k;
    ctx.clearRect(0, 0, w, h);
    draw(back, -pointer.x * BACK, -pointer.y * BACK, !still);
    draw(front, -pointer.x * FRONT, -pointer.y * FRONT, !still);
    requestAnimationFrame(frame);
  }

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    pointer.tx = (e.clientX / (window.innerWidth || 1) - 0.5) * 2;
    pointer.ty = (e.clientY / (window.innerHeight || 1) - 0.5) * 2;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer.tx = 0; pointer.ty = 0; });
  window.addEventListener("resize", resize);

  resize();
  canvas.classList.add("is-ready");
  requestAnimationFrame(frame);
})();
