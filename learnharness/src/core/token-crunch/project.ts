import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Message, ToolResultMessage } from "@earendil-works/pi-ai";
import { PRACTICE_CONCLUDE_TOOL, PRACTICE_PROBLEM_TOOL, SEND_TO_USER_TOOL, toLlmMessages } from "../native-messages.ts";
import { QUESTION_TOOLS } from "../pending.ts";
import { compressToolOutput, looksLikeError } from "./pipeline.ts";
import { SessionStore } from "./store.ts";
import { estimateTokens } from "./tokens.ts";

const SHORT_OUTPUT_CHARS = 280;
const SHORT_OUTPUT_TOKENS = 40;
const TEACHING_TOOL_RE = /(?:^quiz(?:_|$)|question|problem|conclude|probe|recall|explain|ask_user)/i;
const PASSTHROUGH_TOOLS = new Set<string>([
	...QUESTION_TOOLS,
	PRACTICE_PROBLEM_TOOL,
	PRACTICE_CONCLUDE_TOOL,
	SEND_TO_USER_TOOL,
]);

type ToolCallRef = { name: string; arguments: Record<string, unknown> };

/** Model-facing conversion: compact then crunch tool results. Never throws. */
export function convertToLlmCrunched(messages: readonly AgentMessage[]): Message[] {
	try {
		return crunchLlmMessages(toLlmMessages(messages));
	} catch {
		try {
			return toLlmMessages(messages);
		} catch {
			return messages as Message[];
		}
	}
}

/** Compress text tool results on an already projected LLM history. */
export function crunchLlmMessages(messages: readonly Message[]): Message[] {
	const store = new SessionStore();
	const calls = new Map<string, ToolCallRef>();
	const out: Message[] = [];

	for (const message of messages) {
		if (message.role === "user") store.incrementTurn();
		if (message.role === "assistant") {
			for (const block of message.content) {
				if (block.type === "toolCall") {
					calls.set(block.id, { name: block.name, arguments: asRecord(block.arguments) });
				}
			}
			out.push(message);
			continue;
		}
		if (message.role !== "toolResult") {
			out.push(message);
			continue;
		}
		out.push(crunchToolResult(message, calls.get(message.toolCallId), store));
	}
	return out;
}

function crunchToolResult(message: ToolResultMessage, call: ToolCallRef | undefined, store: SessionStore): ToolResultMessage {
	if (shouldPassthrough(message, call)) return message;
	const textParts = message.content.filter((part) => part.type === "text");
	if (textParts.length === 0) return message;
	const original = textParts.map((part) => part.text).join("\n");
	if (isShortOutput(original) || looksLikeError(original)) return message;

	const toolName = message.toolName || call?.name || "tool";
	const result = compressToolOutput(store, toolName, call?.arguments ?? {}, original);
	if (!result.wasModified) return message;

	let replaced = false;
	const content = message.content.map((part) => {
		if (part.type !== "text") return part;
		if (replaced) return { ...part, text: "" };
		replaced = true;
		return { ...part, text: result.output };
	}).filter((part) => part.type !== "text" || part.text !== "");
	return { ...message, content };
}

function shouldPassthrough(message: ToolResultMessage, call: ToolCallRef | undefined): boolean {
	if (message.isError) return true;
	if (message.content.some((part) => part.type !== "text")) return true;
	const name = message.toolName || call?.name || "";
	if (PASSTHROUGH_TOOLS.has(name) || TEACHING_TOOL_RE.test(name)) return true;
	const details = (message as { details?: unknown }).details;
	if (details && typeof details === "object") {
		const record = details as Record<string, unknown>;
		if (record.pluginProblem || record.pluginQuestion || record.question || record.lhQuestionOccurrence) return true;
	}
	if ((message as { lhQuestionOccurrence?: unknown }).lhQuestionOccurrence) return true;
	return false;
}

function isShortOutput(text: string): boolean {
	return text.length < SHORT_OUTPUT_CHARS || estimateTokens(text) <= SHORT_OUTPUT_TOKENS;
}

function asRecord(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) return {};
	return value as Record<string, unknown>;
}
