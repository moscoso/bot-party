import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { verifyPond } from './studio-pond.ts';
import { renderSharedRoom } from './studio-pact-room.ts';

const base = 'exports/studio/archive/word-pond-call';
const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const root = 'exports/studio/cycles';
const first = 853;
const end = 921;
const fps = 20;

export function spectrumTrials(dir: string) {
    const parent = join(dir, 'cycles', 'word-pond-call', 'report.json');
    const notes = join(dir, 'cycles', 'seer-together', 'producer.json');
    const report = join(dir, 'cycles', 'seer-together', 'report.json');
    if (
        ![parent, notes, report, 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'].every((f) =>
            existsSync(f),
        )
    )
        return [];
    const review = read(notes);
    if (
        review.hash !== read(report).sha256 ||
        !review.recommendations.some((s: string) => s.includes('four-seat angle in another game'))
    )
        return [];
    const prior = read(parent);
    const cycle = join(dir, 'cycles', 'word-spectrum');
    const critique = join(cycle, 'producer.json');
    const result = join(cycle, 'report.json');
    const ready =
        existsSync(critique) &&
        existsSync(result) &&
        read(critique).hash === read(result).sha256 &&
        read(critique).recommendations.some((s: string) => s.includes('delayed low five'));
    const next = ready
        ? [
              {
                  id: 'word-low-five',
                  asset: 'archive/word-low-five',
                  after: 'word-spectrum',
                  baseline: prior.sha256,
                  story: { source: prior.source },
                  impact: 85,
                  hypothesis: 'Does a reluctant low five make the losing side as memorable as the winners?',
              },
          ]
        : [];
    return [
        ...next,
        {
            id: 'word-spectrum',
            asset: 'archive/word-spectrum',
            after: 'word-pond-call',
            baseline: prior.sha256,
            story: { source: prior.source },
            impact: 84,
            hypothesis: 'Can the same table stage a victory and a defeat together without losing the final word?',
        },
    ];
}

export function spectrumEdit(expected: string, lowFive = false) {
    assert.equal(
        createHash('sha256')
            .update(readFileSync(base + '.mp4'))
            .digest('hex'),
        expected,
    );
    const original = read(base + '.json');
    const result = original.timeline.find((cue: { result?: number }) => cue.result === 345);
    assert(result.word === 'PRISM' && result.color === 'red' && result.score.red === 0 && result.t < first / fps);
    assert.equal(original.timeline.find((cue: { seq?: number }) => cue.seq === 344).speaker, 'Gemini');
    assert.equal(original.timeline.find((cue: { seq?: number }) => cue.seq === 332).speaker, 'GPT-1');
    return {
        ...original,
        baseline: expected,
        ...(lowFive ? { lowFive } : {}),
        celebration: {
            first,
            end,
            fps,
            seats: ['Claude', 'GPT-2', 'GPT-1', 'Gemini'],
            staged: true,
            publicResult: 345,
        },
    };
}

export function victoryPose(frame: number, lowFive = false) {
    const t = frame / fps;
    const rise = (start: number, d = 0.27) => {
        const u = Math.max(0, Math.min(1, (t - start) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.27) => rise(a, d) - rise(b, d);
    const blink = (...times: number[]) => Math.max(0, ...times.map((time) => 1 - Math.abs(t - time) * 11));
    const still = { voice: 0, emphasis: 0 };
    const opponent = { ...still, paddle: 0, tilt: 0, low_grip: true };
    const flinch = beat(0.9, 1.36, 0.17);
    return {
        camera: [0.38 - 0.84 * rise(0.88, 2.24), -8.68 + 0.39 * rise(0.18, 2.85), 1.97],
        target: [0, 0, 0.95],
        spectrum: {
            ...(lowFive ? { offer: beat(1.46, 2.88, 0.44), accept: beat(2.03, 2.77, 0.39) } : {}),
            clue: beat(0.36, 1.04, 0.46),
            gemini: beat(0.12, 1.03, 0.7),
            lift: beat(0.74, 0.96, 0.16),
            bands: Array.from({ length: 6 }, (_, i) => rise(0.83 + 0.046 * i, 0.7)),
        },
        rivals: {
            stage: 'debate',
            time: t,
            red: {
                ...opponent,
                turn: 0.59 + 0.51 * rise(1.16),
                look: 0.1 + 0.88 * rise(0.87),
                slump: 0.68 + 0.22 * rise(0.51),
                shock: 0.45 * flinch,
                pride: 0,
                lean: 0.43 * rise(1.21),
                lift: 0.28 * beat(1.58, 2.29),
                blink: blink(0.6, 2.04),
            },
            blue: {
                ...opponent,
                turn: 0.99 - 1.43 * beat(1.51, 2.16) - 0.72 * rise(2.2),
                look: 0.91 - 1.81 * rise(1.32) + 0.93 * rise(2.1),
                slump: 0.23 + 0.79 * rise(0.93, 0.46),
                pride: 0,
                shock: 0.52 * flinch,
                lean: 0.68 * rise(2.15),
                lift: 0.49 * beat(0.14, 0.83),
                blink: blink(1.22, 2.19),
            },
        },
        voters: {
            stage: 'debate',
            voters: true,
            time: t,
            blue: {
                ...still,
                turn: 0.32 + 0.72 * beat(0.13, 1.56),
                look: 0.1 + 0.89 * beat(0.04, 1.44),
                slump: 0,
                pride: 0.22 + 0.7 * rise(0.35),
                shock: 0.66 * beat(0.03, 0.27),
                lean: 0.67 * beat(0.4, 1.03),
                lift: 0.48 * beat(0.72, 1.41),
                blink: blink(0.96, 2.55),
            },
            red: {
                ...still,
                turn: 0.42 + 0.68 * beat(0.06, 1.34),
                look: -0.99 + 0.93 * rise(1.23),
                slump: 0,
                pride: 0.84,
                shock: 0.21 * flinch,
                lean: 0.56 * beat(0.28, 0.97),
                lift: 0.88 * beat(1.28, 2.58),
                blink: blink(0.31, 1.57, 2.97),
            },
        },
    };
}

export function renderSpectrum(path: string, expected: string) {
    verifyPond(base, read(root + '/word-pond-call/report.json').baseline);
    const lowFive = path.endsWith('word-low-five');
    const edit = spectrumEdit(expected, lowFive);
    const folder = renderSharedRoom(Array.from({ length: end - first }, (_, i) => victoryPose(i, lowFive)));
    const { events, line } = orbitSubtitles();
    edit.celebration.seats.forEach((name: string, i: number) => {
        const x = [150, 370, 590, 810][i];
        line(0, 3.4, 'Line', '{\\an5\\pos(' + x + ',380)\\fs24}' + name);
    });
    line(0, 3.4, 'Title', '{\\an5\\pos(480,427)\\fs28}PRISM    /    GEMINI   8 FOR 8');
    writeFileSync(path + '.ass', events.join('\n'));
    const graph =
        '[1:v]setsar=1,pad=960:540:0:84:0x0b1119,ass=' +
        path +
        '.ass,crop=960:366:0:84,setpts=PTS-STARTPTS+853/20/TB[teams];[0:v][teams]overlay=0:84:eof_action=pass:enable=between(n\\,853\\,920)[out]';
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '20',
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
        '-crf',
        '16',
        '-preset',
        'veryfast',
        path + '.mp4',
    );
    const packets = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(packets(path).equals(packets(base)));
    const count = (stem: string) =>
        ff('-i', stem + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length;
    assert.equal(count(path), count(base));
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}
