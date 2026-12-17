import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

interface Turn {
    asker: string;
    target: string;
    question: string;
    answer: string;
}
interface RecordOfPlay {
    players: { name: string; isSpy: boolean }[];
    turns: Turn[];
    location: string;
    winner: string;
    endReason: string;
}
const directory = 'exports/studio/second/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const source = 'game-1770585093236';

function script(game: RecordOfPlay) {
    assert.equal(game.location, 'Theatre');
    assert.equal(game.winner, 'spy');
    assert.equal(game.endReason, 'Spy was caught but correctly guessed the location!');
    assert.deepEqual(
        game.players.filter((player) => player.isSpy).map((player) => player.name),
        ['GPT'],
    );
    assert.equal(game.turns.length, 3);
    const voices = {
        host: ['ryan', 'English. Intimate, dry and conspiratorial.'],
        Gemini: ['serena', 'English. Breezy and playful.'],
        GPT: ['aiden', 'English. Bluffing with effortless confidence.'],
        Claude: ['vivian', 'English. Curious, observant and sharp.'],
    };
    const lines = [
        ['host', 'GPT is the spy. The other two know where they are.', 0.15, 'Whisper the secret.'],
        ...game.turns.flatMap((turn) => [
            [turn.asker, turn.question, 0.12, 'Ask naturally.'],
            [turn.target, turn.answer.replace('😉', '').trim(), 0.22, 'Answer casually.'],
        ]),
        ['host', 'They caught GPT!', 0.65, 'Declare victory.'],
        ['host', 'One last guess. Where are we?', 0.9, 'Change tack. Make them wait.'],
        ['host', 'The theatre. GPT wins.', 1.2, 'Dry, with a smile.'],
    ];
    return { source, voices, seed: 71421, lines };
}

export function castSecondChance() {
    mkdirSync(directory, { recursive: true });
    writeFileSync(directory + 'script.json', JSON.stringify(script(read('data/games/' + source + '.json')), null, 2));
    execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'second'], {
        timeout: 360000,
        stdio: 'inherit',
        env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
    });
}

interface Cue {
    role: string;
    text: string;
    file: string;
    duration: number;
    gap: number;
    start: number;
    turn: number | null;
}
interface Film {
    clues?: boolean;
    source: string;
    early: boolean;
    timeline: Cue[];
    clock: number;
    fps: number;
    mode: string;
}

export function verifySecondChance(film: Film, game: RecordOfPlay) {
    assert.equal(film.source, source);
    assert.deepEqual(
        film.timeline.map((cue) => [cue.role, cue.text]),
        script(game)
            .lines.slice(film.clues ? 1 : 0)
            .map((line) => line.slice(0, 2)),
    );
    film.timeline.forEach((cue, position) => {
        const i = position + Number(!!film.clues);
        assert.equal(cue.turn, i >= 1 && i <= 6 ? Math.ceil(i / 2) : null);
    });
}

export function stageSecondChance(path: string, early: boolean) {
    const clues = path.endsWith('-clues');
    if (!existsSync(directory + 'takes.json')) castSecondChance();
    const takes: Cue[] = read(directory + 'takes.json').takes;
    let clock = 0.16;
    const timeline = takes.slice(clues ? 1 : 0).map(({ role, text, file, duration, gap }, position) => {
        const index = position + Number(clues);
        const start = clock;
        clock += duration + gap;
        return { role, text, file, duration, gap, start, turn: index >= 1 && index <= 6 ? Math.ceil(index / 2) : null };
    });
    const film = {
        source,
        early,
        clues,
        timeline,
        clock,
        fps: 24,
        mode: 'Legacy Spyfall. All three exchanges reperformed in order. Wink omitted in speech. New host narration.',
    };
    verifySecondChance(film, read('data/games/' + source + '.json'));
    const rate = 44100;
    const mix = new Float32Array(Math.ceil(clock * rate));
    for (const cue of timeline) {
        assert(/^[a-f0-9]{16}\.wav$/.test(cue.file));
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            ['-v', 'error', '-i', directory + cue.file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-'],
            { maxBuffer: 6000000 },
        );
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0.1);
        samples.forEach((sample, i) => (mix[Math.round(cue.start * rate) + i] = (sample * 0.8) / peak));
    }
    for (const [index, chord] of [
        [7, [196, 233, 294]],
        [9, [330, 415, 494, 660]],
    ] as const) {
        chord.forEach((pitch, note) => {
            const offset = Math.round((timeline[index - Number(clues)].start + note * 0.09) * rate);
            for (let i = 0; i < rate; i++)
                mix[offset + i] += 0.045 * Math.sin((2 * Math.PI * pitch * i) / rate) * Math.exp((-5 * i) / rate);
        });
    }
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    writeFileSync(path + '.f32', Buffer.from(mix.buffer));
    return film;
}

export function drawSecondChance(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const cue = film.timeline.filter((item) => item.start <= time).at(-1) ?? film.timeline[0];
    const position = film.timeline.indexOf(cue);
    const index = position + Number(!!film.clues);
    const age = time - cue.start;
    const result = index === 9;
    const cream = '#fff1c7',
        ink = '#151226',
        gold = '#ffc858';
    function title(text: string, x: number, y: number, size: number, color = cream, width = 900) {
        ctx.font = 'bold ' + size + 'px Arial';
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y, width);
    }
    function oval(x: number, y: number, w: number, h: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 960, 540);
    const names = ['Gemini', 'GPT', 'Claude'];
    const colors = ['#61d2bc', '#ff7471', '#d3acff'];
    const active = cue.role === 'host' ? 1 : names.indexOf(cue.role);
    const previous = names.indexOf(film.timeline[position - 1]?.role);
    const from = previous < 0 ? 1 : previous;
    const focus = from + (active - from) * Math.min(1, Math.max(0, age / 0.22));
    const beam = ctx.createRadialGradient(190 + focus * 290, 260, 20, 190 + focus * 290, 260, 260);
    beam.addColorStop(0, '#ffda9466');
    beam.addColorStop(1, '#ffda9400');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 100, 960, 310);
    const headline = result
        ? 'THEATRE   /   GPT WINS'
        : index === 7
          ? 'SPY CAUGHT'
          : index === 8
            ? 'ONE LAST GUESS'
            : cue.turn
              ? 'EXCHANGE   ' + cue.turn + '  /  3'
              : 'FIND THE SPY';
    // Use only clues the audience has already heard, without claiming these caused GPT's guess.
    const hints = [
        { turn: 1, after: 2.9, word: 'MATINEE' },
        { turn: 2, after: 2.7, word: 'AUDIENCE' },
        { turn: 3, after: 1.5, word: 'ACOUSTICS' },
        { turn: 6, after: 2.7, word: 'DRAMA' },
    ].filter((hint) => index > hint.turn || (index === hint.turn && age >= hint.after));
    const banner = hints.length ? hints.map((hint) => hint.word).join('   +   ') : 'HOW TO HELP A SPY';
    title(film.clues && index < 7 ? banner : headline, 480, 42, 40, gold);
    title(
        result
            ? 'Correct location'
            : index >= 8 || film.early
              ? 'GPT wins by naming the place, even if caught'
              : 'Two know the place. GPT is bluffing.',
        480,
        88,
        27,
    );
    for (const [seat, name] of names.entries()) {
        const speaking = seat === active && cue.role !== 'host' && age >= 0 && age < cue.duration;
        const x = 190 + seat * 290;
        const color = colors[seat];
        const y = 249 + Math.sin(time * 3 + seat) * 3 - (speaking ? 12 : 0);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((active - seat) * 0.045 + (speaking ? 0.04 * Math.sin(age * 9) : 0));
        ctx.globalAlpha = active === seat ? 1 : 0.74;
        oval(0, 64, 92, 46, color);
        oval(0, -16, 74, 82, color);
        if (seat === 1) {
            oval(0, -52, 96, 12, ink);
            ctx.fillStyle = ink;
            ctx.fillRect(-57, -101, 114, 50);
            ctx.fillStyle = gold;
            ctx.fillRect(-57, -71, 114, 9);
        }
        for (const side of [-1, 1]) {
            const blinking = (time + seat * 1.1) % 3.6 < 0.115;
            oval(side * 31, -17, 26, blinking ? 2 : 22, cream);
            if (!blinking) oval(side * 31 + Math.sign(active - seat) * 9, -17, 10, 14, ink);
        }
        const shocked = index === 7 ? seat === 1 : result && seat !== 1;
        if (shocked || speaking)
            oval(0, 27, shocked ? 14 : 20, shocked ? 18 : 4 + Math.abs(Math.sin(age * 15)) * 11, ink);
        else {
            ctx.strokeStyle = ink;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(0, 10, 24, 0.2 * Math.PI, 0.8 * Math.PI);
            ctx.stroke();
        }
        ctx.restore();
        title(name + (seat === 1 ? '  /  SPY' : ''), x, 375, 29, active === seat ? cream : color);
    }
    ctx.fillStyle = '#090917';
    ctx.fillRect(0, 405, 960, 135);
    const lines = [''];
    for (const word of cue.text.split(' ')) {
        if (lines.at(-1)!.length + word.length > 48) lines.push('');
        lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    lines.forEach((line, i) => title(line, 480, 472 + (i - (lines.length - 1) / 2) * 37, 31));
    return ctx.canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
}
