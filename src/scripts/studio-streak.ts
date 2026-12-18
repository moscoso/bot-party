import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { validateMatch } from './studio-match.ts';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const master = root + 'match/broadcast';
const introVoice = '76c4fee39ec73bb5b2d52d3d';
const rate = 44100;
type Team = 'red' | 'blue';
interface Beat {
    t: number;
    duration: number;
    kind: string;
    speaker?: string;
    caption?: string;
    seq?: number;
    id?: string;
    host?: number;
    word?: string;
    result?: number;
    color?: string;
    team: Team;
    score: Record<Team, number>;
    clue: string;
}
type PublicEvent = Parameters<typeof validateMatch>[1][number];

export function streakEdit(replay = false, timed = false) {
    const report = read(root + 'cycles/word-race-broadcast/report.json');
    const full = read(master + '.json');
    assert.equal(report.sha256, digest(master + '.mp4'));
    assert.equal(report.source, full.source);
    const game = read('data/games/' + full.source + '.json');
    validateMatch(full, game.events);
    const events: PublicEvent[] = game.events.filter((e: PublicEvent) => e.visibility.scope === 'public');
    const event = (seq: number, type: string) => {
        const record = events.find((e) => e.seq === seq && e.type === type);
        assert(record);
        return record.data;
    };
    const boast = event(222, 'player.spoke');
    assert.equal(boast.playerId, 'Gemini');
    assert.equal(boast.text, read('data/voice/' + introVoice + '.json').text);
    const guesses = events.filter((e) => e.type === 'codenames.reveal' && e.seq < 222 && e.data.team === 'red');
    assert.equal(guesses.length, 6);
    const hits = guesses.map((e) => {
        assert.equal(e.data.color, 'red');
        const guess = event(e.seq - 1, 'player.spoke');
        assert.equal(guess.playerId, 'Gemini');
        return { word: e.data.word!, seq: e.seq };
    });
    const cells = event(254, 'board.grid').cells!;
    const words = cells.filter((c) => !c.revealed).map((c) => c.text);
    assert.equal(words.length, 11);
    const start = full.timeline.find((cue: Beat) => cue.seq === 270).t;
    const lead = 5.3;
    const timeline: Beat[] = full.timeline
        .filter((cue: Beat) => cue.t >= start)
        .map((cue: Beat) => ({ ...cue, t: cue.t - start + lead }));
    for (const cue of timeline) {
        if (cue.seq) {
            const speech = event(cue.seq, 'player.spoke');
            assert.equal(speech.playerId, cue.speaker);
            assert.equal(speech.text, cue.caption);
        }
        if (cue.result) assert(words.includes(cue.word!));
    }
    assert.deepEqual(
        timeline.filter((c) => c.result).map((c) => c.result),
        [278, 303, 312, 321, 345],
    );
    assert.deepEqual(timeline[0].score, { red: 2, blue: 3 });
    assert.equal(timeline.at(-1)?.score.red, 0);
    let call = null;
    if (replay) {
        const path = root + 'match/callback';
        const source = read(path + '.json');
        assert.equal(source.source, full.source);
        assert.equal(digest(path + '.mp4'), read(root + 'cycles/word-race-callback/report.json').sha256);
        const voice: Beat = source.timeline.at(-2);
        const original = timeline.at(-2)!;
        assert.equal(voice.caption, 'Blue picked Round. They needed Ring.');
        assert.equal(original.host, 10);
        assert.equal(event(321, 'codenames.reveal').word, 'ROUND');
        assert.equal(event(321, 'codenames.reveal').color, 'neutral');
        call = { path, start: voice.t, at: original.t, duration: voice.duration, hash: digest(path + '.mp4') };
        original.caption = voice.caption;
        original.duration = voice.duration;
        timeline.at(-1)!.t = original.t + original.duration;
        timeline.at(-1)!.duration = full.clock - start + lead - timeline.at(-1)!.t;
    }
    return {
        call,
        ...(timed ? { answerAt: call!.at + 1.55 } : {}),
        source: full.source,
        baseline: report.sha256,
        clock: full.clock - start + lead,
        fps: 20,
        words,
        hits,
        timeline,
        start,
        lead,
        intro: { seq: 222, id: introVoice, text: boast.text!, speaker: 'Gemini' },
        references: [254, 351, 356, 357],
        mode:
            'Closing three turns after a public boast. Earlier plays summarized, intervening Blue turn omitted. Ball flight and cabinet are staged. Host calls from broadcast.' +
            (call ? ' Final host contrast from the callback edition.' : ''),
    };
}

export function stageStreak(output: string) {
    const timed = output.endsWith('word-flip');
    const edit = streakEdit(timed || output.endsWith('word-replay'), timed);
    const track = new Float32Array(Math.ceil(edit.clock * rate));
    function mix(file: string, from: number, at: number, duration: number, normalize = false) {
        const audio = ff(
            '-ss',
            String(from),
            '-i',
            file,
            '-t',
            String(duration),
            '-ar',
            String(rate),
            '-ac',
            '1',
            '-f',
            's16le',
            '-',
        );
        const samples = Float32Array.from(
            new Int16Array(audio.buffer, audio.byteOffset, audio.length / 2),
            (value) => value / 32768,
        );
        const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        assert(peak > 0.01 && samples.length > (duration - 0.1) * rate);
        const gain = normalize ? 0.76 / peak : 1;
        const offset = Math.round(at * rate);
        for (let i = 0; i < samples.length && i + offset < track.length; i++)
            track[i + offset] = gain * samples[i] * Math.min(1, i / 200, (samples.length - i) / 200);
    }
    mix('data/voice/' + introVoice + '.mp3', 0, 0.12, 4.96, true);
    mix(master + '.mp4', edit.start, edit.lead, edit.clock - edit.lead);
    if (edit.call) {
        const { path, start, at, duration } = edit.call;
        track.fill(0, Math.round(at * rate));
        mix(path + '.mp4', start, at, duration + 0.45);
    }
    for (let i = 0; i < 6; i++) {
        const offset = Math.round((0.24 + 0.38 * i) * rate);
        for (let j = 0; j < rate * 0.22; j++) {
            const t = j / rate;
            track[offset + j] += 0.072 * Math.exp(-22 * t) * Math.sin(2 * Math.PI * 330 * 2 ** (i / 6) * t);
        }
    }
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
    writeFileSync(output + '.f32', Buffer.from(track.buffer));
    return edit;
}

// Runs in the worker's isolated canvas. A shot follows a public guess only.
export function drawStreak(frame: number, film: ReturnType<typeof streakEdit>) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const red = '#ff665f',
        blue = '#40d3ff',
        gold = '#ffda72',
        white = '#fff6de',
        ink = '#0c1222';
    const color = (team: string) => (team === 'red' ? red : blue);
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    function text(value: string, x: number, y: number, size: number, fill = white, max = 890) {
        ctx.font = '900 ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = fill;
        ctx.fillText(value, x, y, max);
    }
    function box(
        x: number,
        y: number,
        w: number,
        h: number,
        r: number,
        fill: string | CanvasGradient,
        edge?: string,
    ) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fillStyle = fill;
        ctx.fill();
        if (edge) {
            ctx.lineWidth = 2;
            ctx.strokeStyle = edge;
            ctx.stroke();
        }
    }
    function ball(x: number, y: number, r: number, c: string) {
        const light = ctx.createRadialGradient(x - r * 0.3, y - r * 0.45, 0, x, y, r);
        light.addColorStop(0, '#ffffff');
        light.addColorStop(0.33, c);
        light.addColorStop(0.79, c);
        light.addColorStop(1, '#301942');
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = light;
        ctx.fill();
    }
    const field = ctx.createRadialGradient(480, 190, 35, 480, 230, 520);
    field.addColorStop(0, '#253557');
    field.addColorStop(1, '#080d1d');
    box(0, 0, 960, 540, 0, field);
    for (let i = 0; i < 18; i++) {
        ctx.fillStyle = '#ffffff09';
        ctx.fillRect(0, 130 + i * 18, 960, 1);
    }
    for (const side of [0, 1]) {
        const c = side ? red : blue;
        ctx.shadowBlur = 14;
        ctx.shadowColor = c;
        for (let j = 0; j < 19; j++)
            ball(side ? 933 : 27, 111 + j * 18, 3 + (j === Math.floor(t * 10) % 19 ? 2 : 0), c);
        ctx.shadowBlur = 0;
    }
    const intro = t < film.lead;
    const beat = film.timeline.filter((c) => c.t <= t).at(-1) ?? film.timeline[0];
    const results = film.timeline.filter((c) => c.kind === 'result');
    const complete = results.filter((c) => c.t <= t);
    const victory = complete.length === 5;
    const score = complete.at(-1)?.score ?? film.timeline[0].score;
    const active = beat.team;
    const accent = color(active);
    const target = results.find((c) => c.t > t);
    const endReveal = beat.kind === 'final' || beat.host === 10;
    box(0, 0, 960, 85, 0, '#080d19');
    text('WORD RACE', 480, 28, 25, gold);
    text(intro ? 'THE STREAK' : 'WORDS LEFT', 480, 59, 17, '#a4b6d6');
    for (const team of ['blue', 'red'] as const) {
        const x = team === 'blue' ? 180 : 780;
        text(team === 'blue' ? 'Claude  +  GPT-2' : 'GPT-1  +  Gemini', x, 31, 26, color(team));
        text('CLUE                 GUESS', x, 60, 15, '#c6cde1');
        if (!intro) text(String(score[team]), team === 'blue' ? 361 : 599, 43, 53, color(team));
    }
    function key(x: number, y: number, word: string, fill: string, lit: boolean) {
        ctx.shadowColor = fill;
        ctx.shadowBlur = lit ? 21 : 0;
        box(x - 90, y - 28, 180, 60, 16, '#050a14');
        box(x - 87, y - 28, 174, 53, 14, fill);
        ctx.shadowBlur = 0;
        box(x - 75, y - 25, 150, 3, 1, '#ffffff70');
        text(word, x, y - 1, 24, ink, 150);
    }
    if (intro) {
        const n = Math.min(6, Math.max(0, Math.floor((t - 0.24) / 0.38) + 1));
        text('GEMINI', 480, 130, 29, red);
        text(film.answerAt ? '6  /  6   HITS' : n + '  /  6   HITS', 480, 197, 68);
        film.hits.forEach((hit, i) => {
            const x = 270 + (i % 3) * 210,
                y = 292 + Math.floor(i / 3) * 77;
            key(x, y, i < n ? hit.word : '·', i < n ? red : '#586481', i === n - 1);
        });
    } else if (film.call && endReveal) {
        const elapsed = t - film.call.at;
        const reveal = film.answerAt ? clamp((t - film.answerAt + 0.175) / 0.35) : clamp((elapsed - 1.1) / 0.35);
        text('MATCH POINT REPLAY', 480, 123, 19, gold);
        text('POND', 480, 180, 59, white);
        for (const right of [false, true]) {
            const x = right ? 680 : 280;
            const arrival = right ? reveal : clamp(elapsed / 0.24);
            ctx.save();
            ctx.translate(x, 292);
            ctx.scale(1.86, 1.86);
            if (right) ctx.scale(Math.abs(Math.cos(Math.PI * arrival)), 1);
            key(
                0,
                0,
                right ? (arrival > 0.5 ? 'RING' : '?') : 'ROUND',
                right && arrival > 0.5 ? blue : '#a5afbf',
                right && arrival > 0.5,
            );
            ctx.restore();
            text(right ? 'BLUE NEEDED' : 'GPT-2 PICKED', x, 377, 24, right ? blue : white);
        }
        text('RED WINS    /    GEMINI   8 FOR 8', 480, 425, 20, red);
    } else {
        const clue =
            beat.host === 6 ? 'BLUE NEEDS THREE' : beat.kind === 'pass' ? 'GEMINI   •   7 FOR 7' : beat.clue;
        const header = endReveal ? 'BLUE NEEDED RING' : victory ? 'GEMINI   •   8 FOR 8' : clue;
        text(header, 480, 126, 39, endReveal ? blue : accent);
        const position = (word: string) => {
            const index = film.words.indexOf(word);
            const row = index < 4 ? 0 : index < 7 ? 1 : 2;
            const column = index - [0, 4, 7][row];
            return [480 + (column - (row === 1 ? 1 : 1.5)) * 208, 203 + row * 74];
        };
        for (const word of film.words) {
            const [x, y] = position(word);
            const reveal = complete.find((c) => c.word === word);
            const age = reveal ? t - reveal.t : 100;
            const hit = reveal?.color;
            const fill =
                endReveal && word === 'RING' ? blue : hit === 'neutral' ? '#9098aa' : hit ? color(hit) : white;
            key(
                x,
                y + Math.sin(clamp(age / 0.24) * Math.PI) * 7,
                word,
                fill,
                age < 0.65 || (endReveal && word === 'RING'),
            );
            if (age < 0.55) {
                ctx.globalAlpha = 1 - age / 0.55;
                for (let i = 0; i < 12; i++) {
                    const angle = (i * Math.PI) / 6;
                    ball(
                        x + Math.cos(angle) * (36 + age * 120),
                        y + Math.sin(angle) * (25 + age * 100) + 100 * age * age,
                        4,
                        gold,
                    );
                }
                ctx.globalAlpha = 1;
            }
        }
        const shot = target && target.t - t < 0.58;
        if (shot) {
            const [x, y] = position(target.word!);
            const side = target.team === 'blue' ? -1 : 1;
            for (let i = 6; i >= 0; i--) {
                const u = clamp(1 - (target.t - t + i * 0.016) / 0.58);
                ctx.globalAlpha = i === 0 ? 1 : 0.22;
                ball(
                    480 + side * 348 * (1 - u) + (x - 480) * u,
                    414 * (1 - u) + y * u - 135 * Math.sin(Math.PI * u),
                    17 - i * 1.8,
                    accent,
                );
            }
            ctx.globalAlpha = 1;
        }
        const last = complete.at(-1);
        const status = endReveal
            ? 'ROUND MISSED   /   RING WAS BLUE'
            : victory
              ? 'RED WINS'
              : last && t - last.t < 1.4
                ? last.word + '   /   ' + (last.color === 'neutral' ? 'MISS — TURN OVER' : 'HIT')
                : beat.kind === 'pass'
                  ? 'RED PASSES'
                  : active === 'blue'
                    ? 'GPT-2 TO GUESS'
                    : 'GEMINI TO GUESS';
        text(status, 480, 417, 23, gold);
    }
    box(0, 450, 960, 90, 0, '#080d19');
    const quote =
        film.answerAt && beat.host === 10
            ? t < film.answerAt
                ? 'Blue picked Round.'
                : 'They needed Ring.'
            : intro
              ? t < 2.5
                  ? 'Flawless run so far, six for six!'
                  : 'Stopping here to let GPT-1 set up the win.'
              : (beat.caption ?? '');
    text(intro ? 'GEMINI' : (beat.speaker?.toUpperCase() ?? 'WORD RACE'), 480, 469, 15, gold);
    text(quote, 480, 506, 25, white, 910);
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
