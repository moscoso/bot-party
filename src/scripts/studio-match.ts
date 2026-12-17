import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

type Team = 'blue' | 'red';
type Score = Record<Team, number>;
interface Play {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        playerId?: string;
        label?: string;
        text?: string;
        team?: Team;
        word?: string;
        color?: string;
        remaining?: Score;
        cells?: { text: string; color?: string; revealed?: boolean }[];
    };
}
interface Voice {
    id: string;
    duration: number;
    text: string;
}
interface Cue {
    kind: 'host' | 'clue' | 'guess' | 'result' | 'reaction' | 'pass' | 'final';
    t: number;
    duration: number;
    turn: number;
    team: Team;
    clue: string;
    seq?: number;
    id?: string;
    host?: number;
    speaker?: string;
    caption?: string;
    word?: string;
    color?: string;
    result?: number;
    score: Score;
    found: Record<string, string>;
}
interface Match {
    timeline: Cue[];
    words: string[];
    width: number;
    height: number;
    clock: number;
    fps: number;
    source: string;
    mode: string;
    omitted: number[];
    edition: string;
}
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const directory = 'exports/studio/match/';
const rate = 44100;

export function stageMatch(edition: string, lookup: (seq: number, game: unknown) => Voice): Match {
    const script = read('studio/match.json');
    const game = read('data/games/' + script.source + '.json');
    const events: Play[] = game.events.filter((e: Play) => e.visibility.scope === 'public');
    const takes = read(directory + 'takes.json').takes;
    const words = events.find((e) => e.type === 'board.grid')!.data.cells!.map((cell) => cell.text);
    const timeline: Cue[] = [];
    let clock = 0,
        turn = 0;
    let team: Team = 'blue',
        clue = '';
    let score: Score = { blue: 9, red: 8 };
    const found: Record<string, string> = {};
    function shot(kind: Cue['kind'], duration: number, extra: Partial<Cue> = {}) {
        timeline.push({
            t: clock,
            turn,
            team,
            clue,
            score: { ...score },
            found: { ...found },
            kind,
            duration,
            ...extra,
        });
        clock += duration;
    }
    function host(index: number) {
        const take = takes[index];
        assert.equal(take.text, script.lines[index][1]);
        shot('host', take.duration + 0.14, { host: index, speaker: 'COMMENTARY', caption: take.text });
    }
    function line(event: Play, kind: Cue['kind'], word?: string) {
        const voice = lookup(event.seq, game);
        assert.equal(voice.text, event.data.text);
        shot(kind, voice.duration / 1000 + (kind === 'clue' ? 0.63 : 0.12), {
            seq: event.seq,
            id: voice.id,
            speaker: event.data.playerId,
            caption: event.data.text,
            word,
        });
    }
    const rally = edition !== 'broadcast';
    if (rally) {
        // Preview the tie using only colors already revealed at that point.
        const previous = events.filter((e) => e.type === 'codenames.reveal' && e.seq <= 312);
        const preview = Object.fromEntries(previous.map((e) => [e.data.word!, e.data.color!]));
        assert.deepEqual(previous.at(-1)?.data.remaining, { red: 1, blue: 1 });
        host(11);
        Object.assign(timeline[0], { turn: 9, score: { red: 1, blue: 1 }, found: preview });
    }
    host(0);
    if (!rally) host(1);
    for (const event of events) {
        const data = event.data;
        if (event.type === 'player.spoke' && data.label === 'gives the clue') {
            turn++;
            team = turn % 2 ? 'blue' : 'red';
            clue = data.text!.replace(' - ', '  ×  ');
            if (turn === 2) host(3);
            if (turn === 9) host(6);
            line(event, 'clue');
            if (turn === 1 && rally) host(2);
        } else if (event.type === 'player.spoke' && data.label?.startsWith('suggests ')) {
            line(event, 'guess', data.label.slice(9));
        } else if (event.type === 'codenames.reveal') {
            const guess = timeline.at(-1)!;
            assert.equal(guess.word, data.word);
            assert.equal(data.team, team);
            const word = data.word!;
            assert(words.includes(word) && !found[word]);
            found[word] = data.color!;
            score = data.remaining!;
            shot('result', turn >= 9 ? 1.5 : 1.02, { word, color: data.color, result: event.seq });
            if (event.seq === 119) host(4);
            if (event.seq === 214) host(5);
            if (event.seq === 312) host(7);
        } else if (event.type === 'player.reacted' && (rally ? [104] : [31, 104]).includes(event.seq)) {
            line(event, 'reaction');
        } else if (event.type === 'player.spoke' && data.label === 'wants to stop') {
            if ([261, 286].includes(event.seq)) line(event, 'pass');
            else shot('pass', 0.85, { caption: 'Turn passed', speaker: data.playerId });
        }
    }
    assert.equal(turn, 10);
    assert.deepEqual(score, { red: 0, blue: 1 });
    assert.equal(
        events.find((e) => e.seq === 351)!.data.cells!.findIndex((cell) => cell.text === 'RING'),
        1,
    );
    host(9);
    host(['callback', 'cast'].includes(edition) ? 13 : 10);
    shot('final', 2.3);
    const film = {
        timeline,
        words,
        clock,
        fps: 24,
        width: 1280,
        height: 720,
        source: game.id,
        edition,
        mode: 'Complete competitive match. Original cached public speech with selected reactions and new commentator. Editorial team mascots.',
        omitted: events.filter((e) => !timeline.some((c) => c.seq === e.seq || c.result === e.seq)).map((e) => e.seq),
    };
    validateMatch(film, events);
    const audio = new Float32Array(Math.ceil(rate * clock));
    function note(start: number, hz: number, volume: number, length = 0.3, bend = 0) {
        for (let i = 0; i < length * rate; i++) {
            const t = i / rate;
            const phase = 2 * Math.PI * (hz * t + bend * t * t * 0.5);
            audio[Math.round(start * rate) + i] +=
                volume * Math.min(1, t * 125) * (1 - t / length) ** 2 * (Math.sin(phase) + 0.15 * Math.sin(phase * 2));
        }
    }
    for (const cue of timeline) {
        if (cue.kind === 'result') {
            const hit = cue.color === cue.team;
            note(cue.t + 0.12, hit ? 523 : 270, 0.09, 0.36, hit ? 85 : -245);
            note(cue.t + 0.26, hit ? 784 : 185, 0.085, 0.5, hit ? 0 : -165);
        }
        if (cue.kind === 'clue') note(cue.t, 330, 0.045, 0.32, 300);
        if (cue.host === 9)
            for (const [i, f] of [392, 523, 659, 784, 1046].entries()) note(cue.t + i * 0.18, f, 0.08, 0.7);
        if (!cue.id && cue.host === undefined) continue;
        const file = cue.id ? 'data/voice/' + cue.id + '.mp3' : directory + takes[cue.host!].file;
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            ['-v', 'error', '-i', file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-'],
            { maxBuffer: 8000000, timeout: 15000 },
        );
        const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const gain = Math.min(3, 0.135 / Math.sqrt(pcm.reduce((sum, s) => sum + s * s, 0) / pcm.length));
        for (let i = 0; i < pcm.length; i++) audio[Math.round(rate * cue.t) + i] += pcm[i] * gain;
    }
    const endgame = timeline.find((c) => c.turn === 9)!.t;
    for (let t = 0, i = 0; t < clock - 2; i++, t += t > endgame ? 0.19 : 0.25) {
        const chord = [110, 130.81, 98, 146.83][Math.floor(i / 8) % 4];
        if (i % 2 === 0) note(t, chord * (i % 8 === 6 ? 1.5 : 1), 0.046, 0.28, -14);
        if (i % 4 === 1) note(t, chord * 4, 0.018, 0.14);
        if (i % 4 === 0) note(t, 110, 0.06, 0.14, -460);
    }
    writeFileSync(directory + edition + '.json', JSON.stringify(film, null, 2));
    writeFileSync(directory + edition + '.f32', Buffer.from(audio.map((x) => Math.tanh(x)).buffer));
    return film;
}

export function validateMatch(film: Match, events: Play[]) {
    const visible = events.filter((event) => event.visibility.scope === 'public');
    assert.deepEqual(
        film.timeline.filter((c) => c.kind === 'clue').map((c) => c.seq),
        visible.filter((e) => e.data.label === 'gives the clue').map((e) => e.seq),
    );
    const lastBoard = visible.find((event) => event.seq === 351)?.data.cells;
    assert.deepEqual(
        lastBoard?.filter((cell) => cell.color === 'blue' && !cell.revealed).map((cell) => cell.text),
        ['RING'],
    );
    const results = visible.filter((e) => e.type === 'codenames.reveal');
    const shots = film.timeline.filter((c) => c.kind === 'result');
    assert.deepEqual(
        shots.map((c) => c.result),
        results.map((e) => e.seq),
    );
    const score = { blue: 9, red: 8 };
    for (const [i, c] of shots.entries()) {
        const data = results[i].data;
        assert.equal(c.team, data.team);
        assert.equal(c.word, data.word);
        assert.equal(c.color, data.color);
        if (c.color === 'red' || c.color === 'blue') score[c.color]--;
        assert.deepEqual(c.score, score);
        assert.deepEqual(c.score, data.remaining);
    }
}

// Rendered in an isolated browser page. The two animated desk lamps represent teams.
export function drawMatch(frame: number, film: Match) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= t).at(-1)!;
    const age = t - cue.t;
    const ink = '#101728',
        cream = '#fff7dc',
        gold = '#ffdc58';
    const palette = { blue: '#43baff', red: '#ff625d', neutral: '#8e98a9' };
    const color = palette[cue.team];
    const turn = cue.turn;
    const finishing = cue.kind === 'final' || cue.host === 9 || cue.host === 10 || cue.host === 13;
    const rally = film.edition !== 'broadcast';
    const teaser = cue.host === 11;
    const result = cue.kind === 'result';
    const correct = cue.color === cue.team;
    const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    function box(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function text(str: string, x: number, y: number, size: number, fill: string, width: number, font = 'Arial Black') {
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = fill;
        ctx.fillText(str, x, y, width);
    }
    function disc(x: number, y: number, r: number, fill: string) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    const spot = ctx.createRadialGradient(640, 210, 30, 640, 250, 730);
    spot.addColorStop(0, '#364772');
    spot.addColorStop(1, '#090f21');
    box(0, 0, 1280, 720, 0, spot);
    for (let i = 0; i < 58; i++) {
        const x = (i * 131) % 1280,
            y = 90 + ((i * 179) % 480);
        disc(x, y, 1 + Math.sin(t * 1.7 + i) * 0.7, '#ffffff2a');
    }
    for (const side of ['blue', 'red'] as const) {
        const x = side === 'blue' ? 112 : 1168;
        const accent = palette[side];
        const active = turn && side === cue.team;
        const win = finishing && side === 'red';
        const hit = result && active && correct;
        const miss = result && active && !correct;
        const left = side === 'blue';
        const teamName = left ? 'BLUE' : 'RED';
        box(x - 93, 27, 186, 63, 17, active || !turn ? accent : '#27344b');
        text(teamName, x, 60, 32, active || !turn ? ink : accent, 151);
        text('WORDS LEFT', x, 131, 19, cream, 170, 'Consolas');
        const scale = hit ? 0.14 * Math.sin(Math.min(1, age * 2) * Math.PI) : 0;
        text(String(cue.score[side]), x, 207, 126 * (1 + scale), accent, 163);
        if (film.edition === 'cast') {
            for (const giver of [true, false]) {
                const name = left ? (giver ? 'Claude' : 'GPT-2') : giver ? 'GPT-1' : 'Gemini';
                const y = giver ? 325 : 482;
                const speaking = cue.speaker === name && Boolean(cue.id);
                const anxious = giver && active && cue.kind === 'guess' && cue.score[side] === 1;
                const direction = left ? 1 : -1;
                const delay = giver ? 0.24 : 0.08;
                const response = Math.sin(Math.PI * Math.min(1, Math.max(0, age - delay) * 1.6));
                const lift = hit || win ? response * 12 : miss ? -response * 9 : 0;
                const casing = giver ? (left ? cream : '#ffa650') : accent;
                const radius = left ? (giver ? 12 : 23) : giver ? 32 : 8;
                const width = giver ? 48 : 58;
                if (speaking) box(x - 92, y - 49, 184, 148, 21, left ? '#163d62' : '#572737');
                ctx.save();
                ctx.translate(x + direction * (speaking ? 8 : 0), y - lift);
                ctx.rotate(direction * (miss ? -0.21 : anxious ? -0.14 : speaking ? 0.12 : 0.025));
                if (giver) {
                    ctx.strokeStyle = casing;
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.moveTo(-12, -27);
                    ctx.lineTo(-23, -44);
                    ctx.stroke();
                    disc(-23, -44, 4, accent);
                } else {
                    box(-width - 6, -16, width * 2 + 12, 34, 8, cream);
                }
                box(-width, -31, width * 2, 66, radius, casing);
                box(6 - width, -25, width * 2 - 12, 54, radius, '#071123');
                const glance = active && cue.kind === 'guess' && giver ? 6 : 0;
                for (const sign of [-1, 1]) {
                    ctx.save();
                    ctx.translate(sign * 17 + direction * 5, -5 + glance);
                    ctx.rotate(sign * (anxious || miss ? 0.52 : giver ? 0 : -0.38));
                    const blink = (t + y * 0.07 + x) % 4.1 < 0.11;
                    if (hit || win) {
                        ctx.beginPath();
                        ctx.arc(0, 2, 7, Math.PI, Math.PI * 2);
                        ctx.strokeStyle = accent;
                        ctx.lineWidth = 4;
                        ctx.stroke();
                    } else box(-5, -8, 10, blink ? 3 : 16, 5, accent);
                    ctx.restore();
                }
                if (speaking || anxious || miss) {
                    box(-9, 13, 18, speaking ? 4 + Math.abs(Math.sin(t * 18)) * 6 : 4, 4, cream);
                } else {
                    ctx.beginPath();
                    ctx.arc(0, 7, 11, 0.15 * Math.PI, 0.85 * Math.PI);
                    ctx.strokeStyle = accent;
                    ctx.lineWidth = 3;
                    ctx.stroke();
                }
                ctx.restore();
                text(name, x, y + 60, 26, speaking ? gold : cream, 166);
                text(giver ? 'GIVES CLUES' : 'GUESSES', x, y + 84, 17, accent, 168, 'Consolas');
            }
            continue;
        }
        const bob = win
            ? Math.abs(Math.sin(t * 8)) * 25
            : hit
              ? Math.sin(Math.min(1, age * 2) * Math.PI) * 26
              : Math.sin(t * 3 + x) * 4;
        ctx.save();
        ctx.translate(x, 345 - bob + (miss ? 15 : 0));
        ctx.rotate((left ? 0.07 : -0.07) + (miss ? 0.22 : 0));
        const speak = cue.speaker === (left ? 'GPT-2' : 'Gemini') || cue.speaker === (left ? 'Claude' : 'GPT-1');
        box(-68, -44, 136, 100, 32, '#060b1d');
        box(-66, -52, 132, 100, 32, accent);
        box(-56, -40, 112, 74, 25, ink);
        const blink = (t + x * 0.05) % 3.6 < 0.135;
        for (const s of [-1, 1]) {
            const eyeX = 22 * s + (left ? 6 : -6);
            if (miss) {
                ctx.strokeStyle = '#ff915a';
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.moveTo(eyeX - 8, -21);
                ctx.lineTo(eyeX + 8, -4);
                ctx.moveTo(eyeX + 8, -21);
                ctx.lineTo(eyeX - 8, -4);
                ctx.stroke();
            } else if (hit || win) {
                ctx.strokeStyle = cream;
                ctx.lineWidth = 6;
                ctx.beginPath();
                ctx.arc(eyeX, -6, 9, Math.PI, Math.PI * 2);
                ctx.stroke();
            } else box(eyeX - 6, -15, 12, blink ? 3 : 20, 6, cream);
        }

        const mouth = speak ? 4 + Math.abs(Math.sin(t * 18)) * 10 : 4;
        box(-12, 14, 24, mouth, 5, miss ? gold : accent);
        ctx.restore();
        text(left ? 'Claude' : 'GPT-1', x, 438, 25, cream, 177);
        text('GIVES CLUES', x, 466, 16, accent, 168, 'Consolas');
        text(left ? 'GPT-2' : 'Gemini', x, 514, 25, cream, 177);
        text('GUESSES', x, 542, 16, accent, 168, 'Consolas');
    }
    box(226, 27, 828, 63, 18, '#090e1e');
    const top = teaser
        ? 'MATCH POINT'
        : finishing
          ? 'RED WINS   /   8 FOR 8'
          : !turn
            ? 'FIRST TO ZERO WINS'
            : cue.kind === 'pass'
              ? 'PASS   /   TURN OVER'
              : cue.clue;
    text(top, 640, 60, 35, finishing ? palette.red : !turn ? gold : color, 520);
    text(turn ? 'TURN ' + turn + '/10' : 'WORD RACE', 315, 60, 18, cream, 150, 'Consolas');
    text(
        !turn
            ? '4 AI PLAYERS'
            : finishing
              ? 'FINAL'
              : cue.score.blue === 1 && cue.score.red === 1
                ? 'TIED!'
                : 'CLUE × COUNT',
        965,
        60,
        18,
        gold,
        152,
        'Consolas',
    );
    const pitchX = 166,
        pitchY = 90;
    for (const [i, word] of film.words.entries()) {
        const x = 640 + ((i % 5) - 2) * pitchX;
        const y = 158 + Math.floor(i / 5) * pitchY;
        const selected = cue.word === word;
        const ring = (cue.host === 10 || cue.host === 13 || cue.kind === 'final') && word === 'RING';
        const pointer = selected && cue.kind === 'guess' && age > cue.duration * 0.58;
        const flip = selected && result ? Math.min(1, age / 0.4) : 1;
        const face = ring ? 'blue' : flip >= 0.5 ? cue.found[word] : undefined;
        const fill = face ? palette[face as keyof typeof palette] : cream;
        const light = pointer || ring || (selected && result);
        const lift = light ? 6 : 0;
        const deal = rally && !turn ? ease((age - i * 0.025) * 2.5) : 1;
        ctx.save();
        ctx.translate(x, y - lift - (1 - deal) * 600);
        ctx.scale(1, Math.max(0.025, Math.abs(Math.cos(flip * Math.PI))));
        box(-78, -33, 156, 78, 12, '#070d20');
        if (light) {
            ctx.shadowBlur = 18;
            ctx.shadowColor = gold;
            box(-81, -40, 162, 81, 14, gold);
            ctx.shadowBlur = 0;
        }
        box(-76, -34, 152, 74, 11, face ? '#101c36' : '#b3a98e');
        box(-76, -36, 152, 70, 11, fill);
        box(-68, -33, 136, 3, 2, '#ffffff73');
        text(word, 0, -1, 24, ink, 139);
        if (face) {
            const stripe = face === 'neutral' ? '#444c60' : ink;
            box(-17, 23, 34, 4, 2, stripe);
        }
        ctx.restore();
    }
    if (rally && (teaser || cue.kind === 'clue' || cue.host === 7 || cue.host === 5)) {
        const countdown = cue.duration - age;
        const open = ease(age / 0.18) * ease(countdown / 0.21);
        const bandColor = teaser || cue.host === 7 ? gold : color;
        const headline = teaser || cue.host === 7 ? '1   :   1' : cue.host === 5 ? 'SIX STRAIGHT' : cue.clue;
        const sub = teaser
            ? 'COMING UP   /   BOTH TEAMS ONE AWAY'
            : cue.host === 7
              ? 'BLUE CAN WIN ON THIS GUESS'
              : cue.host === 5
                ? 'GEMINI HASN’T MISSED'
                : cue.team === 'blue'
                  ? 'CLAUDE   →   GPT-2'
                  : 'GPT-1   →   GEMINI';
        ctx.save();
        ctx.translate(640, 338);
        ctx.rotate(-0.04);
        ctx.scale(open, open);
        box(-370, -111, 754, 250, 24, '#03071ede');
        box(-379, -126, 758, 248, 24, bandColor);
        box(-370, -117, 740, 230, 18, ink);
        text(headline, 0, -25, 96, bandColor, 689);
        text(sub, 0, 64, 27, cream, 691, 'Consolas');
        ctx.restore();
    }
    if (rally && result && age > 0.25) {
        const emphasis = ease((age - 0.25) / 0.16) * ease((cue.duration - age) / 0.14);
        const position = film.words.indexOf(cue.word!);
        const start = 640 + ((position % 5) - 2) * pitchX;
        const target = cue.team === 'blue' ? 112 : 1168;
        const progress = ease((age - 0.25) / 0.58);
        const x = start + (target - start) * progress;
        const y = 158 + Math.floor(position / 5) * pitchY;
        const height = y + (205 - y) * progress - 88 * Math.sin(progress * Math.PI);
        disc(x, height, 21 * emphasis, correct ? gold : cream);
        text(correct ? '✓' : '×', x, height, 26 * emphasis, ink, 39, 'Segoe UI');
    }
    box(19, 583, 1242, 119, 21, '#070e21');
    let copy = cue.caption ?? '';
    let label = cue.speaker ?? '';
    if (cue.kind === 'clue') {
        label += '   /   CLUE';
        copy = cue.clue;
    }
    if (result) {
        label = correct ? 'HIT' : 'MISS';
        copy = cue.word + (correct ? '   +   ' + cue.team.toUpperCase() : '   /   NEUTRAL. TURN OVER.');
    }
    if (cue.kind === 'final') {
        label = 'FULL TIME';
        copy = 'GPT-1 + GEMINI   /   PERFECT GAME';
    }
    const accent =
        cue.host !== undefined ? gold : cue.speaker === 'Gemini' || cue.speaker === 'GPT-1' ? palette.red : color;
    box(38, 607, 200, 70, 15, accent);
    text(label, 138, 643, 22, ink, 178);
    if (copy.length > 55) {
        const split = copy.lastIndexOf(' ', Math.ceil(copy.length / 2) + 6);
        text(copy.slice(0, split), 747, 624, 30, cream, 940, 'Segoe UI');
        text(copy.slice(split + 1), 747, 661, 30, cream, 940, 'Segoe UI');
    } else text(copy, 747, 643, result ? 36 : 32, cream, 946, 'Segoe UI');
    if (finishing) {
        for (let i = 0; i < 65; i++) {
            const x = (i * 173 + Math.sin(i + t * 4) * 40) % 1280,
                y = ((t * (100 + (i % 6) * 21) + i * 73) % 610) - 50;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(t * 4 + i);
            box(-3, -7, 7, 14, 1, [gold, cream, palette.red][i % 3]);
            ctx.restore();
        }
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
