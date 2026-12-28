import { diffRatio, NEAR_MATCH_THRESHOLD, unifiedDiff } from "./diff.ts";
import type { SessionStore, StoreEntry } from "./store.ts";

export function dedup(store: SessionStore, content: string, threshold = NEAR_MATCH_THRESHOLD): { output: string; applied: boolean } {
	if (!content) return { output: content, applied: false };

	const exact = store.get(content);
	if (exact) {
		const turnAgo = store.currentTurn() - exact.turn;
		const msg = `[unchanged — seen ${turnAgo} turn(s) ago by ${exact.toolName}]`;
		if (msg.length >= content.length) return { output: content, applied: false };
		return { output: msg, applied: true };
	}

	const best = findNearMatch(store, content, threshold);
	if (best) {
		const turnAgo = store.currentTurn() - best.turn;
		const out = `[near-match from ${turnAgo} turn(s) ago by ${best.toolName} — diff only]\n${unifiedDiff(best.content, content)}`;
		if (out.length >= content.length) return { output: content, applied: false };
		return { output: out, applied: true };
	}

	return { output: content, applied: false };
}

function findNearMatch(store: SessionStore, content: string, threshold: number): StoreEntry | undefined {
	let best: StoreEntry | undefined;
	let bestScore = 0;
	for (const entry of store.allEntries()) {
		if (!entry.content) continue;
		const score = diffRatio(entry.content, content);
		if (score >= threshold && score > bestScore) {
			bestScore = score;
			best = entry;
		}
	}
	return best;
}
