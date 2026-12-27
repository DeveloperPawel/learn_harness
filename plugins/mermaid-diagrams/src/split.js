const FENCE = /```diagram[^\n]*\n([\s\S]*?)```/g;

export function splitDiagramMarkdown(text) {
  const source = String(text || "");
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(FENCE)) {
    if (match.index > last) parts.push({ type: "markdown", text: source.slice(last, match.index) });
    parts.push({ type: "diagram", text: match[1].trim() });
    last = match.index + match[0].length;
  }
  if (last < source.length) parts.push({ type: "markdown", text: source.slice(last) });
  return parts.length ? parts : [{ type: "markdown", text: source }];
}

export function hasDiagramFence(text) {
  return /```diagram\b/.test(String(text || ""));
}
