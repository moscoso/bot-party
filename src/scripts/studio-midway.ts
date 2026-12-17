import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { spyLead } from './studio-spy-leads.ts';
import type { Trial } from './studio-queue.ts';

type PublicArchive = Parameters<typeof spyLead>[1];
type Archive = Omit<PublicArchive, 'players'> & {
    location: string;
    players: Array<PublicArchive['players'][number] & { isSpy: boolean }>;
};
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

export function midwayScript(source: string, game: Archive) {
    const story = spyLead(source, game);
    if (!story || story.conflicts.length || story.turns !== 3 || game.endReason !== 'Spy guessed wrong!') return;
    if (
        game.players
            .map((p) => p.name)
            .sort()
            .join(',') !== 'Claude,GPT,Gemini'
    )
        return;
    if (typeof game.location !== 'string' || !/^[A-Za-z][A-Za-z ]{1,25}$/.test(game.location)) return;
    if (game.players.some((player) => typeof player.isSpy !== 'boolean')) return;
    if (game.turns.some((turn) => turn.question.length > 130 || turn.answer.length > 130)) return;
    const spies = game.players.filter((p) => p.isSpy);
    if (spies.length !== 1) return;
    const spy = spies[0].name;
    const voices = {
        host: ['ryan', 'English. A sly game show announcer, quick and dry.'],
        GPT: ['aiden', 'English. Charming and far too confident.'],
        Claude: ['vivian', 'English. Casual, a little too eager.'],
        Gemini: ['serena', 'English. Friendly but trying to catch someone out.'],
    };
    const lines = [
        ['host', spy + ' has three questions to figure out where they are.', 0.12, 'Build anticipation.'],
        ...game.turns.flatMap((turn) => [
            [turn.asker, turn.question, 0.08, 'Curious, quick.'],
            [turn.target, turn.answer, 0.15, turn.target === spy ? 'Make an excuse.' : 'Play it cool.'],
        ]),
        ['host', spy + ' took a guess.', 0.5, 'Hold the suspense.'],
        ['host', 'Wrong!', 0.35, 'Sudden.'],
        [
            'host',
            'It was the ' +
                game.location +
                '. ' +
                game.players
                    .filter((p) => !p.isSpy)
                    .map((p) => p.name)
                    .join(' and ') +
                ' win.',
            0.9,
            'Amused.',
        ],
    ];
    return { source, spy, location: game.location, voices, lines, seed: 72181 };
}

export function midwayTrials(slate: Trial[], games = 'data/games', root = 'exports/studio'): Trial[] {
    const trials: Trial[] = [];
    for (const file of readdirSync(games).filter((name) => /^game-\d+\.json$/.test(name))) {
        const source = file.slice(0, -5);
        try {
            const script = midwayScript(source, read(games + '/' + file));
            if (!script) continue;
            const id = 'midway-' + source.slice(5);
            if (slate.some((trial) => trial.id === id)) continue;
            trials.push({
                id,
                asset: 'match/' + id,
                impact: 43,
                hypothesis:
                    'Follow a failed spy through three public exchanges. Can the audience read the clues before the result?',
            });
            trials.push({
                id: id + '-inside',
                after: id,
                asset: 'match/' + id + '-inside',
                impact: 44,
                hypothesis:
                    'Give the audience the location from the start. Does the final excuse work better with dramatic irony?',
            });
            const checkpoint = root + '/cycles/' + id + '-inside/report.json';
            const edit = root + '/match/' + id + '-inside.json';
            if (existsSync(checkpoint) && existsSync(edit)) {
                const report = read(checkpoint);
                const film = read(edit);
                if (report.source !== source || report.asset !== 'match/' + id + '-inside' || film.source !== source)
                    continue;
                const lastExchange = film.timeline.find((cue: Cue) => cue.turn === 3);
                if (lastExchange?.start > 24)
                    trials.push({
                        id: id + '-rush',
                        after: id + '-inside',
                        asset: 'match/' + id + '-rush',
                        impact: 45,
                        hypothesis:
                            'Final exchange starts at ' +
                            lastExchange.start.toFixed(2) +
                            's. Accelerate the first two exchanges and quote clues. Check speech clarity and suspense against hidden location.',
                    });
            }
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
    }
    return trials;
}

interface Cue {
    tempo?: number;
    role: string;
    text: string;
    file: string;
    duration: number;
    start: number;
    turn: number | null;
}
interface Film {
    carnival?: boolean;
    encore?: boolean;
    rush?: boolean;
    source: string;
    spy: string;
    location: string;
    inside: boolean;
    timeline: Cue[];
    clock: number;
    fps: number;
    mode: string;
}

export function verifyMidway(film: Film, game: Archive, asset: string) {
    const script = midwayScript(film.source, game);
    assert(script);
    if (film.carnival)
        assert(film.inside && film.rush && film.source === 'game-1771825131319' && film.location === 'Carnival');
    if (film.encore) assert(film.carnival);
    const suffix = film.encore
        ? '-encore'
        : film.carnival
          ? '-carnival'
          : film.rush
            ? film.inside
                ? '-open'
                : '-rush'
            : film.inside
              ? '-inside'
              : '';
    assert.equal(asset, 'match/midway-' + film.source.slice(5) + suffix);
    assert.equal(film.location, script.location);
    assert.equal(film.spy, script.spy);
    assert.deepEqual(
        film.timeline.map((cue) => [cue.role, cue.text, cue.turn]),
        script.lines.map((line, i) => [line[0], line[1], i >= 1 && i <= 6 ? Math.ceil(i / 2) : null]),
    );
}

export function stageMidway(asset: string) {
    const match = asset.match(/^match\/(midway-(\d+))(-inside|-rush|-open|-carnival|-encore)?$/);
    assert(match);
    const source = 'game-' + match[2];
    const game = read('data/games/' + source + '.json');
    const script = midwayScript(source, game);
    assert(script);
    const directory = 'exports/studio/' + match[1] + '/';
    if (!existsSync(directory + 'takes.json')) {
        mkdirSync(directory, { recursive: true });
        writeFileSync(directory + 'script.json', JSON.stringify(script, null, 2));
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', match[1]], {
            stdio: 'inherit',
            timeout: 360000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        });
    }
    const takes: Cue[] = read(directory + 'takes.json').takes;
    const encore = match[3] === '-encore';
    const carnival = encore || match[3] === '-carnival';
    const rush = carnival || match[3] === '-rush' || match[3] === '-open';
    let clock = 0.15;
    const timeline = takes.map(({ role, text, file, duration }, i) => {
        const start = clock;
        const tempo = rush && i >= 1 && i <= 4 ? 1.26 : 1;
        duration /= tempo;
        clock += duration + Number(script.lines[i][2]);
        return { start, role, text, file, duration, tempo, turn: i >= 1 && i <= 6 ? Math.ceil(i / 2) : null };
    });
    const film = {
        source,
        spy: script.spy,
        location: script.location,
        carnival,
        encore,
        inside: carnival || match[3] === '-inside' || match[3] === '-open',
        rush,
        timeline,
        clock,
        fps: 24,
        mode: 'Legacy Spyfall. Reperformed public turns 1–3. New narration. No guessed location invented.',
    };
    verifyMidway(film, game, asset);
    const path = 'exports/studio/' + asset;
    const rate = 44100;
    const mix = new Float32Array(Math.ceil(rate * clock));
    for (const cue of timeline) {
        assert(/^[a-f0-9]{16}\.wav$/.test(cue.file));
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                directory + cue.file,
                ...(cue.tempo === 1 ? [] : ['-af', 'atempo=' + cue.tempo]),
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 6000000 },
        );
        const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const peak = pcm.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0.1);
        pcm.forEach((sample, i) => (mix[Math.round(rate * cue.start) + i] = (sample * 0.8) / peak));
    }
    for (const [index, tones] of [
        [0, [523, 659, 784]],
        [8, [247, 196, 147]],
    ] as const) {
        tones.forEach((hz, n) => {
            const offset = Math.round(rate * (timeline[index].start + n * 0.13));
            for (let i = 0; i < rate * 0.6; i++)
                mix[offset + i] += 0.06 * Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp((-7 * i) / rate);
        });
    }
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    writeFileSync(path + '.f32', Buffer.from(mix.buffer));
    return film;
}

export function drawMidway(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const cue = film.timeline.filter((item) => item.start <= time).at(-1) ?? film.timeline[0];
    const index = film.timeline.indexOf(cue);
    const age = time - cue.start;
    const ink = '#200e28',
        cream = '#fff0be',
        gold = '#ffc656';
    const colors = ['#64dcce', '#ff7460', '#afa3ff'];
    const names = ['GPT', 'Claude', 'Gemini'];
    function box(x: number, y: number, w: number, h: number, r: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function oval(x: number, y: number, w: number, h: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    function title(text: string, x: number, y: number, size: number, color: string, max = 880) {
        ctx.font = 'bold ' + size + 'px Arial';
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y, max);
    }
    box(0, 0, 960, 540, 0, ink);
    // The stage answers two spoken clues. Only the audience sees these illustrations.
    const dark = film.carnival && time > 16.8 && time < 21.8;
    const flame = film.carnival ? Math.max(0, Math.min(1, (time - 25.1) * 3, (29.8 - time) * 2)) : 0;
    if (film.carnival) {
        const sky = ctx.createLinearGradient(0, 90, 0, 405);
        sky.addColorStop(0, dark ? '#100e27' : '#35244b');
        sky.addColorStop(1, dark ? '#281436' : '#cb4257');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 111, 960, 294);
        for (const x of [142, 818]) {
            ctx.save();
            ctx.translate(x, 258);
            ctx.rotate(time * 0.14);
            for (let spoke = 0; spoke < 16; spoke++) {
                ctx.rotate(Math.PI / 8);
                box(-2, -134, 4, 134, 2, '#ffffff26');
                box(-27, -135, 54, 4, 2, '#ffb56888');
                oval(0, -133, 7, 7, dark ? '#584466' : gold);
            }
            ctx.restore();
        }
        for (let i = 0; i < 24; i++) {
            box(i * 40, 111, 40, 25, 9, dark ? ink : i % 2 ? '#bc304b' : '#ffd493');
        }
        if (dark) title('LIGHTS OUT', 480, 150, 20, gold);
    }
    for (let i = 0; i < 36; i++) {
        const x = 12 + i * 27;
        oval(x, 12, 6, 6, dark ? '#433047' : (i + Math.floor(time * 4)) % 3 === 0 ? cream : '#9a493c');
    }
    const revealed = film.inside || index === 9;
    const location = revealed ? film.location.toUpperCase() : '???';
    title('LOCATION', 156, 55, 19, gold);
    title(location, 156, 91, 34, cream, 255);
    const heard = film.timeline
        .slice(1, index)
        .map((item) => item.text)
        .join(' ');
    const clue =
        film.rush &&
        index <= 7 &&
        ['fire-breathing', 'atmosphere', 'soundtrack', 'buzzing'].find((word) => heard.toLowerCase().includes(word));
    const stageCue =
        film.carnival &&
        [
            'KEEP IT SECRET',
            'FISHING FOR CLUES',
            'PLAY IT COOL',
            'THE LIGHTS',
            'NICE DODGE',
            flame ? 'TOO MUCH DETAIL?' : 'ONE LAST CLUE',
            'THE EXCUSE',
            'GUESS LOCKED',
            'WRONG!',
            'SPY LOSES',
        ][index];
    title(
        stageCue ||
            (index === 8
                ? 'WRONG!'
                : index === 9
                  ? 'SPY LOSES'
                  : clue
                    ? '“' + clue.toUpperCase() + '”'
                    : 'UNDER COVER'),
        480,
        74,
        42,
        index === 8 ? '#ff7460' : cream,
        338,
    );
    title(index >= 7 ? 'FINAL GUESS' : 'EXCHANGE', 804, 55, 19, gold);
    title(index >= 7 ? film.spy.toUpperCase() : cue.turn ? cue.turn + '  /  3' : '3 TO PLAY', 804, 91, 32, cream, 242);
    const focus = cue.role === 'host' ? film.spy : cue.role;
    for (const [seat, name] of names.entries()) {
        const spy = name === film.spy;
        const active = name === focus;
        const speaking = cue.role === name && age >= 0 && age < cue.duration;
        const color = colors[seat];
        const lost = index >= 8 && spy;
        const won = index >= 8 && !spy;
        const bounce = won ? 12 * Math.abs(Math.sin(age * 6)) : 0;
        ctx.save();
        ctx.translate(194 + seat * 286, 259 + (active ? -10 : 3) - bounce);
        if (film.carnival) {
            ctx.translate(0, 20);
            ctx.scale(active ? 0.96 : 0.8, active ? 0.96 : 0.8);
        } else {
            box(-130, -119, 260, 256, 18, active ? gold : '#52334c');
            box(-125, -114, 250, 246, 15, active ? '#6c2438' : '#321930');
            for (let stripe = 0; stripe < 9; stripe++) box(-119 + stripe * 27, -109, 12, 182, 5, '#ffffff08');
        }
        ctx.save();
        ctx.translate(0, lost ? 32 : Math.sin(time * 3 + seat) * 3);
        ctx.rotate(lost ? 0.24 : speaking ? 0.055 * Math.sin(age * 8) : 0);
        oval(0, 79, 96, 49, color);
        box(-72, -68, 144, 134, seat === 0 ? 22 : 64, ink);
        box(-67, -63, 134, 124, seat === 0 ? 18 : 60, color);
        if (spy) {
            box(-51, -95, 102, 48, 14, ink);
            box(-52, -67, 104, 10, 0, gold);
            box(-89, -57, 178, 13, 6, ink);
        } else if (seat === 2) {
            oval(-46, -66, 31, 21, color);
            oval(46, -66, 31, 21, color);
        } else {
            box(-5, -88, 10, 30, 5, color);
            oval(0, -90, 10, 10, gold);
        }
        for (const side of [-1, 1]) {
            const x = side * 31;
            const blink = (time + seat * 0.71) % 3.8 < 0.11;
            oval(x, -9, 25, 26, ink);
            oval(x, -9, 22, 23, cream);
            oval(x + Math.sign(names.indexOf(focus) - seat) * 9, -8, 10, blink || lost ? 2 : 15, ink);
            if (!blink && !lost) oval(x + Math.sign(names.indexOf(focus) - seat) * 9 + 3, -14, 3, 4, 'white');
        }
        if (speaking || won) oval(0, 34, 21, won ? 15 : 4 + Math.abs(Math.sin(age * 14)) * 10, ink);
        else box(-16, 31, 32, 6, 3, ink);
        ctx.restore();
        box(-121, 66, 242, 64, 10, ink);
        title(name + (spy ? '  •  SPY' : ''), 0, 98, 28, active ? cream : color, 222);
        ctx.restore();
    }
    // A second burst punctuates "too busy" after a short quiet beat.
    const burst = film.encore && index === 6 ? Math.max(0, Math.min(1, (age - 1.53) * 6, (5.46 - age) * 3)) : 0;
    if (flame || burst) {
        for (const x of [48, 337, 623, 912]) {
            if (burst && Math.abs(x - 480) > 160) continue;
            box(x - 20, 373, 40, 32, 6, ink);
            const height = flame * 146 + burst * 223;
            const aim = burst * Math.sign(480 - x) * 43;
            if (burst) {
                for (let spark = 0; spark < 14; spark++) {
                    const phase = (time * 1.7 + spark / 14) % 1;
                    const spread = Math.sin(spark * 75) * 52;
                    oval(x + phase * (aim + spread), 370 - height * phase, 2, 4, gold);
                }
            }
            for (let i = 0; i < 24; i++) {
                const rise = i / 24;
                const drift = (Math.sin(time * 11 - rise * 6 + x) * 15 + aim) * rise;
                const y = 373 - rise * height * (1 + 0.09 * Math.sin(time * 9 + x));
                oval(x + drift, y, 25 * (1 - rise), 12, '#ff612d');
                oval(x + drift, y, 14 * (1 - rise), 8, '#ffe980');
            }
        }
    }
    box(0, 405, 960, 135, 0, '#100916');
    const lines = [''];
    for (const word of cue.text.split(' ')) {
        if (lines.at(-1)!.length + word.length > 49) lines.push('');
        lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    lines.forEach((line, i) => title(line, 480, 472 + (i - (lines.length - 1) / 2) * 36, 30, cream));
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
