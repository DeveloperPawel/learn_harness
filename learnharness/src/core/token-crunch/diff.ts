/** Token-level similarity and compact unified diffs from token-crunch. */

export const NEAR_MATCH_THRESHOLD = 0.85;
const DIFF_CONTEXT = 3;
const MAX_DP_CELLS = 500_000;

export function diffRatio(a: string, b: string): number {
	const tokA = tokenize(a);
	const tokB = tokenize(b);
	if (tokA.length === 0 && tokB.length === 0) return 1;
	const common = lcsLen(tokA, tokB);
	return (2 * common) / (tokA.length + tokB.length);
}

function tokenize(text: string): string[] {
	return text.trim() ? text.trim().split(/\s+/) : [];
}

function lcsLen(a: string[], b: string[]): number {
	if (a.length > b.length) [a, b] = [b, a];
	const m = a.length;
	let prev = new Array<number>(m + 1).fill(0);
	let curr = new Array<number>(m + 1).fill(0);
	for (const tb of b) {
		for (let i = 0; i < a.length; i++) {
			curr[i + 1] = a[i] === tb ? prev[i]! + 1 : Math.max(prev[i + 1]!, curr[i]!);
		}
		[prev, curr] = [curr, prev];
		curr.fill(0);
	}
	return prev[m]!;
}

export function unifiedDiff(oldContent: string, newContent: string): string {
	const oldLines = oldContent.split("\n");
	const newLines = newContent.split("\n");
	const ops = shortestEditScript(oldLines, newLines);
	const lines: Array<{ op: "k" | "d" | "i"; text: string }> = [];
	let oIdx = 0;
	let nIdx = 0;
	for (const op of ops) {
		if (op === "k") {
			lines.push({ op, text: oldLines[oIdx]! });
			oIdx++;
			nIdx++;
		} else if (op === "d") {
			lines.push({ op, text: oldLines[oIdx]! });
			oIdx++;
		} else {
			lines.push({ op, text: newLines[nIdx]! });
			nIdx++;
		}
	}

	const emit = new Array<boolean>(lines.length).fill(false);
	for (let i = 0; i < lines.length; i++) {
		if (lines[i]!.op === "k") continue;
		for (let j = Math.max(0, i - DIFF_CONTEXT); j <= Math.min(lines.length - 1, i + DIFF_CONTEXT); j++) {
			emit[j] = true;
		}
	}

	let out = "";
	let skipped = 0;
	for (let i = 0; i < lines.length; i++) {
		if (!emit[i]) {
			skipped++;
			continue;
		}
		if (skipped > 0) {
			out += `@@ ${skipped} lines unchanged @@\n`;
			skipped = 0;
		}
		const line = lines[i]!;
		out += `${line.op === "k" ? "  " : line.op === "d" ? "- " : "+ "}${line.text}\n`;
	}
	if (skipped > 0) out += `@@ ${skipped} lines unchanged @@\n`;
	return out;
}

function shortestEditScript(a: string[], b: string[]): Array<"k" | "d" | "i"> {
	const m = a.length;
	const n = b.length;
	if ((m + 1) * (n + 1) > MAX_DP_CELLS) return greedyEditScript(a, b);
	const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
	for (let i = 0; i <= m; i++) dp[i]![0] = i;
	for (let j = 0; j <= n; j++) dp[0]![j] = j;
	for (let i = 1; i <= m; i++) {
		for (let j = 1; j <= n; j++) {
			if (a[i - 1] === b[j - 1]) dp[i]![j] = dp[i - 1]![j - 1]!;
			else dp[i]![j] = Math.min(dp[i - 1]![j - 1]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j]! + 1);
		}
	}
	const ops: Array<"k" | "d" | "i"> = [];
	let i = m;
	let j = n;
	while (i > 0 || j > 0) {
		if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
			ops.push("k");
			i--;
			j--;
		} else if (j > 0 && (i === 0 || dp[i]![j - 1]! <= dp[i - 1]![j]!)) {
			ops.push("i");
			j--;
		} else {
			ops.push("d");
			i--;
		}
	}
	ops.reverse();
	return ops;
}

function greedyEditScript(a: string[], b: string[]): Array<"k" | "d" | "i"> {
	const indexB = indexLines(b);
	const indexA = indexLines(a);
	const ops: Array<"k" | "d" | "i"> = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			ops.push("k");
			i++;
			j++;
			continue;
		}
		const aInB = nextIndex(indexB.get(a[i]!), j, false);
		const bInA = nextIndex(indexA.get(b[j]!), i, true);
		if (aInB === -1 && bInA === -1) {
			ops.push("d", "i");
			i++;
			j++;
		} else if (bInA === -1 || (aInB !== -1 && aInB - j <= bInA - i)) {
			ops.push("i");
			j++;
		} else {
			ops.push("d");
			i++;
		}
	}
	while (i < a.length) {
		ops.push("d");
		i++;
	}
	while (j < b.length) {
		ops.push("i");
		j++;
	}
	return ops;
}

function indexLines(lines: string[]): Map<string, number[]> {
	const index = new Map<string, number[]>();
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!;
		const list = index.get(line);
		if (list) list.push(i);
		else index.set(line, [i]);
	}
	return index;
}

function nextIndex(positions: number[] | undefined, from: number, exclusive: boolean): number {
	if (!positions) return -1;
	for (const pos of positions) {
		if (exclusive ? pos > from : pos >= from) return pos;
	}
	return -1;
}
