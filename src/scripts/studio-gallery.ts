// Package the three-second Blender look tests independently of the production movie.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/match/discard-';
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
const font =
    "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':fontsize=16:fontcolor=white:box=1:boxcolor=black@0.8:boxborderw=4";
const previewOnly = process.argv.includes('--preview');
const passes = previewOnly ? ['preview'] : ['preview', 'control', 'gallery'];
if (process.argv.includes('--render')) {
    const lock = 'exports/studio/worker.lock';
    const owner = String(process.pid);
    writeFileSync(lock, owner, { flag: 'wx' });
    try {
        for (const pass of passes) {
            if (existsSync('exports/studio/STOP')) throw Error('Studio paused');
            const frames = pass === 'preview' ? Array.from({ length: 24 }, (_, i) => String(252 + 3 * i)) : ['all'];
            execFileSync(
                'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
                [
                    '-b',
                    '--factory-startup',
                    '--python-exit-code',
                    '1',
                    '--python',
                    'studio/discard-stage.py',
                    '--',
                    pass,
                    ...frames,
                ],
                { windowsHide: true, timeout: 150000, maxBuffer: 2000000 },
            );
        }
    } finally {
        if (readFileSync(lock, 'utf8') === owner) unlinkSync(lock);
    }
}
for (const pass of passes) {
    const preview = pass === 'preview';
    const rate = preview ? 8 : 24;
    const label = preview ? 'DEVELOPMENT PREVIEW   /   8 FPS' : 'LIGHTING STUDY   /   24 FPS';
    const frames = Array.from({ length: rate * 3 }, (_, index) => {
        const frame = 252 + index * (preview ? 3 : 1);
        return readFileSync(root + pass + '/' + String(frame).padStart(4, '0') + '.jpg');
    });
    const overlays = [
        'scale=960:400',
        font + ":x=14:y=10:text='Claude-1 / claude-opus-5-5'",
        font + ":x=w-tw-14:y=10:text='GPT-2 / gpt-6-luna'",
        font + ":x=(w-tw)/2:y=10:text='" + label + "'",
    ];
    execFileSync(
        ffmpeg,
        [
            '-v',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-framerate',
            String(rate),
            '-c:v',
            'mjpeg',
            '-i',
            '-',
            '-ss',
            '10.5',
            '-i',
            root + 'feature.mp4',
            '-map',
            '0:v',
            '-map',
            '1:a',
            '-vf',
            overlays.join(','),
            '-t',
            '3',
            '-pix_fmt',
            'yuv420p',
            '-c:v',
            'libx264',
            '-crf',
            '14',
            '-c:a',
            'aac',
            root + pass + '.mp4',
        ],
        { input: Buffer.concat(frames), timeout: 30000 },
    );
}
if (previewOnly) process.exit(0);
execFileSync(
    ffmpeg,
    [
        '-v',
        'error',
        '-y',
        '-i',
        root + 'control.mp4',
        '-i',
        root + 'gallery.mp4',
        '-filter_complex',
        '[0:v][1:v]vstack=2[v]',
        '-map',
        '[v]',
        '-map',
        '0:a',
        '-c:v',
        'libx264',
        '-crf',
        '14',
        '-c:a',
        'copy',
        root + 'gallery-pair.mp4',
    ],
    { timeout: 30000 },
);

// This region contains only the set, away from captions, hands and heads. Measure temporal
// change, not perceived noise. Reflections, shadows and compression can all contribute.
for (const pass of ['control', 'gallery']) {
    const pixels = execFileSync(
        ffmpeg,
        [
            '-v',
            'error',
            '-i',
            root + pass + '.mp4',
            '-vf',
            'crop=112:164:12:95',
            '-pix_fmt',
            'gray',
            '-f',
            'rawvideo',
            '-',
        ],
        { maxBuffer: 3000000 },
    );
    const area = 112 * 164;
    const differences = [];
    for (let frame = 1; frame < pixels.length / area; frame++) {
        let sum = 0;
        for (let i = frame * area; i < (frame + 1) * area; i++) sum += Math.abs(pixels[i] - pixels[i - area]);
        differences.push(sum / area);
    }
    console.log(
        pass,
        'frames',
        pixels.length / area,
        'mean absolute luma change',
        (differences.reduce((a, b) => a + b, 0) / differences.length).toFixed(3),
        'max',
        Math.max(...differences).toFixed(3),
    );
}
