import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const source = '216836d8-aa40-4e4d-91b7-93bf7cba6d62';
const edits = [
    [196, 0, 14],
    [248, 0, 32],
    [341, 21, 28],
    [398, 0, 14],
    [398, 29, 36],
    [450, 15, 23],
    [561, 0, 11],
] as const;

interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
interface Recording {
    id: string;
    text: string;
    words: Word[];
}
interface Cue {
    seq: number;
    first: number;
    last: number;
    id: string;
    speaker: string;
    words: Word[];
    start: number;
    duration: number;
    text: string;
}
interface Game {
    seats: { id: string; model: string; provider: string }[];
    events: {
        seq: number;
        type: string;
        visibility: { scope: string };
        data: {
            entries?: { key: string; value: string }[];
            voterId?: string;
            choice?: string;
            playerId?: string;
            role?: string;
            detail?: string;
            text?: string;
            reason?: string;
            winningTeams?: string[];
        };
    }[];
}
interface Film {
    source: string;
    fps: number;
    clock: number;
    timeline: Cue[];
    ballots: string[][];
    reveal: number;
    references: number[];
    omitted: number[];
    mode: string;
}

function publicRecord(game: Game) {
    const visible = game.events.filter((e) => e.visibility.scope === 'public');
    function event(seq: number, type: string) {
        const entry = visible.find((e) => e.seq === seq);
        assert(entry && entry.type === type);
        return entry.data;
    }
    assert.equal(
        event(18, 'board.status').entries?.find((e) => e.key === 'deck')?.value,
        'Werewolf ×2, Seer, Robber, Troublemaker, Villager, Insomniac, Drunk, Minion, Tanner, Hunter',
    );
    assert.equal(game.seats.length, 8);
    const ballots = game.seats.map((seat, i) => {
        assert.deepEqual(
            [seat.provider, seat.model],
            seat.id.startsWith('GPT') ? ['openai', 'gpt-6-luna'] : ['anthropic', 'claude-opus-5-5'],
        );
        const ballot = event(556 + i, 'vote.cast');
        assert.equal(ballot.voterId, seat.id);
        assert(ballot.choice);
        return [seat.id, ballot.choice];
    });
    assert.equal(ballots.filter(([, target]) => target === 'Claude-1').length, 5);
    assert.equal(ballots.filter(([, target]) => target === 'GPT-2').length, 3);
    assert.deepEqual(ballots[5], ['GPT-4', 'Claude-1']);
    for (const [seq, id, role] of [
        [568, 'Claude-1', 'Villager'],
        [569, 'GPT-2', 'Werewolf'],
        [570, 'GPT-3', 'Werewolf'],
        [574, 'Claude-3', 'Minion'],
    ] as const) {
        const reveal = event(seq, 'player.revealed');
        assert.deepEqual([reveal.playerId, reveal.role], [id, role]);
    }
    assert.equal(event(568, 'player.revealed').detail, 'dealt Seer');
    assert.deepEqual(event(578, 'game.ended').winningTeams, ['werewolf']);
    return { visible, ballots, event };
}

export function verifyAlibi(film: Film, game: Game) {
    const { event, ballots } = publicRecord(game);
    assert.equal(film.source, source);
    assert.deepEqual(film.ballots, ballots);
    assert.deepEqual(
        film.timeline.map((c) => [c.seq, c.first, c.last]),
        edits,
    );
    for (const cue of film.timeline) {
        const speech = event(cue.seq, cue.seq === 561 ? 'vote.cast' : 'player.spoke');
        assert.equal(cue.speaker, speech.voterId ?? speech.playerId);
        assert.match(cue.id, /^[a-f0-9]{24}$/);
        const audio: Recording = JSON.parse(readFileSync('data/voice/' + cue.id + '.json', 'utf8'));
        assert.equal(audio.text, speech.text ?? speech.reason);
        const words = audio.words.slice(cue.first, cue.last + 1);
        assert.equal(cue.text, words.map((w) => w.text).join(' '));
    }
}

export function stageAlibi(asset: string, cache: Recording[]) {
    const game: Game = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
    const { event, visible, ballots } = publicRecord(game);
    const rate = 44100;
    const track: number[] = [];
    const timeline: Cue[] = [];
    function pause(seconds: number) {
        for (let i = 0; i < Math.round(seconds * rate); i++) track.push(0);
    }
    pause(0.19);
    for (const [seq, first, last] of edits) {
        const data = event(seq, seq === 561 ? 'vote.cast' : 'player.spoke');
        const recording = cache.find((item) => item.text === (data.text ?? data.reason));
        assert(recording && /^[0-9a-f]{24}$/.test(recording.id));
        const words = recording.words.slice(first, last + 1);
        const trim = Math.max(0, words[0].startMs - 65);
        const tail = asset.endsWith('-trap') && seq === 450 ? 475 : 80;
        const length = words.at(-1)!.endMs + tail - trim;
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                'data/voice/' + recording.id + '.mp3',
                '-ss',
                String(trim / 1000),
                '-t',
                String(length / 1000),
                '-ar',
                String(rate),
                '-ac',
                '1',
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 6000000 },
        );
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0.1);
        if (seq === 561) pause(0.86);
        timeline.push({
            seq,
            first,
            last,
            speaker: (data.playerId ?? data.voterId)!,
            id: recording.id,
            start: track.length / rate,
            duration: samples.length / rate,
            text: words.map((w) => w.text).join(' '),
            words: words.map((w) => ({ ...w, startMs: w.startMs - trim, endMs: w.endMs - trim })),
        });
        samples.forEach((v, i) => track.push(((0.78 * v) / peak) * Math.min(1, i / 169, (samples.length - i) / 169)));
        pause(seq === 196 ? 0.63 : 0.21);
    }
    const reveal = track.length / rate;
    pause(10.8);
    const references = [18, 556, 557, 558, 559, 560, 561, 562, 563, 568, 569, 570, 574, 578];
    const film: Film = {
        source,
        clock: track.length / rate,
        fps: 24,
        timeline,
        ballots,
        reveal,
        references,
        mode: 'Real public speech excerpts and ballot reason with cached synthetic voices. Editorial reconstructions. All eight votes simultaneous.',
        omitted: visible
            .filter((e) => !references.includes(e.seq) && !timeline.some((c) => c.seq === e.seq))
            .map((e) => e.seq),
    };
    verifyAlibi(film, game);
    for (const [offset, hz] of [
        [0, 180],
        [3.6, 294],
        [7, 147],
        [7.23, 110],
    ]) {
        for (let i = 0; i < rate * 0.7; i++)
            track[Math.round((reveal + offset) * rate) + i] +=
                0.12 * Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp((-6 * i) / rate);
    }
    const base = 'exports/studio/' + asset;
    writeFileSync(base + '.json', JSON.stringify(film, null, 2));
    writeFileSync(base + '.f32', Buffer.from(new Float32Array(track).buffer));
    return film;
}

export function drawAlibi(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.start <= t).at(-1) ?? film.timeline[0];
    const age = t - cue.start;
    const result = t - film.reveal;
    const ballot = cue.seq === 561;
    const gold = '#ffcf75',
        white = '#fff4db',
        ink = '#101224',
        lavender = '#b3aaff',
        red = '#ff8877',
        green = '#6ce0bc';
    function panel(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function text(label: string, x: number, y: number, size: number, color = white, max = 890) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y, max);
    }
    const wash = ctx.createRadialGradient(480, 120, 30, 480, 240, 630);
    wash.addColorStop(0, '#373465');
    wash.addColorStop(1, '#101021');
    panel(0, 0, 960, 540, 0, wash);
    for (let i = 0; i < 60; i++) panel((i * 577) % 960, (i * i * 31) % 395, 2, 2, 1, '#ffffff33');
    text('WEREWOLF    /    8 PLAYERS', 171, 30, 18, lavender);
    text('CLAUDE OPUS 5-5    ×    GPT-6 LUNA', 739, 30, 18, lavender);
    const second = cue.seq >= 248;
    function card(x: number, y: number, name: string, claim: string, detail: string, color: string) {
        panel(x - 166, y - 87, 332, 184, 14, '#08091977');
        panel(x - 166, y - 94, 332, 184, 14, ink);
        panel(x - 149, y - 77, 298, 43, 7, color);
        text(name, x, y - 56, 22, ink, 278);
        text(claim, x, y + 5, 33, white, 300);
        text(detail, x, y + 53, 21, color, 302);
    }
    if (result >= 0) {
        if (result < 3.6) {
            text('Simultaneous vote   /   5–3', 480, 88, 37);
            for (const [index, name] of ['Claude-1', 'GPT-2'].entries()) {
                const x = index ? 677 : 283;
                text(name, x, 145, 30, index ? green : red);
                const voters = film.ballots.filter(([, target]) => target === name);
                voters.forEach(([id], i) => {
                    panel(x - 143, 175 + i * 43, 286, 36, 7, id === 'GPT-4' ? gold : ink);
                    text(id, x, 192 + i * 43, 21, id === 'GPT-4' ? ink : white);
                });
            }
        } else {
            text(result < 7 ? 'Claude-1 told the truth.' : 'The wolves win.', 480, 96, 40);
            if (result < 7) {
                card(286, 256, 'Claude-1', 'Dealt the Seer', 'Later became Villager', gold);
                card(674, 256, 'GPT-2', 'Werewolf', 'The peek was right', green);
            } else {
                card(286, 256, 'Claude-3', 'Minion', 'On the wolves’ side', red);
                card(674, 256, 'GPT-2  +  GPT-3', 'Both wolves', 'Both survived', green);
            }
        }
    } else if (ballot || cue.seq === 341) {
        text(ballot ? 'GPT-4 reversed course.' : 'Which claim does GPT-4 trust?', 480, 99, 36);
        card(286, 253, 'GPT-4   /   INTENTION', 'Vote GPT-2', 'During the debate', green);
        if (ballot) card(674, 253, 'GPT-4   /   BALLOT', 'Vote Claude-1', 'Final choice', gold);
        else text('Final vote pending', 674, 251, 26, lavender);
    } else {
        text('One Seer card in the entire deck.', 480, 99, 36);
        card(
            286,
            253,
            'Claude-3',
            '“I’M the Seer.”',
            age > 5.3 || second ? 'Another Seer in the center' : 'Checked the center',
            gold,
        );
        if (second) card(674, 253, 'Claude-1', '“I’m the real Seer”', 'GPT-2 is a wolf', lavender);
        else text('Find the wolf.', 674, 253, 28, white);
    }
    panel(0, 402, 960, 138, 0, ink);
    if (result >= 0) {
        text(
            result < 3.6
                ? 'Claude-1 is out.'
                : result < 7
                  ? 'The village voted out its original Seer.'
                  : 'The fake Seer was on the wolf team.',
            480,
            475,
            32,
        );
    } else {
        const phrases: Word[][] = [[]];
        for (const word of cue.words) {
            if (
                phrases
                    .at(-1)!
                    .map((w) => w.text)
                    .join(' ').length +
                    word.text.length >
                46
            )
                phrases.push([]);
            phrases.at(-1)!.push(word);
        }
        const line = phrases.filter((words) => words[0].startMs <= age * 1000).at(-1) ?? phrases[0];
        text(cue.speaker + (ballot ? '   /   BALLOT REASON' : '   /   PUBLIC EXCERPT'), 480, 435, 18, gold);
        text(line.map((w) => w.text).join(' '), 480, 481, 32);
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}

interface BluffTake {
    role: string;
    text: string;
    file: string;
    duration: number;
    voice: string;
    seed: number;
}

// Keep the original words and picture timings for comparison. The replacement
// readings have no word-level alignment, so the original timestamps are reference only.
export function recastBluff() {
    const root = 'exports/studio/';
    const baseline = root + 'match/alibi-evidence';
    const output = root + 'match/alibi-cast';
    const film: Film = JSON.parse(readFileSync(baseline + '.json', 'utf8'));
    verifyAlibi(film, JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8')));
    const cues = film.timeline.filter((cue) => cue.speaker === 'Claude-3');
    if (!existsSync(root + 'bluff/takes.json')) {
        assert.equal(readFileSync(root + 'worker.lock', 'utf8').trim(), String(process.pid));
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'bluff'], {
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
            timeout: 180000,
            windowsHide: true,
        });
    }
    const { takes, revision }: { takes: BluffTake[]; revision: string } = JSON.parse(
        readFileSync(root + 'bluff/takes.json', 'utf8'),
    );
    assert.equal(takes.length, cues.length);
    const inputs = ['-i', baseline + '.mp4'];
    const mute: string[] = [];
    const tracks: string[] = [];
    const replacements = cues.map((cue, index) => {
        const take = takes[index];
        const spoken = cue.text.replace('2 and 3:', 'two and three.').replace('Claude-1', 'Claude One');
        assert.equal(take.text, spoken);
        assert.equal(take.role, cue.speaker);
        assert.equal(take.voice, 'serena');
        assert.match(take.file, /^[a-f0-9]{16}\.wav$/);
        const tempo = take.duration / cue.duration;
        assert(tempo > 0.8 && tempo < 1.25);
        const gain = [4, 5, 1][index];
        inputs.push('-i', root + 'bluff/' + take.file);
        mute.push(
            "volume=0:enable='between(t," + (cue.start - 0.035) + ',' + (cue.start + cue.duration + 0.035) + ")'",
        );
        tracks.push(
            `[${index + 1}:a]aresample=44100,atempo=${tempo},volume=${gain}dB,adelay=${Math.round(cue.start * 1000)}[v${index}]`,
        );
        return { ...take, tempo, gain, start: cue.start, seq: cue.seq };
    });
    const mix = [
        '[0:a]' + mute.join(',') + '[bed]',
        ...tracks,
        '[bed][v0][v1][v2]amix=inputs=4:duration=first:dropout_transition=100000,volume=4[out]',
    ].join(';');
    const draft = output + '.partial.mp4';
    execFileSync(
        'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        [
            '-v',
            'error',
            '-xerror',
            '-y',
            ...inputs,
            '-filter_complex',
            mix,
            '-map',
            '0:v',
            '-map',
            '[out]',
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            draft,
        ],
        { timeout: 90000, windowsHide: true },
    );
    writeFileSync(
        output + '.json',
        JSON.stringify(
            {
                ...film,
                mode: film.mode + ' Claude-3 revoiced locally. Original word times are approximate.',
                revision,
                replacements,
            },
            null,
            2,
        ),
    );
    writeFileSync(output + '.jpg', readFileSync(baseline + '.jpg'));
    renameSync(draft, output + '.mp4');
}

export function composeAlibi(asset: string) {
    const evidence = asset === 'match/alibi-evidence';
    const followCamera = evidence || asset === 'match/alibi-focus';
    const hosted = followCamera || asset === 'match/alibi-fall';
    assert(hosted || asset === 'match/alibi-night');
    const root = 'exports/studio/match/';
    const input = root + 'alibi-trap';
    const output = 'exports/studio/' + asset;
    const film: Film = JSON.parse(readFileSync(input + '.json', 'utf8'));
    const game: Game = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
    verifyAlibi(film, game);
    const count = Math.floor(film.reveal * 12);
    const folder = root + (evidence ? 'alibi-evidence/' : 'alibi-night/');
    const frame = (index: number) => folder + String(index).padStart(4, '0') + '.jpg';
    if (!existsSync(frame(count - 1))) {
        assert.equal(readFileSync('exports/studio/worker.lock', 'utf8').trim(), String(process.pid));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            [
                '-b',
                '--factory-startup',
                '--python-exit-code',
                '1',
                '--python',
                'studio/alibi-stage.py',
                '--',
                evidence ? 'evidence' : 'all',
            ],
            { timeout: 360000, windowsHide: true, maxBuffer: 3000000 },
        );
    }
    for (let i = 0; i < count; i++) assert(existsSync(frame(i)));
    const extraInputs: string[] = [];
    const commentary: { start: number; file: string; text: string }[] = [];
    if (hosted) {
        const ending = root + 'alibi-ending/';
        const last = Math.ceil(film.clock * 12) - 1;
        if (!existsSync(ending + String(last).padStart(4, '0') + '.jpg')) {
            assert.equal(readFileSync('exports/studio/worker.lock', 'utf8').trim(), String(process.pid));
            execFileSync(
                'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
                [
                    '-b',
                    '--factory-startup',
                    '--python-exit-code',
                    '1',
                    '--python',
                    'studio/alibi-stage.py',
                    '--',
                    'ending',
                ],
                { timeout: 140000, windowsHide: true },
            );
        }
        extraInputs.push('-framerate', '12', '-start_number', String(count), '-i', ending + '%04d.jpg');
        const script = JSON.parse(readFileSync('studio/alibi.json', 'utf8'));
        const { takes } = JSON.parse(readFileSync('exports/studio/alibi/takes.json', 'utf8'));
        assert.equal(script.source, film.source);
        for (const [index, offset] of [0.31, 3.23, 7.28].entries()) {
            const { file, text, duration, role } = takes[index];
            assert.equal(role, 'host');
            assert.equal(text, script.lines[index][1]);
            assert.match(file, /^[a-f0-9]{16}\.wav$/);
            assert(offset + duration < [3.23, 7.28, 10.8][index]);
            commentary.push({ start: film.reveal + offset, file, text });
            extraInputs.push('-i', 'exports/studio/alibi/' + file);
        }
    }
    function label(
        text: string,
        x: string,
        y: number,
        start: number,
        end: number,
        size = 19,
        color = 'fff5dc',
        background = '0x101021@0.91',
    ) {
        return (
            "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
            text +
            "':x=" +
            x +
            ':y=' +
            y +
            ':fontsize=' +
            size +
            ':fontcolor=0x' +
            color +
            ':box=1:boxcolor=' +
            background +
            ":boxborderw=6:enable='gte(t," +
            start +
            ')*lt(t,' +
            end +
            ")'"
        );
    }
    const center = '(w-tw)/2';
    // Match the camera cuts at the first rendered frame of each shot.
    const badges = followCamera
        ? [
              ...[
                  [0, 2.16],
                  [5.33, 7.34],
                  [11.92, 14.07],
                  [16.68, 20.14],
                  [27.04, 29.54],
                  [31.31, 33.38],
              ].flatMap(([start, end]) => [
                  label('Claude-3   /   Opus 5-5', '14', 10, start, end, 17, 'ffcd70'),
                  label('GPT-4   /   GPT-6 Luna', center, 10, start, end, 17, '75edcb'),
                  label('Claude-1   /   Opus 5-5', 'w-tw-14', 10, start, end, 17, 'd2b3ff'),
              ]),
              ...[
                  [7.34, 11.92],
                  [33.38, 36.66],
              ].map(([start, end]) => label('Claude-1   /   Opus 5-5', center, 10, start, end, 17, 'd2b3ff')),
              ...[
                  [14.07, 16.68],
                  [23.8, 27.04],
              ].map(([start, end]) => label('Claude-3   /   Opus 5-5', center, 10, start, end, 17, 'ffcd70')),
              ...[
                  [20.14, 23.8],
                  [36.66, 44.49],
              ].map(([start, end]) => label('GPT-4   /   GPT-6 Luna', center, 10, start, end, 17, '75edcb')),
          ]
        : [
              label('Claude-3   /   Opus 5-5', '14', 10, 0, 45, 17, 'ffcd70'),
              label('GPT-4   /   GPT-6 Luna', center, 10, 0, 45, 17, '75edcb'),
              label('Claude-1   /   Opus 5-5', 'w-tw-14', 10, 0, 45, 17, 'd2b3ff'),
          ];
    const prompts = [
        ...(evidence
            ? [
                  [2.17, 5.33],
                  [29.58, 31.33],
              ].flatMap(([start, end]) =>
                  [328, 480, 633].map((x, index) => label(String(index + 1), x + '-tw/2', 192, start, end, 28)),
              )
            : []),
        ...(evidence ? [label('CLAUDE-3 CLAIMS', center, 45, 2.17, 5.33, 22, 'ffcd70')] : []),
        label('WEREWOLF    /    FIND THE WOLF', center, 251, 0, 2.14),
        label('One Seer card in the entire deck', center, 335, 2.16, 5.33, 25),
        label('A SEER IN THE CENTER TOO?', center, 238, 5.34, 7.32),
        label('CLAUDE-1    /    RIVAL SEER CLAIM', center, 356, 7.4, 9.79),
        label('GPT-2 ACCUSED', center, 356, 9.8, 11.87, 22, 'ffffff', '0xa43144'),
        label('One Seer cannot see another.', center, 240, 12.06, 14.02, 22),
        label('GPT-4 INTENDS TO VOTE GPT-2', center, 355, 20.24, 23.73, 21, '75edcb'),
        label('CLAUDE-3    /    COUNTERCLAIM', center, 355, 23.85, 27),
        label('CLAIMED CENTER CARDS', center, 337, 29.54, 31.3),
        label('SEER + INSOMNIAC', center, 76, 29.54, 31.3, 25),
        label('VOTE CLAUDE-1', center, 241, 31.42, 33.25),
        label('GPT-4    /    FINAL BALLOT', center, 312, 36.73, 44.46, 20),
        label('Planned GPT-2    >    Voted Claude-1', center, 354, 37.94, 44.46, 24, 'ffcf75'),
    ];
    const endGraphics = hosted
        ? [
              label('Claude-3   /   Opus 5-5', '14', 10, 48, 56, 17, 'ffcd70'),
              label('GPT-4   /   GPT-6 Luna', center, 10, 48, 56, 17, '75edcb'),
              label('Claude-1   /   Opus 5-5', 'w-tw-14', 10, 48, 56, 17, 'd2b3ff'),
              label('CLAUDE-1   /   DEALT SEER, NOW VILLAGER', center, 315, 48.08, 51.47, 22),
              label('GPT-2 WAS A WOLF', center, 359, 49.93, 51.47, 20, 'ffcf75'),
              label('CLAUDE-3   /   MINION', center, 315, 52.51, 55.31, 24, 'ffcf75'),
              label('GPT-2 AND GPT-3 WIN WITH CLAUDE-3', center, 359, 53.32, 55.31, 19),
          ]
        : [];
    const filters =
        [
            (hosted ? '[1:v][2:v]concat=n=2:v=1:a=0,' : '[1:v]') + 'scale=960:400,fps=24,format=yuv420p',
            ...badges,
            ...prompts,
            ...endGraphics,
            'setsar=1[scene];[0:v][scene]overlay=eof_action=pass:repeatlast=0' +
                (hosted ? ":enable='not(between(t,44.49,48.09))'" : ''),
            ...(hosted
                ? [
                      "drawbox=x=0:y=402:w=960:h=138:color=0x101224:t=fill:enable='gte(t,44.50)'",
                      label('HOST   /   COMMENTARY', center, 427, 44.5, 56, 18, 'ffcf75'),
                      label('Five to three. Claude One is out.', center, 477, 44.65, 47.68, 32),
                      label('The original Seer was right.', center, 477, 47.68, 49.61, 32),
                      label('GPT-2 was a wolf!', center, 477, 49.61, 51.65, 32),
                      label('Claude Three?', center, 477, 51.65, 52.7, 32),
                      label('The minion. Both wolves win!', center, 477, 52.7, 56, 32),
                  ]
                : []),
            label('DEVELOPMENT PREVIEW   /   12 FPS', '12', 409, 0, 56, 12, 'adadc5') + '[v]',
        ].join(',') +
        (hosted
            ? ';' +
              commentary
                  .map(
                      (line, i) =>
                          '[' + (3 + i) + ':a]aresample=44100,adelay=' + Math.round(line.start * 1000) + '[h' + i + ']',
                  )
                  .join(';') +
              ';[0:a][h0][h1][h2]amix=inputs=4:duration=first:dropout_transition=100000,volume=4[a]'
            : '');
    const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
    function run(...args: string[]) {
        return execFileSync(ffmpeg, ['-v', 'error', '-y', '-xerror', ...args], { timeout: 90000, windowsHide: true });
    }
    const draft = output + '.draft.mp4';
    run(
        '-i',
        input + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        ...extraInputs,
        '-filter_complex',
        filters,
        '-map',
        '[v]',
        '-map',
        hosted ? '[a]' : '0:a',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        hosted ? 'aac' : 'copy',
        draft,
    );
    const sound = (path: string) => run('-i', path, '-map', '0:a', '-f', 'hash', '-').toString();
    if (!hosted) assert.equal(sound(input + '.mp4'), sound(draft));
    run('-ss', '1', '-i', draft, '-frames:v', '1', output + '.jpg');
    writeFileSync(
        output + '.json',
        JSON.stringify(
            {
                ...film,
                commentary,
                staging: {
                    rate: 12,
                    count: hosted ? Math.ceil(film.clock * 12) : count,
                    renderer: 'Blender Cycles',
                    seats: ['Claude-3', 'GPT-4', 'Claude-1'],
                    direction: 'Staged hearing. 3 of 8 players shown. No extra claims.',
                },
            },
            null,
            2,
        ),
    );
    renameSync(draft, output + '.mp4');
}
