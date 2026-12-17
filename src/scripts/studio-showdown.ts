import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const source = '99a292c9-3a24-4520-8f8d-a72661a726e6';
interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
interface Line {
    words: Word[];
    id: string;
    playerId: string;
    text: string;
}
interface Cue {
    seq: number;
    id: string;
    playerId: string;
    start: number;
    duration: number;
    text: string;
    from: number;
    to: number;
    words: Word[];
}
interface Game {
    seats: { id: string; provider: string; model: string }[];
    events: {
        seq: number;
        type: string;
        visibility: { scope: string };
        data: {
            playerId?: string;
            text?: string;
            choice?: string;
            voterId?: string;
            role?: string;
            detail?: string;
            winningTeams?: string[];
        };
    }[];
}
interface Show {
    counterplay?: boolean;
    directed?: boolean;
    reactions?: boolean;
    listening?: boolean;
    commentary?: { start: number; text: string; file: string }[];
    duel: boolean;
    challenge: boolean;
    source: string;
    mode: string;
    fps: number;
    clock: number;
    voteAt: number;
    timeline: Cue[];
    amplitude: number[];
    seats: { id: string; provider: string; model: string }[];
    votes: string[];
    omitted: number[];
}
const selections = [
    [67, 9, 24],
    [73, 0, 7],
    [79, 0, 9],
    [90, 0, 21],
    [97, 0, 13],
    [97, 28, 42],
    [113, 25, 43],
    [119, 13, 23],
    [142, 0, 13],
    [160, 26, 45],
];
function publicGame(game: Game) {
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const event = (seq: number) => events.find((e) => e.seq === seq)!.data;
    const seats = game.seats.map(({ id, provider, model }) => ({ id, provider, model }));
    assert.deepEqual(
        seats.map((s) => [s.id, s.provider, s.model]),
        [
            ['GPT-1', 'openai', 'gpt-6-luna'],
            ['Claude', 'anthropic', 'claude-opus-5'],
            ['Gemini', 'google', 'gemini-3.8-flash'],
            ['GPT-2', 'openai', 'gpt-6-luna'],
        ],
    );
    const votes = seats.map((s, i) => {
        const e = event(184 + i);
        assert.equal(e.voterId, s.id);
        return e.choice!;
    });
    assert.deepEqual(votes, ['Gemini', 'Gemini', 'GPT-1', 'Gemini']);
    assert.deepEqual(
        seats.map((s, i) => [event(191 + i).playerId, event(191 + i).role]),
        [
            ['GPT-1', 'Robber'],
            ['Claude', 'Villager'],
            ['Gemini', 'Werewolf'],
            ['GPT-2', 'Seer'],
        ],
    );
    assert.equal(event(191).detail, 'dealt Werewolf');
    assert.equal(event(193).detail, 'dealt Robber');
    assert.deepEqual(event(198).winningTeams, ['village']);
    return { events, event, seats, votes };
}

function edit(counterplay = false) {
    if (!counterplay) return selections;
    // Preserve the other competitors' responses between GPT-1's objection and GPT-2's commitment.
    return [
        ...selections.slice(0, 7),
        [119, 0, 23],
        [124, 0, 13],
        [137, 22, 50],
        [142, 0, 13],
        [148, 0, 2],
        [160, 26, 45],
    ];
}

export function verifyShowdown(film: Show, game: Game) {
    const { event, seats, votes } = publicGame(game);
    assert.equal(film.source, source);
    assert.deepEqual(film.seats, seats);
    assert.deepEqual(film.votes, votes);
    assert.deepEqual(
        film.timeline.map((c) => [c.seq, c.from, c.to]),
        edit(film.counterplay),
    );
    for (const cue of film.timeline) {
        assert.equal(cue.playerId, event(cue.seq).playerId);
        assert(/^[a-f0-9]{24}$/.test(cue.id));
        const recording = JSON.parse(readFileSync('data/voice/' + cue.id + '.json', 'utf8'));
        assert.equal(recording.text, event(cue.seq).text);
        assert.equal(
            cue.text,
            recording.words
                .slice(cue.from, cue.to + 1)
                .map((w: Word) => w.text)
                .join(' '),
        );
    }
}

export function stageShowdown(asset: string, line: (seq: number) => Line) {
    const game: Game = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
    const { events, seats, votes } = publicGame(game);
    const rate = 44100;
    const track: number[] = [];
    const timeline: Cue[] = [];
    const silence = (seconds: number) => {
        for (let i = 0; i < Math.round(rate * seconds); i++) track.push(0);
    };
    silence(0.18);
    const listening = asset === 'match/showdown-listener';
    const reactions = listening || asset === 'match/showdown-reaction';
    const hosted = reactions || asset === 'match/showdown-call';
    const directed = hosted || asset === 'match/showdown-pressure';
    const counterplay = directed || asset === 'match/showdown-counterplay';
    for (const [seq, from, to] of edit(counterplay)) {
        const recording = line(seq);
        const start = track.length / rate;
        const words = recording.words.slice(from, to + 1);
        const left = Math.max(0, words[0].startMs - 45);
        const right = words.at(-1)!.endMs + 55;
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                'data/voice/' + recording.id + '.mp3',
                '-ss',
                String(left / 1000),
                '-t',
                String((right - left) / 1000),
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
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const peak = samples.reduce((n, x) => Math.max(n, Math.abs(x)), 0.1);
        samples.forEach((x, i) => track.push(((0.8 * x) / peak) * Math.min(1, i / 180, (samples.length - i) / 180)));
        timeline.push({
            seq,
            from,
            to,
            id: recording.id,
            playerId: recording.playerId,
            start,
            duration: samples.length / rate,
            text: words.map((w) => w.text).join(' '),
            words: words.map((w) => ({ ...w, startMs: w.startMs - left, endMs: w.endMs - left })),
        });
        silence(seq === 90 || seq === 160 ? 0.43 : 0.17);
    }
    const voteAt = track.length / rate;
    const commentary: Show['commentary'] = [];
    if (hosted) {
        const script = JSON.parse(readFileSync('studio/showdown.json', 'utf8'));
        const folder = 'exports/studio/showdown/';
        const { takes } = JSON.parse(readFileSync(folder + 'takes.json', 'utf8'));
        assert.equal(script.source, source);
        assert.equal(takes.length, 3);
        // Keep host speech out of the recorded player timeline and its source checks.
        for (const [index, offset] of [0.32, 2.94, 6.78].entries()) {
            const { text, file, role } = takes[index];
            assert.equal(role, 'host');
            assert.equal(text, script.lines[index][1]);
            assert.match(file, /^[a-f0-9]{16}\.wav$/);
            const bytes = execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', [
                '-v',
                'error',
                '-i',
                folder + file,
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ]);
            const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
            const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0.1);
            const start = voteAt + offset;
            assert(track.length / rate <= start);
            silence(start - track.length / rate);
            samples.forEach((sample) => track.push((0.76 * sample) / peak));
            commentary.push({ start, text, file });
        }
        silence(Math.max(0.55, voteAt + 10 - track.length / rate));
    } else silence(10);
    const fps = 24;
    const amplitude = Array.from({ length: Math.ceil((track.length / rate) * fps) }, (_, i) => {
        const samples = track.slice(Math.floor((i * rate) / fps), Math.floor(((i + 1) * rate) / fps));
        return Math.min(1, 6 * Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length));
    });
    const film: Show = {
        source,
        duel: asset !== 'match/showdown-table',
        challenge: counterplay || asset === 'match/showdown-challenge',
        counterplay,
        directed,
        reactions,
        listening,
        commentary: hosted ? commentary : undefined,
        mode: 'Recorded public AI dialogue excerpts with cached synthetic voices. Editorial staging and inferred gestures. Votes 184–187, public reveal 191–194 and result 198.',
        seats,
        votes,
        timeline,
        clock: track.length / rate,
        fps,
        amplitude,
        voteAt,
        omitted: events
            .filter(
                (e) =>
                    !timeline.some((c) => c.seq === e.seq) &&
                    ![184, 185, 186, 187, 191, 192, 193, 194, 198].includes(e.seq),
            )
            .map((e) => e.seq),
    };
    verifyShowdown(film, game);
    function hit(at: number, hz: number) {
        for (let i = 0; i < rate * 0.65; i++) {
            const t = i / rate;
            track[Math.round(at * rate) + i] += 0.098 * Math.exp(-7 * t) * Math.sin(2 * Math.PI * hz * t);
        }
    }
    hit(voteAt, 160);
    hit(voteAt + 2.7, 220);
    hit(voteAt + 4.6, 330);
    for (const [i, hz] of [392, 494, 587, 784].entries()) hit(voteAt + 6.6 + i * 0.14, hz);
    const path = 'exports/studio/' + asset;
    writeFileSync(path + '.f32', Buffer.from(new Float32Array(track).buffer));
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    return film;
}

export function drawShowdown(frame: number, film: Show) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.start <= t).at(-1) ?? film.timeline[0];
    const next = film.timeline[film.timeline.indexOf(cue) + 1];
    const age = t - cue.start;
    const ballot = t - film.voteAt;
    const refined = film.challenge;
    const live = ballot < 0;
    const colors = ['#56e2bc', '#ff9467', '#91b9ff', '#61e3c9'];
    const ink = '#0a1320',
        white = '#faf3dc';
    const xSeat = (i: number) => 141 + i * 226;
    const active = film.seats.findIndex((s) => s.id === cue.playerId);
    const ease = (n: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, n)));
    const energy = film.amplitude[frame] ?? 0;
    function panel(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function text(label: string, x: number, y: number, size: number, color: string, max = 905) {
        ctx.fillStyle = color;
        ctx.font = '900 ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y, max);
    }
    function line(x: number, y: number, u: number, v: number, width: number, color: string) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(u, v);
        ctx.stroke();
    }
    const sky = ctx.createLinearGradient(0, 0, 0, 380);
    sky.addColorStop(0, '#0a1220');
    sky.addColorStop(1, '#344963');
    panel(0, 0, 960, 540, 0, sky);
    text('CLAUDE   ×   GEMINI   ×   GPT', 270, 28, 22, white, 490);
    text('WEREWOLF    /    PUBLIC EXCERPTS', 744, 28, 17, '#9cb6cf', 380);
    let title = 'Find the wolf. Cards can change hands.';
    if (cue.seq === 73) title = 'GPT-2 backs Claude.';
    if (cue.seq === 79) title = 'GPT-1 claims a swap with Claude.';
    if (cue.seq === 90) title = 'Two players. One Villager card.';
    if (cue.seq === 97) title = cue.from === 0 ? 'Gemini changes the story.' : 'Gemini turns on GPT-1.';
    if (cue.seq === 113) title = 'What if nobody is a wolf?';
    if (cue.seq === 119) title = 'GPT-1 pushes for a vote.';
    if (cue.seq === 119 && film.counterplay && age < 4.9) title = 'Two GPT seats disagree.';
    if (cue.seq === 124) title = 'Claude questions GPT-2.';
    if (cue.seq === 137) title = 'Gemini fires back.';
    if (cue.seq === 142) title = 'GPT-2 changes course.';
    if (cue.seq === 148) title = 'GPT-2 picks a side.';
    if (cue.seq === 160) title = 'Claude calls it.';
    if (!live)
        title =
            ballot < 2.7
                ? 'Simultaneous vote   /   3–1'
                : ballot < 6.6
                  ? 'What actually happened overnight'
                  : 'Gemini was the wolf. Village wins.';
    text(title, 480, 78, 34, white);
    panel(0, 274, 960, 153, 0, '#162b38');
    for (let i = 0; i < 16; i++) line(480 + (i - 7.5) * 65, 275, 480 + (i - 7.5) * 98, 426, 1, '#294252');
    const exchange = ease((ballot - 3.45) / 1.45);
    const roles = ['WOLF', 'VILLAGER', 'ROBBER', 'SEER'];
    const claims = ['ROBBER', 'VILLAGER', 'VILLAGER', 'SEER'];
    if (cue.seq >= 97) claims[2] = 'INSOMNIAC';
    const showSwap = refined && ballot >= 2.7;
    for (const [i, seat] of film.seats.entries()) {
        const x = xSeat(i),
            color = colors[i];
        ctx.save();
        if (showSwap) {
            ctx.translate(x * 0.2, 29);
            ctx.scale(0.8, 0.8);
        }
        const speaking = active === i && live;
        const prepare = next?.playerId === seat.id ? ease((t - next.start + 0.48) / 0.48) : 0;
        const target = live
            ? speaking
                ? i === 2
                    ? 1
                    : 2
                : active
            : film.seats.findIndex((s) => s.id === film.votes[i]);
        const direction = Math.sign(target - i);
        const lean = (speaking ? ease(age / 0.24) : prepare) * 9;
        const caught = i === 2 ? ease((ballot - 5) / 0.5) : 0;
        // Stage the outcome only after the cards cross. Nobody reacts to hidden roles during play.
        const reaction = film.reactions && showSwap;
        const follow = reaction ? ease((ballot - 2.8) / 0.42) - ease((ballot - 4.9) / 0.38) : 0;
        const shock = reaction && i === 2 ? ease((ballot - 4.78) / 0.27) - ease((ballot - 5.38) / 0.38) : 0;
        const dismay = reaction && i === 2 ? ease((ballot - 5.34) / 0.68) : 0;
        const cheerAt = [5.04, 6.68, 20, 7.08][i];
        const cheer = reaction ? ease((ballot - cheerAt) / 0.45) : 0;
        const pump = reaction ? ease((ballot - 8.13) / 0.34) - ease((ballot - 8.47) / 0.29) : 0;
        const lift = 20 * cheer - 12 * pump * cheer + 23 * shock - 8 * dismay;
        const y = 185 + Math.sin(t * 2.3 + i) * 2 - lean + 12 * caught - lift;
        const tilt = direction * (speaking ? 0.07 : 0.024) + Math.sin(t * 3 + i) * 0.018 + 0.16 * caught;
        const shell = ctx.createLinearGradient(x - 66, 0, x + 66, 0);
        shell.addColorStop(0, '#435160');
        shell.addColorStop(0.45, '#dce1e0');
        shell.addColorStop(1, '#738599');
        panel(x - 56, 227 - lift, 112, 68, 20, shell);
        line(x, 219 - lift, x, y, 27, '#627584');
        const reach = speaking ? Math.sin(Math.min(1, Math.max(0, age / cue.duration)) * Math.PI) : 0;
        for (const side of [-1, 1]) {
            if (reaction && (cheer || shock || dismay)) continue;
            const handX = x + side * 73 + direction * 12 * reach;
            const handY = 290 - ((side === direction ? 42 : 8) * reach + prepare * 7) + Math.sin(t * 3 + i) * 1.5;
            const elbow = x + side * 87;
            line(x + side * 43, 244, elbow, 260, 17, '#627384');
            line(elbow, 260, handX, handY, 14, '#c0ccd2');
            panel(elbow - 9, 251, 18, 18, 9, ink);
            panel(handX - 14, handY - 8, 28, 18, 8, color);
        }
        ctx.save();
        ctx.translate(x + lean * direction, y);
        ctx.rotate(tilt);
        const metal = ctx.createLinearGradient(0, -51, 0, 51);
        metal.addColorStop(0, '#f0f5ef');
        metal.addColorStop(0.52, '#8d9ead');
        metal.addColorStop(1, '#475869');
        const radius = [15, 31, 44, 15][i];
        panel(-78, -33, 156, 65, 14, color);
        panel(-70, -52, 140, 103, radius, metal);
        panel(-63, -44, 126, 85, radius, ink);
        const blink = (t + 0.66 * i) % 3.9 < 0.12;
        const gaze = direction * (speaking ? 8 : 12) + Math.sin(t * 2 + i) * 1.6;
        const tracking = gaze + follow * (Math.sign(xSeat(0) + 452 * exchange - x) * 13 - gaze);
        for (const side of [-1, 1]) {
            const eyeX = tracking + side * 24;
            const squint = (cue.seq === 90 && i === 2) || (cue.seq === 97 && i === 1);
            const height = blink ? 2 : squint ? 9 : 20 + prepare * 4 + shock * 11 - 16 * dismay;
            panel(eyeX - 6, -11 - height / 2 + 12 * follow, 12, height, 6, color);
            if (dismay) line(eyeX, -22, eyeX + side * 15, -22 + 9 * dismay, 4, color);
        }
        for (let k = -5; k <= 5; k++) {
            const h = 2 + (speaking ? energy * (6 + 11 * Math.abs(Math.cos(k * 0.37 + t * 12))) : 0);
            const smile = (cheer - dismay) * (8 - 0.56 * k * k);
            panel(k * 5 - 1, 18 - h / 2 + smile, 3, h + 3 * cheer + 4 * dismay, 1, color);
        }
        ctx.restore();
        if (reaction && (cheer || shock || dismay)) {
            for (const side of [-1, 1]) {
                const raised = i === 0 || (i === 1 ? side === -1 : side === 1);
                const fist = raised ? cheer * (1 - 0.32 * pump) : 0;
                const wristX = x + side * (73 + 21 * fist + 22 * shock - 25 * dismay);
                const wristY = 290 - lift - 136 * fist - 44 * shock - 119 * dismay;
                const elbowX = x + side * (87 + 23 * fist + 12 * dismay);
                const elbowY = 260 - lift - 66 * fist - 25 * dismay;
                line(x + side * 43, 244 - lift, elbowX, elbowY, 17, '#627384');
                line(elbowX, elbowY, wristX, wristY, 14, '#c0ccd2');
                panel(elbowX - 9, elbowY - 9, 18, 18, 9, ink);
                panel(wristX - 14, wristY - 9, 28, 19, 8, color);
                for (let finger = -1; finger <= 1; finger++) {
                    const tip = wristX + finger * 10;
                    line(tip, wristY, tip + side * 3 * dismay, wristY - 24 * dismay, 8, color);
                }
            }
        }
        panel(x - 104, 300, 208, 66, 10, speaking ? color : ink);
        text(seat.id, x, 320, 25, speaking ? ink : color, 190);
        text(seat.model, x, 348, 16, speaking ? ink : white, 191);
        if (live) {
            const introduced = [79, 90, 67, 73][i] <= cue.seq && (!refined || t >= [10.35, 17.6, 1.55, 7][i]);
            text(introduced ? 'Says ' + claims[i] : '—', x, 393, 18, white, 207);
        } else if (ballot < 2.7) text('→ ' + film.votes[i], x, 393, 23, color, 200);
        ctx.restore();
    }
    if (ballot >= 2.7) {
        for (let i = 0; i < 4; i++) {
            const move = i === 0 ? 1 : i === 2 ? -1 : 0;
            const x = xSeat(i) + 452 * move * exchange;
            const y = showSwap
                ? 376 + move * 34 * Math.min(1, 3 * Math.sin(exchange * Math.PI))
                : 393 + move * 38 * Math.sin(exchange * Math.PI);
            panel(
                x - 82,
                y - (showSwap ? 15 : 19),
                164,
                showSwap ? 30 : 38,
                7,
                roles[i] === 'WOLF' ? '#ff6c66' : white,
            );
            text(roles[i], x, y, showSwap ? 20 : 22, ink, 152);
        }
    }
    // A two-shot follows the actual word times of the accusation and retraction.
    const hearing = film.directed && [113, 119, 124, 137, 142, 148].includes(cue.seq);
    if (film.duel && (cue.seq === 90 || cue.seq === 97 || hearing)) {
        const pulse = (start: number, end: number) => ease((t - start) / 0.32) * ease((end - t) / 0.42);
        const collision = film.listening && cue.seq === 90;
        const point = collision ? pulse(14.61, 16.35) : pulse(14.61, 18.35);
        const recoil = collision ? 0.48 * pulse(15.18, 16.56) + pulse(17.61, 18.42) : pulse(15.18, 20.98);
        const rebuttal = pulse(21.04, 23.36);
        const replace = ease((t - 25.39) / 0.52);
        const redirect = pulse(26.65, 32.88);
        const push = pulse(24.9, 26.72);
        panel(0, 49, 960, 382, 0, sky);
        const deck = ctx.createLinearGradient(0, 265, 0, 431);
        deck.addColorStop(0, '#0f2a37');
        deck.addColorStop(1, '#10212c');
        panel(0, 265, 960, 166, 0, deck);
        for (let j = 0; j <= 10; j++) line(480 + (j - 5) * 73, 265, 480 + (j - 5) * 118, 431, 1, '#294453');
        if (hearing) text(cue.seq === 137 && age < 7.7 ? 'Who spoke first?' : title, 480, 79, 30, white);
        else
            text(
                t < 15.2
                    ? 'Who was dealt the Villager?'
                    : t < 25.88
                      ? 'Only one Villager in the deck'
                      : t < 27
                        ? 'Gemini changes the claim'
                        : 'Gemini challenges GPT-1',
                480,
                79,
                30,
                white,
            );
        function claim(x: number, y: number, owner: string, role: string, color: string) {
            ctx.save();
            ctx.translate(x, y);
            panel(-82, -51, 164, 102, 10, color);
            panel(-78, -47, 156, 94, 8, ink);
            text(owner, 0, -25, 17, color, 149);
            text(role, 0, 13, 23, white, 145);
            ctx.restore();
        }
        // Each shot pairs the current speaker with the seat being challenged.
        const pair = !hearing ? [1, 2] : cue.seq === 124 ? [1, 3] : cue.seq === 137 ? [1, 2] : [0, 3];
        const beat = (start: number, end: number) => pulse(cue.start + start, cue.start + end);
        const slide = (start: number) => ease((age - start) / 0.5);
        let leftAction = 0,
            rightAction = 0,
            leftReaction = 0,
            rightReaction = 0,
            lookDown = 0;
        if (hearing) {
            const tag = (copy: string, color: string) => {
                panel(328, 295, 304, 55, 12, color);
                text(copy, 480, 321, 21, ink, 278);
            };
            if (cue.seq === 113) {
                rightAction = beat(2.8, 4.7) + beat(5.2, 6.85);
                leftReaction = beat(3.5, 6.6);
                lookDown = beat(3.2, 4.5);
                claim(480, 200, 'GEMINI CLAIM', 'INSOMNIAC', colors[2]);
                if (age > 4.8) tag('SPARE EVERYONE?', colors[3]);
            } else if (cue.seq === 119) {
                leftAction = beat(0.4, 2.25) + beat(3.43, 4.95) + beat(7.23, 10.88);
                rightReaction = beat(3.9, 5.6) + beat(8.1, 10.7);
                lookDown = beat(5.85, 8.6);
                if (age < 5.15) {
                    claim(480, 205, 'GPT-2 PLAN', 'NO DEATHS', colors[3]);
                    if (age > 3.95) tag('WHO BENEFITS?', '#ffae70');
                } else {
                    claim(390, 205, 'GEMINI FIRST', 'VILLAGER', colors[2]);
                    const enter = slide(6.4);
                    ctx.save();
                    ctx.globalAlpha = enter;
                    claim(570, 235 - 30 * enter, 'GEMINI NEXT', 'INSOMNIAC', colors[2]);
                    ctx.restore();
                    if (age > 8.5) tag('TWO STORIES', '#ffae70');
                }
            } else if (cue.seq === 124) {
                leftAction = beat(1.4, 3.9) + beat(4.48, 5.88);
                rightReaction = beat(1.8, 3.9) + beat(4.6, 6.3);
                lookDown = beat(4.65, 6.2);
                if (age < 4.48) claim(480, 206, 'GPT-2 PLAN', 'NO DEATHS', colors[3]);
                else {
                    // Illustrate Claude's own metaphor without assigning a role.
                    const spray = slide(4.49);
                    const y = 277 - 69 * spray;
                    panel(457, y - 72, 46, 34, 6, '#899bac');
                    panel(472, y - 85, 33, 12, 3, white);
                    panel(414, y - 46, 132, 119, 22, '#d17a48');
                    panel(422, y - 37, 116, 99, 16, '#ffc587');
                    text('WOLF', 480, y, 27, ink, 110);
                    text('COLOGNE', 480, y + 30, 17, ink, 110);
                    for (let n = 0; n < 24; n++) {
                        const progress = Math.max(0, Math.min(1, (age - 4.9 - n * 0.018) * 1.6));
                        if (progress > 0 && progress < 1) {
                            ctx.save();
                            ctx.globalAlpha = 1 - progress;
                            panel(505 + progress * 182, y - 84 + progress * ((n % 7) - 3) * 15, 7, 7, 4, white);
                            ctx.restore();
                        }
                    }
                }
            } else if (cue.seq === 137) {
                rightAction = beat(1.6, 4.35) + beat(5.45, 7.6) + beat(9.7, 12.25);
                leftReaction = beat(2.15, 4.4) + beat(6.53, 8.6);
                lookDown = beat(1.87, 4.7);
                claim(480, 167, '1   /   GPT-2', 'SEER', colors[3]);
                const enter = slide(1.85);
                ctx.save();
                ctx.globalAlpha = enter;
                claim(480, 357 - 59 * enter, '2   /   GPT-1', 'ROBBER', colors[0]);
                ctx.restore();
                text(age < 7.7 ? 'ORDER OF CLAIMS' : 'GEMINI APPEALS TO CLAUDE', 480, 394, 17, white, 320);
            } else {
                const decided = cue.seq === 148;
                rightAction = decided ? beat(0, 1.32) : beat(0, 2.15) + beat(2.6, 5.4);
                leftReaction = decided ? beat(0.15, 1.5) : beat(2.7, 4.7);
                lookDown = decided ? 0 : beat(1.38, 4.13);
                claim(
                    480,
                    201,
                    decided ? 'GPT-2 INTENT' : age < 2.5 ? 'GPT-1 CLAIM' : 'GEMINI CLAIM',
                    decided ? 'GEMINI' : age < 2.5 ? 'ROBBER' : 'INSOMNIAC',
                    decided ? colors[3] : age < 2.5 ? colors[0] : colors[2],
                );
                tag(
                    decided ? 'VOTE STILL AHEAD' : age < 2.5 ? 'FITS THE PEEK' : 'CHANGED STORY',
                    decided ? white : colors[3],
                );
            }
        } else {
            const cast = ease((t - 16.92) / 0.65);
            const challenge = ease((t - 27.1) / 0.66);
            if (!refined || cast > 0)
                claim(
                    218 + 171 * cast,
                    327 - 122 * cast - 65 * Math.sin(cast * Math.PI),
                    'CLAUDE',
                    cast < 0.4 ? '?' : 'VILLAGER',
                    colors[1],
                );
            ctx.save();
            ctx.translate(571, 205);
            ctx.scale(Math.max(0.015, Math.abs(Math.cos(replace * Math.PI))), 1);
            claim(0, 0, 'GEMINI', replace < 0.5 ? 'VILLAGER' : 'INSOMNIAC', colors[2]);
            ctx.restore();
            if (t > 17.58 && t < 25.58) {
                panel(350, 284, 260, 54, 8, '#a62c36');
                text('CLAIMS CONFLICT', 480, 311, 22, white, 245);
            } else if (challenge > 0) {
                claim(480, 463 - 118 * challenge, 'GPT-1 CLAIM', 'ROBBER', colors[0]);
            } else text('PLAYER CLAIMS', 480, 316, 19, '#9ebbcc');
        }
        for (const seat of pair) {
            const onLeft = seat === pair[0];
            const side = onLeft ? 1 : -1;
            const x = onLeft ? 153 : 807;
            const accent = colors[seat];
            const talking = active === seat;
            const gesture = hearing
                ? onLeft
                    ? leftAction
                    : rightAction
                : onLeft
                  ? point
                  : Math.max(rebuttal, redirect, push);
            const flinch = hearing ? (onLeft ? leftReaction : rightReaction) : onLeft ? rebuttal : recoil;
            // Gemini reads the second claim, then looks up at Claude before the punchline.
            const listening = collision && !onLeft;
            const inspect = listening ? pulse(18.23, 19.08) : 0;
            const sink = listening ? pulse(19.95, 21.32) : 0;
            const headX = x + side * (gesture * 20 - flinch * 24 + inspect * 21 + Math.sin(t * 2.8) * 3);
            const headY = 198 + flinch * 11 - gesture * 9 + inspect * 19 + sink * 26 + Math.sin(t * 2.2 + seat) * 4;
            const casing = ctx.createLinearGradient(0, 119, 0, 330);
            casing.addColorStop(0, '#e8eff5');
            casing.addColorStop(0.35, '#8499ab');
            casing.addColorStop(0.85, '#45536b');
            casing.addColorStop(1, '#25354a');
            panel(x - 92, 258, 184, 117, 29, casing);
            line(x, 270, headX, headY, 39, '#4b6176');
            ctx.save();
            ctx.translate(headX, headY);
            ctx.rotate(side * (gesture * 0.08 - flinch * 0.15 + Math.sin(t * 2.7) * 0.022));
            panel(-120, -36, 240, 78, 15, accent);
            const radius = seat === 0 || seat === 3 ? 22 : onLeft ? 36 : 68;
            const shell = ctx.createLinearGradient(0, -77, 0, 77);
            shell.addColorStop(0, '#e6eef1');
            shell.addColorStop(0.2, '#9caebd');
            shell.addColorStop(1, '#46576b');
            panel(-108, -77, 216, 154, radius, shell);
            panel(-98, -65, 196, 127, radius, ink);
            const blink = hearing
                ? Math.max(0, 1 - Math.abs(((t + seat * 0.9) % 3.9) - 0.17) / 0.14)
                : pulse(onLeft ? 21.42 : 15.12, onLeft ? 22.02 : 15.74);
            const watchBoard = hearing ? lookDown : collision ? inspect : pulse(16.9, 18.8) + pulse(25.1, 26.8);
            for (const eye of [-1, 1]) {
                const ex = eye * 39 + side * (17 - 12 * watchBoard - 17 * sink);
                const height = (31 + flinch * 13 - gesture * 9 - 19 * sink) * (1 - blink * 0.93);
                const ey = watchBoard * 20 - 12;
                panel(ex - 9, ey - height / 2, 18, height, 9, accent);
                const brow = eye * (gesture - flinch - 0.7 * sink) * (refined ? -9 : 9);
                line(ex - 18, ey - 31 - brow, ex + 18, ey - 31 + brow, 6, accent);
            }
            for (let k = -6; k <= 6; k++) {
                const h = 3 + (talking ? energy * (10 + 13 * Math.abs(Math.cos(t * 15 + k / 3))) : 0);
                panel(k * 7, 34 - h / 2, 4, h, 2, accent);
            }
            ctx.restore();
            // Elbow and index finger follow the target rather than oscillating with speech.
            const elbow = x + side * 93;
            const wrist = x + side * (112 + gesture * 62);
            const wristY = 327 - gesture * (onLeft ? (refined ? 44 : 71) : redirect ? 0 : 57);
            line(x + side * 51, 295, elbow, 329, 32, '#6a8196');
            line(elbow, 329, wrist, wristY, 23, '#acbecb');
            panel(elbow - 17, 312, 34, 34, 17, ink);
            panel(wrist - 23, wristY - 17, 46, 34, 12, accent);
            line(
                wrist,
                wristY - 9,
                wrist + side * (14 + gesture * 39),
                wristY - 9 - gesture * (onLeft ? 20 : redirect ? -12 : 17),
                12,
                accent,
            );
            panel(x - 122, 351, 244, 70, 10, talking ? accent : ink);
            text(film.seats[seat].id, x, 372, 26, talking ? ink : accent, 210);
            text(film.seats[seat].model, x, 401, 18, talking ? ink : white, 222);
        }
    }
    panel(0, 431, 960, 109, 0, ink);
    if (live) {
        const phrases: Word[][] = [[]];
        for (const w of cue.words) {
            const current = phrases.at(-1)!;
            if (current.map((a) => a.text).join(' ').length + w.text.length > 49) phrases.push([]);
            phrases.at(-1)!.push(w);
        }
        const phrase = phrases.filter((p) => p[0].startMs <= age * 1000).at(-1) ?? phrases[0];
        text(cue.playerId + '   /   RECORDED DIALOGUE', 480, 454, 16, colors[active]);
        text(phrase.map((w) => w.text).join(' '), 480, 497, 33, white);
    } else {
        const footer =
            ballot < 2.7
                ? 'Three point at Gemini. Gemini points at GPT-1.'
                : ballot < 6.6
                  ? 'Gemini robbed GPT-1 and took the wolf card.'
                  : 'GPT-1 bluffed about Claude and still won.';
        if (film.commentary) {
            const call = film.commentary.filter((line) => line.start <= t + 0.22).at(-1);
            text('HOST   /   COMMENTARY', 480, 454, 16, white);
            if (call) text(call.text.replace('G P T One', 'GPT-1'), 480, 497, 31, white);
        } else text(footer, 480, 482, 31, white);
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
