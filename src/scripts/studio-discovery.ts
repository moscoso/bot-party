import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PublicEvent {
	seq: number;
	type: string;
	visibility: { scope: string };
	data: { playerId?: string; text?: string; label?: string; to?: string; role?: string; team?: string };
}

export interface Reversal {
	source: string;
	confession: number;
	protest: number;
	threat: number;
	retort?: number;
	retaliation: number;
	payoff: number;
	reveals: number[];
}

/** Discover a public admission that matters again after the original witness is eliminated. */
export function findReversal(source: string, events: PublicEvent[]): Reversal | undefined {
	const visible = events.filter((e) => e.visibility.scope === 'public');
	const lines = visible.filter((e) => ['player.spoke', 'player.reacted'].includes(e.type) && e.data.text);
	const executions = lines.filter((e) => e.data.label === 'executes ' + e.data.to && e.data.to);
	for (const confession of lines) {
		const accused = confession.data.playerId;
		if (!accused || !/discarded (?:a |the )?(?:liberal|blue)/i.test(confession.data.text!)) continue;
		const protest = lines.find(
			(e) =>
				e.seq > confession.seq &&
				e.data.playerId !== accused &&
				e.data.text!.includes(accused) &&
				/threw|discard|throw|binn?ed/i.test(e.data.text!),
		);
		const witness = protest?.data.playerId;
		if (!protest || !witness) continue;
		const retaliation = executions.find((e) => e.seq > protest.seq && e.data.to === witness);
		if (!retaliation?.data.playerId) continue;
		const threat = lines
			.filter(
				(e) =>
					e.seq > protest.seq &&
					e.seq < retaliation.seq &&
					e.data.playerId === witness &&
					e.data.text!.includes(retaliation.data.playerId!) &&
					/execut|first target/i.test(e.data.text!),
			)
			.at(-1);
		const payoff = executions.find(
			(e) => e.seq > retaliation.seq && e.data.to === accused && /discard|threw|blue/i.test(e.data.text!),
		);
		if (!threat || !payoff) continue;
		const retort = lines.find(
			(e) =>
				e.seq > threat.seq &&
				e.seq < retaliation.seq &&
				e.type === 'player.reacted' &&
				e.data.to === witness &&
				e.data.text!.includes(retaliation.data.playerId!),
		);
		const participants = new Set([accused, witness, retaliation.data.playerId]);
		const reveals = visible.filter(
			(e) =>
				e.type === 'player.revealed' &&
				e.seq > payoff.seq &&
				e.data.playerId &&
				participants.has(e.data.playerId),
		);
		if (reveals.length !== participants.size) continue;
		return {
			source,
			confession: confession.seq,
			protest: protest.seq,
			threat: threat.seq,
			retort: retort?.seq,
			retaliation: retaliation.seq,
			payoff: payoff.seq,
			reveals: reveals.map((e) => e.seq),
		};
	}
}

export function discoverStories(directory = 'data/games'): Reversal[] {
	if (!existsSync(directory)) return [];
	const stories: Reversal[] = [];
	for (const name of readdirSync(directory).filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))) {
		const record = JSON.parse(readFileSync(join(directory, name), 'utf8'));
		if (
			record.gameType !== 'secret-hitler' ||
			name !== record.id + '.json' ||
			record.seats.some((s: { provider: string }) => s.provider === 'demo')
		)
			continue;
		const story = findReversal(record.id, record.events);
		if (story) stories.push(story);
	}
	return stories;
}
