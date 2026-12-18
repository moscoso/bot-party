import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

interface Event {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        text?: string;
        playerId?: string;
        label?: string;
        to?: string;
        team?: string;
        word?: string;
        outcome?: string;
        winner?: string;
        cells?: { text: string; revealed: boolean; color?: string }[];
        remaining?: { red: number; blue: number };
    };
}
interface Game {
    id: string;
    gameType: string;
    seats: { id: string; model: string; provider: string }[];
    events: Event[];
}
interface Beat {
    seq: number;
    player: string;
    text: string;
    clue: string;
    reveal?: number;
    word?: string;
    outcome?: string;
    team?: string;
    remaining?: { red: number; blue: number };
}
interface Story {
    source: string;
    echo: string;
    beats: Beat[];
    result: number;
    winner: string;
}
interface Cue extends Beat {
    start: number;
    duration: number;
    id: string;
}
interface Film extends Story {
    mentions?: Record<number, number>;
    commentary?: { text: string; start: number; file: string; duration: number }[];
    answer?: ReturnType<typeof remainingWord>;
    boards?: ReturnType<typeof visibleBoards>;
    concise?: boolean;
    timeline: Cue[];
    fps: number;
    clock: number;
    linear: boolean;
    references: number[];
}
type Voice = (seq: number, game: Game) => { id: string; duration: number };
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

// Match inflected callbacks such as hops / hopping. Keep the actual words on screen.
function roots(text: string) {
    return (text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
        .map((word) => word.replace(/([b-df-hj-np-tv-z])\1ing$/, '$1').replace(/ing$|s$/, ''))
        .filter(
            (word) =>
                word.length >= 3 &&
                !/^(the|thi|that|first|second|let|word|one|and|our|with|for|hit|clue|another|here|more|guess|feel|like|after|straight)$/.test(
                    word,
                ),
        );
}
export function findEcho(game: Game): Story | undefined {
    if (game.gameType !== 'codenames' || !game.seats.every((s) => s.provider !== 'demo' && s.model)) return;
    const turns: Beat[][] = [];
    const visible = game.events.filter((e) => e.visibility.scope === 'public');
    const result = visible.find((e) => e.type === 'codenames.result');
    if (!result?.data.winner) return;
    let turn: Beat[] = [];
    for (const event of visible) {
        const { text, playerId, label } = event.data;
        if (event.type === 'player.spoke' && label === 'gives the clue' && text && playerId) {
            turn = [{ seq: event.seq, player: playerId, text, clue: text }];
            turns.push(turn);
        } else if (
            turn.length &&
            text &&
            playerId &&
            (event.type === 'player.reacted' || (event.type === 'player.spoke' && label?.startsWith('suggests ')))
        ) {
            turn.push({ seq: event.seq, player: playerId, text, clue: turn[0].text });
        } else if (event.type === 'codenames.reveal' && turn.length > 1) {
            const guess = turn.at(-1)!;
            const { word, team, outcome, remaining } = event.data;
            if (visible.find((e) => e.seq === guess.seq)?.data.label !== 'suggests ' + word) continue;
            Object.assign(guess, { word, team, outcome, remaining, reveal: event.seq });
        }
    }
    const finish = turns.at(-1);
    const winner = finish?.at(-1);
    if (!finish || !winner?.reveal || winner.team !== result.data.winner || winner.outcome !== 'correct') return;
    for (const [index, early] of turns.entries()) {
        const miss = early.at(-1);
        if (miss?.outcome !== 'neutral' || miss.team === winner.team) continue;
        for (const late of turns.slice(index + 1, -1)) {
            const hit = late.find(
                (b) =>
                    b.player === miss.player &&
                    b.team === miss.team &&
                    b.outcome === 'correct' &&
                    roots(b.text).some((root) => roots(miss.text).includes(root)),
            );
            if (!hit) continue;
            const echo = roots(hit.text).find((root) => roots(miss.text).includes(root))!;
            const beats = [...early, ...late, ...finish].filter(
                (b) => b.reveal || b.text === b.clue || b.player === winner.player,
            );
            if (beats.length > 14) continue;
            return { source: game.id, echo, beats, result: result.seq, winner: result.data.winner };
        }
    }
}

export function echoTrials(voice: Voice, directory = 'data/games') {
    const trials = [];
    for (const name of readdirSync(directory).filter((n) => /^[a-f0-9-]{36}\.json$/.test(n))) {
        const game: Game = read(join(directory, name));
        if (name !== game.id + '.json') continue;
        const story = findEcho(game);
        if (!story) continue;
        try {
            for (const beat of story.beats) voice(beat.seq, game);
        } catch {
            continue;
        }
        const id = 'echo-' + game.id.slice(0, 8);
        trials.push({
            id,
            asset: 'archive/' + id,
            story,
            impact: 76,
            hypothesis:
                'Follow a missed guess into a later hit through repeated language. Preserve the opponent response and final result. Cached speech only.',
        });
        const trimmed = trimCelebration(story.beats);
        if (trimmed.length < story.beats.length) {
            trials.push({
                id: id + '-cut',
                asset: 'archive/' + id + '-cut',
                story,
                after: id,
                impact: 77,
                hypothesis:
                    'Cut the early duplicate celebration and show the missed word beside the later hit. Keep the original reactions and match result.',
            });
        }
        if (
            game.events.some(
                (e) =>
                    e.type === 'board.grid' &&
                    e.visibility.scope === 'public' &&
                    e.seq < trimmed[0].seq &&
                    e.data.cells?.length === 25,
            )
        ) {
            trials.push({
                id: id + '-board',
                asset: 'archive/' + id + '-board',
                story,
                after: trimmed.length < story.beats.length ? id + '-cut' : id,
                impact: 78,
                hypothesis:
                    'Show the available words before each public reveal and compare match-point readability with the single-card cut. Use cached speech.',
            });
            const answer = remainingWord(game, story);
            if (answer)
                trials.push({
                    id: id + '-answer',
                    asset: 'archive/' + id + '-answer',
                    story,
                    after: id + '-board',
                    impact: 79,
                    hypothesis:
                        'Once the winner is shown, compare the last neutral guess with the missing word in the public endgame grid.',
                });
            if (answer && callLines(answer)) {
                trials.push({
                    id: id + '-call',
                    asset: 'archive/' + id + '-call',
                    story,
                    after: id + '-answer',
                    impact: 80,
                    hypothesis:
                        'Read the missed guess and the last public target aloud after the result. Check both words and the host handoff. Two cached local takes.',
                });
                trials.push({
                    id: id + '-live',
                    asset: 'archive/' + id + '-live',
                    story,
                    after: id + '-call',
                    impact: 81,
                    hypothesis:
                        'Outline words on their spoken mention. Reveal the result on the following beat, keeping the audio identical.',
                });
            }
        }
    }
    return trials;
}

export function remainingWord(game: Game, story: Story) {
    const winningGuess = story.beats.at(-1)!;
    const miss = story.beats.filter((b) => b.outcome === 'neutral' && b.team !== story.winner).at(-1);
    if (!miss?.word || !winningGuess.reveal || !winningGuess.remaining) return;
    const team = story.winner === 'red' ? 'blue' : 'red';
    if (winningGuess.remaining[team] !== 1 || miss.remaining?.[team] !== 1) return;
    const grid = game.events
        .filter(
            (e) =>
                e.type === 'board.grid' &&
                e.visibility.scope === 'public' &&
                e.seq > winningGuess.reveal! &&
                e.seq < story.result,
        )
        .at(-1);
    const left = grid?.data.cells?.filter((c) => !c.revealed && c.color === team);
    if (grid && left?.length === 1) return { seq: grid.seq, team, word: left[0].text, miss: miss.word };
}

// Copy the public board as it stood before each line. Never put a face-down
// color in the performance timeline, even if an older replay includes it.
export function visibleBoards(game: Game, beats: Beat[]) {
    const grids = game.events.filter(
        (e) => e.type === 'board.grid' && e.visibility.scope === 'public' && e.data.cells?.length === 25,
    );
    return beats.map((beat) => {
        const grid = grids.filter((e) => e.seq < beat.seq).at(-1);
        if (!grid?.data.cells) throw Error('Missing public grid');
        return {
            seq: grid.seq,
            cells: grid.data.cells.map((cell) => ({
                text: cell.text,
                ...(cell.revealed ? { color: cell.color ?? 'neutral' } : {}),
            })),
        };
    });
}

function trimCelebration(beats: Beat[]) {
    const last = beats.at(-1)!;
    return beats.filter(
        (b) =>
            b.reveal ||
            b.text === b.clue ||
            b.player !== last.player ||
            !/\bGG\b/i.test(b.text) ||
            !/\bGG\b/i.test(last.text),
    );
}

export function callLines(answer: { team: string; word: string; miss: string }) {
    if (
        !['blue', 'red'].includes(answer.team) ||
        ![answer.word, answer.miss].every((w) => /^[A-Z]{2,24}$/.test(w)) ||
        answer.word === answer.miss
    )
        return;
    return [
        (answer.team === 'blue' ? 'Blue' : 'Red') + ' went for ' + answer.miss.toLowerCase() + '.',
        'They needed ' + answer.word.toLowerCase() + '.',
    ];
}

function recordCall(source: string, lines: string[]) {
    const root = 'exports/studio/';
    const project = 'echo-' + source.slice(0, 8);
    assert.match(project, /^echo-[0-9a-f]{8}$/);
    assert.equal(readFileSync(root + 'worker.lock', 'utf8').trim(), String(process.pid));
    const folder = root + project + '/';
    mkdirSync(folder, { recursive: true });
    const script = {
        seed: 37142,
        voices: { Host: ['aiden', 'Clear English sports commentator. Dry humor.'] },
        lines: lines.map((text, i) => ['Host', text, 0, i ? 'Emphasize the final word.' : 'Brief, matter of fact.']),
    };
    const content = JSON.stringify(script, null, 2);
    if (
        !existsSync(folder + 'takes.json') ||
        !existsSync(folder + 'script.json') ||
        readFileSync(folder + 'script.json', 'utf8') !== content
    ) {
        writeFileSync(folder + 'script.json', content);
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', project], {
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
            windowsHide: true,
            timeout: 180000,
        });
    }
    const takes: { text: string; file: string }[] = read(folder + 'takes.json').takes;
    assert.deepEqual(
        takes.map((t) => t.text),
        lines,
    );
    return takes.map((t) => {
        assert.match(t.file, /^[a-f0-9]{16}\.wav$/);
        return { text: t.text, file: folder + t.file };
    });
}

export function mentionTime(word: string, words: { text: string; startMs: number; endMs: number }[]) {
    const spoken = words.find((w) =>
        w.text
            .toUpperCase()
            .split(/[^A-Z]+/)
            .includes(word),
    );
    if (!spoken || !Number.isFinite(spoken.endMs) || !(spoken.endMs > spoken.startMs && spoken.startMs >= 0)) return;
    return (spoken.startMs + spoken.endMs) / 2000;
}

function mentions(timeline: Cue[]) {
    const times: Record<number, number> = {};
    for (const cue of timeline) {
        if (!cue.word) continue;
        assert.match(cue.id, /^[0-9a-f]{24}$/);
        const recording = read('data/voice/' + cue.id + '.json');
        assert.equal(recording.text, cue.text);
        const at = mentionTime(cue.word, recording.words);
        if (at !== undefined && at < cue.duration) times[cue.seq] = at;
    }
    return times;
}

export function verifyEcho(film: Film, game: Game) {
    const story = findEcho(game);
    assert(story);
    assert.deepEqual(film.beats, story.beats);
    assert.equal(film.result, story.result);
    assert.equal(film.winner, story.winner);
    if (film.answer) assert.deepEqual(film.answer, remainingWord(game, story));
    if (film.mentions) assert.deepEqual(film.mentions, mentions(film.timeline));
    if (film.commentary) {
        assert(film.answer);
        assert.deepEqual(
            film.commentary.map((c) => c.text),
            callLines(film.answer),
        );
        const last = film.timeline.at(-1)!;
        let end = last.start + last.duration;
        for (const line of film.commentary) {
            assert(line.start >= end && line.duration > 0);
            end = line.start + line.duration;
        }
        assert(end <= film.clock);
    }
    if (film.boards) assert.deepEqual(film.boards, visibleBoards(game, film.timeline));
    assert.deepEqual(
        film.timeline.map(({ start, duration, id, ...beat }) => beat),
        film.concise ? trimCelebration(story.beats) : story.beats,
    );
}

export function stageEcho(story: Story, asset: string, voice: Voice, ff: (...args: string[]) => Buffer) {
    const game: Game = read('data/games/' + story.source + '.json');
    const track: Buffer[] = [];
    let samples = 0;
    function gap(seconds: number) {
        const size = Math.round(seconds * 44100);
        track.push(Buffer.alloc(size * 4));
        samples += size;
    }
    gap(0.15);
    const live = asset.endsWith('-live');
    const hosted = asset.endsWith('-call') || live;
    const answer = asset.endsWith('-answer') || hosted ? remainingWord(game, story) : undefined;
    const board = asset.endsWith('-board') || Boolean(answer);
    const concise = board || asset.endsWith('-cut');
    const timeline = (concise ? trimCelebration(story.beats) : story.beats).map((beat) => {
        const { id } = voice(beat.seq, game);
        assert.match(id, /^[a-f0-9]{24}$/);
        const raw = ff('-i', 'data/voice/' + id + '.mp3', '-ar', '44100', '-ac', '1', '-f', 'f32le', '-');
        const start = samples / 44100;
        const duration = raw.length / 176400;
        samples += raw.length / 4;
        track.push(raw);
        gap(beat.outcome === 'neutral' ? 1.05 : beat.word ? (concise ? 1.02 : 0.68) : 0.21);
        return { ...beat, id, start, duration };
    });
    let commentary: Film['commentary'];
    if (hosted) {
        assert(answer);
        const lines = callLines(answer);
        assert(lines);
        commentary = recordCall(story.source, lines).map((take) => {
            const raw = ff('-i', take.file, '-ar', '44100', '-ac', '1', '-f', 'f32le', '-');
            const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
            const peak = pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
            assert(peak > 0.01);
            for (let i = 0; i < pcm.length; i++) pcm[i] *= 0.72 / peak;
            const start = samples / 44100;
            samples += pcm.length;
            track.push(raw);
            gap(0.21);
            return { ...take, start, duration: pcm.length / 44100 };
        });
        gap(0.38);
    } else gap(answer ? 2.65 : 1.05);
    const film = {
        mentions: live ? mentions(timeline) : undefined,
        commentary,
        answer,
        boards: board ? visibleBoards(game, timeline) : undefined,
        ...story,
        concise,
        timeline,
        fps: 24,
        linear: true,
        clock: samples / 44100,
        mode: 'Public highlights, omitted turns, cached synthetic performances',
        references: [
            story.result,
            ...(answer ? [answer.seq] : []),
            ...timeline.flatMap((b) => (b.reveal ? [b.seq, b.reveal] : [b.seq])),
        ],
    };
    verifyEcho(film, game);
    mkdirSync('exports/studio/archive', { recursive: true });
    const output = 'exports/studio/' + asset;
    writeFileSync(output + '.f32', Buffer.concat(track));
    writeFileSync(output + '.json', JSON.stringify(film, null, 2));
    return film;
}

export function drawEcho(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.start <= t).at(-1) ?? film.timeline[0];
    const age = t - cue.start;
    const team = film.timeline.find((c) => c.clue === cue.clue && c.team)?.team;
    const blue = '#62ccff',
        red = '#ff7666',
        paper = '#fff4cf',
        ink = '#10152c';
    const accent = team === 'blue' ? blue : red;
    const spoken = film.mentions?.[cue.seq];
    const revealAt = spoken === undefined ? cue.duration : Math.min(cue.duration, spoken + 0.84);
    const flip = cue.word ? Math.max(0, Math.min(1, (age - revealAt + 0.22) / 0.34)) : 0;
    const result = flip > 0.5;
    const final = cue === film.timeline.at(-1) && result;
    const past = film.timeline.filter((c) => c.remaining && c.start < t && (c !== cue || result));
    const last = past.at(-1);
    const jump = last && cue.seq - last.seq > 35;
    function text(value: string, x: number, y: number, size: number, color = paper, width = 875) {
        ctx.fillStyle = color;
        ctx.font = '900 ' + size + 'px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(value, x, y, width);
    }
    function card(x: number, y: number, w: number, h: number, fill: string) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - h / 2, w, h, 18);
        ctx.fill();
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 960, 540);
    ctx.strokeStyle = '#263050';
    ctx.lineWidth = 2;
    for (let k = -12; k <= 12; k++) {
        ctx.beginPath();
        ctx.moveTo(480 + k * 54, 0);
        ctx.lineTo(480 + k * 112, 540);
        ctx.stroke();
    }
    card(480, 35, 960, 76, '#080d1d');
    text(
        'CODENAMES     /     ' +
            [...new Set(film.timeline.map((c) => c.player.replace(/-\d+$/, '')))].join('   ×   ').toUpperCase(),
        480,
        44,
        23,
    );
    const host = film.commentary?.filter((c) => c.start <= t).at(-1);
    const answer =
        final && (film.commentary ? t >= film.commentary[1].start : age > cue.duration + 0.9) ? film.answer : undefined;
    text(
        answer
            ? answer.team.toUpperCase() + ' NEEDED ' + answer.word + '   /   GUESSED ' + answer.miss
            : (jump ? 'LATER     /     ' : '') + team?.toUpperCase() + ' CLUE     /     ' + cue.clue,
        480,
        118,
        34,
        answer ? (answer.team === 'blue' ? blue : red) : accent,
    );
    const hit = cue.outcome === 'correct';
    const value = result ? cue.word! : cue.word && !film.concise ? '?' : cue.player;
    const tint = result ? (hit ? accent : '#f2c368') : paper;
    if (film.boards) {
        const board = film.boards[film.timeline.indexOf(cue)];
        const colors: Record<string, string> = { red, blue, neutral: '#f2c368', assassin: '#05060a' };
        board.cells.forEach((cell, index) => {
            const x = 75 + (index % 5) * 130;
            const y = 161 + Math.floor(index / 5) * 49;
            const active = cell.text === cue.word && result;
            const selecting = cell.text === cue.word && spoken !== undefined && age >= spoken && !result;
            const target = answer?.word === cell.text;
            const fill = target ? colors[answer.team] : active ? tint : cell.color ? colors[cell.color] : paper;
            ctx.globalAlpha = answer
                ? target || cell.text === answer.miss || active
                    ? 1
                    : 0.25
                : cell.color
                  ? 0.35
                  : 1;
            if (selecting) card(x, y, 129, 49, '#ffe55e');
            card(x, y, active ? 128 : 122, active ? 47 : 42, selecting ? ink : fill);
            text(cell.text, x, y + 7, 19, selecting ? paper : ink, 110);
            ctx.globalAlpha = 1;
        });
        text(result ? cue.word! : cue.player, 808, 207, 40, result ? tint : accent, 275);
        text(
            final
                ? film.winner.toUpperCase() + ' WINS'
                : result
                  ? hit
                      ? 'HIT'
                      : 'TURN OVER'
                  : cue.word
                    ? 'GUESSING'
                    : cue.text === cue.clue
                      ? 'CLUE GIVER'
                      : 'TABLE TALK',
            808,
            246,
            24,
            paper,
            272,
        );
        if (last?.remaining && !jump) {
            text('WORDS LEFT', 808, 301, 18, paper);
            text('BLUE ' + last.remaining.blue, 743, 343, 23, blue);
            text('RED ' + last.remaining.red, 873, 343, 23, red);
        }
    } else {
        const bounce = Math.sin(Math.PI * Math.min(1, Math.max(0, age) * 2.5)) * 18;
        ctx.save();
        ctx.translate(480, 230 - bounce);
        ctx.scale(1, Math.max(0.04, Math.abs(Math.cos(flip * Math.PI))));
        card(0, 7, 480, 148, '#060916');
        card(0, 0, 480, 148, tint);
        text(value, 0, 25, 77, ink, 446);
        ctx.restore();
        if (last?.remaining && !jump) {
            text('BLUE LEFT', 118, 195, 20, blue);
            text(String(last.remaining.blue), 118, 268, 68, blue);
            text('RED LEFT', 842, 195, 20, red);
            text(String(last.remaining.red), 842, 268, 68, red);
        }
        const status = final
            ? film.winner.toUpperCase() + ' WINS'
            : result
              ? hit
                  ? 'HIT'
                  : 'NEUTRAL   /   TURN OVER'
              : cue.word
                ? 'GUESSING'
                : cue.text === cue.clue
                  ? 'FIND YOUR TEAM’S WORDS'
                  : 'TABLE TALK';
        const callback =
            film.concise &&
            hit &&
            cue.text.toLowerCase().includes(film.echo) &&
            film.timeline.find((b) => b.seq < cue.seq && b.outcome === 'neutral' && b.player === cue.player);
        const callbackText =
            callback &&
            callback.word + ' MISSED    /    ' + (result ? cue.word + ' HITS' : film.echo.toUpperCase() + ' AGAIN?');
        text(callbackText || status, 480, 362, 30, result ? tint : accent);
    }
    ctx.fillStyle = '#080d1d';
    ctx.fillRect(0, 390, 960, 150);
    text(host ? 'HOST    /    COMMENTARY' : cue.player + '    /    PUBLIC LINE   ·   SYNTHETIC VOICE', 480, 425, 20);
    const words = (host?.text ?? cue.text).split(' ');
    const split = words.length > 7 ? Math.ceil(words.length / 2) : words.length;
    text(words.slice(0, split).join(' '), 480, words.length > 7 ? 470 : 492, 32);
    text(words.slice(split).join(' '), 480, 513, 32);
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
