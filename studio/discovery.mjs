import {blocTrials} from '../src/scripts/studio-bloc.ts';
import {partnersTrials} from '../src/scripts/studio-partners-reveal.ts';
import { singleCardTrials } from '../src/scripts/studio-bin.ts';
import { continuityTrials } from '../src/scripts/studio-chamber.ts';
import { spectrumTrials } from '../src/scripts/studio-spectrum.ts';
import { pactRoomTrials } from '../src/scripts/studio-pact-room.ts';
import { tableShowTrials } from '../src/scripts/studio-table-show.ts';
import { doubleTrials } from '../src/scripts/studio-double.ts';
import { retortTrials } from '../src/scripts/studio-retort.ts';
import { reliefTrials } from '../src/scripts/studio-relief.ts';
import { pondTrials } from '../src/scripts/studio-pond.ts';
import { ticketTrials } from '../src/scripts/studio-ticket.ts';
import { crossTrials,crossEdit,drawCross } from '../src/scripts/studio-cross.ts';
import { openingTrials } from '../src/scripts/studio-openings.ts';
import { listenerTrials } from '../src/scripts/studio-listener.ts';
import {reversalTrials} from '../src/scripts/studio-reversal.ts';
import { courtTrials } from '../src/scripts/studio-night-court.ts';
import { tableTrials } from '../src/scripts/studio-orbit-release.ts';
import { dimmerTrials } from '../src/scripts/studio-dimmer-release.ts';
import {seerEdition,drawSeer} from '../src/scripts/studio-seer.ts';
import fs from 'node:fs';
import {reactionTrials} from '../src/scripts/studio-parallels.ts';
import {pressureTrials,stagePressure,drawPressure} from '../src/scripts/studio-pressure.ts';
import { refrainTrials,refrainEdition,drawRefrain } from '../src/scripts/studio-refrain.ts';
import { echoTrials } from '../src/scripts/studio-echo.ts';
import { duetTrials } from '../src/scripts/studio-duet-review.ts';
import { discoverStories } from '../src/scripts/studio-discovery.ts';
import { hearing, drawHearing } from '../src/scripts/studio-hearing.ts';
import { pending as scheduled } from '../src/scripts/studio-queue.ts';
import { read, line, ff } from './capture.mjs';
import { encode } from './encode.mjs';
import { dissentTrials } from '../src/scripts/studio-dissent.ts';
import { midwayTrials } from '../src/scripts/studio-midway.ts';
import { retakeTrials } from '../src/scripts/studio-retake.ts';

export function pending(root = 'exports/studio') {
	const trials = dissentTrials();
    trials.push(...partnersTrials(root),...blocTrials(root));
    trials.push(...ticketTrials(root));
    trials.push(...crossTrials(line));
    trials.push(...courtTrials(root),...reversalTrials(root));
    trials.push(...listenerTrials(root));
    trials.push(...pondTrials(root));
    trials.push(...reliefTrials(root), ...continuityTrials(root));
    trials.push(...retortTrials(root));
    trials.push(...doubleTrials(root));
    trials.push(...tableShowTrials(root));
    trials.push(...pactRoomTrials(root));
    trials.push(...spectrumTrials(root), ...singleCardTrials(root));
    trials.push(...openingTrials(root));
    trials.push({
        id: 'word-flip', asset: 'archive/word-flip', after: 'word-replay', impact: 67,
        hypothesis: 'Can the replay card and caption land together without revealing the answer in advance?',
    });
    trials.push({
        id: 'word-perfect', asset: 'archive/word-perfect', after: 'word-race-broadcast', impact: 65,
        hypothesis: 'Can Gemini’s six-for-six boast and a moving shot across the remaining words make a perfect run feel vulnerable?',
    });
    trials.push(...tableTrials(root));
    trials.push(...dimmerTrials(root));
	trials.push(...reactionTrials());
	trials.push(...pressureTrials(line));
	trials.push(...refrainTrials(line));
	trials.push(...duetTrials(root));
	trials.push(...echoTrials(line));
	trials.push(...retakeTrials());
	trials.push(...midwayTrials(trials, 'data/games', root));
	for (const story of discoverStories()) {
		const id = 'hearing-b-' + story.source.slice(0, 8);
		const source = read('data/games/' + story.source + '.json');
		try {
			for (const seq of [
				story.confession,
				story.protest,
				story.threat,
				story.retort,
				story.retaliation,
				story.payoff,
			]) {
				if (seq) line(seq, source);
			}
		} catch {
			continue;
		}
		trials.push({
			id,
			asset: 'archive/' + id,
			story,
			impact: 8,
			hypothesis: 'An accusation survives the witness. Track the same evidence across both eliminations.',
		});
		trials.push({
			id: id + '-edit',
			asset: 'archive/' + id + '-edit',
			story,
			impact: 9,
			hypothesis: 'Remove procedural detail before the retaliation. Check whether the threat still has a cause.',
			after: id,
			trigger: 'late-retaliation',
		});
		trials.push({
			id: id + '-jury',
			asset: 'archive/' + id + '-jury',
			story,
			impact: 9,
			hypothesis: 'Name the target, conceal team colors and give the witness the last word.',
			after: id + '-edit',
		});
	}
	return scheduled(root, trials);
}

export async function produceHearing(task) {
	const game = read('data/games/' + task.story.source + '.json');
	const refrain = task.asset.startsWith('archive/refrain-');
	const pressure = task.asset.startsWith('archive/pressure-');
	const seer = task.asset.startsWith('archive/seer-');
    const cross=task.id.startsWith('cross-');
    const film = cross ? crossEdit(game,line,task.id.endsWith('-brief')) : seer ? seerEdition(game,task.id) : pressure ? stagePressure(game,line,/-(cut|dodge)$/.test(task.id),task.id.endsWith('-dodge')) : refrain ? refrainEdition(game,line,task.id) :
		hearing(task.story, game.events, (seq) => line(seq, game), !!task.after, task.id.endsWith('-jury'));
	const path = 'exports/studio/' + task.asset;
	fs.mkdirSync('exports/studio/archive', { recursive: true });
	const samples = new Float32Array(Math.ceil(44100 * film.clock));
	for (const beat of [...film.timeline,...(refrain || pressure || seer ? film.commentary ?? [] : [])]) {
		const host = (refrain || pressure || seer) && beat.file;
		if (!beat.id && !host) continue;
		const sound = ff(
			'-i',
			host ? 'exports/studio/'+(seer?'seer/':pressure?'pressure/':'discard/')+beat.file : 'data/voice/' + beat.id + '.mp3',
			'-ss',
			String(beat.offset),
			'-t',
			String(beat.duration),
			'-ac',
			'1',
			'-ar',
			'44100',
			'-f',
			'f32le',
			'-',
		);
		const data = new Float32Array(sound.buffer, sound.byteOffset, sound.length / 4);
		const gain = Math.min(2, 0.13 / Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length));
		for (let i = 0; i < data.length; i++)
			samples[Math.round(44100 * beat.t) + i] = data[i] * gain * Math.min(1, i / 200, (data.length - i) / 320);
	}
	for (let i = 0; i < samples.length; i++) {
		const t = i / 44100,
			beat = t % 0.66;
		const bass = 0.05 * Math.sin(2 * Math.PI * beat * 73.42) * Math.exp(-beat * 7);
		samples[i] = Math.tanh(samples[i] + bass);
	}
	fs.writeFileSync(path + '.f32', Buffer.from(samples.buffer));
	fs.writeFileSync(path + '.json', JSON.stringify(film, null, 2));
	await encode(path, film, cross ? drawCross : seer ? drawSeer : pressure ? drawPressure : refrain ? drawRefrain : drawHearing);
}
