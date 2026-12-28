/**
 * THE READ TOOLS: file readers plus PDF dispatch for kind:"read" sessions.
 * The reader locates the named document, then the speech plugin's
 * read_aloud tool prepares reusable sentence audio.
 */

import type { AgentTool } from "@earendil-works/pi-agent-core";
import { readTool } from "./read.ts";
import { lsTool } from "./ls.ts";
import { findTool } from "./find.ts";
import { grepTool } from "./grep.ts";
import { jobTools, type JobToolContext } from "./jobs.ts";
import { healToolRecord } from "./heal.ts";

export interface ReadToolContext {
	chatId: string;
	jobs?: JobToolContext;
}

export function readerTools(ctx: ReadToolContext): Record<string, AgentTool<any>> {
	const jobs = ctx.jobs ? jobTools(ctx.jobs) : null;
	return healToolRecord({
		read: readTool,
		ls: lsTool,
		find: findTool,
		grep: grepTool,
		...(jobs?.research ? { research: jobs.research } : {}),
		...(jobs ? { pdf: jobs.pdf! } : {}),
	});
}
