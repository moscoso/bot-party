import { registerPreview } from './studio-previews.ts';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const synced = process.argv.includes('--sync');
const delayed = synced || process.argv.includes('--delayed');
const folder = root + 'divide/booth' + (synced ? '-sync' : delayed ? '-delayed' : '');
mkdirSync(folder, { recursive: true });
const base = root + 'archive/divide-decision-close';
const film = JSON.parse(readFileSync(base + '.json', 'utf8'));
const cue = film.cues[2];
assert.equal(cue.seq, 533);
assert.equal(cue.role, 'Claude-3');
assert.equal(cue.start, 10.67);
const start = 128 / 12;
const raw = ff('-i', base + '.mp4', '-ar', '24000', '-ac', '1', '-f', 'f32le', '-');
const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
function pose(index: number) {
    const t = index / 12;
    const ease = (at: number, d = 0.3) => {
        const x = Math.max(0, Math.min(1, (t - at) / d));
        return x * x * (3 - 2 * x);
    };
    const beat = (a: number, b: number, d = 0.3) => ease(a, d) - ease(b, d);
    const blink = (...at: number[]) => Math.max(0, ...at.map((x) => 1 - Math.abs(t - x) * 8));
    const first = (128 + index) * 2000;
    const energy = samples.subarray(first, first + 2000).reduce((sum, x) => sum + x * x, 0);
    const voice = Math.min(1, Math.sqrt(energy / 2000) * 6);
    const check = beat(0.63, 2.92, 0.45);
    const flipDelay = synced ? 1.03 : delayed ? 0.69 : 0;
    const grip = beat(3.48, 5.93 + flipDelay, 0.53);
    const turn = ease(5.19 + flipDelay, 0.5);
    const snap = turn + 0.034 * beat(5.55 + flipDelay, 5.72 + flipDelay, 0.14);
    const neutral = {
        turn: 0,
        look: 0,
        lean: 0,
        voice: 0,
        lift: 0,
        slump: 0,
        shock: 0,
        pride: 0,
        blink: 0,
        emphasis: 0,
    };
    return {
        time: t,
        stage: 'debate',
        center: 0,
        track: 0.26 - 0.49 * ease(1, 4),
        push: -0.57 + 0.52 * ease(1.5, 4.8),
        headroom: -0.15,
        blue: neutral,
        red: {
            ...neutral,
            voice,
            look: -0.94 * beat(0.41, 2.73) - 0.8 * beat(4.54, 5.71),
            turn: -0.55 + 0.96 * check + 0.94 * beat(4.72, 5.63),
            lean: 0.68 * check + 0.87 * beat(5.63 + flipDelay, 6.75 + flipDelay),
            pride: 0.63 * beat(0, 0.7) + 0.85 * turn,
            slump: 0.77 * check + 0.48 * beat(3.45, 4.52),
            lift: 0.61 * beat(0.96, 2.52) + 0.43 * beat(3.73, 4.58),
            blink: blink(0.67, 2.82, 4.21, 5.63),
            grip_sign: grip,
            twist: 1.32 * beat(4.21, 5.15 + flipDelay, 0.38) - 1.36 * beat(5.19 + flipDelay, 5.97 + flipDelay, 0.49),
        },
        ballot: { angle: -Math.PI * snap },
    };
}
const frames = Array.from({ length: 89 }, (_, i) => pose(i));
if (!process.argv.includes('--edit')) {
    const lock = root + 'worker.lock';
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    try {
        writeFileSync(folder + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', folder],
            { timeout: 300000, windowsHide: true, maxBuffer: 6000000 },
        );
    } finally {
        if (readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock);
    }
}

const seatLabel = synced && process.argv.includes('--seat');
const output = root + 'archive/divide-booth' + (seatLabel ? '-seat' : synced ? '-sync' : delayed ? '-delayed' : '');
const filter = [
    'fps=24',
    'scale=728:364',
    'pad=960:366:116:0:color=0x080e20',
    "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='ROUND 6':fontsize=18:fontcolor=0xffbc68:x=58-tw/2:y=142",
    "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='OPUS 5.5':fontsize=18:fontcolor=0xffbc68:x=902-tw/2:y=142",
    ...(seatLabel
        ? [
              "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='Claude-3':fontsize=23:fontcolor=0xffbc68:x=902-tw/2:y=170",
          ]
        : []),
    'setpts=PTS-STARTPTS+256/24/TB',
];
ff(
    '-i',
    base + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '/%04d.jpg',
    '-filter_complex',
    '[1:v]' +
        filter.join(',') +
        '[booth];[0:v][booth]overlay=eof_action=pass:enable=between(n\\,256\\,433)' +
        (delayed
            ? ",drawbox=x=0:y=418:w=960:h=78:color=0x0b1021:t=fill:enable='between(n,388," + (synced ? 413 : 405) + ")'"
            : '') +
        '[out]',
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
    output + '.mp4',
);
ff('-i', output + '.mp4', '-f', 'null', '-');
const audio = (path: string) => ff('-i', path + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
assert(audio(output).equals(audio(base)));
writeFileSync(
    output + '.json',
    JSON.stringify(
        {
            ...film,
            base,
            booth: {
                synced,
                delayed,
                start,
                frames: frames.length,
                fps: 12,
                event: 533,
                endorsement: 386,
                mode: 'Staged solo ballot reason. No player hears another ballot.',
            },
        },
        null,
        2,
    ),
);

if (synced) registerPreview(seatLabel ? 'divide-booth-seat' : 'divide-booth-sync');
if (synced) {
    // Match the solo insert to the original board without captions or sound.
    ff(
        '-ss',
        String(start),
        '-i',
        base + '.mp4',
        '-ss',
        String(start),
        '-i',
        output + '.mp4',
        '-filter_complex',
        '[0:v]crop=960:364:0:0[top];[1:v]crop=960:364:0:0[below];[top][below]vstack[comparison]',
        '-map',
        '[comparison]',
        '-an',
        '-t',
        '7.4',
        folder + (seatLabel ? '/seat.mp4' : '/comparison.mp4'),
    );
}
