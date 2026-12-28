import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asAgentMessages, toLlmMessages, type LhMessage } from "../src/core/native-messages.ts";
import { compressToolOutput } from "../src/core/token-crunch/pipeline.ts";
import { convertToLlmCrunched, crunchLlmMessages } from "../src/core/token-crunch/project.ts";
import { SessionStore } from "../src/core/token-crunch/store.ts";

function jsonArray(count: number): string {
	return `[${Array.from({ length: count }, (_, i) => JSON.stringify({ id: i, name: `user-${i}` })).join(",")}]`;
}

function toolTurn(options: {
	id: string;
	name: string;
	args: Record<string, unknown>;
	output: string;
	isError?: boolean;
	content?: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }>;
}): LhMessage[] {
	return [
		{
			id: `${options.id}-call`,
			role: "assistant",
			content: [{ type: "toolCall", id: options.id, name: options.name, arguments: options.args }],
			timestamp: 1,
		} as LhMessage,
		{
			id: `${options.id}-result`,
			role: "toolResult",
			toolCallId: options.id,
			toolName: options.name,
			content: options.content ?? [{ type: "text", text: options.output }],
			isError: Boolean(options.isError),
			timestamp: 2,
		} as LhMessage,
	];
}

describe("token-crunch pipeline", () => {
	it("passes error output through unmodified", () => {
		const store = new SessionStore();
		const content = "error: connection refused\nsome detail";
		const result = compressToolOutput(store, "read", { path: "notes.txt" }, content);
		assert.equal(result.wasModified, false);
		assert.equal(result.output, content);
	});

	it("deduplicates a repeated file read", () => {
		const store = new SessionStore();
		const content = "chapter notes line about enzymes and catalysis\n".repeat(30);
		const first = compressToolOutput(store, "read", { path: "src/App.tsx" }, content);
		assert.equal(first.wasModified, false);
		store.incrementTurn();
		const second = compressToolOutput(store, "read", { path: "src/App.tsx" }, content);
		assert.equal(second.wasModified, true);
		assert.ok(second.strategies.includes("dedup"));
		assert.match(second.output, /\[token-crunch:/);
		assert.match(second.output, /unchanged/);
	});

	it("collapses a box-drawing file tree and leaves indented source alone", () => {
		const store = new SessionStore();
		const tree = [".", "├── cmd/", ...Array.from({ length: 12 }, (_, i) => `│   ├── file_${String(i).padStart(2, "0")}.go`), "├── internal/", ...Array.from({ length: 12 }, (_, i) => `│   ├── pack_${String(i).padStart(2, "0")}.go`)].join("\n");
		const collapsed = compressToolOutput(store, "ls", { path: "." }, tree);
		assert.equal(collapsed.wasModified, true);
		assert.ok(collapsed.strategies.includes("structure"));
		const source = `${"export default function App() {\n  return hello;\n}\n"}${"  const x = useEffect(() => {}, []);\n".repeat(20)}`;
		const untouched = compressToolOutput(new SessionStore(), "read", { path: "src/App.tsx" }, source);
		assert.equal(untouched.wasModified, false);
	});

	it("collapses a large JSON array", () => {
		const store = new SessionStore();
		const result = compressToolOutput(store, "web_fetch", { url: "https://example.com/users" }, jsonArray(50));
		assert.equal(result.wasModified, true);
		assert.ok(result.strategies.includes("structure"));
		assert.match(result.output, /more items/);
		assert.ok(result.output.length < jsonArray(50).length);
	});

	it("trims a large file to query-relevant lines", () => {
		const store = new SessionStore();
		const lines: string[] = [];
		const sections = ["cache", "queue", "smtp", "storage", "logging"];
		for (let i = 0; i < 3000; i++) lines.push(`${sections[i % sections.length]}.key_${i} = value_${i}`);
		for (let i = 0; i < 15; i++) lines.push(`database.timeout_${i} = ${100 + i * 50}ms`);
		const content = lines.join("\n");
		const result = compressToolOutput(store, "read", { path: "config/app.conf", query: "database timeout" }, content);
		assert.equal(result.wasModified, true);
		assert.ok(result.strategies.includes("relevance"));
		assert.match(result.output, /database\.timeout_/);
		assert.ok(result.output.length < content.length);
	});
});

describe("token-crunch model projection", () => {
	it("compresses native tool results on the wire and leaves the saved record intact", () => {
		const output = jsonArray(40);
		const record = toolTurn({ id: "call_json", name: "web_fetch", args: { url: "https://example.com/users" }, output });
		const saved = structuredClone(record);
		const projected = convertToLlmCrunched(asAgentMessages(record));
		const wire = projected.find((message) => message.role === "toolResult");
		assert.ok(wire && wire.role === "toolResult");
		const text = wire.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
		assert.match(text, /\[token-crunch:/);
		assert.deepEqual(record, saved);
		assert.equal((record[1] as { content: Array<{ text: string }> }).content[0]!.text, output);
	});

	it("does not change toLlmMessages itself", () => {
		const output = jsonArray(40);
		const record = toolTurn({ id: "call_plain", name: "web_fetch", args: { url: "https://example.com/users" }, output });
		const projected = toLlmMessages(asAgentMessages(record));
		const wire = projected.find((message) => message.role === "toolResult");
		assert.ok(wire && wire.role === "toolResult");
		assert.equal(wire.content[0] && wire.content[0].type === "text" ? wire.content[0].text : "", output);
	});

	it("passes through errors, images, short output, and teaching-critical tools", () => {
		const errorTurn = toolTurn({ id: "call_err", name: "read", args: { path: "missing.txt" }, output: "error: file not found\nmissing.txt", isError: true });
		const imageTurn = toolTurn({
			id: "call_img",
			name: "read",
			args: { path: "figure.png" },
			output: "",
			content: [{ type: "image", data: "abc", mimeType: "image/png" }],
		});
		const shortTurn = toolTurn({ id: "call_short", name: "ls", args: { path: "." }, output: "README.md\nstudy/" });
		const quizTurn = toolTurn({ id: "call_quiz", name: "quiz_generate", args: { topic: "enzymes" }, output: jsonArray(40) });
		const questionTurn = toolTurn({ id: "call_q", name: "ask_user_question", args: { prompt: "Why?" }, output: jsonArray(40) });
		const problemTurn = toolTurn({ id: "call_p", name: "problem", args: { stem: "Solve" }, output: jsonArray(40) });

		for (const record of [errorTurn, imageTurn, shortTurn, quizTurn, questionTurn, problemTurn]) {
			const original = toLlmMessages(asAgentMessages(record));
			const crunched = crunchLlmMessages(original);
			assert.deepEqual(crunched, original);
		}
	});

	it("deduplicates a repeated native read across turns", () => {
		const content = `${"chapter notes line about enzymes and catalysis\n".repeat(30)}`;
		const first = toolTurn({ id: "call_r1", name: "read", args: { path: "notes.txt" }, output: content });
		const second = toolTurn({ id: "call_r2", name: "read", args: { path: "notes.txt" }, output: content });
		const history = [
			{ id: "u1", role: "user", content: "Read the notes", timestamp: 1 },
			...first,
			{ id: "u2", role: "user", content: "Read them again", timestamp: 3 },
			...second,
		] as LhMessage[];
		const projected = convertToLlmCrunched(asAgentMessages(history));
		const results = projected.filter((message) => message.role === "toolResult");
		assert.equal(results.length, 2);
		const secondText = results[1]!.role === "toolResult" && results[1]!.content[0]?.type === "text" ? results[1]!.content[0].text : "";
		assert.match(secondText, /unchanged/);
	});
});
