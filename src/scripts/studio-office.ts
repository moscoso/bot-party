import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = 'game-1770576565819';
const root = 'exports/studio/office/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const record = read('data/games/' + source + '.json');
interface Turn {
    asker: string;
    target: string;
    question: string;
    answer: string;
}
const turns: Turn[] = record.turns;
assert.equal(turns.length, 4);
assert.equal(turns[0].question, turns[3].question);
assert.equal(turns[0].asker, turns[3].asker);
assert.equal(record.winner, 'civilians');
assert.equal(record.endReason, 'Spy guessed wrong!');
assert.equal(record.location, 'Bank');
assert.deepEqual(
    record.players.filter((p: { isSpy: boolean }) => p.isSpy).map((p: { name: string }) => p.name),
    ['Claude'],
);

const lines = [
    [
        'host',
        'Two AIs know where they work. Claude has to fake it, then guess the place.',
        0.16,
        'Confide in the viewer.',
    ],
    ...turns.flatMap((turn, i) => [
        [turn.asker, turn.question, 0.15, 'Cheery but robotic.'],
        [turn.target, turn.answer, 0.25, i === 3 ? 'Annoyed, then recover your fake enthusiasm.' : 'Natural, breezy.'],
    ]),
    ['host', 'Claude guessed wrong. They work at a bank. Gemini and GPT win.', 0.35, 'Matter of fact.'],
];
// Repeat the actual words using the very same audio as the first question.
const script = {
    source,
    seed: 32755,
    voices: {
        host: ['ryan', 'English. A very serious announcer on a corporate training tape.'],
        Gemini: ['serena', 'English. Unfailingly polite human resources manager.'],
        Claude: ['aiden', 'English. Fast talking sales rep covering for himself.'],
        GPT: ['vivian', 'English. Casual, lightly sarcastic.'],
    },
    lines: lines.filter((_, i) => i !== 7),
};
if (process.argv.includes('--cast')) {
    mkdirSync(root, { recursive: true });
    writeFileSync(root + 'script.json', JSON.stringify(script, null, 2));
    execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'office'], {
        stdio: 'inherit',
        timeout: 360000,
    });
}

interface Beat {
    tempo: number;
    start: number;
    duration: number;
    role: string;
    text: string;
    index: number;
    turn: number | null;
    file: string;
}
interface Film {
    source: string;
    timeline: Beat[];
    clock: number;
    fps: number;
    training: boolean;
    bonus: boolean;
    margin?: boolean;
    narrow?: boolean;
}
export function stageOffice(training: boolean, bonus = false, impact = false, margin = false, narrow = false) {
    const takes = read(root + 'takes.json').takes;
    let clock = 0.24;
    const timeline: Beat[] = lines.map(([role, text], index) => {
        const take = takes[index === 7 ? 1 : index > 7 ? index - 1 : index];
        assert(take.text === text && take.role === role && /^[a-f0-9]{16}\.wav$/.test(take.file));
        const start = clock;
        const tempo = bonus && index >= 3 && index <= 6 ? 1.23 : 1;
        clock += take.duration / tempo + (index === 7 ? 0.62 : take.gap);
        return {
            index,
            start,
            role: take.role,
            text: take.text,
            turn: index > 0 && index < 9 ? Math.ceil(index / 2) : null,
            file: take.file,
            duration: take.duration / tempo,
            tempo,
        };
    });
    clock += 2.2;
    const rate = 44100;
    const sound = new Float32Array(Math.ceil(rate * clock));
    for (const beat of timeline) {
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                root + beat.file,
                ...(beat.tempo === 1 ? [] : ['-af', 'atempo=' + beat.tempo]),
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 5000000 },
        );
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        assert(samples.length / rate < beat.duration + 0.12);
        const gain = Math.min(2.5, 0.115 / Math.sqrt(samples.reduce((total, x) => total + x * x, 0) / samples.length));
        samples.forEach((v, i) => (sound[Math.round(rate * beat.start) + i] += v * gain));
    }
    // An original muzak sting at the open, repeat and verdict.
    for (const index of [0, 1, 7, 9]) {
        const beat = timeline[index];
        const pitches = index === 9 ? [392, 311, 262, 196] : [392, 523, 659, 784];
        pitches.forEach((hz, n) => {
            const offset = Math.round(rate * (beat.start - 0.1 + n * 0.11));
            for (let i = 0; i < rate * 0.85; i++) {
                const t = i / rate;
                sound[offset + i] += 0.05 * Math.sin(2 * Math.PI * hz * t) * Math.exp(-6 * t);
            }
        });
    }
    if (impact) {
        // A mechanical stamp strikes just as the visual verdict appears, then rattles.
        const host = timeline.at(-1)!;
        const hit = Math.ceil((host.start + host.duration) * 18) / 18;
        let seed = 32755;
        for (const delay of [0, 0.072]) {
            const offset = Math.round((hit + delay) * rate);
            for (let i = 0; i < rate * 0.25; i++) {
                seed = (seed * 16807) % 2147483647;
                const t = i / rate;
                const snap = (seed / 2147483647 - 0.5) * Math.exp(-90 * t);
                const thud = Math.sin(2 * Math.PI * (145 - 250 * t) * t) * Math.exp(-38 * t);
                sound[offset + i] += (delay ? 0.14 : 0.43) * (snap + thud);
            }
        }
    }
    const film = {
        narrow,
        margin,
        impact,
        timeline,
        source,
        clock,
        training,
        bonus,
        fps: 18,
        mode: 'Legacy Spyfall, all four exchanges in order, newly performed. Turns 1 and 4 reuse the same question take. Host and graphics editorial. Specific wrong guess absent from record.',
    };
    const path = 'exports/studio/match/office-' + (narrow ? 'gutter' : margin ? 'margin' : impact ? 'stamp' : bonus ? 'bonus' : training ? 'training' : 'plain');
    writeFileSync(path + '.f32', Buffer.from(sound.map((x) => Math.tanh(x)).buffer));
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    return { film, path };
}
export function drawOffice(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const beat = film.timeline.filter((b) => b.start <= time).at(-1) ?? film.timeline[0];
    const age = Math.max(0, time - beat.start);
    const progress = Math.min(1, age / beat.duration);
    const index = beat.index;
    const navy = '#142d38',
        teal = '#13786f',
        paper = '#fffaea',
        red = '#c83c28',
        gold = '#f1bd3f';
    const cast = ['Gemini', 'Claude', 'GPT'];
    function box(x: number, y: number, w: number, h: number, color: string, radius = 0) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.fill();
    }
    function text(copy: string, x: number, y: number, size: number, color = navy, width = 900, font = 'Arial') {
        ctx.font = '900 ' + size + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(copy, x, y, width);
    }
    function circle(x: number, y: number, r: number, color: string) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }
    box(0, 0, 960, 540, paper);
    box(0, 0, 960, 55, navy);
    text('SPYFALL    /    AI STAFF TRAINING', 235, 37, 23, paper, 440, 'Consolas');
    text('REPERFORMED MATCH', 810, 36, 18, gold, 260, 'Consolas');
    const verdict = index === 9;
    const reveal = verdict && age > 1.4;
    const repeated = index === 7 || index === 8;
    const subhead = verdict
        ? reveal
            ? 'BANK   /   STAFF WIN'
            : 'WRONG GUESS'
        : index === 0
          ? 'WHO HIRED THE SPY?'
          : 'EXCHANGE   ' + beat.turn + ' / 4';
    text(subhead, 480, 104, 36, teal);
    cast.forEach((name, i) => {
        const active = beat.role === name;
        const spy = i === 1;
        const color = spy ? red : teal;
        const x = 195 + i * 285;
        const y = 245 - (active ? 9 : 0);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((i - 1) * 0.035 + (active ? 0.018 * Math.sin(age * 4) : 0));
        box(-116, -107, 242, 224, '#d4cdb6', 14);
        box(-121, -112, 242, 224, active ? gold : navy, 14);
        box(-114, -105, 228, 210, paper, 9);
        box(-25, -98, 50, 9, navy, 5);
        text(name, 0, -52, 32, navy, 193);
        box(-97, -41, 194, 100, spy ? '#f8ceb2' : '#c6e4d9', 5);

        const look = Math.sign(cast.indexOf(beat.role) - i) * 4;
        const annoyed = spy && repeated && age > 0.8;
        const blink = (time + 0.9 * i) % 3.4 < 0.12;
        const bounce = active ? Math.sin(12 * age) * 2 : 0;
        box(-65, -29 + bounce, 130, 72, navy, [30, 14, 5][i]);
        for (const side of [-1, 1]) {
            const eyeX = side * 27 + look;
            const eyeH = blink ? 2 : annoyed ? 6 : 20;
            box(eyeX - 6, -6 + bounce - eyeH / 2, 12, eyeH, paper, 5);
            if (annoyed) {
                ctx.save();
                ctx.translate(eyeX, -19);
                ctx.rotate(-side * 0.24);
                box(-13, -2, 26, 4, gold);
                ctx.restore();
            }
        }
        const mouth = active && progress < 1 ? 4 + 10 * Math.abs(Math.sin(15 * age)) : 3;
        box(-13, 19 + bounce - mouth / 2, 26, mouth, gold, 4);
        if (i === 2)
            for (const side of [-1, 1]) {
                ctx.strokeStyle = gold;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(side * 27, -6 + bounce, 18, 0, 2 * Math.PI);
                ctx.stroke();
            }
        if (i === 0) circle(0, -30 + bounce, 8, gold);
        text(spy ? 'SPY' : reveal ? 'BANK STAFF' : 'STAFF', 0, 89, 23, color, 190, 'Consolas');
        ctx.restore();
    });
    box(0, 378, 960, 162, navy);
    text(beat.turn ? beat.role.toUpperCase() : 'COMMENTARY', 480, 410, 21, gold, 380, 'Consolas');
    const rows: string[] = [];
    for (const word of beat.text.split(' ')) {
        if (!rows.length || rows.at(-1)!.length + word.length > 50) rows.push(word);
        else rows[rows.length - 1] += ' ' + word;
    }
    rows.forEach((row, i) => text(row, 480, 479 + (i - (rows.length - 1) / 2) * 34, 30, paper, 890));

    if (film.training) {
        const stamp = (copy: string, x: number, y: number, angle: number, width: number) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            const size = 1 + 0.24 * Math.max(0, 1 - age * 6);
            ctx.scale(size, size);
            box(-width / 2, -24, width, 48, paper, 4);
            ctx.lineWidth = 4;
            ctx.strokeStyle = red;
            ctx.strokeRect(-width / 2, -24, width, 48);
            text(copy, 0, 10, 27, red, width - 16, 'Consolas');
            ctx.restore();
        };
        if (index === 1 || index === 2) stamp('Q1', 154, 100, -0.1, 94);
        if (index === 7 && age > 0.92) stamp('Q1  AGAIN', 174, 100, -0.1, 186);
        if (index === 8) stamp('DUPLICATE', 160, 100, -0.09, 172);
        if (film.bonus) {
            if (index === 2 && progress > 0.7) stamp('BONUS REQUESTED', 783, 98, 0.04, 252);
            if (index === 4 && progress > 0.3) stamp('“LET’S JUST SAY”', 794, 95, 0.04, 250);
            if (index === 6 && progress > 0.45) {
                stamp('“LET’S JUST SAY”', 794, 95, 0.04, 250);
                stamp('“LET’S JUST SAY”', 166, 95, -0.04, 250);
            }
        } else {
            const position: [number, number, number] = film.margin ? [795, 90, 0.03] : [480, 270, -0.13];
            if (index === 2 && progress > 0.6) stamp('CRUSHING IT', ...position, 250);
            if (index === 8 && progress > 0.6) stamp('STILL CRUSHING IT', ...position, film.narrow ? 250 : 302);
        }
        if (verdict && progress >= 1) {
            box(0, 378, 960, 162, navy);
            text('PERFORMANCE REVIEW', 480, 422, 24, paper, 680, 'Consolas');
            if (film.bonus) stamp('BONUS DENIED', 480, 479, -0.05, 320);
            else stamp('DID NOT MEET QUARTERLY GOALS', 480, 479, -0.026, 610);
        }
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
}
