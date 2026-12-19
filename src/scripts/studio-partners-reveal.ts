import { callbackVerdictEdit } from './studio-verdict.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { screeningEvidence } from './studio-reviews.ts';
import { renderBenchPoses } from './studio-bench.ts';
import { ff } from './studio-claims.ts';

const root = 'exports/studio';
const baseline = root + '/archive/red-reprise';
const take = '7a90166bb16433dc01f6b622';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));

export function partnersFrames() {
    const pcm = ff('-i', 'data/voice/' + take + '.mp3', '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    return renderBenchPoses(
        Array.from({ length: 36 }, (_, i) => {
            const t = i / 6;
            function ease(start: number, length = 0.33) {
                const p = Math.min(1, Math.max(0, (t - start) / length));
                return p * p * (3 - 2 * p);
            }
            const beat = (a: number, b: number) => ease(a) - ease(b);
            const samples = pcm.subarray(i * 4000, (i + 1) * 4000);
            let energy = 0;
            for (let n = 0; n < samples.length; n += 2) energy += samples.readInt16LE(n) ** 2;
            const level = t < 2.6 ? Math.min(1, Math.sqrt(energy / 2000) / 3500) : 0;
            const aside = ease(2.54) - ease(4.17);
            const blue = {
                voice: 0,
                look: 0.35 + 0.65 * beat(1.42, 4.35),
                turn: 0.45 + 0.57 * aside,
                shock: 0.37 * beat(1.7, 2.16),
                lean: 0.57 * aside,
                pride: 0.93 * ease(3.24),
                slump: 0.36 * beat(0.1, 1.48),
                lift: 0.43 * beat(3.27, 4.3),
                emphasis: 0,
                blink: beat(2.26, 2.43),
            };
            const red = {
                voice: level,
                look: -0.32 - 0.68 * beat(1.13, 4.21),
                turn: 0.14 + 0.86 * beat(1.58, 4.28),
                shock: 0,
                lean: beat(0.22, 1.1),
                pride: 0.32 + 0.59 * ease(3.76),
                slump: 0.23 * beat(2.05, 2.78),
                lift: 0.48 * beat(0.68, 1.66),
                emphasis: beat(1.4, 2.28),
                blink: beat(2.91, 3.07),
            };
            return {
                stage: 'debate',
                discard_round: 'partners',
                blue,
                red,
                time: t,
                push: 0,
                track: 0,
                bench: {
                    eye: [0.38 - 0.38 * ease(1.1, 1.58), -4.77 + 0.61 * ease(2.74, 2), 1.43],
                    aim: [0.18 - 0.18 * ease(1.22, 1.51), 0, 1.13],
                },
            };
        }),
    );
}

// Only a verified listening review on this same game can propose this edit.
// Review text selects a bounded trial. It never supplies dialogue or commands.
export function partnersTrials(directory: string) {
    const base = directory + '/cycles/red-reprise/report';
    const folder = directory + '/cycles/discard-gentle';
    if (!existsSync(base + '.json') || !existsSync(folder + '/report.json')) return [];
    const production = read(folder + '/report');
    if (production.source !== read(base).source) return [];
    const review = screeningEvidence(folder, production, directory).review;
    if (!review?.recommendations.some((note) => /GPT-1 endorsement/i.test(note))) return [];
    return [
        {
            id: 'red-partners',
            asset: 'archive/red-partners',
            after: 'red-reprise',
            impact: 97,
            hypothesis:
                'Does replaying the endorsement beside the final roles make the investigation clear, or dilute the blue callback?',
        },
    ];
}

export function partnersEdit() {
    const previous = read(baseline);
    const report = read(root + '/cycles/red-reprise/report');
    const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
    assert.equal(hash(baseline + '.mp4'), report.sha256);
    assert.deepEqual(previous, callbackVerdictEdit());
    const game = read('data/games/' + previous.source);
    function publicData(seq: number, type: string) {
        const event = game.events.find((e: { seq: number }) => e.seq === seq);
        assert.equal(event.visibility.scope, 'public');
        assert.equal(event.type, type);
        return event.data;
    }
    const speech = publicData(386, 'player.spoke');
    const voice = read('data/voice/' + take);
    assert.equal(speech.text, voice.text);
    assert.equal(speech.playerId, 'GPT-2');
    const words = voice.words.filter((w: { startMs: number }) => w.startMs < 2700);
    assert.equal(words.map((w: { text: string }) => w.text).join(' '), 'I saw Liberal on GPT-1.');
    const reveals = [777, 780].map((seq) => publicData(seq, 'player.revealed'));
    assert.deepEqual(
        reveals.map((r) => [r.playerId, r.role, r.team]),
        [
            ['GPT-1', 'Fascist', 'fascist'],
            ['GPT-2', 'Hitler', 'fascist'],
        ],
    );
    return {
        ...previous,
        baseline: report.sha256,
        clock: 46,
        timeline: [
            ...previous.timeline,
            { seq: 386, start: 40, id: take, offset: 0, end: 2.7, words, playerId: speech.playerId },
        ],
        evidence: [...previous.evidence, 777, 780],
        feedbackSource: 'discard-gentle',
        mode: previous.mode + ' Postgame replay of round four with staged glances and public role reveal.',
    };
}

export function renderPartners(output: string) {
    const edit = partnersEdit();
    const folder = partnersFrames();

    const titles = readFileSync(baseline + '.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    function label(
        start: string,
        end: string,
        x: number,
        y: number,
        size: number,
        text: string,
        color = 'E7F3FF',
    ) {
        titles.push(
            'Dialogue: 1,0:00:' +
                start +
                ',0:00:' +
                end +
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
    label('00.00', '06.00', 286, 19, 22, 'GPT-1  /  GPT-6 Luna');
    label('00.00', '06.00', 674, 19, 22, 'GPT-2  /  GPT-6 Luna');
    label('00.00', '03.00', 480, 418, 24, 'ROUND 4    /    GPT-2’s investigation', '81DCFF');
    label('00.00', '03.00', 480, 466, 34, '“I saw Liberal on GPT-1.”');
    label('03.00', '06.00', 283, 426, 34, 'FASCIST', '7676FF');
    label('03.00', '06.00', 674, 426, 34, 'HITLER', '7676FF');
    label('03.00', '06.00', 480, 478, 29, 'GPT-2 cleared a teammate.');
    label('00.00', '06.00', 480, 520, 16, 'PUBLIC REPLAY    /    STAGED ACTION    /    SYNTHETIC VOICES');
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const filters = [
        '[1:v]fps=24,scale=696:348,pad=960:540:132:36:0x10182b,setsar=1,ass=' + output + '.ass[sting]',
        '[0:v][sting]concat=n=2:v=1:a=0[video]',
        '[0:a]atrim=end=40[main]',
        '[2:a]atrim=end=2.7,apad,atrim=end=6[replay]',
        '[main][replay]concat=n=2:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        baseline + '.mp4',
        '-framerate',
        '6',
        '-i',
        folder + '/%04d.jpg',
        '-i',
        'data/voice/' + take + '.mp3',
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

export function returnEdit(clean = false) {
    const edit = partnersEdit();
    const timeline = edit.timeline.map((cue: { seq: number; start: number }) =>
        cue.seq === 386 ? { ...cue, start: clean ? 37.5 : 38.25, end: 3.36 } : cue,
    );
    return {
        ...edit,
        timeline,
        replay: { ...edit.replay, start: 44.25 },
        mode: edit.mode + ' Return to Claude after the role reveal.',
    };
}

export function renderReturn(output: string, clean = false) {
    const edit = returnEdit(clean);
    const first = root + '/archive/red-partners';
    assert.deepEqual(read(first), partnersEdit());
    const splice = clean ? 37.5 : 38.25;
    const spliceFrame = splice * 24;
    const filters = [
        '[0:v]split=3[a][b][c]',
        '[a]trim=end_frame=' + spliceFrame + ',setpts=PTS-STARTPTS[head]',
        '[b]trim=start_frame=960,setpts=PTS-STARTPTS[roles]',
        '[c]trim=start_frame=' + spliceFrame + ':end_frame=960,setpts=PTS-STARTPTS[tail]',
        '[head][roles][tail]concat=n=3:v=1:a=0[video]',
        '[0:a]asplit[l][r]',
        '[l]atrim=end=' + splice + ',asetpts=PTS-STARTPTS[left]',
        '[r]atrim=start=' + splice + ':end=40,asetpts=PTS-STARTPTS[right]',
        '[1:a]atrim=end=3.36,afade=t=out:st=3.21:d=0.15,apad,atrim=end=6[claim]',
        '[left][claim][right]concat=n=3:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        first + '.mp4',
        '-i',
        'data/voice/' + take + '.mp3',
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
