import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PublicEvent {
	seq: number;
	type: string;
	visibility: { scope: string };
	data: {
		playerId?: string;
		text?: string;
		label?: string;
		to?: string;
		role?: string;
		team?: string;
		voterId?: string;
		reason?: string;
	};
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

/** Flag an apparent inconsistency for a producer. Public claims cannot prove a hidden draw. */
export function matchingClaims(events: PublicEvent[]) {
	const visible = events.filter((e) => e.visibility.scope === 'public').sort((a, b) => a.seq - b.seq);
	const leads: { peek: number; draw: number; ballot: number }[] = [];
	let peek: PublicEvent | undefined;
	let draw: PublicEvent | undefined;
	for (const event of visible) {
		const { text, label, reason, voterId } = event.data;
		if (event.type === 'player.spoke' && /peek/i.test(label ?? '')) {
			peek = event;
			draw = undefined;
		}
		if (event.type === 'player.spoke' && /^I drew\b/i.test(text ?? '')) draw = event;
		if (!peek || !draw || event.type !== 'vote.cast' || !voterId || voterId !== draw.data.playerId) continue;
		if (
			!peek.data.playerId ||
			!reason?.startsWith(peek.data.playerId) ||
			!/^['’]s peek contradicts my next draw\b/i.test(reason.slice(peek.data.playerId.length))
		)
			continue;
		const colors = peek.data.text?.match(/^((?:red|blue), (?:red|blue), (?:red|blue))\b/i);
		const policies = draw.data.text?.match(/^I drew ([FL]{3})\b/i);
		if (!colors || !policies) continue;
		const predicted = colors[1]
			.toLowerCase()
			.split(', ')
			.map((color) => (color === 'red' ? 'F' : 'L'))
			.join('');
		if (predicted === policies[1].toUpperCase()) leads.push({ peek: peek.seq, draw: draw.seq, ballot: event.seq });
	}
	return leads;
}

export function discoverClaimLeads(directory = 'data/games') {
	if (!existsSync(directory)) return [];
	return readdirSync(directory)
		.filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))
		.flatMap((name) => {
			const record = JSON.parse(readFileSync(join(directory, name), 'utf8'));
			if (
				record.gameType !== 'secret-hitler' ||
				name !== record.id + '.json' ||
				record.seats.some((s: { provider: string }) => s.provider === 'demo')
			)
				return [];
			return matchingClaims(record.events).map((lead) => ({ source: record.id as string, ...lead }));
		});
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
