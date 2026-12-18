import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const base = 'exports/studio/archive/divide-booth-sync';
const folder = 'exports/studio/divide/relief/';
const blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';

export function reliefTrials(root: string) {
    const prior = join(root, 'cycles', 'divide-alibi', 'report.json');
    const notes = join(root, 'cycles', 'swap-grin', 'producer.json');
    const report = join(root, 'cycles', 'swap-grin', 'report.json');
    if (![prior, notes, report, blender].every((file) => existsSync(file))) return [];
    const hold = join(root, 'cycles', 'divide-relief-hold');
    const critique = join(hold, 'producer.json');
    if (existsSync(critique) && read(critique).hash !== read(join(hold, 'report.json')).sha256) return [];
    const review = read(notes);
    if (
        review.hash !== read(report).sha256 ||
        !review.recommendations.some((s: string) => s.includes('delayed reaction'))
    )
        return [];
    return [
        {
            id: 'divide-relief-room',
            after: 'divide-alibi',
            asset: 'archive/divide-relief-room',
            impact: 72,
            story: { source: read(prior).source },
            baseline: read(prior).sha256,
            hypothesis:
                'Can delayed relief after an apology make a correct elimination feel more personal while preserving the winner board?',
        },
    ];
}

function edition(expected: string) {
    const report = read('exports/studio/cycles/divide-alibi/report.json');
    assert.equal(digest(base + '.mp4'), expected);
    assert.equal(digest(base + '.json'), report.editHash);
    const edit = read(base + '.json');
    assert.equal(edit.lead.president, 'GPT-4');
    assert.equal(edit.lead.target, 'GPT-2');
    assert.equal(edit.lead.wasHitler, true);
    assert.deepEqual(edit.lead.winners, ['Claude-1', 'Claude-2', 'Claude-3', 'GPT-4']);
    return {
        ...edit,
        timeline: edit.cues,
        baseline: expected,
        reaction: { from: 34.5, to: 36.5, fps: 12, staged: true },
    };
}

function reaction(index: number) {
    const time = 34.5 + index / 12;
    const t = index / 12;
    const ease = (at: number, d = 0.3) => {
        const u = Math.max(0, Math.min(1, (t - at) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.3) => ease(a, d) - ease(b, d);
    const blink = (...at: number[]) => Math.max(0, ...at.map((x) => 1 - Math.abs(t - x) * 8));

    const defeat = ease(0.21, 0.63);
    const relief = ease(0.77, 0.5);
    const release = ease(1.06, 0.39);
    return {
        time,
        stage: 'debate',
        single_button: true,
        press: 1 - release,
        center: 0,
        track: 0.32 - 0.5 * ease(0.2, 1.7),
        push: -0.75 + 0.32 * relief,
        headroom: -0.14,
        blue: {
            voice: 0,
            turn: 0.36 + 0.51 * beat(0.04, 0.55) - 0.29 * defeat,
            look: 0.88 - 1.7 * ease(0.39, 0.17),
            shock: 0.6 * beat(0.03, 0.32, 0.19),
            slump: 1.01 + 0.44 * defeat,
            pride: 0,
            lean: -0.35 * defeat,
            lift: 0,
            emphasis: 0,
            blink: blink(0.59, 1.56),
        },
        red: {
            voice: 0,
            turn: 0.48 + 0.56 * beat(0.2, 1.38),
            look: -0.4 - 0.6 * beat(0.06, 1.29),
            shock: 0.68 * beat(0.41, 0.81, 0.22),
            slump: 0.49 * (1 - relief),
            pride: 0.94 * relief,
            lean: 0.81 - 0.96 * relief,
            lift: 0.84 * beat(1.09, 1.61, 0.32),
            emphasis: 0,
            blink: blink(0.81, 1.78),
            contact: 1 - release,
            hover: 0.44 * release,
        },
    };
}

export function renderRelief(path: string, expected: string) {
    const edit = edition(expected);
    mkdirSync(folder, { recursive: true });
    const poses = JSON.stringify(Array.from({ length: 24 }, (_, i) => reaction(i)));
    const cached =
        existsSync(folder + 'acting.json') &&
        readFileSync(folder + 'acting.json', 'utf8') === poses &&
        Array.from({ length: 24 }, (_, i) => folder + String(i).padStart(4, '0') + '.jpg').every((file) =>
            existsSync(file),
        );
    if (!cached) {
        writeFileSync(folder + 'acting.json', poses);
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
            { timeout: 150000, windowsHide: true, maxBuffer: 6000000 },
        );
    }
    const { events, line } = orbitSubtitles();
    for (const [x, name] of [
        [90, 'GPT-2'],
        [870, 'GPT-4'],
    ] as const) {
        line(0, 2, 'Title', '{\\an5\\pos(' + x + ',210)\\fs32}' + name);
    }
    writeFileSync(folder + 'label.ass', events.join('\n'));
    const graph = [
        '[1:v]fps=24,scale=600:300,setsar=1,pad=960:540:180:90:0x080e20,ass=' +
            folder +
            'label.ass,crop=960:284:0:90,setpts=PTS-STARTPTS+828/24/TB[reaction]',
        '[0:v][reaction]overlay=0:90:eof_action=pass:enable=between(n\\,828\\,875)[video]',
    ];
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[video]',
        '-map',
        '0:a',
        '-r',
        '24',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        path + '.mp4',
    );
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}

export function verifyRelief(path: string, expected: string) {
    const edit = edition(expected);
    assert.deepEqual(read(path + '.json'), edit);
    const audio = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(path).equals(audio(base)));
    const frameCount = (stem: string) =>
        ff('-i', stem + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length;
    assert.equal(frameCount(path), frameCount(base), 'The relief cut shifted the ending');
    // Compare the two label bands that earlier experiments clipped.
    for (const region of ['430:22:264:62', '68:20:446:382']) {
        const label = (stem: string) =>
            ff(
                '-ss',
                '35',
                '-i',
                stem + '.mp4',
                '-frames:v',
                '1',
                '-vf',
                'crop=' + region,
                '-pix_fmt',
                'gray',
                '-f',
                'rawvideo',
                '-',
            );
        const original = label(base);
        const current = label(path);
        assert.equal(current.length, original.length);
        const difference = current.reduce((total, v, i) => total + Math.abs(v - original[i]), 0);
        assert(difference < original.length * 5, 'Label changed in ' + region);
    }
    const panel = (stem: string) =>
        ff(
            '-ss',
            '35',
            '-i',
            stem + '.mp4',
            '-frames:v',
            '1',
            '-vf',
            'crop=500:280:230:90,scale=32:32',
            '-pix_fmt',
            'gray',
            '-f',
            'rawvideo',
            '-',
        );
    const before = panel(base),
        after = panel(path);
    assert.equal(after.length, 1024);
    assert(after.reduce((sum, v, i) => sum + Math.abs(v - before[i]), 0) > 1024 * 10);
}
