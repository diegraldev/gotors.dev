(() => {
  if (window.__sceneActive) return;
  const canvas = document.getElementById("field");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const buffer = document.createElement("canvas");
  const bctx = buffer.getContext("2d", { willReadFrequently: true });
  if (!bctx) return;

  const FRAME_MS = 1000 / 30;
  const BLOBS = 18;
  const MAX_RIPPLES = 4;
  const TAU = Math.PI * 2;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let enabled = true;
  let raf = 0;
  let lastTime = 0;
  let lastFrame = 0;
  let clock = 0;
  let boxDirty = true;
  let intro = 0;
  let dragging = false;

  const introStart = performance.now();
  const content = { x: 0, y: 0, w: 0, h: 0 };
  const pointer = { x: -999, y: -999, active: false };
  const blobs = [];
  const ripples = [];
  const sparks = Array.from({ length: 14 }, () => ({ x: -999, y: -999 }));

  function measure() {
    const shell = document.querySelector(".shell");
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    const style = getComputedStyle(shell);
    const padL = parseFloat(style.paddingLeft) || 0;
    const padR = parseFloat(style.paddingRight) || 0;
    const padT = parseFloat(style.paddingTop) || 0;
    const padB = parseFloat(style.paddingBottom) || 0;
    content.x = rect.left + padL;
    content.y = rect.top + padT;
    content.w = Math.max(0, rect.width - padL - padR);
    content.h = Math.max(0, rect.height - padT - padB);
    boxDirty = false;
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    buffer.width = 320;
    buffer.height = Math.min(260, Math.max(140, Math.round((height / width) * 320)));
    if (!blobs.length) {
      for (let i = 0; i < BLOBS; i++) {
        blobs.push({
          x: Math.random() * buffer.width,
          y: Math.random() * buffer.height,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          r: 22 + Math.random() * 38,
          phase: Math.random() * TAU,
        });
      }
    }
    measure();
    ctx.clearRect(0, 0, width, height);
  }

  function burst(x, y, power) {
    const bx = (x / width) * buffer.width;
    const by = (y / height) * buffer.height;
    for (const blob of blobs) {
      const dx = blob.x - bx;
      const dy = blob.y - by;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      if (dist < 160) {
        const force = (1 - dist / 160) * power;
        blob.vx += (dx / dist) * force;
        blob.vy += (dy / dist) * force;
      }
    }
  }

  function update(dt) {
    const mx = (pointer.x / width) * buffer.width;
    const my = (pointer.y / height) * buffer.height;
    const pull = pointer.active ? (dragging ? 3.2 : 1.6) : 0;

    for (const blob of blobs) {
      blob.phase += 0.006 * dt;
      blob.vx += Math.cos(blob.phase) * 0.012 * dt;
      blob.vy += Math.sin(blob.phase * 0.8) * 0.012 * dt;

      if (pull) {
        const dx = mx - blob.x;
        const dy = my - blob.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        if (dist < 140) {
          const force = (1 - dist / 140) * pull * 0.06 * dt;
          blob.vx += (dx / dist) * force;
          blob.vy += (dy / dist) * force;
        }
      }

      blob.vx *= Math.pow(0.982, dt);
      blob.vy *= Math.pow(0.982, dt);
      blob.x += blob.vx * dt;
      blob.y += blob.vy * dt;

      if (blob.x < -60) blob.x = buffer.width + 60;
      if (blob.x > buffer.width + 60) blob.x = -60;
      if (blob.y < -60) blob.y = buffer.height + 60;
      if (blob.y > buffer.height + 60) blob.y = -60;
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].radius += 9 * dt;
      ripples[i].life -= 0.012 * dt;
      if (ripples[i].life <= 0 || ripples[i].radius > Math.hypot(width, height)) {
        ripples.splice(i, 1);
      }
    }
  }

  function drawFluid() {
    bctx.clearRect(0, 0, buffer.width, buffer.height);
    bctx.globalCompositeOperation = "lighter";

    for (const blob of blobs) {
      const gradient = bctx.createRadialGradient(
        blob.x,
        blob.y,
        0,
        blob.x,
        blob.y,
        blob.r
      );
      gradient.addColorStop(0, "rgba(255, 255, 255, 0.42)");
      gradient.addColorStop(0.45, "rgba(255, 255, 255, 0.13)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      bctx.fillStyle = gradient;
      bctx.beginPath();
      bctx.arc(blob.x, blob.y, blob.r, 0, TAU);
      bctx.fill();
    }
    bctx.globalCompositeOperation = "source-over";


  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    drawFluid();
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.32 + intro * 0.36;
    ctx.drawImage(buffer, 0, 0, width, height);
    ctx.globalAlpha = 1;

    // Reading-column veil
    const cx = content.x + content.w / 2;
    const cy = content.y + content.h / 2;
    const inner = Math.max(80, Math.min(content.w, content.h) * 0.25);
    const outer = Math.max(content.w, content.h) * 0.85;
    const veil = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
    veil.addColorStop(0, "rgba(5, 5, 5, 0.82)");
    veil.addColorStop(1, "rgba(5, 5, 5, 0)");
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, width, height);

    let flash = 0;
    for (const ripple of ripples) if (ripple.life > flash) flash = ripple.life;

    if (pointer.active) {
      const halo = ctx.createRadialGradient(
        pointer.x,
        pointer.y,
        0,
        pointer.x,
        pointer.y,
        220
      );
      halo.addColorStop(
        0,
        `rgba(255, 255, 255, ${((0.12 + flash * 0.2) * (dragging ? 1.4 : 1)).toFixed(3)})`
      );
      halo.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(pointer.x - 220, pointer.y - 220, 440, 440);

      const ring = 22 + Math.sin(clock * 0.002) * 3 + flash * 20;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, ring, 0, TAU);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.25 + flash * 0.35).toFixed(3)})`;
      ctx.stroke();

      for (let i = 0; i < sparks.length; i++) {
        const spark = sparks[i];
        if (spark.x < -100) {
          spark.x = pointer.x;
          spark.y = pointer.y;
        }
        const ease = 0.2 - i * 0.01;
        spark.x += (pointer.x - spark.x) * ease;
        spark.y += (pointer.y - spark.y) * ease;
        ctx.fillStyle = `rgba(255, 255, 255, ${((1 - i / sparks.length) * 0.35).toFixed(3)})`;
        ctx.fillRect(spark.x - 0.8, spark.y - 0.8, 1.6, 1.6);
      }
    }

    for (const ripple of ripples) {
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, ripple.radius, 0, TAU);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.26 * ripple.life).toFixed(3)})`;
      ctx.stroke();
    }
  }

  function frame(now) {
    raf = 0;
    if (now - lastFrame < FRAME_MS) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.min(2.5, (now - lastTime || 33.33) / 33.33);
    lastTime = now;
    lastFrame = now;
    clock = now;
    const raw = Math.min(1, (now - introStart) / 1400);
    intro = 1 - Math.pow(1 - raw, 3);
    if (boxDirty) measure();
    update(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf || !enabled) return;
    lastTime = performance.now();
    lastFrame = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    ripples.length = 0;
    pointer.active = false;
    dragging = false;
    document.body.classList.remove("field-dragging");
    ctx.clearRect(0, 0, width, height);
  }

  resize();
  start();

  window.addEventListener("pointermove", (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.active = true;
    start();
  }, { passive: true });

  document.addEventListener("pointerleave", () => { pointer.active = false; });
  window.addEventListener("blur", () => { pointer.active = false; });
  window.addEventListener("scroll", () => { boxDirty = true; }, { passive: true });
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });
})();
