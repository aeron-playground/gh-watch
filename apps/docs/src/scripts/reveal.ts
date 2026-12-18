// Sections rise in when they reach the screen, numbers count up, and the lesson types itself.
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function countUp(el: HTMLElement) {
  const to = Number(el.dataset.count);
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / 1300);
    el.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString("en-US");
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// The untyped rest stays in place but invisible, so the lines never move.
function showTyped(code: HTMLElement, text: string, n: number) {
  const typed = document.createElement("span");
  const rest = document.createElement("i");
  typed.textContent = text.slice(0, n);
  rest.textContent = text.slice(n);
  code.replaceChildren(typed, rest);
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function typeLines(lines: { code: HTMLElement; text: string }[]) {
  await sleep(500);
  for (const { code, text } of lines) {
    code.classList.add("typing");
    for (let n = 1; n <= text.length; n++) {
      showTyped(code, text, n);
      await sleep(42);
    }
    code.classList.remove("typing");
    code.textContent = text;
    await sleep(350);
  }
}

if (!reduced) {
  const lines = [...document.querySelectorAll<HTMLElement>("code[data-type]")]
    .map((code) => ({ code, text: code.textContent ?? "" }));
  lines.forEach(({ code, text }) => showTyped(code, text, 0));

  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      target.classList.add("in");
      target.querySelectorAll<HTMLElement>("[data-count]").forEach(countUp);
      if (target.querySelector("code[data-type]")) void typeLines(lines);
    }
  }, { threshold: 0.2 });

  document.querySelectorAll<HTMLElement>(".reveal").forEach((el, i) => {
    el.style.setProperty("--d", (i % 3) * 90 + "ms");
    seen.observe(el);
  });
}
