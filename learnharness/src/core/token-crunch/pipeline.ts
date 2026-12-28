import { dedup } from "./dedup.ts";
import { extractQueryTerms, trimByRelevance, DEFAULT_TOKEN_BUDGET, DEFAULT_MIN_RELEVANCE_LINES } from "./relevance.ts";
import { collapseStructure } from "./structure.ts";
import type { SessionStore } from "./store.ts";
import { estimateTokens, formatTokenCount } from "./tokens.ts";

export type CompressConfig = {
	tokenBudget: number;
	nearMatch: number;
	minRelevanceLines: number;
	errorKeywords: string[];
};

export type CompressResult = {
	output: string;
	origSize: number;
	finalSize: number;
	strategies: string[];
	wasModified: boolean;
};

export const DEFAULT_CONFIG: CompressConfig = {
	tokenBudget: DEFAULT_TOKEN_BUDGET,
	nearMatch: 0.85,
	minRelevanceLines: DEFAULT_MIN_RELEVANCE_LINES,
	errorKeywords: ["error:", "exception:", "fatal:", "panic:", "traceback"],
};

export function looksLikeError(content: string, keywords = DEFAULT_CONFIG.errorKeywords): boolean {
	const lower = content.toLowerCase().slice(0, 200);
	return keywords.some((keyword) => lower.includes(keyword));
}

export function compressToolOutput(
	store: SessionStore,
	toolName: string,
	toolInput: Record<string, unknown>,
	content: string,
	config: CompressConfig = DEFAULT_CONFIG,
): CompressResult {
	const origSize = content.length;
	if (looksLikeError(content, config.errorKeywords)) {
		return { output: content, origSize, finalSize: origSize, strategies: [], wasModified: false };
	}

	let current = content;
	const strategies: string[] = [];

	const deduped = dedup(store, current, config.nearMatch);
	if (deduped.applied) {
		current = deduped.output;
		strategies.push("dedup");
	} else {
		const structured = collapseStructure(current, toolInput, config.tokenBudget);
		if (structured.applied && structured.output.length < current.length) {
			current = structured.output;
			strategies.push("structure");
		}
	}

	const queryTerms = extractQueryTerms(toolInput);
	if (queryTerms.length > 0) {
		const trimmed = trimByRelevance(current, queryTerms, config.tokenBudget, config.minRelevanceLines);
		if (trimmed.applied && trimmed.output.length < current.length) {
			current = trimmed.output;
			strategies.push("relevance");
		}
	}

	if (strategies.length === 0 || current.length >= content.length) {
		store.put(toolName, content);
		return { output: content, origSize, finalSize: origSize, strategies: [], wasModified: false };
	}

	store.put(toolName, content);
	const header = `[token-crunch: ${formatTokenCount(estimateTokens(content))} → ${formatTokenCount(estimateTokens(current))} tokens | ${strategies.join("+")}]\n`;
	const output = header + current;
	return { output, origSize, finalSize: output.length, strategies, wasModified: true };
}
