import assert from 'node:assert/strict';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import type { DuelGame } from './studio-duel-search.ts';

const folder = 'exports/studio/high-five/';
const source = '755f8b71-fde4-4660-adf4-943248fe228d';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const game: DuelGame = read('data/games/' + source + '.json');
const script = read('studio/high-five.json');
const takes: { role: string; text: string; file: string; duration: number; gap: number }[] = read(
	folder + 'takes.json',
).takes;
const publicData = (seq: number, type: string) => {
	const event = game.events.find((e) => e.seq === seq);
	assert(event && event.visibility.scope === 'public' && event.type === type);
	return event.data;
};
assert.deepEqual(publicData(262, 'vote.tallied').counts, { 'Claude-2': 4, 'Claude-1': 1 });
for (const [i, role] of ['Seer', 'Villager', 'Werewolf'].entries()) {
	const reveal = publicData(265 + i, 'player.revealed');
	assert.equal(reveal.role, role);
	assert.equal(reveal.playerId, ['Claude-1', 'GPT-1', 'Claude-2'][i]);
	if (i === 2) assert.equal((reveal as { detail?: string }).detail, 'dealt Drunk');
}
const rate = 24000;
let clock = 0.2;
const { line, events } = orbitSubtitles();
const captions = [
	['Claude-1 "sees" GPT-1 as Villager,', 'GPT-1 vouches back.', "That's two wolves high-fiving!"],
	['Oh, come ON.', 'Classic cornered wolf move.'],
	['The Drunk trades cards without looking.'],
	[
		'Your own math says you grabbed a wolf blind,',
		'and then you came after the Seer.',
		"That's two strikes.",
	],
	['Four to one. Claude Two is out.'],
	['The Seer. The Villager.'],
	['And the Drunk', 'drew the wolf.'],
];
const headings = [
	'CLAUDE-2   /   THE ACCUSATION',
	'CLAUDE-1   /   REPLY',
	'HOST   /   NIGHT RULE',
	'CLAUDE-1   /   BALLOT EXPLANATION',
	'VOTE   /   CLAUDE-2   4     •     CLAUDE-1   1',
	'FINAL CARDS',
	'VILLAGE WINS',
];
const audio = new Float32Array(rate * 40);
const timeline = takes.map((take, i) => {
	const [role, text, gap, , seq] = script.lines[i];
	assert.deepEqual([take.role, take.text, take.gap], [role, text, gap]);
	assert.equal(captions[i].join(' '), text);
	if (seq) {
		const event = publicData(seq, ['player.spoke', 'player.reacted', '', 'vote.cast'][i]);
		assert.equal(event.playerId ?? event.voterId, role);
		assert((event.text ?? event.reason)?.includes(text));
	} else assert.equal(role, 'Host');
	const raw = ff('-i', folder + take.file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-');
	const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
	const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
	assert(peak > 0.01);
	const start = clock;
	audio.set(
		samples.map((v) => (v * 0.86) / peak),
		Math.round(start * rate),
	);
	clock += take.duration + gap;
	const cuts = [[0, 3.36, 5.72], [0, 1.48], [0], [0, 2.94, 5.08], [0], [0], [0, 0.96]][i];
	if (i === 6) line(start, start + 1.25, 'Title', 'FINAL CARDS');
	line(i === 6 ? start + 1.25 : i ? start : 0, clock, 'Title', headings[i]);
	captions[i].forEach((caption, j) =>
		line(start + cuts[j], cuts[j + 1] ? start + cuts[j + 1] : clock, 'Line', caption),
	);
	return { start, end: clock, seq, role, text };
});
assert.deepEqual(publicData(273, 'game.ended').winningTeams, ['village']);
writeFileSync(
	folder + 'edit.json',
	JSON.stringify(
		{
			source,
			timeline,
			evidence: [262, 265, 266, 267, 273],
			mode: 'Condensed public excerpts with synthetic voices. Host commentary and gestures staged. Three of five seats shown.',
		},
		null,
		2,
	),
);
writeFileSync(folder + 'mix.raw', Buffer.from(audio.buffer, 0, Math.round(clock * rate) * 4));
writeFileSync(folder + 'show.ass', events.join('\n'));
const gag = process.argv.includes('--gag');
const name = gag ? 'high-five' : 'straight';
for (let i = 0; i < Math.ceil(clock * 8); i++) {
	const frame = folder + 'base' + String(i).padStart(4, '0') + '.jpg';
	assert(existsSync(frame), frame);
}
if (gag)
	for (let i = 0; i < Math.ceil(clock * 8); i++) {
		const suffix = String(i).padStart(4, '0') + '.jpg';
		const changed = (i / 8 >= 6 && i / 8 <= 9) || i / 8 >= timeline[6].start + 0.5;
		const frame = folder + (changed ? 'palm' : 'base') + suffix;
		assert(existsSync(frame), frame);
		copyFileSync(frame, folder + 'cut' + suffix);
	}
const output = folder + name + '.mp4';
ff(
	'-framerate',
	'8',
	'-i',
	folder + (gag ? 'cut' : 'base') + '%04d.jpg',
	'-f',
	'f32le',
	'-ar',
	String(rate),
	'-ac',
	'1',
	'-i',
	folder + 'mix.raw',
	'-vf',
	'scale=960:400,pad=960:540:0:55:0x0F141D,ass=' + folder + 'show.ass,fps=24',
	'-t',
	String(clock),
	'-c:v',
	'libx264',
	'-crf',
	'16',
	'-pix_fmt',
	'yuv420p',
	'-c:a',
	'aac',
	'-movflags',
	'+faststart',
	output,
);
ff('-i', output, '-map', '0:v', '-map', '0:a', '-f', 'null', '-');
console.log(output, clock);
