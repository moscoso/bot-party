import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const source = '75e58726-af0c-4742-9224-39e878458a15';
const folder = 'exports/studio/campaign/';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
interface Turn {
    seq: number;
    visibility: { scope: string };
    data: { playerId: string; text: string; voterId: string; choice: string; reason: string; role: string };
}
const events: Turn[] = read('data/games/' + source + '.json').events.filter(
    (event: Turn) => event.visibility.scope === 'public',
);
function event(id: number) {
    const turn = events.find((e) => e.seq === id);
    if (!turn) throw Error('Missing public turn ' + id);
    return turn.data;
}
const voices = {
    host: ['dylan', 'English sports commentator. Crisp, confidential, quick.'],
    'Claude-1': ['ryan', 'English. Dry, a little smug.'],
    'Claude-2': ['serena', 'English. Bright, persuasive, fast.'],
    'GPT-1': ['vivian', 'English. Businesslike, direct.'],
    'GPT-2': ['aiden', 'English. Relaxed, conversational.'],
};
type Line = [string, string, number, string, number];
function speak(id: number, direction: string, excerpt?: string): Line {
    const turn = event(id);
    const original = turn.text || turn.reason;
    if (excerpt && !original.includes(excerpt)) throw Error('Invalid excerpt');
    return [turn.playerId || turn.voterId, excerpt || original, 0.22, direction, id];
}
const lines: Line[] = [
    ['host', 'Four AIs. If there’s a wolf at the table, they have one vote to catch it.', 0.22, 'Punch the stakes.', 0],
    speak(68, 'Challenge the thief.', "I'm the Insomniac, and I woke up holding the ROBBER card."),
    speak(74, 'Accusing.', 'I’m the Seer; GPT-2 was Robber when I looked.'),
    speak(79, 'Pounce.'),
    speak(85, 'Confess cheerfully. Then turn on Claude two.'),
    speak(95, 'Surprised.'),
    speak(94, 'Corner her.'),
    speak(101, 'Speak quickly, as if the plan is obvious.'),
    speak(110, 'Deadpan.'),
    speak(111, 'Scoff.'),
    ['host', 'One vote each and everyone lives. Here’s how they voted.', 0.25, 'Lower your voice.', 0],
    speak(133, 'Pronounce GPT-2 as G P T two. Defensive but cool.'),
    speak(132, 'Skeptical.'),
    [
        'host',
        'Three to one. Claude Two was the wolf. The village wins.',
        0.8,
        'Plain spoken English, like reading a news bulletin.',
        0,
    ],
    speak(101, 'Absolutely confident.', 'Spread your votes, nobody dies.'),
];
const script = {
    source,
    voices,
    seed: 60121,
    lines,
    omitted: events
        .filter((e) => !lines.some((line) => line[4] === e.seq) && ![130, 131, 134, 140, 144].includes(e.seq))
        .map((e) => e.seq),
};
if (process.argv.includes('--cast')) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + 'script.json', JSON.stringify(script, null, 2));
    execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'campaign'], {
        stdio: 'inherit',
        timeout: 480000,
    });
}

interface Take {
    file: string;
    duration: number;
    role: string;
    text: string;
    gap: number;
}
interface Beat extends Take {
    start: number;
    index: number;
}
interface Cut {
    timeline: Beat[];
    fps: number;
    clock: number;
    ballots: string[];
    source: string;
    mode: string;
}
export function prepare(teaser: boolean) {
    const short = process.argv.includes('--short');
    if (short && !teaser) throw Error('Short cut needs teaser');
    const takes: Take[] = read(folder + 'takes.json').takes;
    // The recording order differed from the two reaction turns in the game.
    const order = [0, 1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13];
    if (teaser) order.unshift(14);
    if (short) order.splice(order.indexOf(11), 1);
    let clock = 0.22;
    const timeline = order.map((index) => {
        const take = takes[index];
        if (take.text !== lines[index][1] || take.role !== lines[index][0] || !/^[a-f0-9]{16}\.wav$/.test(take.file))
            throw Error('Unexpected take');
        const start = clock;
        clock += take.duration + take.gap + (index === 14 ? 0.38 : 0);
        return { ...take, index, start, eventId: lines[index][4] };
    });
    if (event(140).role !== 'Werewolf') throw Error('Reveal changed');
    const ballots = [130, 131, 132, 133].map((id) => event(id).choice);
    const film: Cut = {
        timeline,
        clock,
        fps: 18,
        ballots,
        source,
        mode:
            (short ? 'Omit 133 audio, keep vote. ' : '') +
            'Public speech excerpts reperformed. Editorial commentary, omitted reactions 95 and 111, simultaneous ballot reasons in reverse seat order. ' +
            (teaser ? 'Flash forward to 101.' : 'Chronological discussion.'),
    };
    const rate = 44100;
    const sound = new Float32Array(Math.ceil(rate * clock));
    for (const beat of timeline) {
        const raw = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            ['-loglevel', 'error', '-i', folder + beat.file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-'],
            { maxBuffer: 12000000 },
        );
        const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
        const gain = Math.min(3, 0.12 / Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length));
        const offset = Math.round(rate * beat.start);
        samples.forEach((sample, i) => (sound[offset + i] += gain * sample));
        if ([0, 10, short ? 12 : 11, 13, 14].includes(beat.index)) {
            const pitches = beat.index === 13 ? [330, 415, 494, 660] : [196, 147];
            pitches.forEach((hz, j) => {
                for (let i = 0; i < rate * 0.55; i++)
                    sound[offset + i + j * 4400] +=
                        0.1 * Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp((-7 * i) / rate);
            });
        }
    }
    const path = folder + (short ? 'alibi' : teaser ? 'plea' : 'chain');
    writeFileSync(path + '.f32', Buffer.from(sound.map((x) => Math.tanh(x)).buffer));
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    return { path, film };
}

export function draw(frame: number, film: Cut) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const beat = film.timeline.filter((b) => b.start <= time).at(-1) ?? film.timeline[0];
    const age = Math.max(0, time - beat.start);
    const index = beat.index;
    const seats = ['Claude-1', 'GPT-1', 'GPT-2', 'Claude-2'];
    const colors = ['#ffab77', '#68e5cc', '#9fbfff', '#ff87ae'];
    const ink = '#11132b',
        white = '#fff5df';
    const voting = index === 11 || index === 12;
    const reveal = index === 13 && age > 1;
    function box(x: number, y: number, w: number, h: number, r: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function label(s: string, x: number, y: number, size: number, color = white, width = 900) {
        ctx.fillStyle = color;
        ctx.font = '900 ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.fillText(s, x, y, width);
    }
    const gradient = ctx.createLinearGradient(0, 0, 960, 540);
    gradient.addColorStop(0, '#353262');
    gradient.addColorStop(1, '#0b0d20');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 960, 540);
    label('W E R E W O L F', 132, 39, 20, '#ffca75');
    label('AI MATCH   /   REPERFORMED', 789, 39, 16, '#cbc8e6');
    const headlines = [
        'Find the wolf.',
        'Someone took my card.',
        'The Seer saw a thief.',
        'Over to GPT-2.',
        'The thief confesses.',
        'Three stories fit.',
        'One player left.',
        'A second swap?',
        'The room turns.',
        'The room turns.',
        'Everyone votes at once.',
        'The vote   /   3 – 1',
        'The vote   /   3 – 1',
        'Three to one.',
        'LATER THAT MORNING',
    ];
    label(reveal ? 'The village wins.' : headlines[index], 480, 101, 46);
    seats.forEach((name, i) => {
        const active = beat.role === name;
        const x = 150 + i * 220;
        const y = 150 - (active ? 13 + 3 * Math.sin(age * 6) : 0);
        const color = colors[i];
        box(x - 102, y + 6, 204, 189, 24, '#090b21');
        box(x - 102, y, 204, 189, 24, active ? color : '#48486a');
        box(x - 98, y + 4, 196, 181, 21, active ? color : ink);
        label(name, x, y + 36, 25, active ? ink : color);
        const face = active ? ink : color;
        box(x - 57, y + 53, 114, 70, [32, 16, 8, 35][i], face);
        const gaze = Math.sign(seats.indexOf(beat.role) - i) * 5;
        for (const side of [-1, 1]) {
            const blink = (time + i * 0.87) % 3.4 < 0.11;
            const height = blink ? 3 : (index === 8 || index === 9) && i !== 3 ? 8 : 22;
            box(x + side * 20 + gaze - 6, y + 88 - height / 2, 12, height, 6, active ? color : ink);
        }
        let status = '';
        if (index !== 14) {
            if (index >= 1) status = ['Says ROBBER', '?', '?', '?'][i];
            if (index >= 2) status = ['Says ROBBER', 'Says SEER', 'Was ROBBER?', '?'][i];
            if (index >= 4) status = ['Says ROBBER', 'Says SEER', 'Took INSOMNIAC', '?'][i];
            if (index >= 7 && i === 3) status = 'Claims SWAP';
        }
        if (voting || index === 13) status = '→ ' + film.ballots[i];
        if (reveal) status = ['ROBBER', 'SEER', 'INSOMNIAC', 'WEREWOLF'][i];
        label(status, x, y + 164, 21, active ? ink : color, 181);
    });
    const footer =
        index === 0
            ? 'No wolves in play? Then spare everyone.'
            : index === 10
              ? 'One vote per player means nobody dies.'
              : voting
                ? 'BALLOT REASON    /    ' + beat.role
                : beat.role === 'host'
                  ? 'COMMENTARY'
                  : beat.role;
    label(footer, 480, 377, 21, '#ffca75');
    const pages: string[] = [];
    for (const word of beat.text.split(' ')) {
        const target = Math.min(43, Math.ceil(beat.text.length / Math.ceil(beat.text.length / 40)) + 3);
        if (!pages.length || pages.at(-1)!.length + word.length >= target) pages.push(word);
        else pages[pages.length - 1] += ' ' + word;
    }
    let page = 0;
    // A short trailing phrase should not hold for half the entire speech.
    while (
        page + 2 < pages.length &&
        age / beat.duration > pages.slice(0, page + 2).join(' ').length / beat.text.length
    )
        page += 2;
    label(pages[page], 480, 445, 34);
    label(pages[page + 1] || '', 480, 488, 34);
    return ctx.canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
}
