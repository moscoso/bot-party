import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

// Only completed, checksummed public films can be sampled. Never read a private replay lane.
const [id, offset = '0', length = '8'] = process.argv.slice(2);
const start = Number(offset);
const duration = Number(length);
if (!/^[a-z0-9-]+$/.test(id) || !Number.isFinite(start) || start < 0 || !(duration > 0 && duration <= 12)) {
    throw Error('Usage: node src/scripts/studio-screen.ts TRIAL_ID START_SECONDS LENGTH_UP_TO_12');
}
const root = 'exports/studio/';
const report = JSON.parse(readFileSync(root + 'cycles/' + id + '/report.json', 'utf8'));
if (!/^[a-z]+\/[a-z0-9-]+$/.test(report.asset) || start >= report.seconds) throw Error('Invalid public clip');
const input = root + report.asset + '.mp4';
const hash = createHash('sha256').update(readFileSync(input)).digest('hex');
if (hash !== report.sha256) throw Error('Film has changed since its review checkpoint');
const base = root + 'screenings/' + id;
mkdirSync(base, { recursive: true });
const stem = resolve(base, hash.slice(0, 12) + '-' + start + '-' + duration);
const wav = stem + '.wav';
const frames = stem + '.jpg';
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
function extract(options: string[], path: string) {
    if (existsSync(path)) return;
    const data = execFileSync(
        ffmpeg,
        ['-v', 'error', '-xerror', '-ss', String(start), '-i', input, '-t', String(duration), ...options, '-'],
        { timeout: 25000, windowsHide: true, maxBuffer: 8000000 },
    );
    if (!data.length) throw Error('Empty sample');
    writeFileSync(path, data, { flag: 'wx' });
}
extract(['-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav'], wav);
extract(
    [
        '-an',
        '-vf',
        'fps=' + String(8 / Math.min(duration, report.seconds - start)) + ',scale=480:270,tile=2x4',
        '-frames:v',
        '1',
        '-c:v',
        'mjpeg',
        '-q:v',
        '3',
        '-f',
        'image2pipe',
    ],
    frames,
);
const bytes = readFileSync(wav);
if (process.argv.includes('--audio')) console.log(bytes.toString('base64'));
else
    console.log(
        JSON.stringify({
            id,
            hash,
            start,
            duration: Math.min(duration, report.seconds - start),
            wav,
            frames,
            frameInterval: Math.min(duration, report.seconds - start) / 8,
            note: 'Read left to right, top to bottom. The sheet is for orientation. Use actual audio and video for timing judgments.',
        }),
    );
