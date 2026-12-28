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

function cssEscape(value) {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return String(value).replace(/"/g, '\\"');
}

function relatedMarks(edge) {
  const id = edge.getAttribute?.("data-id");
  const svg = edge.ownerSVGElement;
  if (!id || !svg) return [];
  return [...svg.querySelectorAll(`[data-id="${cssEscape(id)}"]`)].filter(el => el !== edge && !edge.contains(el) && !el.contains(edge));
}

function setEdgeHidden(edge, hidden) {
  setHidden(edge, hidden);
  for (const mark of relatedMarks(edge)) setHidden(mark, hidden);
}

function edgePath(edge) {
  if (edge.tagName && edge.tagName.toLowerCase() === "path") return edge;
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
  setEdgeHidden(edge, false);
}

async function drawEdge(edge, duration, signal) {
  setEdgeHidden(edge, false);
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
  const match = /^e:([^>]+)>(.+?)(?:#\d+)?$/.exec(ast || "");
  return match ? { from: match[1], to: match[2] } : null;
}

function nodeKeys(node) {
  const keys = [];
  for (const value of [node.getAttribute("data-id"), node.getAttribute("data-ast")]) {
    if (!value) continue;
    keys.push(value);
    const bare = value.replace(/^[nes]:/, "");
    if (bare !== value) keys.push(bare);
  }
  return keys;
}

function indexNodes(nodes) {
  const byKey = new Map();
  for (const node of nodes) {
    for (const key of nodeKeys(node)) {
      if (!byKey.has(key)) byKey.set(key, node);
    }
  }
  return byKey;
}

function findNode(byKey, id) {
  if (!id) return null;
  return byKey.get(id) || byKey.get(`n:${id}`) || byKey.get(id.replace(/^[nes]:/, "")) || null;
}

function flowEdges(svg) {
  const edges = [...svg.querySelectorAll("g.edge, path.flowchart-link")].filter(el => el.tagName.toLowerCase() !== "path" || el.classList.contains("flowchart-link"));
  const edgeGroups = edges.filter(el => el.tagName.toLowerCase() !== "path");
  return edgeGroups.length ? edgeGroups : edges;
}

function collectLinearFlowSteps(nodes, edges, byKey) {
  const shown = new Set();
  const steps = [];
  const first = nodes[0];
  steps.push({ kind: "node", el: first });
  shown.add(first);
  for (const edge of edges) {
    steps.push({ kind: "edge", el: edge });
    const ends = nodeIdFromAst(edge.getAttribute("data-ast"));
    const target = ends ? findNode(byKey, ends.to) : null;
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

function isLinearFlow(nodes, links) {
  if (!nodes.length) return false;
  const outgoing = new Map(nodes.map(node => [node, 0]));
  const incoming = new Map(nodes.map(node => [node, 0]));
  for (const link of links) {
    if (!link.from || !link.to) return false;
    outgoing.set(link.from, (outgoing.get(link.from) || 0) + 1);
    incoming.set(link.to, (incoming.get(link.to) || 0) + 1);
  }
  const starts = nodes.filter(node => (incoming.get(node) || 0) === 0);
  if (starts.length !== 1) return false;
  return nodes.every(node => (outgoing.get(node) || 0) <= 1 && (incoming.get(node) || 0) <= 1);
}

function collectBranchFlowSteps(nodes, links) {
  const incoming = new Map(nodes.map(node => [node, 0]));
  const outgoing = new Map(nodes.map(node => [node, []]));
  for (const link of links) {
    if (!link.from || !link.to) continue;
    incoming.set(link.to, (incoming.get(link.to) || 0) + 1);
    outgoing.get(link.from).push(link);
  }
  const roots = nodes.filter(node => (incoming.get(node) || 0) === 0);
  const starts = roots.length ? roots : [nodes[0]];
  const shown = new Set();
  const used = new Set();
  const steps = [];
  let layer = [];
  for (const node of starts) {
    steps.push({ kind: "node", el: node });
    shown.add(node);
    layer.push(node);
  }
  while (layer.length) {
    const next = [];
    const layerEdges = [];
    for (const node of layer) {
      for (const link of outgoing.get(node) || []) {
        if (used.has(link.el)) continue;
        used.add(link.el);
        layerEdges.push(link);
        if (!shown.has(link.to)) next.push(link.to);
      }
    }
    for (const link of layerEdges) steps.push({ kind: "edge", el: link.el });
    const unique = [];
    for (const node of next) {
      if (shown.has(node)) continue;
      shown.add(node);
      unique.push(node);
      steps.push({ kind: "node", el: node });
    }
    layer = unique;
  }
  for (const link of links) {
    if (!used.has(link.el)) steps.push({ kind: "edge", el: link.el });
  }
  for (const node of nodes) {
    if (!shown.has(node)) steps.push({ kind: "node", el: node });
  }
  return steps;
}

function diagramKind(svg) {
  return String(svg.getAttribute("aria-roledescription") || svg.getAttribute("class") || "").toLowerCase();
}

function isFlowchartSvg(svg) {
  const kind = diagramKind(svg);
  if (kind.includes("flowchart") || kind.includes("graph")) return true;
  if (kind.includes("class") || kind.includes("state") || kind.includes("usecase") || kind.includes("event")) return false;
  if (svg.querySelector("g.statediagram-state, g.transition, g.usecase-actor, g.usecase-element, g.edge.relation, g.em-box, g.mindmap-node")) return false;
  return !!svg.querySelector("g.node");
}

function collectClassSteps(svg) {
  const kind = diagramKind(svg);
  const relations = [...svg.querySelectorAll("g.edge.relation")];
  const nodes = [...svg.querySelectorAll("g.node")];
  if (!kind.includes("class") && !relations.length) return null;
  if (!nodes.length && !relations.length) return null;
  return [
    ...nodes.map(el => ({ kind: "node", el })),
    ...relations.map(el => ({ kind: "edge", el })),
  ];
}

function collectStateSteps(svg) {
  const kind = diagramKind(svg);
  const transitions = [...svg.querySelectorAll("g.transition")].filter(el => !el.classList.contains("note-edge"));
  const states = [...svg.querySelectorAll("g.node")].filter(node => node.classList.contains("statediagram-state") || (node.classList.contains("default") && !node.classList.contains("statediagram-note")));
  const clusters = [...svg.querySelectorAll("g.statediagram-cluster")];
  if (!kind.includes("state") && !transitions.length && !svg.querySelector("g.statediagram-state")) return null;
  if (!states.length && !transitions.length) return null;
  const nodes = [...clusters, ...states];
  const byKey = indexNodes(states);
  const links = transitions.map(edge => {
    const ends = nodeIdFromAst(edge.getAttribute("data-ast"));
    return {
      el: edge,
      from: ends ? findNode(byKey, ends.from) || findNode(byKey, `${ends.from}start`) || findNode(byKey, `[*]${ends.from}`) : null,
      to: ends ? findNode(byKey, ends.to) || findNode(byKey, `${ends.to}end`) || findNode(byKey, `[*]${ends.to}`) : null,
    };
  });
  const steps = clusters.map(el => ({ kind: "node", el }));
  const start = states.find(node => /\[\*\]start/.test(node.getAttribute("data-ast") || "") || /start/i.test(node.getAttribute("data-id") || "")) || null;
  const walkNodes = start ? [start, ...states.filter(node => node !== start)] : states;
  const walk = collectBranchFlowSteps(walkNodes, links);
  return [...steps, ...walk];
}

function collectUsecaseSteps(svg) {
  const kind = diagramKind(svg);
  const actors = [...svg.querySelectorAll("g.usecase-actor")];
  const cases = [...svg.querySelectorAll("g.usecase-element")];
  const notes = [...svg.querySelectorAll("g.usecase-note, g.usecase-json-table")];
  const boundaries = [...svg.querySelectorAll("g.usecase-system-boundary")];
  const relations = [...svg.querySelectorAll("g.relationship")].filter(el => !el.classList.contains("relationship-note"));
  if (!kind.includes("usecase") && !actors.length && !cases.length) return null;
  if (!actors.length && !cases.length && !relations.length) return null;
  return [
    ...boundaries.map(el => ({ kind: "node", el })),
    ...actors.map(el => ({ kind: "node", el })),
    ...cases.map(el => ({ kind: "node", el })),
    ...notes.map(el => ({ kind: "node", el })),
    ...relations.map(el => ({ kind: "edge", el })),
  ];
}

function eventBoxCenter(box) {
  const rect = box.querySelector("rect");
  if (!rect) return null;
  return {
    x: Number(rect.getAttribute("x") || 0) + Number(rect.getAttribute("width") || 0) / 2,
    y: Number(rect.getAttribute("y") || 0) + Number(rect.getAttribute("height") || 0) / 2,
  };
}

function eventRelationTarget(relation, boxes) {
  const id = String(relation.getAttribute("data-id") || "");
  const inferred = /^relation:(.+)->(.+?)(?:@\d+)?$/.exec(id);
  if (inferred) {
    const target = boxes.find(box => {
      const keys = nodeKeys(box);
      return keys.includes(inferred[2]) || keys.some(key => key.endsWith(inferred[2]));
    });
    if (target) return target;
  }
  if (typeof relation.getTotalLength !== "function") return null;
  const end = relation.getPointAtLength(relation.getTotalLength());
  let best = null;
  let bestDist = Infinity;
  for (const box of boxes) {
    const center = eventBoxCenter(box);
    if (!center) continue;
    const dist = (center.x - end.x) ** 2 + (center.y - end.y) ** 2;
    if (dist < bestDist) {
      best = box;
      bestDist = dist;
    }
  }
  return best;
}

function collectEventSteps(svg) {
  const kind = diagramKind(svg);
  const lanes = [...svg.querySelectorAll("g.em-swimlane")];
  const boxes = [...svg.querySelectorAll("g.em-box")];
  const relations = [...svg.querySelectorAll("path.em-relation")];
  if (!kind.includes("event") && !boxes.length) return null;
  if (!boxes.length) return null;
  const incoming = new Map(boxes.map(box => [box, []]));
  const unmatched = [];
  for (const relation of relations) {
    const target = eventRelationTarget(relation, boxes);
    if (target) incoming.get(target).push(relation);
    else unmatched.push(relation);
  }
  const steps = lanes.map(el => ({ kind: "node", el }));
  for (const box of boxes) {
    for (const relation of incoming.get(box) || []) steps.push({ kind: "edge", el: relation });
    steps.push({ kind: "node", el: box });
  }
  for (const relation of unmatched) steps.push({ kind: "edge", el: relation });
  return steps;
}

function collectFlowSteps(svg) {
  if (!isFlowchartSvg(svg)) return null;
  const nodes = [...svg.querySelectorAll("g.node")];
  if (!nodes.length) return null;
  const edges = flowEdges(svg);
  const byKey = indexNodes(nodes);
  const links = edges.map(edge => {
    const ends = nodeIdFromAst(edge.getAttribute("data-ast"));
    return {
      el: edge,
      from: ends ? findNode(byKey, ends.from) : null,
      to: ends ? findNode(byKey, ends.to) : null,
    };
  });
  if (isLinearFlow(nodes, links)) return collectLinearFlowSteps(nodes, edges, byKey);
  return collectBranchFlowSteps(nodes, links);
}

function collectMindmapSteps(svg) {
  const nodes = [...svg.querySelectorAll("g.mindmap-node")];
  if (!nodes.length) return null;
  const edges = [...svg.querySelectorAll("path.edge, g.edge")];
  const byId = indexNodes(nodes);
  const root = nodes.find(node => node.classList.contains("section-root")) || nodes[0];
  const steps = [{ kind: "node", el: root }];
  const shown = new Set([root]);
  const depths = [...new Set(edges.map(edge => {
    const match = /(?:^|\s)edge-depth-(\d+)(?:\s|$)/.exec(edge.getAttribute("class") || "");
    return match ? Number(match[1]) : 1;
  }))].sort((a, b) => a - b);
  for (const depth of depths) {
    const layer = edges.filter(edge => {
      const match = /(?:^|\s)edge-depth-(\d+)(?:\s|$)/.exec(edge.getAttribute("class") || "");
      return (match ? Number(match[1]) : 1) === depth;
    });
    for (const edge of layer) {
      steps.push({ kind: "edge", el: edge });
      const childId = String(edge.getAttribute("data-id") || "").replace(/^edge:/, "");
      const child = findNode(byId, childId);
      if (child && !shown.has(child)) {
        steps.push({ kind: "node", el: child });
        shown.add(child);
      }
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
  return collectMindmapSteps(svg)
    || collectClassSteps(svg)
    || collectStateSteps(svg)
    || collectUsecaseSteps(svg)
    || collectEventSteps(svg)
    || collectFlowSteps(svg)
    || collectSequenceSteps(svg)
    || [{ kind: "all", el: svg }];
}

function hideSteps(steps) {
  for (const step of steps) {
    if (step.kind === "all") {
      step.el.style.opacity = "0";
      continue;
    }
    if (step.kind === "edge") {
      setEdgeHidden(step.el, true);
      prepareEdge(step.el);
    } else {
      setHidden(step.el, true);
    }
  }
}

function showAll(steps) {
  for (const step of steps) {
    if (step.kind === "all") {
      step.el.style.opacity = "1";
      continue;
    }
    if (step.kind === "edge") finishEdge(step.el);
    else setHidden(step.el, false);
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
