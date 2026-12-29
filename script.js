// Calls the local Python backend (/api/chat) so GEMINI_API_KEY stays safely in .env.
// Falls back to local JS logic if opened directly without server.py.
const data = [
  ["hello", "Hello! Ask me a Python question."],
  ["hi", "Hello! Ask me a Python question."],
  ["variable", "A variable stores a value. Example: x = 10"],
  ["function", "A function is reusable code. Example: def show(): print('Hi')"],
  ["loop", "A loop repeats code. Example: for i in range(5): print(i)"],
  ["list", "A list stores many values. Example: a = [1, 2, 3]"],
  ["read file", "Use: print(open('data.txt').read())"],
  ["reverse string", "Use: text[::-1]"],
  ["nameerror", "NameError: you used a name before creating it."],
  ["syntaxerror", "SyntaxError: check for a missing colon, bracket or quote."],
  ["thanks", "You're welcome!"],
];
const stopWords = ["a","an","the","is","are","i","to","do","what","how","me"];

const tokenize = t => t.toLowerCase().replaceAll(" error", "error").match(/[a-z]+/g) || [];
const clean = t => new Set(tokenize(t).filter(w => !stopWords.includes(w)).map(w => w.replace(/s+$/, "")));

const $ = id => document.getElementById(id);
const log = $("log"), input = $("input");
const form = $("form"), sendBtn = form.querySelector(".send-btn"), sendLabel = sendBtn.querySelector("span");
const mascot = $("mascot"), glassChat = $("glass-chat");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let history = [];
let busy = false;

/* ---------------- Interactive snowfall canvas ---------------- */
const snowController = (() => {
  const canvas = $("snow");
  const ctx = canvas.getContext("2d");
  if (!ctx || prefersReducedMotion) return { burst() {} };

  let width = 0, height = 0, dpr = 1;
  let flakes = [];
  let puffs = [];
  let rafId = 0;
  let lastTime = performance.now();

  const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };

  function makeFlake(randomY = true) {
    const depth = Math.random(); // 0 = distant tiny, 1 = close soft bokeh
    const radius = 1.0 + depth * 3.4;
    return {
      x: Math.random() * (width || window.innerWidth),
      y: randomY ? Math.random() * (height || window.innerHeight) : -12 - Math.random() * 40,
      r: radius,
      vy: 18 + depth * 46,
      vx: 0,
      baseDrift: (Math.random() - 0.5) * 14,
      swayAmp: 8 + depth * 22,
      swaySpeed: 0.4 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.28 + depth * 0.58,
      depth,
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = Math.max(55, Math.min(115, Math.round((width * height) / 11000)));
    while (flakes.length < targetCount) flakes.push(makeFlake(true));
    if (flakes.length > targetCount) flakes.length = targetCount;
  }

  function burst(x, y, count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 42 + Math.random() * 115;
      puffs.push({
        x,
        y,
        r: 1.5 + Math.random() * 2.8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 25,
        life: 0.8 + Math.random() * 0.8,
        age: 0,
        alpha: 0.85,
      });
    }
    if (puffs.length > 140) puffs.splice(0, puffs.length - 140);
  }

  window.addEventListener("pointermove", e => {
    if (pointer.active) {
      pointer.vx = Math.max(-28, Math.min(28, e.clientX - pointer.x));
      pointer.vy = Math.max(-28, Math.min(28, e.clientY - pointer.y));
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  }, { passive: true });

  window.addEventListener("pointerleave", () => {
    pointer.active = false;
    pointer.vx = 0;
    pointer.vy = 0;
  }, { passive: true });

  window.addEventListener("pointerdown", e => {
    if (!e.target.closest("input, button, a, .dropdown")) {
      burst(e.clientX, e.clientY, 16);
    }
  }, { passive: true });

  function step(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const t = now * 0.001;

    ctx.clearRect(0, 0, width, height);

    // Decay pointer velocity so gusts glide out smoothly
    pointer.vx *= 0.88;
    pointer.vy *= 0.88;

    const interactRadius = 115;
    const interactSq = interactRadius * interactRadius;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];

      if (pointer.active) {
        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < interactSq && distSq > 1) {
          const dist = Math.sqrt(distSq);
          const force = (1 - dist / interactRadius) * (0.65 + f.depth * 0.8);
          // Soft radial push + directional cursor breeze
          f.vx += ((dx / dist) * 145 + pointer.vx * 11) * force * dt;
          f.y += ((dy / dist) * 75 + pointer.vy * 6) * force * dt;
        }
      }

      const sway = Math.sin(t * f.swaySpeed + f.phase) * f.swayAmp;
      f.vx *= 0.94;
      f.x += (f.baseDrift + sway * 0.45 + f.vx) * dt;
      f.y += f.vy * dt;

      if (f.y > height + 14) {
        flakes[i] = makeFlake(false);
        continue;
      }
      if (f.x > width + 18) f.x = -14;
      else if (f.x < -18) f.x = width + 14;

      // Soft airy radial glow for each snowflake
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 2.1);
      g.addColorStop(0, `rgba(255,255,255,${f.alpha})`);
      g.addColorStop(0.55, `rgba(235,246,255,${f.alpha * 0.65})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw interactive tap/click snow puffs
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        puffs.splice(i, 1);
        continue;
      }
      p.vy += 95 * dt; // soft gravity
      p.vx *= 0.96;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = (1 - p.age / p.life) * p.alpha;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    rafId = requestAnimationFrame(step);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
    } else {
      lastTime = performance.now();
      rafId = requestAnimationFrame(step);
    }
  });

  window.addEventListener("resize", resize);
  resize();
  rafId = requestAnimationFrame(step);

  return { burst };
})();

/* ---------------- Penguin slide-in intro animation ---------------- */
function runIntroAnimation() {
  if (prefersReducedMotion || !mascot.animate) {
    mascot.classList.add("landed");
    return;
  }

  glassChat.classList.add("intro-hidden");

  // Wait one layout frame so resting top-left corner rect is exact
  requestAnimationFrame(() => {
    const rest = mascot.getBoundingClientRect();
    const restCx = rest.left + rest.width / 2;
    const restCy = rest.top + rest.height / 2;

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Off-screen top-left start position -> center hero -> rest on top-left corner of glass card
    const startDx = -restCx - rest.width * 1.1;
    const startDy = Math.max(-restCy - rest.height * 0.4, vh * 0.08 - restCy);

    const centerDx = vw / 2 - restCx;
    const centerDy = vh / 2 - restCy - 18;

    const revealTimer = setTimeout(() => {
      glassChat.classList.remove("intro-hidden");
    }, 1050);

    const anim = mascot.animate(
      [
        {
          offset: 0,
          opacity: 0.9,
          transform: `translate3d(${startDx}px, ${startDy}px, 0) scale(1.38) rotate(-14deg)`,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
        {
          offset: 0.42,
          opacity: 1,
          transform: `translate3d(${centerDx}px, ${centerDy}px, 0) scale(1.52) rotate(5deg)`,
          easing: "cubic-bezier(0.34, 1.45, 0.64, 1)",
        },
        {
          offset: 0.56,
          opacity: 1,
          transform: `translate3d(${centerDx}px, ${centerDy - 12}px, 0) scale(1.48) rotate(-2deg)`,
          easing: "cubic-bezier(0.45, 0, 0.2, 1)",
        },
        {
          offset: 0.90,
          opacity: 1,
          transform: "translate3d(0px, -14px, 0) scale(1.06) rotate(-5deg)",
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
        {
          offset: 0.96,
          opacity: 1,
          transform: "translate3d(0px, 3px, 0) scale(0.98, 1.02) rotate(1.5deg)",
          easing: "ease-out",
        },
        {
          offset: 1,
          opacity: 1,
          transform: "translate3d(0px, 0px, 0) scale(1) rotate(0deg)",
        },
      ],
      {
        duration: 2150,
        fill: "forwards",
      }
    );

    anim.onfinish = () => {
      clearTimeout(revealTimer);
      glassChat.classList.remove("intro-hidden");
      anim.cancel();
      mascot.classList.add("landed");
      // Tiny celebratory snow puff right under the sled on landing!
      const landed = mascot.getBoundingClientRect();
      snowController.burst(landed.left + landed.width * 0.5, landed.bottom - 14, 18);
    };
  });
}

// Clicking the penguin after landing gives a playful hop + snow puff
mascot.addEventListener("click", () => {
  if (!mascot.classList.contains("landed")) return;
  const r = mascot.getBoundingClientRect();
  snowController.burst(r.left + r.width * 0.5, r.bottom - 12, 14);
  mascot.classList.remove("hop");
  void mascot.offsetWidth;
  mascot.classList.add("hop");
  mascot.addEventListener("animationend", () => mascot.classList.remove("hop"), { once: true });
});

/* ---------------- Chat helpers ---------------- */
function localFallback(question) {
  const words = clean(question);
  let score = 0, answer = "Sorry, I can only help with Python programming questions and documenting Python functions.";
  for (const [keywords, reply] of data) {
    const keys = [...clean(keywords)];
    const s = keys.filter(k => words.has(k)).length / keys.length;
    if (s > 0.5 && s > score) [score, answer] = [s, reply];
  }
  return answer;
}

function add(text, who) {
  const p = document.createElement("p");
  p.className = "msg " + who;
  p.textContent = text;
  log.append(p);
  log.scrollTop = log.scrollHeight;
  return p;
}

function setBusy(state) {
  busy = state;
  sendBtn.disabled = state;
  input.disabled = state;
  if (sendLabel) sendLabel.textContent = state ? "..." : "Send";
}

async function send(text) {
  const trimmed = text.trim();
  if (!trimmed || busy) return;
  add(trimmed, "user");
  setBusy(true);
  const pending = add("Thinking...", "bot");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: trimmed, history }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    pending.textContent = payload.reply || "Sorry, I couldn't generate a reply.";
    if (payload.on_topic !== false && trimmed.toLowerCase() !== "bye") {
      history.push({ role: "user", text: trimmed }, { role: "model", text: pending.textContent });
      history = history.slice(-6);
    }
  } catch {
    if (trimmed.toLowerCase() === "bye") {
      pending.textContent = "Goodbye!";
    } else if (trimmed.startsWith("def ")) {
      const m = trimmed.match(/def\s+(\w+)\((.*)\)/);
      pending.textContent = m ? `Function name: ${m[1]}\nInputs: ${m[2] || "none"}\nPurpose: ${m[1].replaceAll("_", " ")}` : "Type like this: def add(a, b):";
    } else {
      pending.textContent = localFallback(trimmed);
    }
  } finally {
    log.scrollTop = log.scrollHeight;
    setBusy(false);
    input.focus();
  }
}

function reset() {
  log.textContent = "";
  history = [];
  add("Hello! Ask me a Python question.", "bot");
}

for (const q of ["What is a variable?", "How to reverse a string?", "Read a file", "Syntax error", "def add_numbers(a, b):"]) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = q;
  b.onclick = () => send(q);
  $("chips").append(b);
}
form.onsubmit = e => { e.preventDefault(); const val = input.value; input.value = ""; send(val); };
$("clear").onclick = reset;
reset();
runIntroAnimation();
