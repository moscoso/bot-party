import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { renderBenchPoses, openingEdit } from './studio-bench.ts';
const root = 'exports/studio/';
const middle = root + 'archive/red-count';
const fps = 6;
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
interface SpeechCue {
    seq: number;
    id: string;
    offset: number;
    end: number;
    start: number;
    playerId: string;
    words: { text: string; startMs: number }[];
}
const takes = [
    [367, '116b4d71b1a9ede7473138ac', 3.94, 7.58],
    [367, '116b4d71b1a9ede7473138ac', 9.44, 13.84],
    [766, 'b3cc9e2b1eb5b5db30c38117', 0, 9.12],
] as const;

export function verdictEdit() {
    const previous = read(middle);
    const report = read(root + 'cycles/red-count/report');
    assert.equal(
        createHash('sha256')
            .update(readFileSync(middle + '.mp4'))
            .digest('hex'),
        report.sha256,
    );
    assert.deepEqual(previous, { ...openingEdit(false), correctionWord: 'THIRD' });
    const game = read('data/games/' + previous.source);
    function evidence(seq: number) {
        const event = game.events.find((e: { seq: number }) => e.seq === seq);
        assert.equal(event.visibility.scope, 'public');
        return event.data;
    }
    assert.match(evidence(386).text, /I saw Liberal on GPT-1/);
    assert.equal(evidence(386).playerId, 'GPT-2');
    assert.equal(evidence(360).claim, 'FFL→FF');
    assert.equal(evidence(360).playerId, 'GPT-2');
    assert.deepEqual(evidence(767), { round: 8, president: 'GPT-4', target: 'GPT-2', wasHitler: true });
    assert.deepEqual(evidence(785).winningTeams, ['liberal']);
    for (const id of ['GPT-2', 'GPT-4'])
        assert.equal(game.seats.find((seat: { id: string }) => seat.id === id).model, 'gpt-6-luna');
    const timeline: SpeechCue[] = takes.map(([seq, id, offset, end], i) => {
        const event = evidence(seq);
        const voice = read('data/voice/' + id);
        assert.equal(event.text, voice.text);
        return {
            seq,
            id,
            offset,
            end,
            start: [0, 3.64, 27.375][i],
            playerId: event.playerId,
            words: voice.words.filter(
                (w: { startMs: number }) => w.startMs >= offset * 1000 && w.startMs < end * 1000,
            ),
        };
    });
    timeline.splice(
        2,
        0,
        ...previous.timeline.map((cue: SpeechCue) => ({ ...cue, start: cue.start + 8 })),
    );
    return {
        source: previous.source,
        clock: 40,
        timeline,
        evidence: [360, 367, 386, ...previous.evidence, 766, 767, 785],
        baseline: read(root + 'cycles/red-count/report').sha256,
        mode: 'Chronological public excerpts, synthetic voices. Staged discard from GPT-2’s public report. Rounds 5 and 6 omitted. Added button sound in round 7.',
    };
}

export function verdictFrames(final: boolean) {
    verdictEdit();
    const audio = Buffer.concat(
        takes
            .filter(([seq]) => final === (seq === 766))
            .map(([, id, offset, end]) =>
                ff(
                    '-ss',
                    String(offset),
                    '-i',
                    'data/voice/' + id + '.mp3',
                    '-t',
                    String(end - offset),
                    '-ar',
                    '12000',
                    '-ac',
                    '1',
                    '-f',
                    's16le',
                    '-',
                ),
            ),
    );
    const poses = Array.from({ length: final ? 76 : 48 }, (_, i) => {
        const t = i / fps;
        const ease = (start: number, d = 0.35) => {
            const x = Math.min(1, Math.max(0, (t - start) / d));
            return x * x * (3 - 2 * x);
        };
        const beat = (a: number, b: number) => ease(a) - ease(b);
        const samples = audio.subarray(i * 4000, (i + 1) * 4000);
        let power = 0;
        for (let n = 0; n < samples.length; n += 2) power += samples.readInt16LE(n) ** 2;
        const voice = Math.min(1, Math.sqrt(power / 2000) / 3400);
        const toss = ease(2.42, 0.68);
        const press = final ? ease(9.08, 0.18) : 0;
        const reveal = final ? ease(10.15, 0.48) : 0;
        const blue = {
            voice,
            turn: 0.94 - 0.56 * beat(3.4, 4.51),
            look: 1 - 0.84 * beat(3.3, 4.6),
            blink: beat(1.21, 1.36) + beat(6, 6.16),
            pride: final ? reveal : 0.61 * ease(5.7),
            shock: final ? 0.54 * reveal : 0.89 * beat(2.33, 3.37),
            slump: final ? 0.68 * beat(5.76, 7.54) : 0.35 * beat(0.7, 1.92),
            lean: final ? beat(7.61, 9.06) : beat(1.21, 3.28) + beat(5.72, 7.57),
            lift: final ? 0.39 * beat(2.53, 3.95) + 0.83 * reveal : 0.89 * beat(2.18, 3.26),
            emphasis: 0,
            contact: ease(7.22),
            hover: 0.22 + 0.16 * beat(7.73, 8.63) - 0.22 * ease(8.84, 0.27),
            point: final ? 0 : beat(5.63, 7.34),
        };
        const red = {
            voice: 0,
            turn: 0.73 + 0.26 * beat(1.34, 2.85) - 0.46 * beat(5.18, 6.28),
            look: -1 + 0.8 * beat(5.13, 6.22),
            blink: beat(2.97, 3.13) + beat(7.43, 7.59),
            lean: -0.31 * beat(1.45, 2.31),
            pride: 0.52 * (1 - ease(1.18)),
            shock: 0.68 * beat(0.67, 1.57) + 0.8 * beat(9.19, 9.86),
            slump: 0.52 * beat(3.36, 5.48) + 0.98 * reveal,
            lift: final ? 0.52 * beat(0.69, 1.57) : 0.52 * beat(2, 3.18),
            emphasis: final ? 0 : beat(0.4, 2.52),
        };
        return {
            time: t,
            stage: 'debate',
            discard_round: final ? 8 : 4,
            single_button: final,
            press,
            blue,
            red,
            track: 0,
            push: 0,
            card: [0.62 - 0.76 * toss, -0.99, 0.56 + 0.4 * Math.sin(Math.PI * toss) - 0.49 * toss],
            tilt: -1.57 * toss,
            bench: { eye: [0, -5.58 + 0.53 * beat(4.65, 7.32), 1.62], aim: [0, 0, 0.95] },
        };
    });
    return renderBenchPoses(poses);
}

export function renderVerdict(output: string) {
    const edit = verdictEdit();
    const first = verdictFrames(false);
    const last = verdictFrames(true);
    const titles = readFileSync(middle + '.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    function stamp(t: number) {
        return '0:00:' + t.toFixed(2).padStart(5, '0');
    }
    const gold = '81DCFF';
    function line(start: number, end: number, x: number, y: number, size: number, text: string, color = 'E7F3FF') {
        titles.push(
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
    line(0, 8, 285, 18, 22, 'Claude-1   /   Opus 5.5', gold);
    line(0, 8, 680, 18, 22, 'GPT-2   /   GPT-6 Luna', gold);
    line(0, 8, 480, 408, 25, 'Claude-1', gold);
    line(0, 8, 480, 509, 22, 'ROUND 4    /    Catch Hitler to win. Blue helps the Liberals.', gold);
    line(27.375, 40, 283, 18, 22, 'GPT-4   /   GPT-6 Luna', gold);
    line(27.375, 40, 680, 18, 22, 'GPT-2   /   GPT-6 Luna', gold);
    line(27.375, 36.5, 480, 407, 25, 'GPT-4', gold);
    line(30.4, 33.85, 480, 509, 22, 'ROUND 4    /    GPT-2 said GPT-1 was Liberal', gold);
    line(33.85, 36.5, 480, 509, 22, 'ROUND 8    /    GPT-4 chooses a target', gold);
    line(27.375, 30.4, 480, 509, 22, 'ROUND 8    /    New president GPT-4 can eliminate one player', gold);
    line(36.5, 37.5, 480, 430, 34, 'GPT-4 eliminates GPT-2');
    line(37.5, 40, 480, 412, 32, 'GPT-2 was Hitler. The Liberals win!', gold);
    line(37.5, 40, 480, 459, 27, 'Claude-1 called it in round 4.');
    line(36.5, 40, 480, 513, 16, 'PUBLIC EXCERPTS    /    STAGED ACTION    /    SYNTHETIC VOICES');
    for (const cue of edit.timeline) {
        if (![367, 766].includes(cue.seq)) continue;
        const words = cue.words;
        const breaks =
            cue.seq === 766
                ? [0, 4, 10, words.length]
                : cue.start === 0
                  ? [0, words.length]
                  : [0, 3, words.length];
        for (let i = 1; i < breaks.length; i++) {
            const left = breaks[i - 1],
                right = breaks[i];
            const at = (index: number) =>
                index === 0
                    ? cue.start
                    : cue.start + (index === words.length ? cue.end : words[index].startMs / 1000) - cue.offset;
            line(
                at(left),
                Math.min(at(right), cue.seq === 367 ? 8 : 36.5),
                480,
                452,
                30,
                words
                    .slice(left, right)
                    .map((w: { text: string }) => w.text)
                    .join(' '),
            );
        }
    }
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const shot = 'fps=24,scale=696:348,pad=960:540:132:36:0x10182b,setsar=1';
    const filters = [
        '[1:v]' + shot + ',trim=end_frame=192[intro]',
        '[2:v]' + shot + ',trim=end_frame=303[outro]',
        '[intro][0:v][outro]concat=n=3:v=1:a=0,ass=' + output + '.ass[video]',
        ...takes.map(
            ([, id, start, end], i) =>
                '[' +
                (3 + i) +
                ':a]atrim=start=' +
                start +
                ':end=' +
                end +
                ',asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=mono,afade=t=in:d=0.008[a' +
                i +
                ']',
        ),
        '[a0][a1]concat=n=2:v=0:a=1,atrim=end=8[front]',
        '[0:a]aresample=48000,aformat=channel_layouts=mono,apad,atrim=end=19.375[center]',
        '[front][center][a2]concat=n=3:v=0:a=1,apad,atrim=end=40[sound]',
    ];
    ff(
        '-i',
        middle + '.mp4',
        ...[first, last].flatMap((dir) => ['-framerate', '6', '-i', dir + '/%04d.jpg']),
        ...takes.flatMap(([, id]) => ['-i', 'data/voice/' + id + '.mp3']),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

const verdict = root + 'archive/red-verdict';
export function callbackVerdictEdit() {
    const edit = verdictEdit();
    const report = read(root + 'cycles/red-verdict/report');
    assert.equal(
        createHash('sha256')
            .update(readFileSync(verdict + '.mp4'))
            .digest('hex'),
        report.sha256,
    );
    assert.deepEqual(read(verdict), edit);
    return {
        ...edit,
        baseline: report.sha256,
        replay: { seq: 367, start: 38.25, from: 3.64, duration: 1.46 },
        secondButton: 36.7,
    };
}

export function renderCallbackVerdict(output: string) {
    const edit = callbackVerdictEdit();
    const titles = readFileSync(verdict + '.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    titles.push(
        'Dialogue: 1,0:00:08.00,0:00:13.13,Ink,,0,0,0,,{\\pos(480,508)\\fs24\\c&H81DCFF&}ROUND 7    /    New president GPT-1 can eliminate one player',
        'Dialogue: 1,0:00:37.50,0:00:40.00,Ink,,0,0,0,,{\\pos(480,461)\\fs27}Claude-1 in round 4    /    “Nobody bins blue.”',
    );
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const filters = [
        "[0:v]drawbox=x=0:y=485:w=960:h=55:c=0x10182b:t=fill:enable='between(t,8,13.12)',drawbox=x=0:y=438:w=960:h=45:c=0x10182b:t=fill:enable='gte(t,37.5)',ass=" +
            output +
            '.ass[video]',
        '[0:a]asplit=3[main][old][press]',
        '[old]atrim=start=3.64:duration=1.46,asetpts=PTS-STARTPTS,adelay=38250[echo]',
        '[press]atrim=start=24.84:duration=0.27,asetpts=PTS-STARTPTS,adelay=36665[click]',
        '[main][echo][click]amix=inputs=3:duration=first:dropout_transition=0,volume=3[sound]',
    ];
    ff(
        '-i',
        verdict + '.mp4',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-t',
        '40',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
