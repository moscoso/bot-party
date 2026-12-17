import type { Reversal, PublicEvent } from './studio-discovery';

interface TimedWord {
	text: string;
	startMs: number;
	endMs: number;
}
interface Recording {
	id: string;
	text: string;
	words: TimedWord[];
	duration: number;
}
interface Beat {
	t: number;
	duration: number;
	title: string;
	caption: string;
	speaker: string;
	words: TimedWord[];
	offset: number;
	id?: string;
	seq?: number;
	chapter: number;
}
export interface Hearing {
	source: string;
	clock: number;
	fps: number;
	timeline: Beat[];
	mode: string;
	story: Reversal;
	omitted: number[];
	jury: boolean;
}

/** Cut at a gap between sentences, preserving the unmodified recording. */
function sentences(clip: Recording) {
	const ranges: [number, number][] = [];
	let start = 0;
	for (let i = 0; i < clip.words.length; i++) {
		if (/[.!?]$/.test(clip.words[i].text) || i === clip.words.length - 1) {
			ranges.push([start, i]);
			start = i + 1;
		}
	}
	return ranges;
}

export function hearing(
	story: Reversal,
	events: PublicEvent[],
	lookup: (seq: number) => Recording,
	lean: boolean,
	jury = false,
): Hearing {
	const visible = events.filter((e) => e.visibility.scope === 'public');
	const timeline: Beat[] = [];
	let clock = 0;
	function card(title: string, caption: string, duration: number, chapter: number) {
		timeline.push({ t: clock, duration, title, caption, speaker: 'EDITORIAL', words: [], offset: 0, chapter });
		clock += duration;
	}
	function speech(seq: number, title: string, chapter: number, anchor?: RegExp, throughEnd = false) {
		const event = visible.find((e) => e.seq === seq);
		const clip = lookup(seq);
		if (!event?.data.playerId || event.data.text !== clip.text) throw Error('Unverified speech');
		let first = 0,
			last = clip.words.length - 1;
		if (lean && anchor) {
			const range = sentences(clip).find(([a, b]) =>
				anchor.test(
					clip.words
						.slice(a, b + 1)
						.map((w) => w.text)
						.join(' '),
				),
			);
			if (range) {
				first = range[0];
				if (!throughEnd) last = range[1];
			}
		}
		const offset = first ? (clip.words[first - 1].endMs + clip.words[first].startMs) / 2000 : 0;
		const end =
			last + 1 === clip.words.length
				? clip.duration / 1000
				: (clip.words[last].endMs + clip.words[last + 1].startMs) / 2000;
		timeline.push({
			t: clock,
			duration: end - offset,
			offset,
			title,
			chapter,
			seq,
			id: clip.id,
			speaker: event.data.playerId,
			caption: '',
			words: clip.words.slice(first, last + 1),
		});
		clock += end - offset + 0.22;
	}
	const president = visible.find((e) => e.seq === story.retaliation)!.data.playerId;
	const accused = visible.find((e) => e.seq === story.confession)!.data.playerId;
	card(
		jury ? 'WHO KILLED BLUE?' : 'ON THE RECORD',
		jury ? 'Blue helps Liberals. F means Fascist. L means Liberal.' : 'Liberals need blue. Fascists need red.',
		3.25,
		0,
	);
	speech(story.confession, 'THE ADMISSION', 1, /discard/i);
	speech(story.protest, 'THE WITNESS', 2, /threw|discard/i, true);
	card(
		'LATER IN THE GAME',
		jury
			? 'Now the witness takes aim at President ' + president + '.'
			: 'The witness challenges another president.',
		2.6,
		3,
	);
	speech(story.threat, 'THE THREAT', 3, /execut|first target/i);
	if (story.retort && !lean) speech(story.retort, 'THE GALLERY', 3);
	speech(story.retaliation, jury ? 'THE PRESIDENT REPLIES' : 'WITNESS ELIMINATED', 4);
	card(
		jury ? 'WITNESS KILLED' : 'NEXT GOVERNMENT',
		jury
			? 'A new president gets one shot. Remember ' + accused + '?'
			: 'Someone remembered the discarded blue card.',
		2.7,
		5,
	);
	speech(story.payoff, 'THE DECIDING MOVE', 5);
	const conclusion = story.reveals.map((seq) => visible.find((e) => e.seq === seq)!.data);
	card('CARDS UP', conclusion.map((e) => e.playerId + '  /  ' + e.role).join('  ·  '), 5, 6);
	const result = visible.find((e) => e.type === 'game.ended')?.data as { reason?: string } | undefined;
	const ending = visible.find((e) => e.type === 'game.ended')?.data as { winningTeams?: string[] };
	if (result?.reason)
		card(jury && ending.winningTeams?.includes('liberal') ? 'LIBERALS WIN' : 'FINAL RESULT', result.reason, 3.5, 6);
	if (jury && lookup(story.protest).text.includes('Nobody bins blue.'))
		speech(story.protest, 'REPLAY  /  THE WITNESS', 7, /Nobody bins blue/);
	return {
		source: story.source,
		jury,
		timeline,
		fps: 18,
		clock,
		mode: 'Public game audio excerpts with editorial chapter cards',
		story,
		omitted: visible.filter((e) => !timeline.some((t) => t.seq === e.seq)).map((e) => e.seq),
	};
}

export function drawHearing(frame: number, film: Hearing) {
	const canvas = document.querySelector('canvas')!;
	const ctx = canvas.getContext('2d')!;
	const t = frame / film.fps;
	const beat = [...film.timeline].reverse().find((b) => b.t <= t)!;
	const elapsed = t - beat.t;
	const paper = '#f3e9cc',
		ink = '#18212b',
		scarlet = '#ba3526',
		blue = '#27559b';
	function box(x: number, y: number, w: number, h: number, color: string) {
		ctx.fillStyle = color;
		ctx.fillRect(x, y, w, h);
	}
	function text(value: string, x: number, y: number, size: number, color: string, width = 850, font = 'Consolas') {
		ctx.font = 'bold ' + size + 'px ' + font;
		ctx.fillStyle = color;
		ctx.textAlign = 'center';
		ctx.fillText(value, x, y, width);
	}
	box(0, 0, 960, 540, ink);
	box(32, 24, 896, 492, paper);
	for (let y = 120; y < 495; y += 34) box(62, y, 836, 1, '#cfcab5');
	box(62, 46, 836, 4, ink);
	text('BOT PARTY    /    ARCHIVE ' + film.source.slice(0, 8).toUpperCase(), 250, 82, 18, ink, 370);
	text('EDITED GAME AUDIO', 765, 82, 18, scarlet);
	box(62, 100, 836, 2, ink);
	if (!beat.seq) {
		text(beat.title, 480, 225, 65, ink, 808, 'Georgia');
		box(422, 258, 116, 7, scarlet);
		text(beat.caption, 480, 340, 30, ink, 815);
		text('SOCIAL DEDUCTION    /    THE HEARING', 480, 464, 18, blue);
	} else {
		const active = Math.max(0, beat.words.filter((w) => w.startMs <= 1000 * (elapsed + beat.offset)).length - 1);
		const group = Math.floor(active / 8) * 8;
		const phrase = beat.words.slice(group, group + 8);
		text(beat.title, 480, 152, 24, ink);
		ctx.save();
		ctx.translate(480, 235);
		ctx.rotate(-0.04);
		const scale = 1 + Math.exp(-elapsed * 15) * 0.24;
		ctx.scale(scale, scale);
		const color = film.jury ? ink : beat.chapter === 1 || beat.chapter === 4 ? scarlet : blue;
		box(-170, -53, 340, 105, color);
		text(beat.speaker, 0, 21, 58, paper);
		ctx.restore();
		const rows = phrase.length > 5 ? [phrase.slice(0, 4), phrase.slice(4)] : [phrase];
		rows.forEach((row, i) => text(row.map((w) => w.text).join(' '), 480, 360 + 47 * i, 37, ink, 810, 'Georgia'));
		text('EXHIBIT ' + beat.seq, 155, 479, 18, ink);
		for (let i = 0; i < 52; i++) {
			const height = 4 + Math.abs(Math.sin(i * 4.7 + t * 11)) * 12;
			box(300 + i * 7, 475 - height / 2, 4, height, ink);
		}
		text('●  REC', 831, 479, 18, scarlet);
	}
	return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}
