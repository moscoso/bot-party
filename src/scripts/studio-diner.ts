import { renderBenchPoses } from './studio-bench.ts';
import { ff } from './studio-claims.ts';
import { kitchenEdit } from './studio-kitchen.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const root = 'exports/studio/';
const base = root + 'archive/kitchen-plop';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const fps = 6;

export function dinerEdit() {
    const prior = kitchenEdit(true);
    assert.deepEqual(prior, read(base));
    const report = read(root + 'cycles/kitchen-plop/report');
    assert.equal(
        createHash('sha256')
            .update(readFileSync(base + '.mp4'))
            .digest('hex'),
        report.sha256,
    );
    return {
        ...prior,
        baseline: report.sha256,
        previewFps: fps,
        mode: prior.mode + ' Full diner staging. The returning tomato is a visual reminder of the earlier policy.',
    };
}

export function dinerFrames(ending: boolean) {
    const edit = dinerEdit();
    const start = ending ? 32 : 0;
    const length = ending ? 118 : 141;
    const pcm = ff('-ss', String(start), '-i', base + '.mp4', '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const poses = Array.from({ length }, (_, i) => {
        const t = start + i / fps;
        function ease(at: number, d = 0.35) {
            const x = Math.min(1, Math.max(0, (t - at) / d));
            return x * x * (3 - 2 * x);
        }
        const beat = (a: number, b: number, d = 0.35) => ease(a, d) - ease(b, d);
        const blink = (...times: number[]) => Math.max(...times.map((at) => beat(at, at + 0.17, 0.16)));
        const cue = edit.cues.find(
            (c: { start: number; duration: number }) => t + 0.08 >= c.start && t + 0.08 < c.start + c.duration,
        );
        const samples = pcm.subarray(i * 4000, (i + 1) * 4000);
        let power = 0;
        for (let j = 0; j < samples.length; j += 2) power += samples.readInt16LE(j) ** 2;
        const volume = Math.min(1, Math.sqrt(power / 2000) / 3800);
        const offer = beat(8.43, 11.21) + beat(14.15, 16.34);
        const objection = beat(16.27, 18.88);
        const suspicion = beat(39.67, 46.52);
        const victory = ease(48.81);
        const blue = {
            voice: cue?.role === 'Claude-2' ? volume : 0,
            pride:
                0.73 * beat(3.48, 6.13) +
                0.88 * beat(8.15, 17.17) +
                0.86 * beat(19.1, 23.08) +
                0.88 * beat(31.4, 33.8) +
                0.6 * beat(36.67, 40) +
                victory,
            slump: 0.57 * beat(1.24, 2.78) + 0.52 * beat(41.31, 46.98),
            shock: 0.64 * beat(2.53, 3.33) + 0.59 * beat(17, 18.18) + 0.71 * beat(44.65, 45.64),
            look:
                1 -
                1.69 * beat(2.26, 5.75) -
                0.93 * beat(19.22, 22.39) -
                0.92 * beat(33.12, 38.65) -
                0.92 * victory,
            turn:
                0.89 -
                0.61 * beat(2.4, 5.62) +
                0.22 * offer -
                0.47 * beat(19.26, 22.77) -
                0.67 * beat(33.5, 39.62) -
                0.55 * victory,
            lean:
                beat(0.45, 1.83) + offer + 0.45 * beat(21.42, 22.6) + 0.86 * beat(38.42, 39.76) - 0.38 * suspicion,
            lift:
                0.53 * beat(3.4, 4.88) +
                0.55 * beat(14.42, 15.65) +
                0.48 * beat(21.32, 22.49) +
                0.4 * beat(37.12, 38.5) +
                0.8 * beat(49.32, 50.6),
            emphasis: beat(0.44, 2.15) + beat(9.2, 10.68) + beat(19.24, 20.68) + beat(45, 46.2),
            blink: blink(2.26, 7.08, 11.73, 18.26, 21.1, 34.1, 39.24, 43.3, 48.4),
        };
        const red = {
            voice: cue?.role === 'GPT-2' ? volume : 0,
            pride: 0.52 * (1 - ease(1.45)) + 0.44 * beat(11.4, 13.79) + 0.24 * beat(36.1, 37.63),
            slump:
                0.62 * beat(4.17, 8.98) +
                0.72 * beat(14.02, 16.13) +
                0.56 * beat(20, 23.14) +
                0.79 * beat(31.4, 33.87) +
                0.45 * suspicion +
                0.94 * victory,
            shock:
                0.8 * beat(3.53, 4.16) +
                0.88 * beat(9.44, 10.46) +
                0.81 * beat(16.09, 17.07) +
                0.73 * beat(35.06, 35.94) +
                0.89 * beat(47, 48.24),
            look:
                -1 +
                1.14 * beat(4.42, 7.74) +
                0.98 * beat(17.7, 18.84) +
                0.93 * beat(30, 34.05) +
                0.79 * beat(44.33, 46.93),
            turn:
                0.86 -
                0.81 * beat(4.31, 8.43) -
                0.76 * beat(17.6, 19.33) -
                0.44 * beat(30, 34.24) -
                0.58 * beat(44.43, 46.89),
            lean: 0.95 * objection + 0.68 * beat(40.17, 42.63) + 0.67 * beat(44.55, 46.97),
            lift:
                0.59 * beat(4.5, 5.67) +
                0.79 * objection +
                0.38 * beat(21.55, 22.81) +
                0.51 * beat(40.46, 42.23) +
                0.76 * beat(44.43, 46.99),
            emphasis: beat(9.66, 11.29) + beat(38.08, 39.55),
            blink: blink(1.26, 5.39, 10.83, 14.1, 19.32, 22.71, 33.19, 39.95, 45.89, 49.88),
        };
        const hat =
            2.18 +
            0.095 * red.pride -
            0.16 * red.slump +
            0.014 * Math.sin(3 * (t - 23.5) + 0.76) +
            0.07 * red.shock;
        const produce = ending
            ? [
                  [-0.23, -0.92, 0.18],
                  [0.18, -0.91, 0.18],
                  [0.73, -0.19, hat],
              ]
            : [
                  [0, 0, 9],
                  [0, 0, 9],
                  [0, 0, 9],
              ];
        const left = beat(0, 4.56, 0.13) + beat(11.52, 15.87, 0.13) + beat(19.47, 22.95, 0.13);
        const right = beat(16.1, 19.12, 0.13) + beat(40.1, 43.44, 0.13);
        const cameraShift = 0.51 * (right - left);
        const bench = {
            eye: [cameraShift, -6.72 + 1.12 * (left + right) + 0.54 * beat(45, 48.34, 1.3), 1.84],
            aim: [cameraShift, 0, 1.12 + 0.17 * (left + right)],
        };
        return { time: t, kitchen: true, produce, blue, red, stage: 'debate', push: 0, track: 0, bench };
    });
    return renderBenchPoses(poses, 'studio/kitchen.py');
}

function subtitles() {
    const entries = readFileSync(base + '.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    function stamp(t: number) {
        const ticks = Math.round(100 * t);
        return (
            '0:' +
            String(Math.floor(ticks / 6000)).padStart(2, '0') +
            ':' +
            String(Math.floor(ticks / 100) % 60).padStart(2, '0') +
            '.' +
            String(ticks % 100).padStart(2, '0')
        );
    }
    function label(
        start: number,
        end: number,
        x: number,
        y: number,
        size: number,
        text: string,
        color = 'E7F3FF',
    ) {
        entries.push(
            'Dialogue: 1,' +
                stamp(start) +
                ',' +
                stamp(end) +
                ',Ink,,0,0,0,,{\\pos(' +
                x +
                ',' +
                y +
                ')\\fs' +
                size +
                '\\c&H' +
                color +
                '&}' +
                text,
        );
    }
    return { entries, label };
}

export function renderDiner(output: string) {
    const edit = dinerEdit();
    const first = dinerFrames(false);
    const last = dinerFrames(true);
    const { entries, label } = subtitles();
    const gold = '81DCFF';
    for (const [start, end] of [
        [0, 23.5],
        [32, 51.55],
    ]) {
        label(start, end, 286, 20, 23, 'Claude-2   /   OPUS 5.5');
        label(start, end, 678, 20, 23, 'GPT-2   /   GPT-6 LUNA');
    }
    const states: [number, number, string][] = [
        [0, 5.25, 'ROUND 6    /    Claude-2 votes NO on GPT-1 + GPT-2'],
        [5.25, 9.27, 'REJECTED    /    2 YES     3 NO'],
        [9.27, 16.11, 'ROUND 7    /    Claude-2 nominates GPT-2'],
        [16.11, 19.25, 'GPT-2    /    NOMINEE'],
        [19.25, 23.5, 'Claude-2    /    YES'],
        [32, 36.58, 'THREE RED POLICIES    /    HOST'],
        [36.58, 39.95, 'ROUND 9    /    Claude-3 nominates Claude-2'],
        [39.95, 43.81, 'GPT-2    /    FORMER PARTNER'],
        [43.81, 46.7, 'FINAL VOTE    /    HOST'],
        [46.7, 48.21, 'CLAUDE-2 ELECTED    /    4 YES     1 NO'],
        [48.21, 49.8, 'ROLE REVEAL'],
        [49.8, 51.55, 'CLAUDE-2 WAS HITLER    /    FASCISTS WIN'],
    ];
    for (const [start, end, title] of states) label(start, end, 480, 415, 23, title, gold);
    const words: [number, number, string][] = [
        [0, 2.07, 'Last time this duo cooked,'],
        [2.07, 3.65, 'we got triple red.'],
        [3.65, 5.21, 'Different chefs, please.'],
        [5.25, 7.13, 'Rejected. Three to two.'],
        [7.13, 9.24, 'Now the critic picks the partner.'],
        [9.27, 12.26, "GPT-2, it wasn't you,"],
        [12.26, 14.02, 'it was the chemistry.'],
        [14.02, 16.07, "Let's try a new duet."],
        [16.11, 19.24, 'Oh, come on—this duet again?'],
        [19.25, 21.23, 'Voting for myself again.'],
        [21.23, 23.5, "It's becoming a lifestyle."],
        [32, 33.55, 'Three red policies.'],
        [33.55, 36.57, 'Elect Hitler as chancellor now, and the fascists win.'],
        [36.58, 39.94, 'Two rounds later, Claude-2 runs for chancellor.'],
        [39.95, 43.78, '“Let’s finish this” feels ominous.'],
        [43.81, 45.02, 'The only no vote?'],
        [45.02, 46.68, 'The old duet partner.'],
        [46.68, 48.17, 'Four to one.'],
        [48.21, 49.8, 'Claude-2 was Hitler.'],
        [49.8, 51.55, 'Fascists win.'],
    ];
    for (const [start, end, text] of words) label(start, end, 480, 458, text.length > 42 ? 28 : 32, text);
    label(
        0,
        23.5,
        480,
        509,
        17,
        'SECRET HITLER    /    PUBLIC EXCERPTS    /    ADDED HOST    /    SYNTHETIC VOICES',
    );
    label(32, 39.95, 480, 509, 18, 'ELECT HITLER AS CHANCELLOR AND THE FASCISTS WIN');
    label(39.95, 43.81, 480, 509, 19, 'Claude-3 just said “Let’s finish this.”');
    label(43.81, 51.55, 480, 509, 17, 'STAGED ACTION    /    PUBLIC EXCERPTS    /    SYNTHETIC VOICES');
    writeFileSync(output + '.ass', entries.join('\n') + '\n');
    const shot = 'fps=24,scale=704:352,setsar=1,pad=960:540:128:38:0x0b292c';
    const filters = [
        '[1:v]' + shot + ',trim=end_frame=564[front]',
        '[0:v]trim=start_frame=564:end_frame=768,setpts=PTS-STARTPTS[mid]',
        '[2:v]' + shot + ',trim=end_frame=469[back]',
        '[front][mid][back]concat=n=3:v=1:a=0,ass=' + output + '.ass[video]',
    ];
    ff(
        '-i',
        base + '.mp4',
        ...[first, last].flatMap((dir) => ['-framerate', String(fps), '-i', dir + '/%04d.jpg']),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

const radio = root + 'match/outfit-curtain';
export function receiptEdit() {
    const prior = dinerEdit();
    const game = read('data/games/' + prior.source);
    function evidence(seq: number) {
        const event = game.events.find((e: { seq: number }) => e.seq === seq);
        assert.equal(event.visibility.scope, 'public');
        return event.data;
    }
    const peek = evidence(509),
        draw = evidence(579),
        reason = evidence(641),
        vote = evidence(644);
    assert.equal(peek.playerId, 'Claude-2');
    assert.match(peek.text, /^Red, red, blue\./);
    assert.equal(draw.playerId, 'GPT-2');
    assert.equal(draw.claim, 'FFL→FL');
    assert.deepEqual(vote.nein, ['GPT-2']);
    assert.equal(reason.voterId, 'GPT-2');
    assert.equal(reason.choice, 'Nein');
    const recording = read(radio);
    assert.equal(recording.source, prior.source);
    assert.equal(reason.reason, recording.objection);
    assert.equal(
        createHash('sha256')
            .update(readFileSync(radio + '.mp4'))
            .digest('hex'),
        read(root + 'cycles/outfit-curtain/report').sha256,
    );
    const timeline = prior.timeline.map((cue: { start: number }) => ({
        ...cue,
        start: cue.start >= 43.8 ? cue.start + 9.5 : cue.start,
    }));
    const host = recording.receipts
        .slice(1)
        .map((line: { start: number }) => ({ ...line, start: line.start - 26 + 47.75 }));
    timeline.splice(10, 0, ...host);
    const { cues, ...rest } = prior;
    return {
        ...rest,
        timeline,
        clock: prior.clock + 9.5,
        baseline: read(root + 'cycles/kitchen-diner/report').sha256,
        evidence: [...prior.evidence, 509, 579, 580, 641],
        objection: reason.reason,
        mode:
            prior.mode +
            ' Written public ballot reason. Host commentary compares public reports, with no assertion about hidden draws.',
    };
}

export function receiptFrames() {
    return renderBenchPoses(
        Array.from({ length: 57 }, (_, i) => {
            const t = i / fps;
            function ease(at: number, d = 0.38) {
                const x = Math.min(1, Math.max(0, (t - at) / d));
                return x * x * (3 - 2 * x);
            }
            const beat = (a: number, b: number) => ease(a) - ease(b);
            const common = { voice: 0, emphasis: 0, lift: 0, blink: 0, slump: 0, shock: 0 };
            const blue = {
                ...common,
                turn: 0.86 - 0.48 * beat(4.1, 7.42),
                look: 1 - 0.91 * beat(4, 7.1),
                lean: 0.77 * beat(0.67, 2.73),
                slump: 0.52 * beat(0.28, 3.46),
                pride: 0.85 * ease(6.24),
                blink: beat(3.25, 3.43),
                lift: 0.57 * beat(7.54, 8.72),
            };
            const red = {
                ...common,
                turn: 0.91 - 0.53 * beat(3.55, 8.51),
                look: -1 + 0.93 * beat(3.45, 8.18),
                lean: 0.65 * beat(1.13, 3.46),
                emphasis: beat(0.33, 2.28),
                slump: 0.64 * beat(0, 4.14) + 0.87 * ease(7.75),
                pride: 0.42 * beat(1.7, 3.09),
                shock: 0.76 * beat(5.72, 7.03),
                blink: beat(7.28, 7.47),
            };
            const height = 2.18 + 0.095 * red.pride - 0.16 * red.slump + 0.07 * red.shock;
            return {
                time: t,
                kitchen: true,
                blue,
                red,
                stage: 'debate',
                push: 0,
                track: 0,
                produce: [
                    [-0.23, -0.92, 0.18],
                    [0.18, -0.91, 0.18],
                    [0.73, -0.19, height],
                ],
                bench: { eye: [0.19, -6.61, 1.84], aim: [0, 0, 1.12] },
            };
        }),
        'studio/kitchen.py',
    );
}

export function renderReceipt(output: string) {
    const edit = receiptEdit();
    const folder = receiptFrames();
    const diner = root + 'archive/kitchen-diner.mp4';
    assert.equal(createHash('sha256').update(readFileSync(diner)).digest('hex'), edit.baseline);
    const { entries, label } = subtitles();
    const gold = '81DCFF';
    label(0, 9.5, 286, 20, 23, 'Claude-2   /   OPUS 5.5');
    label(0, 9.5, 678, 20, 23, 'GPT-2   /   GPT-6 LUNA');
    label(0, 4, 480, 408, 23, 'GPT-2    /    NO VOTE', gold);
    label(0, 4, 480, 453, 30, '“' + edit.objection + '”');
    label(0, 4, 480, 509, 20, 'PUBLIC BALLOT REASON');
    for (const [index, title] of ['Claude-2’s peek', 'GPT-2’s draw'].entries()) {
        const x = index ? 677 : 283;
        const start = index ? 5.62 : 4.34;
        label(start, 9.5, x, 402, 23, title, gold);
        for (let i = 0; i < 3; i++) {
            label(
                start + i * 0.27,
                9.5,
                x + (i - 1) * 95,
                445,
                30,
                i < 2 ? 'RED' : 'BLUE',
                i < 2 ? '7775FF' : 'FFCF79',
            );
        }
    }
    label(4, 7.13, 480, 505, 23, 'HOST    /    Wait. Two reds and a blue. Two reds and a blue.');
    label(7.13, 9.5, 480, 505, 26, 'HOST    /    Where’s the contradiction?');
    writeFileSync(output + '.ass', entries.join('\n') + '\n');
    const filters = [
        '[0:v]split[left][right]',
        '[left]trim=end_frame=1050,setpts=PTS-STARTPTS[intro]',
        '[right]trim=start_frame=1050,setpts=PTS-STARTPTS[outro]',
        '[1:v]fps=24,scale=704:352,pad=960:540:128:38:0x0b292c,setsar=1,ass=' + output + '.ass[insert]',
        '[intro][insert][outro]concat=n=3:v=1:a=0[video]',
        '[0:a]asplit[a][b]',
        '[a]atrim=end=43.75,asetpts=PTS-STARTPTS[front]',
        '[b]atrim=start=43.75,asetpts=PTS-STARTPTS[back]',
        '[2:a]atrim=start=26:end=31.45,asetpts=PTS-STARTPTS,aformat=channel_layouts=mono,adelay=4000,apad,atrim=end=9.5[host]',
        '[front][host][back]concat=n=3:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        diner,
        '-framerate',
        '6',
        '-i',
        folder + '/%04d.jpg',
        '-i',
        radio + '.mp4',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-c:a',
        'aac',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

export function serviceEdit() {
    const parent = receiptEdit();
    const source = read(root + 'cycles/kitchen-receipt/report');
    const timeline = parent.timeline
        .map((cue: { start: number }) => {
            if (cue.start >= 57.5) return { ...cue, start: cue.start - 4 };
            if (cue.start >= 53.25) return { ...cue, start: cue.start - 9.5 };
            if (cue.start >= 47.75) return { ...cue, start: cue.start + 0.375 };
            return cue;
        })
        .sort((a: { start: number }, b: { start: number }) => a.start - b.start);
    return {
        ...parent,
        timeline,
        clock: parent.clock - 4,
        baseline: source.sha256,
        ballotWindow: [45.25, 48.125],
        mode: parent.mode + ' The vote tally accompanies the public objection before the host checks the reports.',
    };
}

export function renderService(output: string) {
    const edit = serviceEdit();
    const input = root + 'archive/kitchen-receipt.mp4';
    assert.equal(createHash('sha256').update(readFileSync(input)).digest('hex'), edit.baseline);
    const { entries, label } = subtitles();
    label(45.25, 48.125, 480, 409, 23, 'GPT-2    /    SOLE NO VOTE', '81DCFF');
    label(45.25, 48.125, 480, 451, 30, '“' + edit.objection + '”');
    label(45.25, 46.75, 480, 506, 22, 'HOST    /    The old duet partner.');
    label(46.75, 48.125, 480, 506, 22, 'HOST    /    Four to one.');
    writeFileSync(output + '.ass', entries.join('\n') + '\n');
    // The question plays first, then the ballot, then the fact check.
    const filters = [
        '[0:v]split=4[a][b][c][d]',
        '[a]trim=end_frame=1050,setpts=PTS-STARTPTS[first]',
        '[b]trim=start_frame=1278:end_frame=1314,setpts=PTS-STARTPTS[question]',
        '[c]trim=start_frame=1077:end_frame=1278,setpts=PTS-STARTPTS[evidence]',
        '[d]trim=start_frame=1383,setpts=PTS-STARTPTS[end]',
        "[first][question][evidence][end]concat=n=4:v=1:a=0,drawbox=x=0:y=390:w=960:h=150:c=0x0b292c:t=fill:enable='gte(t,45.25)*lt(t,48.125)',ass=" +
            output +
            '.ass[video]',
        '[0:a]asplit=4[one][two][three][four]',
        '[one]atrim=end=43.75,asetpts=PTS-STARTPTS[front]',
        '[two]atrim=start=53.25:end=57.625,asetpts=PTS-STARTPTS[vote]',
        '[three]atrim=start=47.75:end=53.25,asetpts=PTS-STARTPTS[host]',
        '[four]atrim=start=57.625,asetpts=PTS-STARTPTS[finish]',
        '[front][vote][host][finish]concat=n=4:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        input,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-c:a',
        'aac',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
