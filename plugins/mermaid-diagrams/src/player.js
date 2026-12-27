import mermaid from "mermaid";
import { splitDiagramMarkdown } from "./split.js";

let renderCount = 0;
let initialized = false;

function ensureMermaid() {
  if (initialized) return;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "stricter",
    theme: "neutral",
    flowchart: { htmlLabels: false, useMaxWidth: true },
  });
  initialized = true;
}

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason || new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
}

function setHidden(el, hidden) {
  el.style.opacity = hidden ? "0" : "1";
  el.style.visibility = hidden ? "hidden" : "visible";
}

function edgePath(edge) {
  return [...edge.querySelectorAll("path")].find(path => !path.classList.contains("marker")) || edge.querySelector("path, line, polyline");
}

function prepareEdge(edge) {
  const path = edgePath(edge);
  if (!path || typeof path.getTotalLength !== "function") return;
  const length = path.getTotalLength();
  path.dataset.diagramLength = String(length);
  path.style.strokeDasharray = String(length);
  path.style.strokeDashoffset = String(length);
  for (const marker of edge.querySelectorAll(".marker, .arrowhead")) setHidden(marker, true);
}

function finishEdge(edge) {
  const path = edgePath(edge);
  if (path) {
    path.style.strokeDasharray = "";
    path.style.strokeDashoffset = "";
  }
  for (const marker of edge.querySelectorAll(".marker, .arrowhead")) setHidden(marker, false);
  setHidden(edge, false);
}

async function drawEdge(edge, duration, signal) {
  setHidden(edge, false);
  const path = edgePath(edge);
  if (!path || prefersReducedMotion() || duration <= 0) {
    finishEdge(edge);
    return;
  }
  const length = Number(path.dataset.diagramLength || path.getTotalLength?.() || 0);
  if (!length) {
    finishEdge(edge);
    return;
  }
  path.style.transition = `stroke-dashoffset ${duration}ms linear`;
  path.style.strokeDashoffset = "0";
  await wait(duration, signal);
  finishEdge(edge);
}

function nodeIdFromAst(ast) {
  const match = /^e:([^>]+)>(.+)$/.exec(ast || "");
  return match ? { from: match[1], to: match[2] } : null;
}

function collectFlowSteps(svg) {
  const nodes = [...svg.querySelectorAll("g.node")];
  const edges = [...svg.querySelectorAll("g.edge, path.flowchart-link")].filter(el => el.tagName.toLowerCase() !== "path" || el.classList.contains("flowchart-link"));
  const edgeGroups = edges.filter(el => el.tagName.toLowerCase() !== "path");
  if (!nodes.length) return null;
  const byId = new Map(nodes.map(node => [node.getAttribute("data-id"), node]));
  const shown = new Set();
  const steps = [];
  const first = nodes[0];
  steps.push({ kind: "node", el: first });
  shown.add(first);
  for (const edge of edgeGroups.length ? edgeGroups : edges) {
    steps.push({ kind: "edge", el: edge });
    const ends = nodeIdFromAst(edge.getAttribute("data-ast"));
    const target = ends ? byId.get(ends.to) : null;
    if (target && !shown.has(target)) {
      steps.push({ kind: "node", el: target });
      shown.add(target);
    }
  }
  for (const node of nodes) {
    if (!shown.has(node)) steps.push({ kind: "node", el: node });
  }
  return steps;
}

function collectSequenceSteps(svg) {
  const participants = [...svg.querySelectorAll("g.participant")];
  const messages = [...svg.querySelectorAll("g.message")];
  if (!participants.length && !messages.length) return null;
  return [
    ...participants.map(el => ({ kind: "node", el })),
    ...messages.map(el => ({ kind: "edge", el })),
  ];
}

function collectSteps(svg) {
  return collectFlowSteps(svg) || collectSequenceSteps(svg) || [{ kind: "all", el: svg }];
}

function hideSteps(steps) {
  for (const step of steps) {
    if (step.kind === "all") {
      step.el.style.opacity = "0";
      continue;
    }
    setHidden(step.el, true);
    if (step.kind === "edge") prepareEdge(step.el);
  }
}

function showAll(steps) {
  for (const step of steps) {
    if (step.kind === "all") {
      step.el.style.opacity = "1";
      continue;
    }
    setHidden(step.el, false);
    if (step.kind === "edge") finishEdge(step.el);
  }
}

export async function renderDiagramSvg(source) {
  ensureMermaid();
  const id = `lh-diagram-${++renderCount}`;
  const { svg } = await mermaid.render(id, String(source || "").trim());
  return svg;
}

export function mountDiagramPlayer(container, options = {}) {
  const source = String(options.source || "").trim();
  const signal = options.signal;
  const autoplay = options.autoplay !== false;
  const root = document.createElement("figure");
  root.className = "lh-diagram";
  root.tabIndex = 0;
  const status = document.createElement("p");
  status.className = "lh-diagram-status";
  const stage = document.createElement("div");
  stage.className = "lh-diagram-stage";
  const controls = document.createElement("div");
  controls.className = "lh-diagram-controls";
  const play = document.createElement("button");
  play.type = "button";
  play.textContent = "Play";
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next";
  const replay = document.createElement("button");
  replay.type = "button";
  replay.textContent = "Replay";
  controls.append(play, next, replay);
  root.append(status, stage, controls);
  container.append(root);

  let steps = [];
  let index = 0;
  let playing = false;
  let disposed = false;
  const local = new AbortController();
  const onAbort = () => local.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  const setStatus = (text) => {
    status.textContent = text;
  };

  async function applyStep(step, animate) {
    if (step.kind === "all") {
      step.el.style.transition = prefersReducedMotion() || !animate ? "" : "opacity 280ms ease";
      step.el.style.opacity = "1";
      if (animate && !prefersReducedMotion()) await wait(280, local.signal);
      return;
    }
    if (step.kind === "edge") {
      await drawEdge(step.el, animate && !prefersReducedMotion() ? 420 : 0, local.signal);
      return;
    }
    setHidden(step.el, false);
    if (animate && !prefersReducedMotion()) {
      step.el.style.transition = "opacity 220ms ease";
      await wait(220, local.signal);
    }
  }

  async function goTo(target, animate) {
    const clamped = Math.max(0, Math.min(steps.length, target));
    if (clamped < index) {
      hideSteps(steps);
      index = 0;
    }
    while (index < clamped) {
      await applyStep(steps[index], animate);
      index += 1;
    }
    play.textContent = playing ? "Pause" : "Play";
    next.disabled = index >= steps.length;
    setStatus(index >= steps.length ? "Diagram complete" : `Step ${index} of ${steps.length}`);
  }

  async function playThrough() {
    if (playing) {
      playing = false;
      play.textContent = "Play";
      return;
    }
    playing = true;
    play.textContent = "Pause";
    try {
      while (playing && index < steps.length && !disposed) {
        await goTo(index + 1, true);
        if (index < steps.length) await wait(280, local.signal);
      }
    } catch (err) {
      if (err?.name !== "AbortError") setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      playing = false;
      play.textContent = "Play";
    }
  }

  play.addEventListener("click", () => { playThrough(); }, { signal: local.signal });
  next.addEventListener("click", () => { playing = false; goTo(index + 1, true).catch(() => {}); }, { signal: local.signal });
  replay.addEventListener("click", () => {
    playing = false;
    hideSteps(steps);
    index = 0;
    playThrough();
  }, { signal: local.signal });
  root.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "ArrowRight") {
      event.preventDefault();
      playing = false;
      goTo(index + 1, true).catch(() => {});
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      playing = false;
      goTo(Math.max(0, index - 1), false).catch(() => {});
    }
  }, { signal: local.signal });

  const ready = (async () => {
    if (options.incomplete) {
      setStatus("Drawing diagram…");
      controls.hidden = true;
      return;
    }
    try {
      const svg = await renderDiagramSvg(source);
      if (disposed || local.signal.aborted) return;
      stage.innerHTML = svg;
      const chart = stage.querySelector("svg");
      if (!chart) throw new Error("Mermaid did not return a diagram.");
      chart.removeAttribute("height");
      chart.style.maxWidth = "100%";
      chart.style.height = "auto";
      steps = collectSteps(chart);
      hideSteps(steps);
      controls.hidden = false;
      setStatus(`Step 0 of ${steps.length}`);
      if (autoplay) await playThrough();
      else await goTo(1, true);
    } catch (err) {
      if (disposed || local.signal.aborted || err?.name === "AbortError") return;
      controls.hidden = true;
      stage.replaceChildren();
      const fallback = document.createElement("pre");
      fallback.className = "lh-diagram-error";
      fallback.textContent = source || (err instanceof Error ? err.message : String(err));
      stage.append(fallback);
      setStatus(err instanceof Error ? err.message : "The diagram could not be drawn.");
    }
  })();

  return {
    ready,
    dispose() {
      disposed = true;
      local.abort();
      signal?.removeEventListener("abort", onAbort);
      root.remove();
    },
  };
}

export function mountMarkdownWithDiagrams(container, text, ctx, signal) {
  const cleanups = [];
  const parts = splitDiagramMarkdown(text);
  for (const part of parts) {
    if (part.type === "diagram") {
      const host = document.createElement("div");
      container.append(host);
      const player = mountDiagramPlayer(host, { source: part.text, signal, autoplay: true });
      cleanups.push(() => player.dispose());
      continue;
    }
    if (!part.text.trim()) continue;
    const host = document.createElement("div");
    container.append(host);
    if (ctx?.ui?.mountMarkdown) {
      const widget = ctx.ui.mountMarkdown(host, { text: part.text }, { signal });
      cleanups.push(() => widget.dispose());
    } else {
      host.textContent = part.text;
    }
  }
  return () => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    container.replaceChildren();
  };
}
