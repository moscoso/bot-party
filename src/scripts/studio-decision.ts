import { registerPreview } from './studio-previews.ts';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const base = root + 'archive/divide-evidence';
const film = JSON.parse(readFileSync(base + '.json', 'utf8'));
const cue = film.cues[4];
assert.equal(cue.seq, 766);
assert.equal(cue.role, film.lead.president);
const folder = root + 'divide/decision';
mkdirSync(folder, { recursive: true });
const fps = 12;
const start = 314 / fps;
const count = 100;
const pcm = ff('-i', base + '.mp4', '-ar', '24000', '-ac', '1', '-f', 'f32le', '-');
const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
function pose(index: number) {
    const time = start + index / fps;
    const t = time - cue.start;
    const ease = (at: number, d = 0.3) => {
        const u = Math.max(0, Math.min(1, (t - at) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.3) => ease(a, d) - ease(b, d);
    const blink = (...at: number[]) => Math.max(0, ...at.map((x) => 1 - Math.abs(t - x) * 8));
    const first = (index + 314) * 2000;
    const energy = samples.subarray(first, first + 2000).reduce((sum, x) => sum + x * x, 0);
    const voice = Math.min(1, Math.sqrt(energy / 2000) * 6);
    const name = beat(0.32, 0.96, 0.17);
    const objection = beat(1.32, 3.04, 0.48);
    const doubt = beat(4.58, 6.3, 0.42);
    const flinch = beat(6.65, 7.32, 0.18);
    const contact = ease(7.24, 0.36);
    const press = ease(7.61, 0.16);
    const hesitate = 0.19 + 0.34 * beat(0.68, 3.94, 0.6) - 0.14 * ease(4.06, 0.7) + 0.18 * ease(5.89, 0.4);
    return {
        time,
        stage: 'debate',
        single_button: true,
        press,
        center: 0,
        track: 0.26 - 0.53 * ease(0.7, 3) + 0.59 * ease(5.1, 2),
        push: -0.82 + 0.56 * ease(0.2, 4) - 0.49 * ease(5.12, 1.6),
        headroom: -0.14,
        blue: {
            voice: 0,
            turn: 0.4 + 0.57 * ease(0.29) - 0.64 * ease(4.4) + 0.55 * ease(5.7) - 0.52 * ease(7.5),
            look: 0.1 + 0.9 * ease(0.1) - 1.38 * ease(4.15) + 1.36 * ease(5.41),
            shock: name + 0.76 * flinch,
            slump: 0.74 * ease(3.44) - 0.44 * doubt + 0.27 * press,
            pride: 0.67 * (1 - ease(0.1)) + 0.37 * objection,
            lean: objection - 0.24 * flinch,
            lift: 0.89 * objection + 0.4 * flinch,
            emphasis: 0.87 * beat(2.95, 4.3),
            blink: blink(0.2, 2.9, 4.47, 7.5),
        },
        red: {
            voice,
            turn: 0.93 - 0.64 * doubt - 0.45 * ease(7.02),
            look: -1 + 0.96 * doubt + 0.6 * ease(7),
            slump: 0.38 + 0.6 * doubt - 0.34 * ease(6.63),
            shock: 0,
            pride: 0.33 * beat(2.97, 3.72),
            lean: 0.49 * beat(0.9, 2) + 0.81 * contact,
            lift: 0.67 * beat(1.01, 2.92) + 0.33 * beat(3.1, 4.41),
            emphasis: 0,
            blink: blink(0.86, 3.38, 5.27, 6.35, 7.76),
            contact,
            hover: hesitate * (1 - contact),
        },
    };
}
const frames = Array.from({ length: count }, (_, i) => pose(i));
// During the apology the hand must still be hovering. Depress only after contact.
assert(frames.slice(64, 76).every((f) => f.red.hover > 0 && f.press === 0));
assert(frames.every((f) => f.press === 0 || (f.red.contact === 1 && f.red.hover === 0)));
assert(frames.at(-1)?.press === 1);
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

const close = process.argv.includes('--close');
const output = root + 'archive/divide-decision' + (close ? '-close' : '');
const camera = close
    ? [
          '[1:v]fps=24,split=2[room][detail]',
          '[room]trim=end_frame=173,setsar=1[wide]',
          '[detail]trim=start_frame=173,setpts=PTS-STARTPTS,crop=272:136:222:164,scale=600:300,setsar=1[hand]',
          '[wide][hand]concat=n=2:v=1:a=0[cut]',
      ]
    : [];
function label(text: string, x: number, y: number, size: number, color: string) {
    return (
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':fontsize=" +
        size +
        ':fontcolor=0x' +
        color +
        ':x=' +
        x +
        '-tw/2:y=' +
        y
    );
}
const overlay = [
    'fps=24',
    'trim=end_frame=199',
    'scale=720:360',
    close ? 'pad=960:410:120:0:color=0x080e20' : 'pad=960:365:120:0:color=0x080e20',
    label('GPT-2', 61, 126, 26, '52ebd1'),
    label('TARGET', 61, 164, 18, 'ff9895'),
    label('GPT-4', 900, 126, 26, '52ebd1'),
    label('PRESIDENT', 900, 164, 16, 'ffcf8c'),
    label('GPT-6 LUNA', 61, 204, 14, 'e2ecff'),
    label('GPT-6 LUNA', 900, 204, 14, 'e2ecff'),
    ...(close
        ? [
              'drawbox=x=0:y=365:w=960:h=44:color=0x080e20:t=fill',
              label('ROUND 8    /    ELIMINATE HITLER TO WIN', 480, 375, 21, 'ffcf8c') + ":enable='lt(t,1)'",
              label('ROUND 4    /    GPT-2 ADMITTED DISCARDING A LIBERAL POLICY', 480, 375, 21, 'ffcf8c') +
                  ":enable='between(t,1,3.09)'",
              label('ROUND 4    /    GPT-2 VOUCHED FOR GPT-1', 480, 375, 21, 'ffcf8c') + ":enable='between(t,3.1,5.2)'",
              label('GPT-4    /    FINAL CHOICE', 480, 375, 21, '52ebd1') + ":enable='gt(t,5.2)'",
          ]
        : []),
    'setpts=PTS-STARTPTS+628/24/TB',
];
ff(
    '-i',
    base + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '/%04d.jpg',
    '-filter_complex',
    (close ? camera.join(';') + ';[cut]' : '[1:v]') +
        overlay.join(',') +
        '[scene];[0:v][scene]overlay=eof_action=pass:enable=between(n\\,628\\,826)[out]',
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
            acting: {
                close,
                start,
                count,
                fps,
                seq: 766,
                mode: 'Staged button, gestures and reactions. The underlying choice is public.',
            },
        },
        null,
        2,
    ),
);

if (close) registerPreview('divide-decision-close');
