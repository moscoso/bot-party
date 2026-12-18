import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import type { DuelGame } from './studio-duel-search.ts';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';

interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
interface Cue {
    playerId: string;
    seq: number;
    text: string;
    start: number;
    duration: number;
    words: Word[];
}
const root = 'exports/studio';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string | URL) => createHash('sha256').update(readFileSync(file)).digest('hex');

// A question is a candidate, not a measurement of tension or audience interest.
export function delayedChallenge(game: DuelGame, timeline: Cue[]) {
    const previous = new Set<string>();
    for (const cue of timeline) {
        if (!cue.seq || !cue.playerId || !Array.isArray(cue.words) || !Number.isFinite(cue.start)) continue;
        const event = game.events.find(
            (e) => e.seq === cue.seq && e.visibility.scope === 'public' && e.type === 'player.spoke',
        );
        if (!event || event.data.playerId !== cue.playerId || !cue.text || !event.data.text?.includes(cue.text))
            continue;
        if (cue.words.map((w) => w.text).join(' ') !== cue.text) continue;
        const addressed = cue.words.slice(0, 6).find((w) => previous.has(w.text.replace(/[.,:!?]$/, '')));
        if (
            addressed &&
            cue.start >= 6 &&
            cue.start < 35 &&
            /\b(problem|impossible|contradict\w*|wrong|lying|liar|inconsistent|explain|disagree|false|suspicious)\b/i.test(
                cue.text,
            )
        ) {
            const target = addressed.text.replace(/[.,:!?]$/, '');
            if (target !== cue.playerId)
                return {
                    seq: cue.seq,
                    index: 0,
                    at: cue.start,
                    target,
                    speaker: cue.playerId,
                    frame: Math.ceil(cue.start * 24),
                };
        }
        for (const [index, word] of cue.words.entries()) {
            const target = word.text.replace(/[,:]$/, '');
            if (!previous.has(target) || target === cue.playerId || !/[:,]$/.test(word.text)) continue;
            const end = cue.words.slice(index, index + 17).find((w) => /[.?!]$/.test(w.text));
            if (!end?.text.endsWith('?')) continue;
            const at = cue.start + word.startMs / 1000;
            if (at < 6 || at > 35 || (index && word.startMs - cue.words[index - 1].endMs < 180)) continue;
            return { seq: cue.seq, index, at, target, speaker: cue.playerId, frame: Math.floor((at - 0.14) * 24) };
        }
        previous.add(cue.playerId);
    }
}

export function scanOpenings() {
    const rows = [];
    const games = new Map<string, DuelGame>();
    for (const id of readdirSync(root + '/cycles').sort()) {
        const report = join(root, 'cycles', id, 'report.json');
        if (!existsSync(report)) continue;
        const { asset, source, sha256 } = read(report);
        if (!/^[a-f0-9-]{36}$/.test(source) || !/^[a-z]+\/[a-z0-9-]+$/.test(asset)) continue;
        const file = join(root, asset + '.json');
        const replay = join('data/games', source + '.json');
        if (!existsSync(file) || !existsSync(replay)) continue;
        const edit = read(file);
        if (!Array.isArray(edit.timeline) || edit.source !== source) continue;
        if (!games.has(source)) games.set(source, read(replay));
        const game = games.get(source)!;
        rows.push({
            id,
            source,
            sha256,
            editHash: hash(file),
            candidate: delayedChallenge(game, edit.timeline) ?? null,
        });
    }
    const folder = root + '/openings/' + hash(new URL(import.meta.url)).slice(0, 16);
    mkdirSync(folder, { recursive: true });
    const result = JSON.stringify(rows, null, 2);
    const file = folder + '/' + createHash('sha256').update(result).digest('hex').slice(0, 16) + '.json';
    if (!existsSync(file)) writeFileSync(file, result, { flag: 'wx' });
    return { rows, file };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { rows, file } = scanOpenings();
    console.log(
        file,
        rows.length,
        rows.filter((r) => r.candidate).map((r) => [r.id, r.candidate?.seq]),
    );
}

const parents: Record<string, string> = {
    'opening-defense': 'discard-names',
    'opening-accusation': 'discard-names',
    'opening-retort': 'showdown-reaction',
};

export function openingTrials(directory: string) {
    const trials = [];
    for (const [id, after] of Object.entries(parents)) {
        if (id === 'opening-defense') {
            const parent = join(directory, 'cycles', 'opening-accusation');
            const notes = join(parent, 'producer.json');
            const report = join(parent, 'report.json');
            if (!existsSync(notes) || !existsSync(report)) continue;
            const review = read(notes);
            if (
                review.role !== 'producer' ||
                !review.hash ||
                review.hash !== read(report).sha256 ||
                !Array.isArray(review.recommendations) ||
                !review.recommendations.some(
                    (line: unknown) => typeof line === 'string' && /admission.*replay/i.test(line),
                )
            )
                continue;
        }
        const report = join(directory, 'cycles', after, 'report.json');
        if (!existsSync(report) || existsSync(join(directory, 'cycles', id, 'report.json'))) continue;
        const prior = read(report);
        if (prior.id !== after || prior.asset !== 'match/' + after || !/^[a-f0-9-]{36}$/.test(prior.source))
            continue;
        const sheet = join(directory, prior.asset + '.json');
        if (!existsSync(sheet)) continue;
        const game = read('data/games/' + prior.source + '.json');
        const hit = delayedChallenge(game, read(sheet).timeline);
        if (!hit) continue;
        trials.push({
            id,
            after,
            asset: 'archive/' + id,
            impact: 64,
            baseline: prior.sha256,
            editHash: hash(sheet),
            story: { source: game.id, hit },
            hypothesis:
                id === 'opening-defense'
                    ? 'Can an earlier admission answer the opening question without slowing the confrontation?'
                    : id === 'opening-accusation'
                      ? 'Does starting on the named accusation explain the dispute without opening jargon?'
                      : 'Does moving intervening testimony to the counterclaim preserve the joke and the evidence?',
        });
    }
    return trials;
}

type Opening = ReturnType<typeof openingTrials>[number];
interface Segment {
    first: number;
    last?: number;
    earlier?: boolean;
}

// Cut between words, keeping the original recording on both sides of the replay.
export function splitQuestion(cue: Cue, replaySeconds: number) {
    const index = cue.words.findIndex(
        (word, i) => word.text.endsWith('?') && cue.words[i + 1]?.startMs - word.endMs >= 600,
    );
    assert(index >= 0, 'No suitable question pause');
    const frame = Math.round(((cue.words[index].endMs + cue.words[index + 1].startMs) * 24) / 2000);
    const seconds = frame / 24;
    const before = cue.words.slice(0, index + 1);
    const after = cue.words.slice(index + 1).map((w) => ({
        ...w,
        startMs: Math.round(w.startMs - seconds * 1000),
        endMs: Math.round(w.endMs - seconds * 1000),
    }));
    return {
        frame,
        first: { ...cue, words: before, text: before.map((w) => w.text).join(' '), duration: seconds },
        last: {
            ...cue,
            words: after,
            text: after.map((w) => w.text).join(' '),
            start: seconds + replaySeconds,
            duration: cue.duration - seconds,
        },
    };
}

export function planOpening(task: Opening) {
    assert.equal(parents[task.id], task.after);
    const input = root + '/match/' + task.after;
    assert.equal(hash(input + '.mp4'), task.baseline);
    assert.equal(hash(input + '.json'), task.editHash);
    const prior = read(input + '.json');
    assert.equal(prior.source, task.story.source);
    const game: DuelGame = read('data/games/' + prior.source + '.json');
    const cues: Cue[] = prior.timeline;
    const hit = delayedChallenge(game, cues);
    assert(hit);
    assert.deepEqual(hit, task.story.hit);
    const direct = task.id !== 'opening-retort';
    let segments: Segment[];
    if (direct) {
        assert.equal(hit.seq, 367);
        assert.equal(hit.index, 7);
        segments = [{ first: hit.frame }];
    } else {
        assert.deepEqual(
            cues.slice(0, 6).map((c) => c.seq),
            [67, 73, 79, 90, 97, 97],
        );
        const gapBefore = (n: number) => {
            const end = cues[n - 1].start + cues[n - 1].duration;
            assert(cues[n].start - end > 0.1);
            return Math.round((end + cues[n].start) * 12);
        };
        const first = gapBefore(1),
            reply = gapBefore(3),
            challenge = gapBefore(5);
        segments = [
            { first: 0, last: first },
            { first: reply, last: challenge },
            { first, last: reply, earlier: true },
            { first: challenge },
        ];
    }
    let offset = direct ? hit.frame / 24 : 0;
    const timeline = [];
    let cursor = 0;
    for (const segment of segments) {
        for (const cue of cues) {
            if (cue.start * 24 >= (segment.last ?? Infinity) || (cue.start + cue.duration) * 24 <= segment.first)
                continue;
            const start = cursor + cue.start - segment.first / 24;
            if (start < -0.05) {
                assert(direct && cue.seq === hit.seq);
                const words = cue.words.slice(hit.index).map((w) => ({
                    ...w,
                    startMs: Math.round(w.startMs + start * 1000),
                    endMs: Math.round(w.endMs + start * 1000),
                }));
                timeline.push({
                    ...cue,
                    start: 0,
                    duration: cue.duration + start,
                    words,
                    text: words.map((w) => w.text).join(' '),
                });
            } else timeline.push({ ...cue, start });
        }
        if (segment.last) cursor += (segment.last - segment.first) / 24;
    }
    assert.equal(timeline.length, cues.length - Number(direct));
    if (task.id === 'opening-defense') {
        const end = Math.floor(cues[1].start * 24);
        const length = end / 24;
        const admission = cues[0];
        assert.equal(admission.seq, 361);
        assert(admission.start + admission.words.at(-1)!.endMs / 1000 < length);
        const { frame, first, last } = splitQuestion(timeline[0], length);
        assert.equal(first.words.length, 14);
        for (const cue of timeline.slice(1)) cue.start += length;
        timeline.splice(
            0,
            1,
            first,
            { ...admission, start: first.duration + admission.start, duration: length - admission.start },
            last,
        );
        segments = [
            { first: hit.frame, last: hit.frame + frame },
            { first: 0, last: end, earlier: true },
            { first: hit.frame + frame },
        ];
        offset -= length;
    }
    for (const cue of timeline) {
        const e = game.events.find((e) => e.seq === cue.seq && e.visibility.scope === 'public');
        assert(e && e.data.playerId === cue.playerId && e.data.text?.includes(cue.text));
    }
    return {
        source: game.id,
        clock: prior.clock - offset,
        segments,
        timeline,
        input,
        baseline: task.baseline,
        editHash: task.editHash,
        mode:
            task.id === 'opening-defense'
                ? 'Question, marked replay of the original draw claim, then the rest of the objection. Omit the initial acknowledgment.'
                : direct
                  ? 'Public challenge first. Omit first speech and acknowledgment. Retain earlier nomination and commentary.'
                  : 'Move two public claims into a labeled replay before the challenge. Preserve all dialogue.',
        omitted: task.id === 'opening-accusation' ? [...prior.omitted, cues[0].seq] : prior.omitted,
        commentary: prior.commentary.map((c: { start: number }) => ({ ...c, start: c.start - offset })),
    };
}

export function renderOpening(task: Opening) {
    const edit = planOpening(task);
    const output = root + '/' + task.asset;
    const graph: string[] = [];
    const order: string[] = [];
    for (const [i, s] of edit.segments.entries()) {
        const { line, events } = orbitSubtitles();
        const subtitle = output + '-' + i + '.ass';
        const videoEnd = s.last ? ':end_frame=' + s.last : '';
        const audioEnd = s.last ? ':end=' + s.last / 24 : '';
        let captions = '';
        if (task.id !== 'opening-retort' && !s.earlier) {
            const cue = edit.timeline[i];
            const breaks =
                i === 2
                    ? [0, 3, cue.words.length]
                    : [0, 1, 9, 14, 17].filter((n) => n < cue.words.length).concat(cue.words.length);
            for (let j = 0; j < breaks.length - 1; j++) {
                const from = breaks[j],
                    to = breaks[j + 1];
                line(
                    from ? cue.words[from].startMs / 1000 : 0,
                    cue.words[to] ? cue.words[to].startMs / 1000 : cue.duration,
                    'Line',
                    cue.words
                        .slice(from, to)
                        .map((w) => w.text)
                        .join(' '),
                );
            }
            captions =
                ',drawbox=x=0:y=447:w=iw:h=93:color=0x091b22:t=fill:enable=lt(t\\,' +
                cue.duration +
                '),ass=' +
                subtitle;
        }
        if (s.earlier) {
            if (task.id === 'opening-defense') {
                line(0, 11, 'Title', 'EARLIER    /    GPT-2 EXPLAINS THE DRAW');
                captions = ',drawbox=x=0:y=0:w=iw:h=42:color=0x0f141d:t=fill,ass=' + subtitle;
            } else {
                line(0, 7, 'Title', 'EARLIER    /    THE TWO GPT CLAIMS');
                captions = ',drawbox=x=0:y=0:w=iw:h=50:color=0x0f141d:t=fill,ass=' + subtitle;
            }
        }
        assert(
            events.every((event) => !/NaN|Infinity/.test(event)),
            'Invalid caption time',
        );
        if (captions) writeFileSync(subtitle, events.join('\n'));
        graph.push(
            '[0:v]fps=24,trim=start_frame=' +
                s.first +
                videoEnd +
                ',setpts=PTS-STARTPTS' +
                captions +
                '[v' +
                i +
                ']',
        );
        graph.push('[0:a]atrim=start=' + s.first / 24 + audioEnd + ',asetpts=PTS-STARTPTS[a' + i + ']');
        order.push('[v' + i + '][a' + i + ']');
    }
    graph.push(order.join('') + 'concat=n=' + order.length + ':v=1:a=1[v][a]');
    ff(
        '-i',
        edit.input + '.mp4',
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-r',
        '24',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

export function verifyOpening(task: Opening) {
    const edit = planOpening(task);
    const output = root + '/' + task.asset;
    assert.deepEqual(read(output + '.json'), JSON.parse(JSON.stringify(edit)));
    const count = (path: string) =>
        ff('-i', path + '.mp4', '-vf', 'scale=1:1', '-pix_fmt', 'gray', '-vsync', '0', '-f', 'rawvideo', '-')
            .length;
    const restored = task.id === 'opening-defense' ? edit.segments[1].last! : 0;
    assert.equal(count(output), count(edit.input) - edit.segments[0].first + restored);
}
