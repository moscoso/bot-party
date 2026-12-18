import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const parent = 'court-216836d8';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const fps = 10;
interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
type Line = (seq: number, game: DuelGame) => { id: string; text: string; duration: number; words: Word[] };

export function reversalEdit(line: Line) {
    const baseline = read(root + 'archive/' + parent + '.json');
    assert.equal(baseline.source, '216836d8-aa40-4e4d-91b7-93bf7cba6d62');
    const game: DuelGame = read('data/games/' + baseline.source + '.json');
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const cast = ['Claude-3', 'Claude-1', 'GPT-2', 'GPT-1'].map((name, i) => {
        const reveal = events.find((e) => e.type === 'player.revealed' && e.data.playerId === name)!;
        assert.equal(reveal.data.role, ['Minion', 'Villager', 'Werewolf', 'Seer'][i]);
        return {
            name,
            model: game.seats.find((s) => s.id === name)!.model,
            role: reveal.data.role!,
            reveal: reveal.seq,
            front: ['SAYS SEER', 'SAYS SEER', 'DOUBTS IT', 'CHALLENGE'][i],
        };
    });
    const tally = events.find((e) => e.type === 'vote.tallied')!;
    assert.deepEqual(tally.data.counts, { 'Claude-1': 5, 'GPT-2': 3 });
    assert.equal(tally.data.outcome, 'Claude-1 dies');
    const deck = events.find((e) => e.seq === 18)!.data as { entries: { key: string; value: string }[] };
    assert(
        deck.entries
            .find((e) => e.key === 'deck')!
            .value.split(', ')
            .includes('Seer'),
    );
    assert.equal((events.find((e) => e.seq === 568)!.data as { detail: string }).detail, 'dealt Seer');
    let clock = 0.32;
    const selections = [
        [196, 0, 15, 0],
        [248, 0, 11, 1],
        [269, 0, 13, 2],
        [450, 41, 50, 1],
        [486, 0, -1, 2],
        [503, 0, -1, 3],
    ];
    const timeline = selections.map(([seq, first, last, seat]) => {
        const e = events.find((row) => row.seq === seq)!;
        assert(['player.spoke', 'player.reacted'].includes(e.type));
        assert.equal(e.data.playerId, cast[seat].name);
        const voice = line(seq, game);
        assert.equal(e.data.text, voice.text);
        assert(/^[0-9a-f]{24}$/.test(voice.id));
        const all = voice.words;
        assert.equal(all.map((w) => w.text).join(' '), voice.text);
        const end = last < 0 ? all.length : last;
        const offset = first ? (all[first - 1].endMs + all[first].startMs) / 2000 : 0;
        const stop = end === all.length ? voice.duration / 1000 : (all[end - 1].endMs + all[end].startMs) / 2000;
        const duration = stop - offset;
        const words = all.slice(first, end);
        const t = clock;
        clock += duration + 0.23;
        return {
            seq,
            seat,
            speaker: cast[seat].name,
            id: voice.id,
            offset,
            duration,
            t,
            first,
            end,
            words,
            text: words.map((w) => w.text).join(' '),
        };
    });
    const host: { audio: string; offset: number; duration: number; t: number; text: string; delay: number }[] =
        baseline.host.map((h: { audio: string; delay: number; hash: string; text: string }) => {
            assert(/^alibi\/[a-f0-9]+\.wav$/.test(h.audio) && hash(root + h.audio) === h.hash);
            return { ...h, t: clock + h.delay, offset: 0, duration: h.delay < 1 ? 1.92 : 3.52 };
        });
    return {
        source: game.id,
        cast,
        timeline,
        host,
        clock: clock + 8.35,
        ballotAt: clock,
        tally: tally.seq,
        fps,
        linear: true,
        mode: 'Public excerpts in chronological order. Synthetic voices. Staged gestures, challenge button and summaries. Four speakers from eight seats.',
    };
}
type Edit = ReturnType<typeof reversalEdit>;
function sound(edit: Edit) {
    const rate = 24000;
    const mix = new Float32Array(Math.ceil(edit.clock * rate));
    for (const cue of [...edit.timeline, ...edit.host]) {
        const file = 'audio' in cue ? root + cue.audio : 'data/voice/' + cue.id + '.mp3';
        const data = ff(
            '-i',
            file,
            '-ss',
            String(cue.offset),
            '-t',
            String(cue.duration),
            '-ar',
            String(rate),
            '-ac',
            '1',
            '-f',
            'f32le',
            '-',
        );
        const pcm = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
        const gain = Math.min(2, 0.125 / Math.sqrt(pcm.reduce((sum, s) => sum + s * s, 0) / pcm.length));
        for (let i = 0; i < pcm.length; i++)
            mix[Math.round(cue.t * rate) + i] = Math.tanh(pcm[i] * gain * Math.min(1, i / 160, (pcm.length - i) / 160));
    }
    return mix;
}
export function stageReversal(edit: Edit, index: number, audio: Float32Array) {
    const t = index / fps;
    const ease = (start: number, length = 0.36) => {
        const u = Math.max(0, Math.min(1, (t - start) / length));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, r = 0.32) => ease(a, r) - ease(b, r);
    const cue = edit.timeline.filter((c) => c.t <= t).at(-1) ?? edit.timeline[0];
    const age = t - cue.t;
    const mark = (n: number, k: number) =>
        edit.timeline[n].t + edit.timeline[n].words[k].startMs / 1000 - edit.timeline[n].offset;
    const shift = mark(4, 4),
        doubt = mark(2, 12),
        challenge = edit.timeline[5].t;
    const ballot = edit.ballotAt,
        show = ballot + 3;
    const press = beat(challenge + 0.19, challenge + 0.42, 0.12);
    const touch = beat(challenge - 0.27, challenge + 0.55, 0.37);
    const snap = beat(challenge + 0.33, challenge + 0.94, 0.27);
    const change = beat(shift - 0.29, shift + 0.27, 0.21);
    const strike = beat(ballot + 0.34, ballot + 1.29);
    const accent = Math.max(
        ...cue.words
            .filter((w) => /[?!.,;:]$/.test(w.text))
            .map((w) => beat(w.startMs / 1000 - cue.offset - 0.26, w.endMs / 1000 - cue.offset, 0.27)),
        0,
    );
    let energy = 0;
    for (let j = index * 2400; j < Math.min(audio.length, (index + 1) * 2400); j++) energy += audio[j] ** 2;
    const voice = Math.min(1, Math.sqrt(energy / 2400) * 6.5);
    const actors = edit.cast.map((p, i) => {
        const active = cue.seat === i && age >= 0 && age < cue.duration;
        const sign = i < 2 ? 1 : -1;
        const toward = active ? sign : Math.sign(cue.seat - i);
        const emphasis = active ? accent : 0;
        const recoil = i === 2 ? snap : i === 1 ? change : 0;
        const favor = i === 0 || i === 2 ? 1 : 0;
        const win = favor * ease(show + 0.75 + i * 0.12);
        const lose = (1 - favor) * ease(ballot + 0.49 + i * 0.13);
        const blink = Math.pow(Math.max(0, Math.cos(2.01 * t + i * 1.54)), 108);
        const look = t > ballot ? sign * 0.21 : toward * 0.51;
        const talk = active ? voice : 0;
        const board = ease([mark(0, 4), mark(1, 3), doubt, challenge + 0.35][i]) - (i === 2 ? change : 0);
        return {
            board,
            flip: ease(show - 0.3, 0.63),
            yaw: look + 0.14 * sign * emphasis,
            shift: toward * 0.112 * emphasis + 0.16 * recoil,
            look: look * 0.137,
            lean: 0.16 * emphasis + 0.11 * Number(active) - 0.15 * recoil,
            pitch: 0.04 * Math.sin(t * 4 + i) + 0.17 * strike + 0.16 * lose - 0.1 * win,
            roll: sign * (0.16 * emphasis + 0.06 * Math.sin(t * 2.6 + i)) + 0.19 * recoil,
            bob: 0.016 * Math.sin(t * 3 + i) + 0.05 * talk + 0.06 * recoil - 0.08 * lose + 0.08 * win,
            eyes: (1 - 0.9 * blink) * (1 + 0.35 * recoil - 0.21 * emphasis),
            raise: 0.058 * recoil,
            angle: -0.27 * emphasis + 0.24 * lose,
            speech: talk + 0.46 * recoil,
            smile: 0.018 + 0.07 * win - 0.071 * lose - 0.045 * recoil,
            inner: Math.max(0.81 * emphasis, 0.87 * win, 0.67 * strike),
            outer: Math.max(0.55 * recoil, 0.64 * lose, 0.64 * win),
        };
    });
    // Keep the witness and the person being challenged on the same side of each cut.
    const position = [-2.565, -0.855, 0.855, 2.565][cue.seat];
    let camera = [0.63 * Math.sin(t * 0.3), -10.33, 2.39],
        aim = [0, 0, 0.91];
    if (t < ballot) {
        const pair = cue.seq === 196 || cue.seq === 503;
        const x = pair ? position * 0.67 : 0;
        camera = [x * 0.68, -6.94 + 0.28 * Math.sin(t * 0.5), 2.18];
        aim = [x, 0, 0.91];
        if (cue.seq === 486 && age > 4.8 && age < 9.45) {
            camera = [-0.65, -4.34, 1.75];
            aim = [0.88, 0, 1.22];
        }
    }
    return {
        actors,
        camera,
        aim,
        press,
        touch,
        lit: t > challenge + 0.27 && t < ballot,
        opinion: t < shift ? 'DOUBTS IT' : 'CONCRETE',
    };
}

export function prepareReversal(line: Line) {
    const edit = reversalEdit(line),
        audio = sound(edit);
    const frames = Array.from({ length: Math.ceil(edit.clock * fps) }, (_, i) => stageReversal(edit, i, audio));
    const direction = JSON.stringify({ frames, cast: edit.cast });
    const key = createHash('sha256')
        .update(direction)
        .update(hash('studio/night-court.py'))
        .update(hash('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'night-court/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/direction.json', direction);
    writeFileSync(folder + '/mix.f32', Buffer.from(audio.buffer));
    writeFileSync(root + 'night-court/reversal-ready.json', JSON.stringify({ key, count: frames.length }));
    return { folder, edit, frames: frames.length };
}
export function shootReversal(line: Line) {
    const job = prepareReversal(line);
    console.log(
        job.folder,
        job.frames,
        job.edit.timeline.map((c) => [c.t, c.text]),
    );
    execFileSync(
        'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
        [
            '-b',
            '--factory-startup',
            '-t',
            '4',
            '--python-exit-code',
            '1',
            '-P',
            'studio/night-court.py',
            '--',
            job.folder,
        ],
        { stdio: 'inherit', windowsHide: true, timeout: 445000 },
    );
}

// Keep the source timing on the production sheet. A separate list records the
// preview fragments so nobody mistakes the two statements for adjacent turns.
export function reversalVersion(line: Line, teaser: boolean, transfer = false) {
    const original = reversalEdit(line);
    if (transfer) {
        assert(!teaser);
        const game: DuelGame = read('data/games/' + original.source + '.json');
        for (const [seq, name, dealt, role] of [
            [568, 'Claude-1', 'Seer', 'Villager'],
            [567, 'GPT-1', 'Villager', 'Seer'],
        ] as const) {
            const event = game.events.find(e => e.seq === seq && e.visibility.scope === 'public');
            assert.equal(event?.type, 'player.revealed');
            assert.deepEqual(event?.data, { playerId: name, role, detail: 'dealt ' + dealt, team: 'village' });
        }
    }
    const preview = teaser
        ? [
              { seq: 269, from: 14.78, to: 19.18, first: 6, end: 13, label: 'GPT-2    /    EARLIER' },
              { seq: 486, from: 23.1, to: 26.5, first: 0, end: 7, label: 'GPT-2    /    LATER' },
          ]
        : [];
    const extra = preview.reduce((n, c) => n + Math.round(10 * (c.to - c.from)), 0) / 10;
    const timeline = original.timeline.map((c) => ({ ...c, t: c.t + extra }));
    const host = original.host.map((c) => ({ ...c, t: c.t + extra }));
    return {
        ...original,
        ...(transfer ? { transfer: { events: [568, 567], seconds: 3, mode: 'Editorial recap of overnight card changes' } } : {}),
        preview,
        extra,
        timeline,
        host,
        ballotAt: original.ballotAt + extra,
        clock: original.clock + extra,
        mode:
            original.mode + (teaser ? ' Opening preview juxtaposes two excerpts before the chronological replay.' : ''),
    };
}

type Version = ReturnType<typeof reversalVersion>;
function titles(edit: Version) {
    const { events, line } = orbitSubtitles();
    const ballot = edit.ballotAt;
    const bySeq = (seq: number) => edit.timeline.find((c) => c.seq === seq)!;
    let t = 0;
    for (const part of edit.preview) {
        const slice = bySeq(part.seq).words.slice(part.first, part.end);
        const until = t + part.to - part.from;
        line(t, until, 'Title', part.label);
        line(t, until, 'Line', slice.map((w) => w.text).join(' '));
        t = until;
    }
    line(
        edit.extra,
        bySeq(248).t,
        'Title',
        edit.extra
            ? 'REWIND    /    CLAUDE OPUS 5.5    vs    GPT-6 LUNA'
            : 'WEREWOLF    /    CLAUDE OPUS 5.5    vs    GPT-6 LUNA',
    );
    line(bySeq(248).t, bySeq(269).t, 'Title', 'ONE SEER CARD    /    TWO PLAYERS CLAIM IT');
    line(bySeq(269).t, bySeq(450).t, 'Title', 'GPT-2 IS ACCUSED    /    DOES CLAUDE-3 HAVE PROOF?');
    line(bySeq(450).t, bySeq(486).t, 'Title', 'LATER    /    EIGHT PLAYERS WILL VOTE');
    line(bySeq(486).t, bySeq(486).t + 3.3, 'Title', 'GPT-2    /    ON THE SAME CENTER CARDS');
    line(bySeq(486).t + 3.3, bySeq(503).t, 'Title', 'EARLIER: “UNVERIFIABLE”      •      NOW: “CONCRETE”');
    line(bySeq(503).t, ballot, 'Title', 'GPT-1 CHALLENGES GPT-2');
    line(ballot, ballot + 3, 'Title', 'VOTES AGAINST    /    CLAUDE-1   5      GPT-2   3');
    line(ballot + 3, edit.clock, 'Title', 'FINAL CARDS    /    THE WOLVES WIN');
    for (const cue of edit.timeline) {
        let group: Word[] = [];
        for (const [i, w] of cue.words.entries()) {
            group.push(w);
            const text = group.map((word) => word.text).join(' ');
            const next = cue.words[i + 1];
            if (next && text.length + next.text.length < 46 && !(text.length >= 17 && /[.,!?;:]$/.test(w.text)))
                continue;
            assert(!/[{}\\\r\n]/.test(text));
            const at = (word: Word) => cue.t + word.startMs / 1000 - cue.offset - 0.06;
            const start = group[0] === cue.words[0] ? cue.t : at(group[0]);
            line(start, next ? at(next) : cue.t + cue.duration, 'Line', cue.speaker + '    /    ' + text);
            group = [];
        }
    }
    if (edit.transfer) {
        // Keep cards on separate tracks when they cross. The x coordinates
        // correspond to the seat centers in the locked wide shot.
        line(ballot, ballot + 3, 'Line', 'Overnight, the cards switched places.');
        for (const [role, start, end, y, color] of [
            ['SEER', 386, 765, 84, '85DCFF'],
            ['VILLAGER', 765, 386, 140, 'E6E1A4'],
        ] as const) {
            const move = '\\move(' + [start, y, end, y, 880, 1930].join(',') + ')';
            line(ballot, ballot + 3, 'Line', '{\\an5\\fs34\\bord7\\c&H' + color + '&' + move + '}' + role);
        }
        line(ballot + 3, ballot + 6.2, 'Line', 'Claude-1 saw the wolf before GPT-1 got the Seer card.');
    } else {
        line(ballot, ballot + 3, 'Line', 'Claude-1 is out.');
        line(ballot + 3, ballot + 6.2, 'Line', 'Claude-1 started as the Seer. The card moved.');
    }
    line(ballot + 6.2, edit.clock, 'Line', 'Claude-3 was the Minion, helping the wolves.');
    return events.join('\n') + '\n';
}

export function reversalMix(edit: Version, original: Float32Array) {
    const rate = 24000;
    const mix = new Float32Array(Math.ceil(edit.clock * rate));
    let start = 0;
    for (const part of edit.preview) {
        const clip = original.slice(Math.round(part.from * rate), Math.round(part.to * rate));
        for (let i = 0; i < clip.length; i++) mix[start + i] = clip[i] * Math.min(1, i / 100, (clip.length - i) / 250);
        start += clip.length;
    }
    mix.set(original, start);
    // Foley only. A key strike punctuates the challenge, then two clicks
    // connect the visual flip with the public reveal.
    function hit(at: number, freq: number, volume: number) {
        const offset = Math.round(at * rate);
        for (let i = 0; i < rate * 0.29; i++) {
            const t = i / rate;
            const value = Math.sin(2 * Math.PI * t * freq) + 0.4 * Math.sin(2 * Math.PI * t * freq * 2.71);
            mix[offset + i] = Math.max(-0.98, Math.min(0.98, mix[offset + i] + volume * value * Math.exp(-t * 24)));
        }
    }
    hit(edit.timeline[5].t + 0.27, 225, 0.13);
    hit(edit.ballotAt, 119, 0.15);
    hit(edit.ballotAt + 2.93, 387, 0.09);
    hit(edit.ballotAt + 3.24, 579, 0.07);
    return mix;
}

export function assembleReversal(line: Line, teaser: boolean, file: string, previewSeconds = 0, transfer = false) {
    const job = prepareReversal(line);
    const edit = reversalVersion(line, teaser, transfer);
    const { folder } = job;
    if (!previewSeconds) assert(complete(folder, job.frames));
    const captions = file + '.ass';
    writeFileSync(captions, titles(edit));
    const mix = reversalMix(edit, sound(job.edit));
    writeFileSync(file + '.f32', Buffer.from(mix.buffer));
    const inputs = edit.preview.map(
        (p, i) =>
            '[v' +
            i +
            ']trim=start_frame=' +
            Math.round(p.from * fps) +
            ':end_frame=' +
            Math.round(p.to * fps) +
            ',setpts=PTS-STARTPTS[t' +
            i +
            ']',
    );
    const chain = teaser
        ? '[0:v]split=3[v0][v1][main];' + inputs.join(';') + ';[t0][t1][main]concat=n=3:v=1:a=0,'
        : '[0:v]';
    const filter = chain + 'scale=960:450,format=yuv420p,pad=960:576:0:58:0x0f141d,ass=' + captions + '[picture]';
    ff(
        '-framerate',
        String(fps),
        '-i',
        folder + '/%04d.jpg',
        '-f',
        'f32le',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-i',
        file + '.f32',
        '-filter_complex',
        filter,
        '-map',
        '[picture]',
        '-map',
        '1:a',
        ...(previewSeconds ? ['-t', String(previewSeconds)] : []),
        '-r',
        '10',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        file + '.mp4',
    );
    writeFileSync(file + '.json', JSON.stringify(edit, null, 2));
}
import { findShifts } from './studio-shifts.ts';
import { readdirSync } from 'node:fs';

function complete(folder: string, count: number) {
    if (!existsSync(folder) || !Number.isSafeInteger(count) || count <= 0) return false;
    const files = new Set(readdirSync(folder));
    for (let i = 0; i < count; i++) if (!files.has(String(i).padStart(4, '0') + '.jpg')) return false;
    return true;
}

export function reversalTrials(directory: string) {
    const base = directory + '/cycles/' + parent + '/';
    const pointer = directory + '/night-court/reversal-ready.json';
    if (![pointer, base + 'producer.json', base + 'report.json'].every((path) => existsSync(path))) return [];
    const ready = read(pointer);
    if (!/^[a-f0-9]{16}$/.test(ready.key) || !complete(directory + '/night-court/' + ready.key, ready.count)) return [];
    const note = read(base + 'producer.json'),
        report = read(base + 'report.json');
    if (
        note.role !== 'producer' ||
        !note.hash ||
        note.hash !== report.sha256 ||
        !note.recommendations.some((s: string) => /cited center claim/i.test(s))
    )
        return [];
    const source = read(directory + '/archive/' + parent + '.json').source;
    if (
        !findShifts(read('data/games/' + source + '.json')).some(
            (h) => h.before === 269 && h.after === 486 && h.response === 503,
        )
    )
        return [];
    const trials = ['reversal-record', 'reversal-hook'].map((id, i) => ({
        id,
        asset: 'archive/' + id,
        after: i ? 'reversal-record' : parent,
        impact: 68,
        story: { source },
        hypothesis: i
            ? 'Does opening with the changing description earn the replay?'
            : 'Does hearing both Seer claims make the rebuttal understandable?',
    }));
    const record = directory + '/cycles/reversal-record/';
    if (existsSync(record + 'producer.json') && existsSync(record + 'report.json')) {
        const review = read(record + 'producer.json');
        if (review.role === 'producer' && review.hash && review.hash === read(record + 'report.json').sha256 &&
            review.recommendations.some((s: string) => /Seer transfer visually/i.test(s))) {
            trials.push({
                id: 'reversal-transfer',
                asset: 'archive/reversal-transfer',
                after: 'reversal-record',
                impact: 69,
                story: {source},
                hypothesis: 'Can a moving recap explain why the original Seer now holds a Villager card without delaying the outcome?',
            });
        }
    }
    return trials;
}
