import { registerPreview } from './studio-previews.ts';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const base = root + 'archive/blind-retake';
const film = JSON.parse(readFileSync(base + '.json', 'utf8'));
const folder = root + 'blind-witness';
mkdirSync(folder, { recursive: true });
const fps = 12;
const shots = [
    { start: 29, count: 40, event: 111 },
    { start: 113, count: 31, event: 143 },
];
const pcm = ff('-i', base + '.mp4', '-ar', '24000', '-ac', '1', '-f', 'f32le', '-');
const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);

function pose(index: number, second: boolean) {
    const time = index / fps;
    const t = time - (second ? 9.39 : 2.44);
    const smooth = (at: number, d = 0.25) => {
        const u = Math.max(0, Math.min(1, (t - at) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.25) => smooth(a, d) - smooth(b, d);
    const blink = (at: number) => Math.max(0, 1 - Math.abs(t - at) * 8);
    const energy = samples.subarray(index * 2000, (index + 1) * 2000).reduce((sum, x) => sum + x * x, 0);
    const voice = Math.min(1, Math.sqrt(energy / 2000) * 6);
    const correct = beat(1.16, 2.18, 0.21);
    const recoil = beat(1.53, 1.92, 0.2);
    const realization = beat(0.22, 1.21, 0.32);
    const neutral = {
        voice: 0,
        blink: 0,
        turn: 0.3,
        look: 0,
        lift: 0,
        emphasis: 0,
        shock: 0,
        pride: 0,
        slump: 0,
        lean: 0,
    };
    return {
        time,
        stage: 'debate',
        center: second ? -1.52 : 0,
        track: second ? -1.71 : 0.2,
        push: -0.18 + 0.36 * smooth(0.25, 2),
        headroom: -0.08,
        blue: {
            ...neutral,
            turn: second ? -0.33 : 0.4 + 0.53 * smooth(0.15) - 0.64 * smooth(2),
            look: second ? -1 : 1 - 1.3 * smooth(1.96),
            shock: second ? 0.2 * realization : recoil,
            slump: second ? 0.38 : 0.77 * smooth(2.08),
            lift: second ? 0 : 0.57 * (1 - smooth(1.48)),
            blink: blink(second ? 0.9 : 1.95),
        },
        red: {
            ...neutral,
            turn: 0.8 + 0.19 * correct,
            look: -1,
            lean: 0.9 * correct,
            voice: second ? 0 : voice,
            pride: 0.6 * beat(0, 1),
            lift: 0.78 * correct,
            blink: blink(0.91),
            emphasis: beat(2.21, 2.77),
        },
        claude: {
            ...neutral,
            turn: 0.72 - 0.6 * smooth(1.15),
            look: 1 - smooth(1),
            voice: second ? voice : 0,
            lift: 0.88 * realization,
            lean: 0.76 * realization,
            emphasis: beat(1.45, 2.21),
            slump: 0.4 * smooth(1.48),
            blink: blink(1.15),
        },
    };
}
const frames = shots.flatMap((shot, i) => {
    assert(film.cues.some((cue: { eventId: number }) => cue.eventId === shot.event));
    return Array.from({ length: shot.count }, (_, j) => pose(shot.start + j, i === 1));
});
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
const clean = process.argv.includes('--clean');
const wide = clean || process.argv.includes('--wide');
const output = root + 'archive/blind-witness' + (clean ? '-clean' : wide ? '-wide' : '');
const label = (name: string, color: string, x: number) =>
    "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
    name +
    "':fontsize=21:x=" +
    x +
    '-tw/2:y=' +
    (clean ? 384 : 330) +
    ':fontcolor=0x' +
    color;
const filters = ['[1:v]fps=24,split=2[left][right]'];
shots.forEach(({ start, count }, i) => {
    const offset = i ? shots[0].count : 0;
    const names = i
        ? [label('Claude-2   /   OPUS 5.5', 'ffbc60', 252), label('GPT-3   /   GPT-6 LUNA', '66d7ff', 698)]
        : [label('GPT-3   /   GPT-6 LUNA', '66d7ff', 252), label('Claude-1   /   OPUS 5.5', 'd7aeff', 698)];
    if (clean) names.push('drawbox=x=' + (i ? 100 : 546) + ':y=412:w=304:h=4:color=0xffbc60:t=fill');
    const framing = wide
        ? 'crop=448:180:76:4,scale=960:380,pad=960:420:0:0:color=0x080e20'
        : 'crop=474:260:64:6,scale=580:318,pad=960:370:190:0:color=0x080e20';
    filters.push(
        '[' +
            (i ? 'right' : 'left') +
            ']trim=start_frame=' +
            offset * 2 +
            ':end_frame=' +
            (offset + count) * 2 +
            ',setpts=PTS-STARTPTS+' +
            start +
            '/12/TB,' +
            framing +
            ',' +
            names.join(',') +
            '[shot' +
            i +
            ']',
    );
    filters.push(
        (i ? '[first]' : '[0:v]') +
            '[shot' +
            i +
            "]overlay=eof_action=pass:enable='between(n," +
            start * 2 +
            ',' +
            ((start + count) * 2 - 1) +
            ")'" +
            (i ? '[out]' : '[first]'),
    );
});
ff(
    '-i',
    base + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '/%04d.jpg',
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
    '-crf',
    '16',
    output + '.mp4',
);
ff('-i', output + '.mp4', '-f', 'null', '-');
writeFileSync(
    output + '.json',
    JSON.stringify(
        {
            ...film,
            clean,
            wide,
            shots,
            actingFps: fps,
            base,
            mode: 'Staged Blender reactions inserted over unchanged blind-retake audio.',
        },
        null,
        2,
    ),
);

if (clean) registerPreview('blind-witness-clean');
