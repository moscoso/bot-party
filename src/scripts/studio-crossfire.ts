import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { DuelGame } from './studio-duel-search.ts';

function terms(line: string, game: DuelGame) {
	const names = game.seats.map((seat) => seat.id.toLowerCase());
	const words = line.toLowerCase().match(/[a-z0-9-]+/g) ?? [];
	return new Set(
		words.filter(
			(word) =>
				word.length >= 4 &&
				!names.includes(word) &&
				!/^(this|that|your|their|they|there|what|when|from|have|with|just|only|would|could|about|were|then|still|into|more|than|does|because|after|before|which|will|vote)$/.test(
					word,
				),
		),
	);
}

// Surface leads for a producer. Shared vocabulary cannot establish persuasion.
export function findBallotCallbacks(game: DuelGame) {
	const events = game.events.filter((event) => event.visibility.scope === 'public');
	const hits = [];
	for (const [index, reaction] of events.entries()) {
		if (reaction.type !== 'player.reacted' || !reaction.data.text || !reaction.data.playerId) continue;
		const speaker = events.slice(0, index).reverse().find((event) => event.type === 'player.spoke');
		const target = (reaction.data as { to?: string }).to;
		if (
			!speaker?.data.text ||
			!target ||
			speaker.data.playerId !== target ||
			target === reaction.data.playerId
		)
			continue;
		const vote = events
			.slice(index + 1)
			.find((event) => event.type === 'vote.cast' && event.data.voterId === reaction.data.playerId);
		if (
			!vote?.data.reason ||
			!vote.data.choice ||
			!events.some((e) => e.type === 'game.ended' && e.seq > vote.seq)
		)
			continue;
		const reply = terms(reaction.data.text, game);
		const setup = terms(speaker.data.text, game);
		const shared = [...terms(vote.data.reason, game)].filter(
			(word) => reply.has(word) || setup.has(word),
		);
		if (!shared.length) continue;
		const score =
			shared.length +
			2 * shared.filter((word) => reply.has(word)).length +
			Number(vote.data.choice === target);
		hits.push({ seq: [speaker.seq, reaction.seq, vote.seq], shared, score });
	}
	return hits.sort((a, b) => b.score - a.score || a.seq[1] - b.seq[1]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const code = readFileSync(new URL(import.meta.url));
	const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
	const folder = 'exports/studio/ballot-callbacks/' + hash(code).slice(0, 16);
	mkdirSync(folder, { recursive: true });
	writeFileSync(folder + '/selector.ts', code);
	const rows = [];
	for (const file of readdirSync('data/games').sort()) {
		if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
		const raw = readFileSync('data/games/' + file);
		const game: DuelGame = JSON.parse(raw.toString());
		if (file !== game.id + '.json') continue;
		rows.push({ source: game.id, hash: hash(raw), hits: findBallotCallbacks(game) });
	}
	const result = JSON.stringify(rows, null, 2);
	const path = folder + '/' + hash(result).slice(0, 16) + '.json';
	writeFileSync(path, result);
	console.log(path);
	for (const row of rows) console.log(row.source.slice(0, 8), row.hits.length, row.hits[0]);
}
