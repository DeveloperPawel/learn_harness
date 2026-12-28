import { estimateTokens } from "./tokens.ts";

export const DEFAULT_TOKEN_BUDGET = 2000;
export const DEFAULT_MIN_RELEVANCE_LINES = 10;

export function extractQueryTerms(toolInput: Record<string, unknown>): string[] {
	const terms: string[] = [];
	for (const value of Object.values(toolInput)) {
		terms.push(...String(value).split(/\s+/).filter(Boolean));
	}
	return terms;
}

export function trimByRelevance(
	content: string,
	queryTerms: string[],
	tokenBudget = DEFAULT_TOKEN_BUDGET,
	minLines = DEFAULT_MIN_RELEVANCE_LINES,
): { output: string; applied: boolean } {
	const budgetLimit = tokenBudget > 0 ? tokenBudget : DEFAULT_TOKEN_BUDGET;
	const lines = content.split("\n");
	const nonEmpty = lines.filter((line) => line !== "").length;
	const min = minLines > 0 ? minLines : DEFAULT_MIN_RELEVANCE_LINES;
	if (estimateTokens(content) <= budgetLimit || nonEmpty < min) return { output: content, applied: false };

	const idf = computeIDF(lines);
	const querySet = new Set(queryTerms.map((term) => term.toLowerCase()));
	const scored = lines.map((line, idx) => ({
		idx,
		line,
		score: tfIDF(line, querySet, idf),
		keep: idx === 0 || idx === lines.length - 1 || containsAny(line, querySet),
	}));

	const byScore = [...scored].sort((a, b) => b.score - a.score);
	let budget = budgetLimit;
	for (const item of byScore) {
		if (item.keep) {
			budget -= estimateTokens(item.line);
			continue;
		}
		if (budget > 0) {
			item.keep = true;
			budget -= estimateTokens(item.line);
		}
	}

	const out: string[] = [];
	let dropped = 0;
	for (let i = 0; i < scored.length; i++) {
		const item = scored[i]!;
		if (item.keep) {
			if (dropped > 0) {
				out.push(`${" ".repeat(indent(lines[i]!))}[… ${dropped} lines omitted …]`);
				dropped = 0;
			}
			out.push(item.line);
		} else dropped++;
	}
	if (dropped > 0) out.push(`[… ${dropped} lines omitted …]`);
	return { output: out.join("\n"), applied: true };
}

function computeIDF(lines: string[]): Map<string, number> {
	const df = new Map<string, number>();
	for (const line of lines) {
		const seen = new Set<string>();
		for (const tok of tokenizeWords(line)) {
			if (seen.has(tok)) continue;
			df.set(tok, (df.get(tok) ?? 0) + 1);
			seen.add(tok);
		}
	}
	const idf = new Map<string, number>();
	const n = lines.length;
	for (const [term, freq] of df) idf.set(term, Math.log((n + 1) / (freq + 1)));
	return idf;
}

function tfIDF(line: string, querySet: Set<string>, idf: Map<string, number>): number {
	const tokens = tokenizeWords(line);
	if (tokens.length === 0) return 0;
	const freq = new Map<string, number>();
	for (const tok of tokens) freq.set(tok, (freq.get(tok) ?? 0) + 1);
	let score = 0;
	for (const term of querySet) {
		const count = freq.get(term);
		if (!count) continue;
		score += (count / tokens.length) * (idf.get(term) ?? 0);
	}
	return score;
}

function containsAny(line: string, terms: Set<string>): boolean {
	const lower = line.toLowerCase();
	for (const term of terms) {
		if (term && lower.includes(term)) return true;
	}
	return false;
}

function tokenizeWords(text: string): string[] {
	return text.toLowerCase().split(/[^a-z0-9_]+/).filter(Boolean);
}

function indent(line: string): number {
	let n = 0;
	for (const char of line) {
		if (char === " ") n++;
		else if (char === "\t") n += 2;
		else break;
	}
	return n;
}
