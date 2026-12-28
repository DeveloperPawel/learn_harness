/** Token estimate ported from token-crunch `EstimateTokens`. */

const PROSE_RATIO = 0.75;
const TECHNICAL_RATIO = 0.6;
const SAMPLE_MAX = 40;

export function estimateTokens(text: string): number {
	const words = text.trim() ? text.trim().split(/\s+/) : [];
	if (words.length === 0) return 0;
	const ratio = technicalRatio(words);
	const base = Math.ceil(words.length / ratio);
	return base + countPuncTokens(text);
}

function countPuncTokens(text: string): number {
	let heavy = 0;
	let light = 0;
	for (const char of text) {
		if (char === "{" || char === "}" || char === "[" || char === "]") heavy++;
		else if (char === ":" || char === "," || char === ";" || char === "(" || char === ")") light++;
	}
	return heavy + Math.ceil(light / 2);
}

function technicalRatio(words: string[]): number {
	const sample = words.length > SAMPLE_MAX ? words.slice(0, SAMPLE_MAX) : words;
	let technical = 0;
	for (const word of sample) {
		if (isTechnicalWord(word)) technical++;
	}
	const frac = technical / sample.length;
	return PROSE_RATIO - frac * (PROSE_RATIO - TECHNICAL_RATIO);
}

function isTechnicalWord(word: string): boolean {
	for (const char of word) {
		if (char === "/" || char === "\\" || char === ".") return true;
		if (char === ":" || char === "(" || char === ")") return true;
		if (char >= "A" && char <= "Z") return true;
		if (char === "_" && word.length > 4) return true;
	}
	return false;
}

export function formatTokenCount(n: number): string {
	if (n >= 1000) return `${Math.floor(n / 1000)},${String(n % 1000).padStart(3, "0")}`;
	return String(n);
}
