/** In-memory content-addressed store rebuilt from projected history. */

export type StoreEntry = {
	turn: number;
	toolName: string;
	content: string;
};

export class SessionStore {
	private readonly entries = new Map<string, StoreEntry>();
	private turn = 0;

	currentTurn(): number {
		return this.turn;
	}

	incrementTurn(): void {
		this.turn++;
	}

	get(content: string): StoreEntry | undefined {
		return this.entries.get(content.trim());
	}

	put(toolName: string, content: string): void {
		this.entries.set(content.trim(), { turn: this.turn, toolName, content });
	}

	allEntries(): StoreEntry[] {
		return [...this.entries.values()];
	}
}
