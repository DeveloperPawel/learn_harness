import { estimateTokens } from "./tokens.ts";

const DIAGNOSTIC_RE = /^\S+\.(go|ts|tsx|js|jsx|rs|py|java|c|cc|cpp|h):\d+(?::\d+)?:/;
const STACK_FRAME_RE = /(?:^\t\S.*:\d+|^\s+at \w|^\s+File ")/m;
const PANIC_RE = /(?:panic:|exception in thread|traceback \(most recent|goroutine \d+ \[)/i;
const TEST_PASS_RE = /^(?:ok |PASS|--- PASS:|\.+\s*$|test \w+ \.\.\. ok)/i;
const TEST_FAIL_RE = /(?:FAIL|Error|panic|--- FAIL|^\s+\S+_test\.go:\d+)/i;
const TEST_SUMMARY_RE = /(?:Tests run|passed|failed|skipped|ok\s+\S+\s+[\d.]+s)/i;
const TIMESTAMP_RE = /^(?:\d{4}[-/]\d{2}[-/]\d{2}[T ]\d{2}:\d{2}:\d{2}|\d{4}[-/]\d{2}[-/]\d{2}|\[\d{2}:\d{2}:\d{2}\]|\d{10,})/;
const TREE_LINE_RE = /^[\s│├└─]*[│├└─]+\S/;
const YAML_KEY_RE = /^\s*[A-Za-z0-9_.-]+:\s+/;
const COLUMN_SEP_RE = /\s{2,}|\t/;
const TAG_RE = /<\s*([a-zA-Z0-9:_-]+)/g;

export function collapseStructure(content: string, toolArgs: Record<string, unknown>, tokenBudget: number): { output: string; applied: boolean } {
	const attempts = [
		() => tryJSONArray(content),
		() => tryJSONObject(content),
		() => tryNDJSON(content),
		() => tryCSV(content),
		() => tryUnifiedDiff(content),
		() => tryDiagnostics(content),
		() => tryCoverage(content),
		() => tryPackageLog(content),
		() => tryMarkup(content),
		() => tryStackTrace(content),
		() => tryFileTree(content),
		() => tryTestOutput(content),
		() => tryLogStream(content),
		() => tryTabular(content, toolArgs, tokenBudget),
		() => tryYAML(content),
		() => tryTOML(content),
	];
	for (const attempt of attempts) {
		const output = attempt();
		if (output !== null) return { output, applied: true };
	}
	return { output: content, applied: false };
}

function tryJSONArray(content: string): string | null {
	const trimmed = content.trim();
	if (!trimmed.startsWith("[")) return null;
	try {
		const items = JSON.parse(trimmed) as unknown;
		if (!Array.isArray(items) || items.length <= 3) return null;
		return `${JSON.stringify(items[0])},\n${JSON.stringify(items[1])},\n…and ${items.length - 2} more items`;
	} catch {
		return null;
	}
}

function tryJSONObject(content: string): string | null {
	const trimmed = content.trim();
	if (!trimmed.startsWith("{")) return null;
	try {
		const obj = JSON.parse(trimmed) as unknown;
		if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
		const keys = Object.keys(obj as Record<string, unknown>).sort();
		if (keys.length <= 8) return null;
		const record = obj as Record<string, unknown>;
		const shown = keys.slice(0, 5).map((key) => `${key}: ${JSON.stringify(record[key])}`);
		return `${shown.join("\n")}\n…and ${keys.length - 5} more keys`;
	} catch {
		return null;
	}
}

function tryNDJSON(content: string): string | null {
	const lines = nonEmptyLines(content);
	if (lines.length <= 3) return null;
	for (const line of lines) {
		try {
			const parsed = JSON.parse(line) as unknown;
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
		} catch {
			return null;
		}
	}
	return `${lines[0]}\n${lines[1]}\n…and ${lines.length - 2} more JSON records`;
}

function tryCSV(content: string): string | null {
	const trimmed = content.trim();
	if (!trimmed.includes(",")) return null;
	const records = parseCSV(trimmed);
	if (!records || records.length <= 4 || (records[0]?.length ?? 0) < 3) return null;
	const cols = records[0]!.length;
	if (records.some((row) => row.length !== cols)) return null;
	return `${records[0]!.join(",")}\n${records[1]!.join(",")}\n${records[2]!.join(",")}\n…and ${records.length - 3} more rows`;
}

function tryYAML(content: string): string | null {
	const lines = nonEmptyLines(content);
	if (lines.length < 12) return null;
	const keyLines = lines.filter((line) => YAML_KEY_RE.test(line)).length;
	if (keyLines < lines.length / 2) return null;
	return `${lines.slice(0, 5).join("\n")}\n…and ${lines.length - 5} more YAML lines`;
}

function tryTOML(content: string): string | null {
	const lines = nonEmptyLines(content);
	if (lines.length < 10) return null;
	let sections = 0;
	let keys = 0;
	const kept: string[] = [];
	for (const line of lines) {
		if (line.startsWith("[") && line.endsWith("]")) {
			sections++;
			if (kept.length < 6) kept.push(line);
		} else if (line.includes("=")) {
			keys++;
		}
	}
	if (sections < 2 || keys < 6) return null;
	kept.push(`… ${sections} sections, ${keys} keys`);
	return kept.join("\n");
}

function tryUnifiedDiff(content: string): string | null {
	const lines = content.split("\n");
	if (lines.length < 20 || !content.includes("@@")) return null;
	let plus = 0;
	let minus = 0;
	const kept: string[] = [];
	for (const line of lines) {
		if (line.startsWith("diff --git ") || line.startsWith("+++ ") || line.startsWith("--- ") || line.startsWith("@@")) {
			kept.push(line);
		} else if (line.startsWith("+") && !line.startsWith("+++")) {
			plus++;
			if (plus <= 3) kept.push(line);
		} else if (line.startsWith("-") && !line.startsWith("---")) {
			minus++;
			if (minus <= 3) kept.push(line);
		}
	}
	if (plus + minus < 8) return null;
	kept.push(`… ${plus} additions, ${minus} deletions`);
	return kept.join("\n");
}

function tryDiagnostics(content: string): string | null {
	const matches = content.trim().split("\n").filter((line) => DIAGNOSTIC_RE.test(line));
	if (matches.length < 8) return null;
	return `${matches.slice(0, 5).join("\n")}\n…and ${matches.length - 5} more diagnostics`;
}

function tryCoverage(content: string): string | null {
	const lines = content.trim().split("\n");
	if (lines.length < 8 || !content.toLowerCase().includes("coverage")) return null;
	const low: string[] = [];
	let total = "";
	for (const line of lines) {
		const lower = line.toLowerCase();
		if (lower.includes("total")) total = line;
		if (line.includes("%") && (line.includes(" 0.") || line.includes(" 1.") || line.includes(" 2.") || line.includes(" 3.") || line.includes(" 4."))) {
			low.push(line);
		}
	}
	if (!total && low.length === 0) return null;
	if (low.length > 5) low.splice(5, low.length - 5, `…and ${low.length - 5} more low-coverage entries`);
	if (total) low.push(total);
	return low.join("\n");
}

function tryPackageLog(content: string): string | null {
	const lines = content.trim().split("\n");
	if (lines.length < 12) return null;
	const ecosystem = packageLogEcosystem(content.toLowerCase());
	if (!ecosystem) return null;
	const important: string[] = [];
	let warnings = 0, errors = 0, installed = 0, removed = 0, vulnerabilities = 0;
	for (const line of lines) {
		const lower = line.toLowerCase();
		if (lower.includes("error") || lower.includes("err!")) errors++;
		else if (lower.includes("warn") || lower.includes("warning")) warnings++;
		if (lower.includes("added ") || lower.includes("installed ") || lower.includes("successfully installed") || lower.includes("compiling ")) installed++;
		if (lower.includes("removed ") || lower.includes("uninstalled ")) removed++;
		if (lower.includes("vulnerab")) vulnerabilities++;
		if (
			lower.includes("error") || lower.includes("err!") || lower.includes("warn") || lower.includes("warning")
			|| lower.includes("added ") || lower.includes("removed ") || lower.includes("audited ") || lower.includes("vulnerab")
			|| lower.includes("successfully installed") || lower.includes("compiling ")
		) important.push(line);
	}
	if (important.length === 0) return null;
	const prefix = `[package-log: ${ecosystem} | ${errors} error(s), ${warnings} warning(s), ${installed} install/build line(s), ${removed} removal(s), ${vulnerabilities} vulnerability line(s)]`;
	const shown = important.length > 8 ? [...important.slice(0, 8), `…and ${important.length - 8} more package log lines`] : important;
	return `${prefix}\n${shown.join("\n")}`;
}

function packageLogEcosystem(lower: string): string {
	if (lower.includes("npm ") || lower.includes("npm warn") || lower.includes("npm err")) return "npm";
	if (lower.includes("pnpm ") || lower.includes("warn") && lower.includes("pnpm") || lower.includes("err_pnpm")) return "pnpm";
	if (lower.includes("yarn ") || lower.includes("➤ yn")) return "yarn";
	if (lower.includes("pip ") || lower.includes("successfully installed")) return "pip";
	if (lower.includes("cargo ") || lower.includes("compiling ") || lower.includes("finished `")) return "cargo";
	return "";
}

function tryMarkup(content: string): string | null {
	const trimmed = content.trim();
	const lower = trimmed.toLowerCase();
	if (!lower.startsWith("<") || (!lower.includes("</") && !lower.includes("/>"))) return null;
	const counts = new Map<string, number>();
	const order: string[] = [];
	let total = 0;
	for (const match of trimmed.matchAll(TAG_RE)) {
		const tag = match[1]!.toLowerCase();
		if (!counts.has(tag)) order.push(tag);
		counts.set(tag, (counts.get(tag) ?? 0) + 1);
		total++;
	}
	if (total < 12) return null;
	const lines = [`[markup: ${total} tags]`];
	for (const tag of order.slice(0, 6)) lines.push(`${tag}: ${counts.get(tag)}`);
	if (order.length > 6) lines.push(`…and ${order.length - 6} more tag types`);
	return lines.join("\n");
}

function tryStackTrace(content: string): string | null {
	if (!PANIC_RE.test(content)) return null;
	const lines = content.split("\n");
	const frameCount = lines.filter((line) => STACK_FRAME_RE.test(line)).length;
	if (frameCount < 5) return null;
	let firstFrame = -1;
	let lastFrame = -1;
	for (let i = 0; i < lines.length; i++) {
		if (STACK_FRAME_RE.test(lines[i]!) || PANIC_RE.test(lines[i]!)) {
			if (firstFrame < 0) firstFrame = i;
			lastFrame = i;
		}
	}
	if (firstFrame < 0) return content;
	const header = lines.slice(0, firstFrame);
	let frames = lines.slice(firstFrame, lastFrame + 1);
	const trailer = lines.slice(lastFrame + 1);
	if (frames.length > 5) {
		frames = [...frames.slice(0, 2), ` … (${frames.length - 5} frames omitted)`, ...frames.slice(-3)];
	}
	return [...header, ...frames, ...trailer].join("\n");
}

function tryFileTree(content: string): string | null {
	const lines = content.trim().split("\n");
	if (lines.length < 15) return null;
	const treeLines = lines.filter((line) => TREE_LINE_RE.test(line)).length;
	if (treeLines < lines.length * 0.5) return null;
	type Group = { prefix: string; lines: string[] };
	const groups: Group[] = [];
	let current: Group | null = null;
	for (const line of lines) {
		if (leadingSpaces(line) === 0 && current) {
			groups.push(current);
			current = null;
		}
		if (!current) current = { prefix: line, lines: [] };
		else current.lines.push(line);
	}
	if (current) groups.push(current);
	let out = "";
	for (const group of groups) {
		out += `${group.prefix}\n`;
		if (group.lines.length > 10) {
			out += `${group.lines.slice(0, 3).join("\n")}\n … (${group.lines.length - 3} more items)\n`;
		} else {
			for (const line of group.lines) out += `${line}\n`;
		}
	}
	return out.trimEnd();
}

function tryTestOutput(content: string): string | null {
	const lines = content.split("\n");
	let passCount = 0;
	let failCount = 0;
	for (const line of lines) {
		if (TEST_PASS_RE.test(line)) passCount++;
		if (TEST_FAIL_RE.test(line)) failCount++;
	}
	if (passCount < 5) return null;
	const kept = lines.filter((line) => TEST_FAIL_RE.test(line) || TEST_SUMMARY_RE.test(line));
	if (kept.length === 0) return `[${passCount} tests passed, 0 failures]`;
	return [`[${passCount} passed, ${failCount} failures shown below]`, ...kept].join("\n");
}

function tryLogStream(content: string): string | null {
	const lines = content.split("\n");
	const tsLines = lines.filter((line) => TIMESTAMP_RE.test(line)).length;
	if (tsLines < lines.length * 0.5 || lines.length < 10) return null;
	const order: string[] = [];
	const seen = new Map<string, { line: string; count: number }>();
	for (const line of lines) {
		const msg = line.replace(TIMESTAMP_RE, "").trim();
		const existing = seen.get(msg);
		if (existing) existing.count++;
		else {
			seen.set(msg, { line, count: 1 });
			order.push(msg);
		}
	}
	const out = order.map((msg) => {
		const entry = seen.get(msg)!;
		return entry.count > 1 ? `${entry.line} [×${entry.count}]` : entry.line;
	}).join("\n");
	return out.length >= content.length ? null : out;
}

function tryTabular(content: string, toolArgs: Record<string, unknown>, tokenBudget: number): string | null {
	const lines = content.trim().split("\n");
	if (lines.length < 4) return null;
	const cols = lines[0]!.split(COLUMN_SEP_RE);
	if (cols.length < 4) return null;
	const aligned = lines.slice(1).filter((line) => line.split(COLUMN_SEP_RE).length >= cols.length - 1).length;
	if (aligned < (lines.length - 1) * 0.6) return null;
	const argTokens = argsToString(toolArgs).toLowerCase().split(/\s+/).filter(Boolean);
	const keepCols = cols.map(() => false);
	keepCols[0] = true;
	for (let i = 0; i < cols.length; i++) {
		const colLower = cols[i]!.trim().toLowerCase();
		if (argTokens.some((tok) => colLower.includes(tok) || tok.includes(colLower))) keepCols[i] = true;
	}
	if (!keepCols.slice(1).some(Boolean)) return null;
	let resultLines = lines.map((line) => line.split(COLUMN_SEP_RE).filter((_, i) => keepCols[i]).join(" "));
	const head = 3;
	const tail = 2;
	if (tokenBudget > 0 && resultLines.length > 1 + head + tail && estimateTokens(resultLines.join("\n")) > tokenBudget) {
		const dataRows = resultLines.slice(1);
		resultLines = [resultLines[0]!, ...dataRows.slice(0, head), ` … (${dataRows.length - head - tail} rows omitted)`, ...dataRows.slice(-tail)];
	}
	return resultLines.join("\n");
}

function leadingSpaces(line: string): number {
	for (let i = 0; i < line.length; i++) {
		const char = line[i]!;
		if (char !== " " && char !== "\t" && char !== "│" && char !== "├" && char !== "└" && char !== "─") return i;
	}
	return line.length;
}

function argsToString(args: Record<string, unknown>): string {
	return Object.entries(args).map(([key, value]) => `${key} ${String(value)}`).join(" ");
}

function nonEmptyLines(content: string): string[] {
	return content.trim().split("\n").map((line) => line.trim()).filter(Boolean);
}

function parseCSV(text: string): string[][] | null {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const char = text[i]!;
		if (quoted) {
			if (char === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else quoted = false;
			} else field += char;
			continue;
		}
		if (char === '"') quoted = true;
		else if (char === ",") {
			row.push(field);
			field = "";
		} else if (char === "\n") {
			row.push(field);
			rows.push(row);
			row = [];
			field = "";
		} else if (char !== "\r") field += char;
	}
	if (quoted) return null;
	if (field || row.length) {
		row.push(field);
		rows.push(row);
	}
	return rows;
}
