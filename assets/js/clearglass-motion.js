/* ============================================================================
   CLEARGLASS // MOTION EXTENSION — clearglass-motion.js
   Supplemental animation layer: node network canvas, signal propagation,
   terminal typing, and adaptive telemetry indicators.
   Vanilla JS, zero dependencies. All motion respects prefers-reduced-motion.
   Pauses when the tab is hidden or canvas scrolls out of view.
   Adapts to low-performance devices.
   ========================================================================== */
(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lowPerf = (
    (navigator.hardwareConcurrency || 4) <= 2 ||
    (navigator.deviceMemory !== undefined && navigator.deviceMemory < 2)
  );

  /* ─── Node Network Canvas ─────────────────────────────────────────────── */
  // Renders a subtle network of moving nodes and connecting lines behind the
  // hero section. Communicates distributed AI/infrastructure topology.
  // Pauses on reduced-motion, hidden tab, off-screen viewport, or low-perf.
  const initNodeNetwork = () => {
    const canvas = document.getElementById("cg-node-canvas");
    if (!canvas) return;
    if (reduceMotion) { canvas.style.display = "none"; return; }

    const ctx = canvas.getContext("2d");
    if (!ctx) { canvas.style.display = "none"; return; }

    const NODE_COUNT = lowPerf ? 12 : 22;
    const MAX_DIST   = lowPerf ? 130 : 180;
    const SPEED      = 0.28;
    let W = 0, H = 0, nodes = [], running = true, rafId = null;
    let inViewport = true; // tracked by IntersectionObserver below

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const wrap = canvas.parentElement;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      W = rect.width; H = rect.height;
      canvas.width  = W * dpr;
      canvas.height = H * dpr;
      canvas.style.width  = W + "px";
      canvas.style.height = H + "px";
      ctx.scale(dpr, dpr);
    };

    const makeNode = () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * SPEED,
      vy: (Math.random() - 0.5) * SPEED,
      r: 1.6 + Math.random() * 1.4,
      pulse: Math.random() * Math.PI * 2,
    });

    const init = () => {
      resize();
      nodes = Array.from({ length: NODE_COUNT }, makeNode);
    };

    const draw = () => {
      if (!running || !inViewport) return;
      ctx.clearRect(0, 0, W, H);

      // Update positions
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        n.pulse += 0.018;
        // Soft-bounce at edges
        if (n.x < 0 || n.x > W) { n.vx *= -1; n.x = Math.max(0, Math.min(W, n.x)); }
        if (n.y < 0 || n.y > H) { n.vy *= -1; n.y = Math.max(0, Math.min(H, n.y)); }
      }

      // Draw connections
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > MAX_DIST) continue;
          const alpha = (1 - dist / MAX_DIST) * 0.14;
          ctx.beginPath();
          ctx.moveTo(nodes[i].x, nodes[i].y);
          ctx.lineTo(nodes[j].x, nodes[j].y);
          ctx.strokeStyle = `rgba(52,227,234,${alpha.toFixed(3)})`;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }

      // Draw nodes
      for (const n of nodes) {
        const glow = 0.4 + Math.sin(n.pulse) * 0.3;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(52,227,234,${(glow * 0.7).toFixed(3)})`;
        ctx.fill();
        // Soft outer ring
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 2.4, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(52,227,234,${(glow * 0.14).toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(draw);
    };

    const pause  = () => { running = false; if (rafId) { cancelAnimationFrame(rafId); rafId = null; } };
    const resume = () => { if (!running && inViewport && !document.hidden) { running = true; draw(); } };

    // Pause when tab is hidden
    document.addEventListener("visibilitychange", () => document.hidden ? pause() : resume());

    // Pause when canvas scrolls out of the viewport — saves CPU on long pages
    if ("IntersectionObserver" in window) {
      const canvasIO = new IntersectionObserver((entries) => {
        inViewport = entries[0].isIntersecting;
        if (inViewport) resume(); else pause();
      }, { threshold: 0 });
      canvasIO.observe(canvas);
    }

    // Resize: use ResizeObserver if available for better precision
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      const ro = new ResizeObserver(() => resize());
      ro.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", resize, { passive: true });
    }

    init();
    draw();
  };

  /* ─── Signal Pulse on panel left-border ──────────────────────────────── */
  // Injects a .cg-signal-bar child into each [data-signal-entry] panel.
  // Triggers a one-shot vertical sweep when the panel enters the viewport,
  // communicating "data received / verified."
  const initSignalPulse = () => {
    if (reduceMotion) return;
    const targets = document.querySelectorAll("[data-signal-entry]");
    if (!targets.length || !("IntersectionObserver" in window)) return;

    targets.forEach((el) => {
      const bar = document.createElement("div");
      bar.className = "cg-signal-bar";
      bar.setAttribute("aria-hidden", "true");
      el.appendChild(bar);
    });

    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add("cg-signal-entered");
        io.unobserve(en.target);
      });
    }, { threshold: 0.25, rootMargin: "0px 0px -6% 0px" });

    targets.forEach((el) => io.observe(el));
  };

  /* ─── Terminal Typing Effect ──────────────────────────────────────────── */
  // Elements with [data-type] get a character-by-character reveal. The
  // original text is preserved and shown instantly if JS is disabled.
  const initTyping = () => {
    if (reduceMotion) return;
    const els = document.querySelectorAll("[data-type]");
    if (!els.length || !("IntersectionObserver" in window)) return;

    const typeEl = (el) => {
      const text = el.textContent.trim();
      el.textContent = "";
      el.setAttribute("aria-label", text);
      el.setAttribute("aria-live", "off");
      el.classList.add("cg-typing");
      let i = 0;
      const delay = parseInt(el.dataset.typeDelay || "0", 10);
      const speed = parseInt(el.dataset.typeSpeed || "36", 10);
      const start = () => {
        const tick = () => {
          if (i >= text.length) {
            el.setAttribute("aria-live", "polite");
            setTimeout(() => el.classList.remove("cg-typing"), 1200);
            return;
          }
          el.textContent += text[i++];
          setTimeout(tick, speed + Math.random() * 14);
        };
        setTimeout(tick, delay);
      };
      start();
    };

    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        typeEl(en.target);
        io.unobserve(en.target);
      });
    }, { threshold: 0.9 });

    els.forEach((el) => io.observe(el));
  };

  /* ─── Telemetry Uptime Shimmer ────────────────────────────────────────── */
  // Injects a .cg-shimmer-layer child into [data-telemetry] panels.
  // Fires a periodic bright wash communicating "live data tick."
  // Only runs when the panel is in the viewport to save CPU.
  const initTelemetryShimmer = () => {
    if (reduceMotion || lowPerf) return;
    const targets = document.querySelectorAll("[data-telemetry]");
    if (!targets.length) return;

    targets.forEach((el) => {
      const layer = document.createElement("div");
      layer.className = "cg-shimmer-layer";
      layer.setAttribute("aria-hidden", "true");
      el.appendChild(layer);

      let active = true;
      let inView = false;
      let timerId = null;

      const run = () => {
        if (!active || document.hidden || !inView) return;
        layer.classList.add("is-active");
        const onEnd = () => { layer.classList.remove("is-active"); layer.removeEventListener("animationend", onEnd); };
        layer.addEventListener("animationend", onEnd, { once: true });
        timerId = setTimeout(run, 4800 + Math.random() * 3200);
      };

      const start = () => { if (!timerId) timerId = setTimeout(run, Math.random() * 3000); };
      const stop  = () => { clearTimeout(timerId); timerId = null; };

      document.addEventListener("visibilitychange", () => {
        active = !document.hidden;
        if (!document.hidden && inView) start(); else stop();
      });

      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver((entries) => {
          inView = entries[0].isIntersecting;
          if (inView && !document.hidden) start(); else stop();
        }, { threshold: 0.1 });
        io.observe(el);
      } else {
        // No IO support — run unconditionally
        inView = true;
        start();
      }
    });
  };

  /* ─── Background bloom scroll depth ─────────────────────────────────── */
  // NOTE: This is intentionally left as a no-op stub — console.js already
  // manages bloom motion via pointer parallax. Adding scroll parallax here
  // would conflict with that system. Retained for future use with CSS vars.
  const initScrollDepth = () => { /* intentionally no-op — see note above */ };

  /* ─── Boot ────────────────────────────────────────────────────────────── */
  const boot = () => {
    initNodeNetwork();
    initSignalPulse();
    initTyping();
    initTelemetryShimmer();
    initScrollDepth();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
