import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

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
        if (trimCelebration(story.beats).length < story.beats.length) {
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
    }
    return trials;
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

export function verifyEcho(film: Film, game: Game) {
    const story = findEcho(game);
    assert(story);
    assert.deepEqual(film.beats, story.beats);
    assert.equal(film.result, story.result);
    assert.equal(film.winner, story.winner);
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
    const concise = asset.endsWith('-cut');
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
    gap(1.05);
    const film = {
        ...story,
        concise,
        timeline,
        fps: 24,
        linear: true,
        clock: samples / 44100,
        mode: 'Public highlights, omitted turns, cached synthetic performances',
        references: [story.result, ...timeline.flatMap((b) => (b.reveal ? [b.seq, b.reveal] : [b.seq]))],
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
    const flip = cue.word ? Math.max(0, Math.min(1, (age - cue.duration + 0.22) / 0.34)) : 0;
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
    text((jump ? 'LATER     /     ' : '') + team?.toUpperCase() + ' CLUE     /     ' + cue.clue, 480, 118, 34, accent);
    const hit = cue.outcome === 'correct';
    const value = result ? cue.word! : cue.word && !film.concise ? '?' : cue.player;
    const tint = result ? (hit ? accent : '#f2c368') : paper;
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
    ctx.fillStyle = '#080d1d';
    ctx.fillRect(0, 390, 960, 150);
    text(cue.player + '    /    PUBLIC LINE   ·   SYNTHETIC VOICE', 480, 425, 20);
    const words = cue.text.split(' ');
    const split = words.length > 7 ? Math.ceil(words.length / 2) : words.length;
    text(words.slice(0, split).join(' '), 480, words.length > 7 ? 470 : 492, 32);
    text(words.slice(split).join(' '), 480, 513, 32);
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
