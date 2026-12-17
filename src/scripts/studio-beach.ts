import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';

const root = 'exports/studio/';
const directory = root + 'beach/';
const source = 'game-1770575977579';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
interface Archive {
    location: string;
    endReason: string;
    winner: string;
    players: { name: string; isSpy: boolean }[];
    turns: { asker: string; target: string; question: string; answer: string }[];
}
type Line = [string, string, number, string];
interface Take {
    role: string;
    text: string;
    duration: number;
    file: string;
    gap: number;
}
interface Cue extends Take {
    index: number;
    turn: number | null;
    start: number;
    tempo: number;
}
interface Film {
    source: string;
    mode: string;
    postcard: boolean;
    couch?: boolean;
    timeline: Cue[];
    clock: number;
    fps: number;
}

export function beachScript(game: Archive) {
    assert.equal(game.location, 'Beach');
    assert.equal(game.winner, 'spy');
    assert.equal(game.endReason, 'Spy was caught but correctly guessed the location!');
    assert.deepEqual(
        game.players.filter((p) => p.isSpy).map((p) => p.name),
        ['GPT-2'],
    );
    assert.deepEqual(
        game.turns.map((t) => [t.asker, t.target]),
        [
            ['GPT-1', 'GPT-2'],
            ['GPT-2', 'Claude'],
            ['Claude', 'GPT-1'],
            ['GPT-1', 'Gemini'],
        ],
    );
    assert(game.turns[2].question.startsWith('GPT-2,'));
    const voices = {
        host: ['ryan', 'English. Sports announcer with dry comic timing.'],
        'GPT-1': ['aiden', 'English. A relaxed surfer.'],
        'GPT-2': ['vivian', 'English. Playful and a little smug.'],
        Claude: ['serena', 'English. Friendly but getting suspicious.'],
        Gemini: ['dylan', 'English. Answer quickly and naturally.'],
    };
    const lines: Line[] = [
        ['host', 'Three AIs know the location. The spy wins by naming it.', 0.15, 'Fast and clear.'],
    ];
    for (const [i, turn] of game.turns.entries()) {
        lines.push([turn.asker, turn.question, 0.1, 'Curious. Keep it moving.']);
        lines.push([turn.target, turn.answer, 0.18, i === 0 ? 'Laugh at your own joke.' : 'Quick, casual.']);
    }
    lines.push(['host', 'They caught the spy!', 0.58, 'Celebrate.']);
    lines.push(['host', 'One last guess.', 0.62, 'Suddenly quiet.']);
    lines.push(['host', 'The beach. GPT Two got it right. The spy wins!', 0.85, 'Delighted by the reversal.']);
    lines.push([
        'host',
        'GPT Two is the spy. Every question could give the place away.',
        0.14,
        'Brisk and conspiratorial.',
    ]);
    return { source, voices, lines, seed: 82570 };
}

function cast(pickups = false) {
    assert(!existsSync(root + 'STOP'));
    assert.equal(readFileSync(root + 'worker.lock', 'utf8').trim(), String(process.pid));
    const project = pickups ? 'beach-pickups' : 'beach';
    const folder = root + project + '/';
    mkdirSync(folder, { recursive: true });
    const original = beachScript(read('data/games/' + source + '.json'));
    const script = JSON.stringify(
        pickups
            ? {
                  ...original,
                  seed: 82602,
                  lines: [
                      [
                          'Claude',
                          original.lines[5][1].replace('GPT-2', 'G P T Two'),
                          0.1,
                          'English. Say the number two clearly.',
                      ],
                  ],
              }
            : original,
        null,
        2,
    );
    if (existsSync(folder + 'script.json')) assert.equal(readFileSync(folder + 'script.json', 'utf8'), script);
    else writeFileSync(folder + 'script.json', script, { flag: 'wx' });
    if (!existsSync(folder + 'takes.json'))
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', project], {
            stdio: 'inherit',
            windowsHide: true,
            timeout: 360000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        });
}
if (process.argv[1]?.endsWith('studio-beach.ts') && process.argv.includes('--cast')) {
    const lock = root + 'worker.lock';
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    try {
        cast(process.argv.includes('--pickups'));
    } finally {
        unlinkSync(lock);
    }
}

export function verifyBeach(film: Film, game: Archive, asset: string) {
    const script = beachScript(game);
    assert.equal(film.source, source);
    assert.equal(asset, film.couch ? 'match/beach-couch' : film.postcard ? 'match/beach-postcard' : 'match/beach-file');
    if (film.couch) assert(film.postcard);
    const order = film.postcard
        ? [film.couch ? 0 : 12, 1, 2, 5, 6, 7, 8, 9, 10, 11]
        : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    assert.deepEqual(
        film.timeline.map((c) => [c.index, c.role, c.text, c.turn]),
        order.map((i) => [i, ...script.lines[i].slice(0, 2), i > 0 && i <= 8 ? Math.ceil(i / 2) : null]),
    );
}

export function stageBeach(asset: string) {
    cast();
    const game = read('data/games/' + source + '.json');
    const takes: Take[] = read(directory + 'takes.json').takes;
    const couch = asset === 'match/beach-couch';
    const postcard = couch || asset === 'match/beach-postcard';
    if (postcard) {
        cast(true);
        const pickup: Take = read(root + 'beach-pickups/takes.json').takes[0];
        assert.equal(pickup.text, takes[5].text.replace('GPT-2', 'G P T Two'));
        takes[5] = { ...pickup, text: takes[5].text };
    }
    let clock = 0.1;
    const timeline: Cue[] = [];
    for (const index of postcard
        ? [couch ? 0 : 12, 1, 2, 5, 6, 7, 8, 9, 10, 11]
        : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
        const take = takes[index];
        const turn = index > 0 && index <= 8 ? Math.ceil(index / 2) : null;
        const tempo = postcard && turn ? 1.16 : 1;
        const duration = take.duration / tempo;
        timeline.push({ ...take, index, turn, tempo, duration, start: clock });
        clock += duration + take.gap;
    }
    const film: Film = {
        source,
        postcard,
        couch,
        timeline,
        clock,
        fps: 24,
        mode:
            'Public legacy turns reperformed with editorial host. T3 names GPT-2, target GPT-1. No vote details or direct quote of guess.' +
            (postcard ? ' Omit T2. Illustrated clues for viewers only.' : ' All four turns.'),
    };
    verifyBeach(film, game, asset);
    const rate = 44100;
    const mix = new Float32Array(Math.ceil(clock * rate));
    function bell(at: number, hz: number) {
        for (let i = 0; i < rate * 0.62; i++) {
            const t = i / rate;
            mix[Math.round(at * rate) + i] += 0.064 * Math.exp(-7 * t) * Math.sin(2 * Math.PI * hz * t);
        }
    }
    for (const cue of timeline) {
        assert(/^[a-f0-9]{16}\.wav$/.test(cue.file));
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                (postcard && cue.index === 5 ? root + 'beach-pickups/' : directory) + cue.file,
                '-af',
                'atempo=' + cue.tempo,
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 8000000 },
        );
        const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const peak = pcm.reduce((max, x) => Math.max(max, Math.abs(x)), 0.1);
        pcm.forEach((x, i) => (mix[Math.round(cue.start * rate) + i] += (x * 0.76) / peak));
        if (cue.index === 9) [523, 659, 784].forEach((hz, i) => bell(cue.start + i * 0.12, hz));
        if (cue.index === 10) bell(cue.start, 147);
        if (cue.index === 11) [392, 523, 659, 1046].forEach((hz, i) => bell(cue.start + 0.45 + i * 0.11, hz));
    }
    writeFileSync(root + asset + '.json', JSON.stringify(film, null, 2));
    writeFileSync(root + asset + '.f32', Buffer.from(mix.buffer));
    return film;
}

export function drawBeach(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const cue = film.timeline.filter((c) => c.start <= time).at(-1) ?? film.timeline[0];
    const age = Math.max(0, time - cue.start);
    const { index, turn } = cue;
    const navy = '#102e43',
        paper = '#fff5d9',
        red = '#cd3834',
        mint = '#70e0c8';
    function rect(x: number, y: number, w: number, h: number, color: string, r = 0) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function dot(x: number, y: number, r: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    function label(copy: string, x: number, y: number, size: number, color: string, max = 890) {
        ctx.font = '900 ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(copy, x, y, max);
    }
    rect(0, 0, 960, 540, navy);
    rect(20, 18, 920, 364, paper, 12);
    label('SPYFALL    /    REPERFORMED', 217, 48, 19, navy, 354);
    label(
        turn
            ? 'TURN   ' + turn + '   /   4'
            : index === 9
              ? 'IDENTIFIED'
              : index === 10
                ? 'LAST CHANCE'
                : index === 11
                  ? 'RESULT'
                  : 'MISSION',
        810,
        48,
        18,
        red,
        205,
    );
    rect(42, 74, 876, 215, '#bfded8', 5);
    const result = index === 11;
    const caught = index === 9;
    const verdict = caught
        ? 'SPY CAUGHT'
        : index === 10
          ? 'CAN THE SPY NAME IT?'
          : result
            ? 'BEACH   /   SPY WINS'
            : '';
    if (film.postcard) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(42, 74, 876, 215);
        ctx.clip();
        const sky = ctx.createLinearGradient(0, 74, 0, 240);
        sky.addColorStop(0, '#ff9463');
        sky.addColorStop(1, '#ffe399');
        ctx.fillStyle = sky;
        ctx.fillRect(42, 74, 876, 215);
        const sunY = 244 - 114 * Math.min(1, time / 9);
        dot(745, sunY, 53, '#fff4bb');
        for (let n = 0; n < 6; n++) {
            const x = 35 + ((n * 227 + time * 14) % 970);
            const y = 111 + ((n * 41) % 80);
            rect(x - 50, y, 100, 10, '#fff5daaa', 8);
            dot(x, y - 3, 13, '#fff5daaa');
        }
        function wave(x: number, layer: number) {
            return 205 + layer * 25 + Math.sin(x / 51 + time * 1.9 + layer) * 5 + Math.sin(x / 22 - time) * 2;
        }
        function water(layer: number, color: string) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(40, 300);
            for (let x = 40; x < 928; x += 3) ctx.lineTo(x, wave(x, layer));
            ctx.lineTo(930, 300);
            ctx.fill();
            for (let n = 0; n < 19; n++) {
                const x = 48 + ((n * 127 + time * 21) % 875);
                rect(x, wave(x, layer) + 8 + (n % 3) * 5, 11 + (n % 5) * 4, 2, '#ffffff88', 2);
            }
        }
        water(0, '#198e9c');
        water(1, '#47cdbc');
        // The couch is an illustration of the spy's answer, never a literal location claim.
        const couchCue = film.timeline.find((c) => c.index === 2)!;
        const progress = Math.max(0, Math.min(1, (time - couchCue.start - 1.8) / 2.2));
        const x = 1060 - 372 * (1 - (1 - progress) ** 3);
        ctx.save();
        ctx.translate(x, wave(x, 2) - 4);
        ctx.rotate(0.045 * Math.sin(time * 1.9));
        if (turn === 4 || (index >= 9 && index <= 11)) {
            ctx.save();
            ctx.translate(55, 0);
            ctx.rotate(0.19);
            rect(-4, -146, 8, 153, navy);
            for (let i = 0; i < 6; i++) {
                ctx.fillStyle = i % 2 ? paper : red;
                ctx.beginPath();
                ctx.moveTo(0, -105);
                ctx.ellipse(0, -105, 116, 48, 0, Math.PI + (i * Math.PI) / 6, Math.PI + ((i + 1) * Math.PI) / 6);
                ctx.fill();
            }
            ctx.restore();
        }
        if (film.couch) {
            rect(-111, -79, 222, 84, navy, 26);
            rect(-105, -74, 210, 75, '#db533d', 22);
            for (const side of [-1, 1]) {
                rect(side * 103 - 23, -46, 46, 57, navy, 13);
                rect(side * 103 - 18, -42, 36, 47, '#ff925e', 11);
            }
            rect(-82, -29, 164, 41, '#ffac74', 9);
        }
        ctx.translate(0, -59 + Math.sin(time * 2) * 3 + (caught ? 15 : 0));
        rect(-32, 0, 64, 42, navy, 15);
        dot(0, -15, 40, navy);
        dot(0, -15, 35, '#ffc578');
        rect(-49, -44, 98, 9, navy, 4);
        rect(-31, -62, 62, 25, navy, 7);
        rect(-36, -26, 72, 7, navy);
        for (const side of [-1, 1]) {
            dot(side * 17, -18, 15, navy);
            dot(side * 17 - 4, -22, 3, paper);
        }
        ctx.strokeStyle = navy;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, caught ? 15 : -3, 11, caught ? Math.PI : 0, caught ? Math.PI * 2 : Math.PI);
        ctx.stroke();
        ctx.restore();
        water(2, '#0a617a');
        if (result) {
            for (let i = 0; i < 55; i++) {
                const y = ((age * 119 + 71 * i) % 246) + 60;
                rect(49 + ((i * 139 + Math.sin(time * 4 + i) * 12) % 865), y, 6, 10, [paper, red, mint][i % 3]);
            }
        }
        ctx.restore();
        const headline =
            verdict ||
            (index === 12
                ? 'GPT-2 IS THE SPY'
                : index === 1
                  ? age < 4
                      ? 'FIRST CLUE'
                      : 'HOT SUN, COOL BREEZE'
                  : index === 2
                    ? age < 3
                        ? 'THE COVER STORY'
                        : 'VACATION AT HOME'
                    : turn === 3
                      ? 'WRONG NUMBER?'
                      : index === 7
                        ? age < 3
                            ? 'ONE MORE CLUE'
                            : 'SUNBLOCK'
                        : 'FIND SOME SHADE');
        if (film.couch) rect(66, 104, 398, 102, navy, 8);
        label(
            verdict ? 'THE VERDICT' : !turn ? 'GUESS THE PLACE TO WIN' : 'POSTCARD   /   ' + turn,
            265,
            133,
            18,
            mint,
            375,
        );
        label(index === 0 ? 'GPT-2 IS THE SPY' : headline, 265, 170, 31, paper, 370);
        if (caught || result) {
            ctx.save();
            ctx.translate(490, 237);
            ctx.rotate(-0.13);
            rect(-114, -28, 228, 56, red, 5);
            label(caught ? 'CAUGHT!' : 'ESCAPED!', 0, 0, 34, paper, 210);
            ctx.restore();
        }
    } else {
        for (let n = 0; n < 14; n++) rect(42, 78 + n * 16, 876, 1, '#a9d1cb');
        label(
            verdict ||
                (turn
                    ? turn === 3
                        ? 'TWO DIFFERENT TARGETS'
                        : index % 2
                          ? 'QUESTION'
                          : 'ANSWER'
                    : 'FIND THE LOCATION'),
            480,
            133,
            35,
            navy,
            810,
        );
        label(verdict ? 'GPT-2' : cue.role === 'host' ? 'GPT-2 IS THE SPY' : cue.role, 480, 216, 72, red, 780);
    }
    const players = ['GPT-1', 'GPT-2', 'Claude', 'Gemini'];
    players.forEach((name, i) => {
        const active = name === cue.role || (cue.role === 'host' && i === 1);
        const x = 147 + i * 222;
        rect(x - 102, 305, 204, 58, active ? navy : '#e7ddc5', 9);
        label(i === 1 ? 'GPT-2 • SPY' : name, x, 333, 23, active ? mint : navy, 186);
    });
    label(
        turn === 3
            ? 'CLAUDE SAYS GPT-2    /    RECORDED TARGET GPT-1'
            : cue.role === 'host'
              ? 'COMMENTARY'
              : cue.role + '    /    ' + (index % 2 ? 'QUESTION' : 'ANSWER'),
        480,
        411,
        20,
        mint,
    );
    const pages: string[][] = [['']];
    for (const word of cue.text.split(' ')) {
        const page = pages.at(-1)!;
        if (page.at(-1)!.length + word.length > (film.couch ? 53 : 48)) {
            if (page.length === 2) pages.push(['']);
            else page.push('');
        }
        const current = pages.at(-1)!;
        current[current.length - 1] = (current.at(-1) + ' ' + word).trim();
    }
    let page = pages[0];
    let letters = page.join(' ').length;
    for (const next of pages.slice(1)) {
        if (age / cue.duration < letters / cue.text.length) break;
        page = next;
        letters += 1 + page.join(' ').length;
    }
    page.forEach((line, i) => label(line, 480, 476 + (i - (page.length - 1) / 2) * 39, 32, paper));
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
