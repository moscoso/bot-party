import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { recurringTargets } from './studio-targets.ts';
import { ff } from './studio-claims.ts';
// @ts-expect-error Shared canvas encoder.
import { encode } from '../../studio/encode.mjs';

const source = '93535607-2226-497a-b468-5d8397b54e7f';
type Turn = Parameters<typeof recurringTargets>[0][number];
type Team = 'blue' | 'red';
interface Action {
    at: number;
    team: Team;
    clue: string;
    count: number;
    word: string;
    seq: number;
    left: { blue: number; red: number };
    result: string;
}
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
interface Speech {
    seq: number;
    id: string;
    start: number;
    duration: number;
    text: string;
    role: string;
}

export function rallyEdit(reprise = false) {
    const game = read('data/games/' + source);
    assert.deepEqual(
        game.seats.map((s: { model: string }) => s.model),
        ['gpt-6-luna', 'claude-opus-5', 'gemini-3.8-flash', 'gpt-6-luna'],
    );
    const cache = new Map<string, { id: string; durationMs: number }>();
    for (const file of readdirSync('data/voice').sort()) {
        if (!/^[a-f0-9]{24}\.json$/.test(file)) continue;
        const voice = read('data/voice/' + file.slice(0, -5));
        if (file === voice.id + '.json' && existsSync('data/voice/' + voice.id + '.mp3'))
            cache.set(voice.text, voice);
    }
    const timeline: Speech[] = [];
    const actions: Action[] = [];
    const turns: Turn[] = [];
    let clock = 0.22,
        clue = '',
        count = 0,
        team: Team = 'blue',
        left = { blue: 9, red: 8 };
    const board: string[] = [];
    let winner = '';
    const keep = new Set([36, 45, 118, 185, 222, 261, 277, 302, 311, 320, 344]);
    for (const event of game.events) {
        if (event.visibility.scope !== 'public') continue;
        const { data, seq, type } = event;
        if (type === 'board.grid' && !board.length)
            board.push(...data.cells.map((cell: { text: string }) => cell.text));
        if (type === 'player.spoke') {
            const give = data.label === 'gives the clue';
            if (give) {
                const [name, n] = data.text.split(' - ');
                team = data.playerId === 'Claude' ? 'blue' : 'red';
                clue = name;
                count = Number(n);
                actions.push({ at: clock, team, clue, count, word: '', seq, left, result: 'clue' });
            }
            if (give || keep.has(seq)) {
                const voice = cache.get(data.text);
                assert(voice);
                timeline.push({
                    seq,
                    id: voice.id,
                    start: clock,
                    duration: voice.durationMs / 1000,
                    text: data.text,
                    role: data.playerId,
                });
                clock += voice.durationMs / 1000 + 0.12;
            }
        }
        if (type === 'codenames.reveal') {
            assert.equal(team, data.team);
            left = data.remaining;
            actions.push({ at: clock, team, clue, count, word: data.word, seq, left, result: data.outcome });
            clock += data.outcome === 'correct' ? 0.85 : 1.4;
        }
        if (type === 'codenames.turn') {
            turns.push({ seq, team: data.team, clue: data.clue, intended: data.intended });
            clock += 0.32;
        }
        if (type === 'codenames.result') winner = data.winner;
    }
    assert.equal(board.length, 25);
    assert.equal(winner, 'red');
    assert.deepEqual(left, { blue: 1, red: 0 });
    const targets = recurringTargets(turns);
    const hits = actions.filter((a) => a.word);
    assert.equal(hits.length, 19);
    const missed = turns
        .find((turn) => turn.seq === 325)!
        .intended.filter((word) => !hits.some((hit) => hit.word === word));
    assert.deepEqual(missed, ['RING']);
    const replays: Speech[] = [];
    const call = read('exports/studio/archive/word-pond-call').call;
    if (reprise) {
        assert.equal(
            createHash('sha256')
                .update(readFileSync(call.path + '.mp4'))
                .digest('hex'),
            call.hash,
        );
        const final = timeline.at(-1)!;
        const match = read('data/voice/' + final.id).words.find((w: { text: string }) => w.text === 'match');
        assert.equal(hits.at(-1)?.word, 'PRISM');
        hits.at(-1)!.at = final.start + match.startMs / 1000;
        for (const [index, name] of targets[0].clues.entries()) {
            const original = timeline.find((cue) => cue.text.startsWith(name + ' - '));
            assert(original);
            replays.push({ ...original, start: clock + 3 + 1.45 * index });
        }
    }
    return {
        source,
        timeline,
        board,
        actions,
        targets,
        missed,
        finish: clock,
        clock: clock + 8,
        fps: 20,
        ...(reprise
            ? {
                  replays,
                  commentary: { ...call, at: clock },
                  timing: 'Score on match point. Postgame host commentary and replay of clue excerpts.',
              }
            : {}),
        mode: 'All guesses and clues in order. Selected public speech, synthetic voices. Public turn summaries used for postgame only.',
    };
}

function draw(frame: number, film: ReturnType<typeof rallyEdit>) {
    const canvas = document.querySelector('canvas')!;
    const c = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const recent = film.actions.filter((a) => a.at <= t);
    const current = recent.at(-1) ?? film.actions[0];
    const hits = recent.filter((a) => a.word);
    const blue = '#5cdbff',
        red = '#ff7964',
        ink = '#0c1425',
        paper = '#fff4d9',
        gold = '#ffcf58';
    const accent = current.team === 'blue' ? blue : red;
    const after = t - film.finish;
    function box(x: number, y: number, w: number, h: number, fill: string, r = 10) {
        c.fillStyle = fill;
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        c.fill();
    }
    function text(str: string, x: number, y: number, size: number, color = paper, width = 900) {
        c.font = 'bold ' + size + 'px Arial';
        c.fillStyle = color;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(str, x, y, width);
    }
    box(0, 0, 960, 540, ink, 0);
    for (const [index, team] of (['blue', 'red'] as const).entries()) {
        const x = index ? 706 : 22,
            color = index ? red : blue;
        box(x, 15, 232, 67, current.team === team ? '#283c55' : '#182339');
        text(index ? 'GPT-1  +  Gemini' : 'Claude  +  GPT-2', x + 116, 35, 19, color);
        text(current.left[team] + ' LEFT', x + 116, 63, 24);
    }
    text(after < 0 ? 'FIRST TO ZERO WINS' : 'RED WINS    /    8 FOR 8', 480, 27, 17, gold);
    text(
        after < 0
            ? current.clue + '   × ' + current.count
            : after < 3
              ? 'POND   /   LAST MISS'
              : 'CLAUDE’S TARGETS',
        480,
        62,
        30,
        accent,
    );
    for (const [i, word] of film.board.entries()) {
        const x = 24 + (i % 5) * 184,
            y = 99 + Math.floor(i / 5) * 58;
        const hit = hits.find((h) => h.word === word);
        const focus =
            after >= 0
                ? after < 3
                    ? word === 'ROUND' || word === film.missed[0]
                    : word === film.targets[0].word
                : hit === current;
        const color = hit ? (hit.result === 'correct' ? (hit.team === 'blue' ? blue : red) : '#938f87') : paper;
        const elapsed = hit ? t - hit.at : 0;
        if (film.replays && after >= 3 && focus) {
            const phase = ((after - 3) % 1.45) / 1.45;
            c.save();
            c.strokeStyle = blue;
            c.globalAlpha = 1 - phase;
            c.lineWidth = 3;
            c.beginPath();
            c.ellipse(x + 88, y + 24, 88 + 65 * phase, 24 + 32 * phase, 0, 0, 2 * Math.PI);
            c.stroke();
            c.restore();
        }
        const jump = focus && after < 0 ? -6 * Math.sin(Math.PI * Math.min(1, elapsed / 0.34)) : 0;
        c.save();
        c.translate(x + 88, y + 24 + jump);
        if (hit && elapsed < 0.32) c.scale(1, Math.max(0.15, Math.abs(Math.cos((elapsed / 0.32) * Math.PI))));
        c.globalAlpha = focus ? 1 : after >= 0 ? 0.26 : hit ? 0.58 : 1;
        if (focus) box(-91, -27, 182, 54, gold);
        box(-87, -23, 174, 46, after >= 0 && word === film.missed[0] ? blue : color, 7);
        text(word, 0, 1, 23, ink, 162);
        c.restore();
    }
    const speech = film.timeline.find((s) => t >= s.start && t < s.start + s.duration);
    if (after >= 0) {
        const repeat = film.targets[0];
        text(
            after < 3
                ? 'GPT-2 picked ROUND. Claude listed RING.'
                : repeat.clues
                      .slice(0, Math.min(3, 1 + Math.floor((after - 3) / (film.replays ? 1.45 : 1))))
                      .join('    →    '),
            480,
            422,
            28,
            gold,
        );
        text(
            after < 3
                ? 'Blue finished one word short.'
                : 'Claude tried ' +
                      repeat.word +
                      ' three times. GPT-2 finally got it on ' +
                      repeat.clues.at(-1) +
                      '.',
            480,
            468,
            24,
        );
    } else {
        const status = speech
            ? speech.role.toUpperCase() + '   /   ' + (speech.text.includes(' - ') ? 'CLUE' : 'GUESSER')
            : current.word
              ? current.word + '   /   ' + (current.result === 'correct' ? 'HIT' : 'MISS   •   TURN OVER')
              : 'FIND THE RELATED WORDS';
        text(status, 480, 415, 22, current.result === 'neutral' && !speech ? gold : accent);
        text(
            speech?.text ??
                (current.word ? current.clue + '   →   ' + current.word : 'First team to clear its words wins'),
            480,
            459,
            28,
            paper,
            905,
        );
    }
    text(
        'CLAUDE OPUS 5   •   GPT-6 LUNA     /     PUBLIC EXCERPTS   •   SYNTHETIC VOICES     /     GPT-6 LUNA   •   GEMINI 3.8 FLASH',
        480,
        514,
        14,
        '#acbdd3',
    );
    return canvas.toDataURL('image/jpeg', 0.91).split(',')[1];
}

export async function renderRally(output: string, reprise = false) {
    const film = rallyEdit(reprise);
    const rate = 44100;
    const mix = new Float32Array(Math.ceil(film.clock * rate));
    if (film.commentary) {
        const call = film.commentary;
        const bytes = ff(
            '-ss',
            String(call.start),
            '-i',
            call.path + '.mp4',
            '-t',
            String(call.duration),
            '-ar',
            String(rate),
            '-ac',
            '1',
            '-f',
            'f32le',
            '-',
        );
        mix.set(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), Math.round(call.at * rate));
    }
    for (const cue of [...film.timeline, ...(film.replays ?? [])]) {
        const buffer = ff(
            '-i',
            'data/voice/' + cue.id + '.mp3',
            '-ar',
            String(rate),
            '-ac',
            '1',
            '-f',
            'f32le',
            '-',
        );
        mix.set(
            new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / 4),
            Math.round(cue.start * rate),
        );
    }
    for (const action of film.actions.filter((a) => a.word)) {
        const pitch = action.result === 'correct' ? 590 : 166;
        for (let n = 0; n < rate * 0.28; n++) {
            const t = n / rate;
            mix[Math.round(action.at * rate) + n] +=
                0.095 *
                Math.sin(2 * Math.PI * (pitch * t + (pitch > 300 ? 330 : -100) * t * t)) *
                Math.exp(-12 * t);
        }
    }
    writeFileSync(output + '.f32', Buffer.from(mix.buffer));
    await encode(output, film, draw);
    writeFileSync(output + '.json', JSON.stringify(film, null, 2));
}
