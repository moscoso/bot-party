import { registerPreview } from './studio-previews.ts';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const continuous = process.argv.includes('--continuous');
const encore = continuous || process.argv.includes('--encore');
const observatory = encore || process.argv.includes('--observatory');
const folder = root + (encore ? 'encore' : observatory ? 'observatory' : 'theory');
mkdirSync(folder, { recursive: true });
const base = root + 'archive/homework-odds';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const film = read(base);
assert.equal(film.insert, 16.375);
assert.equal(film.lines[0].seq, 192);
interface Actor {
    voice: number;
    blink: number;
    turn: number;
    look: number;
    pride: number;
    shock: number;
    slump: number;
    lean: number;
    lift: number;
    emphasis: number;
}
interface Frame {
    time: number;
    red: Actor;
    blue: Actor;
    claude: Actor;
}
const original: Frame[] = read(root + 'homework/acting');
const frames = original.slice(0, encore ? 120 : 86).map((frame) => {
    const t = frame.time;
    if (encore && t >= 86 / 12) {
        return {
            ...frame,
            observatory: true,
            encore: true,
            theory: { eye: [-2.1, -3.72, 1.54], aim: [-2.28, 0, 1.29], lit: [true, true] },
        };
    }
    const ease = (start: number, length = 0.26) => {
        const x = Math.max(0, Math.min(1, (t - start) / length));
        return x * x * (3 - 2 * x);
    };
    const beat = (a: number, b: number, length = 0.26) => ease(a, length) - ease(b, length);
    const raise = beat(0.84, 3.97, 0.43) + beat(5.16, 6.39, 0.3);
    const accuse = ease(2.58, 0.41);
    const check = beat(0.75, 2.52, 0.36);
    const concern = ease(2.72, 0.42);
    const close = t >= 1.5 && t < 2.75;
    const reaction = t >= 4.83;
    const eye = close ? [-0.53, -4.86, 1.45] : reaction ? [-0.32, -5.07, 1.52] : [-0.94, -7.34, 1.97];
    const aim = close ? [-0.76, -1.14, 0.5] : reaction ? [-1.51, -0.37, 0.94] : [-0.76, -0.45, 0.93];
    return {
        ...frame,
        ...(encore ? { encore } : {}),
        ...(observatory ? { observatory } : {}),
        theory: { eye, aim, lit: [t >= 1.72, t >= 2.07] },
        red: {
            ...frame.red,
            emphasis: 0,
            lift: 0.32 * beat(0.3, 1.48),
            slump: 0.42 * check,
            pride: 0.53 * accuse,
            lean: 0.86 * raise,
            indicate: raise,
            ...(encore ? { extend: accuse * raise } : {}),
            destination: encore
                ? [-0.22 + 0.22 * accuse, -1.06, 0.91 - 0.08 * accuse]
                : [-0.22 + 0.38 * accuse, -1.06, 0.91 + 0.18 * accuse],
            angle: 0.64 * (1 - accuse) - (encore ? 0.035 * accuse : 0),
        },
        blue: {
            ...frame.blue,
            look: 0.65 - 1.63 * ease(0.8),
            turn: 0.76 - 1.14 * ease(1.06, 0.4),
            slump: 0.48 * check + 0.35 * concern,
            shock: 0.56 * beat(2.82, 3.43),
            lift: 0.24 * beat(2.89, 3.6),
        },
        claude: {
            ...frame.claude,
            pride: 0.84 * (1 - ease(2.64)),
            shock: beat(2.82, 3.5, 0.19) + 0.48 * beat(5.57, 6.09),
            slump: 0.84 * ease(3.44, 0.39),
            look: 1 - 0.89 * ease(2.94) + 0.81 * beat(5.15, 6.21),
            turn: 0.81 - 0.56 * ease(3.18) + 0.51 * beat(5.32, 6.18),
            lift: 0.46 * (1 - ease(3.03)),
            lean: 0.34 * (1 - concern),
            blink: Math.max(0, 1 - Math.abs(t - 3.47) * 9, 1 - Math.abs(t - 6.54) * 9),
        },
    };
});
assert.equal(frames.length, encore ? 120 : 86);
if (!process.argv.includes('--edit')) {
    const lock = root + 'worker.lock';
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    try {
        writeFileSync(folder + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            [
                '-b',
                '--factory-startup',
                '--python-exit-code',
                '1',
                '--python',
                'studio/echo-stage.py',
                '--',
                folder,
            ],
            { timeout: 480000, windowsHide: true, maxBuffer: 6000000 },
        );
    } finally {
        if (readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock);
    }
}

const output =
    root +
    (encore ? 'archive/homework-encore' : observatory ? 'archive/homework-observatory' : 'archive/homework-table');
const shot = 'fps=24,crop=600:242:0:30,scale=960:380,setsar=1';
const revised = encore || process.argv.includes('--faces');
const path = continuous ? root + 'archive/homework-continuous' : output + (revised ? '-faces' : '');
const filters = revised
    ? [
          '[1:v]split=2[reaction][copy]',
          '[copy]' + shot + ',setpts=PTS-STARTPTS+393/24/TB[wide]',
          '[reaction]fps=24,crop=448:184:0:36,scale=960:380,setsar=1,pad=960:416:0:0:color=0x080e20[combined]',
          "[combined]drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='Claude-1   /   OPUS 5.5     (OFF SCREEN)':fontsize=20:fontcolor=0xdfbaff:x=480-tw/2:y=385,setpts=PTS-STARTPTS+393/24/TB[scene]",
          '[0:v][scene]overlay=eof_action=pass:enable=between(n\\,509\\,564)[reactionOnly]',
          '[reactionOnly][wide]overlay=eof_action=pass:enable=between(n\\,393\\,508)[out]',
      ]
    : [
          '[1:v]' + shot + ',setpts=PTS-STARTPTS+393/24/TB[wide]',
          '[0:v][wide]overlay=eof_action=pass:enable=between(n\\,393\\,564)[out]',
      ];
if (encore) {
    // One time-ordered overlay avoids buffering three synchronized streams.
    const credit = filters[3].split(',setpts=')[0];
    filters.splice(
        0,
        filters.length,
        '[1:v]split=3[first][second][third]',
        '[first]trim=end_frame=58,crop=600:242:0:30,scale=960:380,setsar=1,format=yuva420p,pad=960:416:0:0:black@0[wide]',
        '[second]trim=start_frame=58:end_frame=86,setpts=PTS-STARTPTS,crop=448:184:0:36,scale=960:380,setsar=1,pad=960:416:0:0:color=0x080e20[combined]',
        credit + ',format=yuva420p[reaction]',
        '[third]trim=start_frame=86,setpts=PTS-STARTPTS,crop=600:280:0:10,scale=960:380,setsar=1,format=yuva420p,pad=960:416:0:0:black@0[reply]',
        '[wide][reaction][reply]concat=n=3:v=1:a=0,fps=24,setpts=PTS-STARTPTS+393/24/TB[scene]',
        continuous
            ? '[0:v][scene]overlay=eof_action=repeat:enable=between(n\\,393\\,632)[out]'
            : '[0:v][scene]overlay=eof_action=pass[out]',
    );
}
ff(
    '-i',
    base + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '/%04d.jpg',
    ...(encore ? ['-filter_complex_threads', '2'] : []),
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[out]',
    '-map',
    '0:a',
    '-c:a',
    'copy',
    '-c:v',
    'libx264',
    ...(encore ? ['-threads', '4', '-preset', 'veryfast'] : []),
    '-crf',
    '16',
    path + '.mp4',
);
ff('-i', path + '.mp4', '-f', 'null', '-');
writeFileSync(
    path + '.json',
    JSON.stringify(
        {
            ...film,
            base,
            acting: {
                revised,
                start: film.insert,
                fps: 12,
                count: frames.length,
                ...(continuous ? { holdThroughFrame: 632 } : {}),
                ...(encore ? { design: 'observatory continuous', pointer: 'telescoping' } : {}),
                mode: 'Staged theory tokens. The two wolves are a public hypothesis, not a reveal.',
            },
        },
        null,
        2,
    ),
);

if (revised) {
    ff(
        '-ss',
        String(film.insert),
        '-i',
        observatory ? root + 'archive/homework-table-faces.mp4' : base + '.mp4',
        '-ss',
        String(film.insert),
        '-i',
        path + '.mp4',
        '-filter_complex',
        '[0:v]crop=960:380:0:0[top];[1:v]crop=960:380:0:0[bottom];[top][bottom]vstack=shortest=1[out]',
        '-map',
        '[out]',
        '-an',
        '-t',
        encore ? '10' : '7.16',
        folder + (continuous ? '/continuous.mp4' : '/comparison.mp4'),
    );
    registerPreview(
        continuous
            ? 'homework-continuous'
            : encore
              ? 'homework-encore-faces'
              : observatory
                ? 'homework-observatory-faces'
                : 'homework-table-faces',
    );
}
