import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const root = 'exports/studio';
const fps = 4;
const pixels = 96 * 54;
const sampleRate = 8000;
const quietDb = -43;
const lowMotion = 0.85;

// Compare adjacent luminance thumbnails and audio from the same quarter second.
// A quiet tableau is a screening lead. It can be intentional suspense or reading time.
export function findHolds(audio: Int16Array, frames: Uint8Array) {
    const intervals: { start: number; end: number; seconds: number }[] = [];
    const count = Math.min(Math.floor((audio.length * fps) / sampleRate), Math.floor(frames.length / pixels));
    let start = 0;
    for (let i = 0; i <= count; i++) {
        if (i < count) {
            const samples = audio.subarray((i * sampleRate) / fps, ((i + 1) * sampleRate) / fps);
            const energy = samples.reduce((sum, value) => sum + value * value, 0) / samples.length;
            const db = 10 * Math.log10(energy / 32768 ** 2);
            let delta = 0;
            if (i)
                for (let j = i * pixels; j < (i + 1) * pixels; j++) delta += Math.abs(frames[j] - frames[j - pixels]);
            if (db < quietDb && delta / pixels < lowMotion) continue;
        }
        if (i - start >= 2 * fps) intervals.push({ start: start / fps, end: i / fps, seconds: (i - start) / fps });
        start = i + 1;
    }
    return intervals;
}

export function measureHolds(asset: string, hash: string) {
    if (!/^[a-z]+\/[a-z0-9-]+$/.test(asset)) throw Error('Invalid film');
    const file = join(root, asset + '.mp4');
    if (createHash('sha256').update(readFileSync(file)).digest('hex') !== hash) throw Error('Changed film');
    function decode(options: string[]) {
        if (existsSync(join(root, 'STOP'))) throw Error('Cancelled');
        return execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            ['-v', 'error', '-xerror', '-threads', '2', '-i', file, ...options, '-'],
            { timeout: 60000, maxBuffer: 48 * 1024 * 1024, windowsHide: true },
        );
    }
    const pcm = decode(['-vn', '-ac', '1', '-ar', String(sampleRate), '-f', 's16le']);
    const audio = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const frames = decode(['-an', '-vf', 'fps=4,scale=96:54:flags=area', '-pix_fmt', 'gray', '-f', 'rawvideo']);
    if (!frames.length || !audio.length || Math.abs(frames.length / pixels / fps - audio.length / sampleRate) > 0.5)
        throw Error('Unaligned media');
    return {
        probe: 'quiet-hold-v1',
        asset,
        hash,
        utc: new Date().toISOString(),
        fps,
        quietDb,
        lowMotion,
        windows: findHolds(audio, frames),
        limitation: 'Low signal and motion only. Inspect before cutting.',
    };
}

if (process.argv[1]?.endsWith('studio-holds.ts')) {
    const cycles = join(root, 'cycles');
    for (const id of readdirSync(cycles)) {
        if (existsSync(join(root, 'STOP'))) break;
        const report = join(cycles, id, 'report.json');
        if (!existsSync(report)) continue;
        const { asset, sha256 } = JSON.parse(readFileSync(report, 'utf8'));
        const file = join(cycles, id, 'holds.json');
        if (existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).hash === sha256) continue;
        const result = measureHolds(asset, sha256);
        writeFileSync(file + '.tmp', JSON.stringify(result, null, 2));
        renameSync(file + '.tmp', file);
        if (result.windows.length) console.log(id, result.windows);
    }
}
