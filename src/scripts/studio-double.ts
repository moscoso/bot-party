import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { retortEdit } from './studio-retort.ts';

const root = 'exports/studio';
const source = root + '/archive/seer-count';
const cold = root + '/archive/seer-cold';

const blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
type Voice = Parameters<typeof retortEdit>[0];

export function doubleTrials(dir: string) {
    const parent = join(dir, 'cycles', 'seer-count');
    const review = join(parent, 'producer.json');
    const report = join(parent, 'report.json');
    if (!existsSync(review) || !existsSync(report)) return [];
    const prior = read(report);
    const notes = read(review);
    if (notes.hash !== prior.sha256 || !notes.recommendations.some((s: string) => s.includes('as an opening')))
        return [];
    const trial = {
        id: 'seer-cold',
        after: 'seer-count',
        asset: 'archive/seer-cold',
        impact: 75,
        baseline: prior.sha256,
        story: prior.story,
        hypothesis: 'Does the public argument hook viewers before the vote dilemma?',
    };
    const first = join(dir, 'cycles', 'seer-cold', 'report.json');
    if (!existsSync(first) || !existsSync(blender)) return [trial];
    const reviewPath = join(dir, 'cycles', 'seer-paddles', 'producer.json');
    const reportPath = join(dir, 'cycles', 'seer-paddles', 'report.json');
    const revision =
        existsSync(reviewPath) &&
        existsSync(reportPath) &&
        read(reviewPath).hash === read(reportPath).sha256 &&
        read(reviewPath).recommendations.some((s: string) => s.includes('Lower the signs'));
    const revisions = revision
        ? [
              {
                  ...trial,
                  id: 'seer-grip',
                  asset: 'archive/seer-grip',
                  after: 'seer-paddles',
                  impact: 77,
                  baseline: read(first).sha256,
                  hypothesis: 'Can the claim stay readable without occluding speech or touching a face?',
              },
          ]
        : [];
    return [
        ...revisions,
        trial,
        {
            ...trial,
            id: 'seer-paddles',
            after: trial.id,
            asset: 'archive/seer-paddles',
            impact: 76,
            baseline: read(first).sha256,
            hypothesis:
                'Can a silent rival raising a matching Seer sign explain the conflict during the repeated claim?',
        },
    ];
}

export function doubleEdit(voice: Voice, expected: string, acted: boolean, lowGrip = false) {
    const original = retortEdit(voice, read(root + '/cycles/seer-count/report.json').baseline, true);
    assert.equal(hash((acted ? cold : source) + '.mp4'), expected);
    assert.deepEqual(read(source + '.json'), original);
    const excerpts = original.excerpts.map((cue: { at: number; t: number }) => ({ ...cue, t: cue.at }));
    // Replace the early preview of the pact. Its full public statement remains in the debate.
    const skip = 42 / 18;
    const remaining = original.timeline
        .filter((cue: { shot: string }) => cue.shot !== 'replay' && cue.shot !== 'cold')
        .map((cue: { t: number }) => ({ ...cue, t: cue.t - skip + (cue.t < original.cut ? original.span : 0) }));
    assert.equal(remaining[0].shot, 'title');
    return {
        ...original,
        baseline: expected,
        clock: original.clock - skip,
        excerpts,
        timeline: [...excerpts, ...remaining],
        cut: 0,
        acted,
        ...(lowGrip ? { lowGrip } : {}),
        segments: [
            [419, 643],
            [42, 419],
            [643, null],
        ],
        mode:
            'Public excerpts reordered as a preview. Synthetic voices. ' +
            (acted ? 'Staged 3D claims followed by illustrated reconstruction.' : 'Illustrated reconstruction.'),
    };
}

function stage(frame: number, pcm: Float32Array) {
    const t = frame / 12;
    const ease = (start: number, length = 0.28) => {
        const u = Math.max(0, Math.min(1, (t - start) / length));
        return u * u * (3 - 2 * u);
    };
    const beat = (start: number, end: number, length = 0.28) => ease(start, length) - ease(end, length);
    const blink = (...times: number[]) => Math.max(0, ...times.map((at) => 1 - Math.abs(t - at) * 9));
    const energy = pcm.subarray(frame * 2000, (frame + 1) * 2000).reduce((sum, value) => sum + value * value, 0);
    const voice = Math.min(1, Math.sqrt(energy / 2000) * 7);
    const show = beat(0.06, 6.79, 0.39);
    const match = beat(2.43, 11.66, 0.45);
    const notice = beat(2.93, 3.65, 0.22);
    const mock = beat(9.26, 10.81);
    const protest = beat(10.73, 11.53);
    return {
        time: t,
        stage: 'debate',
        center: 0,
        track: -0.45 + 0.82 * ease(5.98, 2.4),
        push: -0.96 + 0.44 * ease(6.25, 4),
        headroom: -0.07,
        blue: {
            voice: t < 6.8 ? voice : 0,
            turn: 0.37 + 0.58 * ease(3.12) - 0.44 * ease(11.32),
            look: 0.1 + 0.9 * ease(2.83) - 1.4 * ease(11.16),
            shock: notice + 0.58 * protest,
            pride: 0.85 * (1 - ease(2.93)),
            slump: 0.37 * ease(3.45) + 0.61 * ease(11.18),
            lean: 0.55 * beat(1.08, 2.83) + 0.55 * beat(4, 6.45),
            lift: 0.69 * beat(4, 6.28) + 0.8 * protest,
            emphasis: 0,
            blink: blink(1.04, 3.65, 6.92, 11.38),
            paddle: show + 0.37 * beat(1.07, 1.55, 0.18) + 0.55 * beat(2.19, 2.7, 0.2),
            tilt: -0.09 + 0.16 * notice,
        },
        red: {
            voice: t >= 6.8 ? voice : 0,
            turn: 0.99 - 0.65 * mock,
            look: -1 + 0.92 * mock,
            shock: 0.45 * beat(0.37, 1.03),
            pride: 0.68 * ease(2.13) + 0.27 * mock,
            slump: 0.54 * beat(1.14, 2.02),
            lean: 0.8 * beat(6.51, 8.92) + 0.57 * beat(10.72, 11.69),
            lift: 0.76 * beat(7.3, 8.88) + 0.94 * mock,
            emphasis: 0,
            blink: blink(1.57, 4.39, 6.62, 10.75),
            paddle: match + 0.38 * mock,
            tilt: 0.11 - 0.3 * mock,
        },
    };
}

export function renderDouble(path: string, voice: Voice, expected: string) {
    const lowGrip = path.endsWith('seer-grip');
    const acted = lowGrip || path.endsWith('seer-paddles');
    const folder = root + (lowGrip ? '/double-low' : '/double-claim');
    const edit = doubleEdit(voice, expected, acted, lowGrip);
    if (!acted) {
        const graph = ['[0:v]fps=18,split=3[a][b][c]', '[0:a]asplit=3[d][e][f]'];
        edit.segments.forEach(([first, last]: [number, number | null], index: number) => {
            graph.push(
                '[' +
                    'abc'[index] +
                    ']trim=start_frame=' +
                    first +
                    (last ? ':end_frame=' + last : '') +
                    ',setpts=PTS-STARTPTS[v' +
                    index +
                    ']',
            );
            graph.push(
                '[' +
                    'def'[index] +
                    ']atrim=start=' +
                    first / 18 +
                    (last ? ':end=' + last / 18 : '') +
                    ',asetpts=PTS-STARTPTS[s' +
                    index +
                    ']',
            );
        });
        graph.push(
            '[v0][v1][v2]concat=n=3:v=1:a=0,settb=1/18,setpts=N[out]',
            '[s0][s1][s2]concat=n=3:v=0:a=1[sound]',
        );
        ff(
            '-i',
            source + '.mp4',
            '-filter_complex',
            graph.join(';'),
            '-map',
            '[out]',
            '-map',
            '[sound]',
            '-r',
            '18',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '16',
            '-c:a',
            'aac',
            '-b:a',
            '160k',
            path + '.mp4',
        );
    } else {
        mkdirSync(folder, { recursive: true });
        const audio = ff('-i', cold + '.mp4', '-t', '12.5', '-ac', '1', '-ar', '24000', '-f', 'f32le', '-');
        const pcm = new Float32Array(audio.buffer, audio.byteOffset, audio.length / 4);
        const poses = Array.from({ length: 150 }, (_, i) => {
            const frame = stage(i, pcm);
            return lowGrip
                ? { ...frame, blue: { ...frame.blue, low_grip: true }, red: { ...frame.red, low_grip: true } }
                : frame;
        });
        writeFileSync(folder + '/acting.json', JSON.stringify(poses));
        execFileSync(
            blender,
            [
                '-b',
                '--factory-startup',
                '-t',
                '4',
                '--python-exit-code',
                '1',
                '-P',
                'studio/echo-stage.py',
                '--',
                folder,
            ],
            { timeout: 300000, windowsHide: true, maxBuffer: 12000000 },
        );
        const { events, line } = orbitSubtitles();
        line(0, edit.span, 'Title', '{\\an5\\pos(480,24)\\fs26}ONE SEER    /    FIND THE WOLF');
        line(0, edit.span, 'Line', '{\\an5\\pos(106,165)\\fs31}GPT-1');
        line(0, edit.span, 'Line', '{\\an5\\pos(855,165)\\fs31}CLAUDE-1');
        line(0, edit.span, 'Title', '{\\an5\\pos(106,205)\\fs19}GPT-6 LUNA');
        line(0, edit.span, 'Title', '{\\an5\\pos(855,205)\\fs19}OPUS 5.5');
        writeFileSync(folder + '/label.ass', events.join('\n'));
        const graph =
            '[1:v]fps=18,scale=600:300,setsar=1,pad=960:540:180:58:0x0b1119,ass=' +
            folder +
            '/label.ass,crop=960:390:0:0[scene];[0:v][scene]overlay=eof_action=pass:enable=lt(n\\,224)[out]';
        ff(
            '-i',
            cold + '.mp4',
            '-framerate',
            '12',
            '-i',
            folder + '/%04d.jpg',
            '-filter_complex',
            graph,
            '-map',
            '[out]',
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
            path + '.mp4',
        );
        const packets = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
        assert(packets(cold).equals(packets(path)));
    }
    const count = (stem: string) =>
        ff('-i', stem + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length;
    assert.equal(count(path), count(source) - 42);
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}
