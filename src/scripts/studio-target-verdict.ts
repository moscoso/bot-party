import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const base = root + 'archive/target-knock';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const film = read(base);
const game = read('data/games/' + film.source);
for (const [seq, id, role] of [
    [777, 'GPT-1', 'Fascist'],
    [778, 'Claude-1', 'Liberal'],
] as const) {
    const event = game.events.find((e: { seq: number }) => e.seq === seq);
    assert.equal(event.type, 'player.revealed');
    assert.equal(event.visibility.scope, 'public');
    assert.equal(event.data.playerId, id);
    assert.equal(event.data.role, role);
}
const original = read(root + 'target-late/acting').at(-1);
assert.equal(original.index, 174);
const start = 609 / 24;
const fps = 12;
const control = process.argv.includes('--control');
const objectionCut = control || process.argv.includes('--objection');
const gag = (!control && objectionCut) || process.argv.includes('--out');
const folder =
    root + (control ? 'target-quiet' : objectionCut ? 'target-objection' : gag ? 'target-out' : 'target-room');
mkdirSync(folder, { recursive: true });
function pose(index: number) {
    const t = index / fps;
    function ease(at: number, length = 0.32) {
        const p = Math.min(1, Math.max(0, (t - at) / length));
        return p * p * (3 - 2 * p);
    }
    const beat = (a: number, b: number, d = 0.32) => ease(a, d) - ease(b, d);
    const blink = (at: number) => Math.max(0, 1 - 11 * Math.abs(t - at));
    const objection = gag ? beat(1.47, 2.59, 0.48) : 0;
    const out = gag && t >= 2.34;
    const drop = gag ? ease(2.46, 0.59) : 0;
    const follow = beat(1.76, 3.42);
    const frame = structuredClone(original);
    frame.index = index;
    frame.time = t + start;
    frame.signs = [ease(0.18, 0.48), ease(0.68, 0.48)];
    frame.out = out;
    if (objectionCut) frame.objection = objection;
    frame.stamp = [0.41 * ease(0.02, 0.62), -0.9, 0.07 + 0.17 * (1 - ease(0.65, 0.32))];
    frame.grip = 1 - ease(1.11, 0.43);
    frame.camera = [0, (objectionCut ? -5.73 : -5.48) + 0.26 * ease(1.1, 3.3), 1.39];
    frame.aim = [0, -0.34, objectionCut ? 0.855 : 0.92];
    Object.assign(frame.blue, {
        look: -0.25 + 1.25 * ease(0.78),
        turn: 0.16 + 0.68 * ease(0.94) - 0.5 * drop,
        shock: 0.54 * beat(0.9, 1.44),
        slump: 0.89 - 0.75 * beat(0.73, 2.43) + 0.27 * drop,
        blink: blink(0.75),
        lift: 0.94 * objection,
        lean: 0.55 * objection - 0.46 * drop,
        voice: 0,
    });
    Object.assign(frame.red, {
        look: -0.25 - 0.75 * ease(0.74) + ease(3.21),
        turn: 0.15 + 0.75 * follow,
        pride: 0.27 + 0.45 * ease(1.12) - 0.58 * follow + 0.24 * ease(3.68),
        shock: 0.34 * beat(2.38, 2.83),
        slump: 0.59 * (1 - ease(0.84)),
        blink: blink(1.58) + blink(3.24),
        lean: 0.4 * follow,
        voice: 0,
    });
    return frame;
}
const frames = Array.from({ length: 58 }, (_, i) => pose(i));
if (!process.argv.includes('--edit')) {
    const lock = root + 'worker.lock';
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    try {
        writeFileSync(folder + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/target-stage.py', '--', folder],
            { stdio: 'inherit', timeout: 180000, windowsHide: true },
        );
    } finally {
        if (readFileSync(lock, 'utf8').trim() === String(process.pid)) unlinkSync(lock);
    }
}
const path = folder + '/ending';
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
const labels = [
    label('Claude-1', 58, 130, 22, 'ffbd65'),
    label('OPUS 5.5', 58, 163, 16, 'fff4e1'),
    label('ELIMINATED', 58, 194, 14, 'ff987a'),
    label('GPT-1', 900, 130, 22, 'd6bcff'),
    label('GPT-6 LUNA', 900, 163, 15, 'fff4e1'),
    label('PRESIDENT', 900, 194, 13, 'd6bcff'),
    label('ENDGAME', 58, 303, 14, 'afc7cd'),
    label('ROLES', 58, 324, 14, 'afc7cd'),
    label('STAGED', 900, 324, 13, 'afc7cd'),
].join(',');
const overlay =
    '[1:v]scale=724:362,setsar=1,pad=960:366:116:0:color=0x132737,' +
    labels +
    ',fps=24,setpts=PTS-STARTPTS+609[scene];[0:v][scene]overlay=eof_action=repeat:enable=gte(t\\,25.375)[out]';
ff(
    '-i',
    base + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '/%04d.jpg',
    '-filter_complex',
    overlay,
    '-map',
    '[out]',
    '-map',
    '0:a',
    '-c:a',
    'copy',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    path + '.mp4',
);
const audio = (file: string) => ff('-i', file + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
assert(audio(base).equals(audio(path)));
writeFileSync(
    path + '.json',
    JSON.stringify(
        {
            ...film,
            base,
            ending: { start, fps, gag, objectionCut, count: frames.length, mode: 'Staged endgame role reveal' },
        },
        null,
        2,
    ),
);
