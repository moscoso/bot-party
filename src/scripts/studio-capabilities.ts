import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

function identify(executable: string, args: string[]) {
    try {
        return execFileSync(executable, args, {
            windowsHide: true,
            timeout: 8000,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).split(/\r?\n/)[0];
    } catch {
        return null;
    }
}

/** The studio pins a Windows codec binary outside PATH. Exercise both streams before claiming availability. */
export function probeSession(asset: string) {
    const ffmpeg = resolve('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe');
    const voiceRuntime = resolve('tts-server/.venv/Scripts/python.exe');
    const version = identify(ffmpeg, ['-version']);
    const result = {
        utc: new Date().toISOString(),
        node: process.version,
        gpu: identify('nvidia-smi', ['--query-gpu=name,memory.free', '--format=csv,noheader']),
        python: identify(voiceRuntime, ['--version']),
        ffmpeg,
        version,
        asset,
        sample: 'unavailable',
    };
    if (!version || !existsSync(asset)) return result;
    try {
        const decode = (args: string[]) =>
            execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-ss', '1', '-i', asset, '-t', '2', ...args, '-'], {
                windowsHide: true,
                timeout: 15000,
                stdio: ['ignore', 'pipe', 'ignore'],
            });
        const audio = decode(['-map', '0:a:0', '-ar', '8000', '-ac', '1', '-f', 's16le']);
        const video = decode(['-map', '0:v:0', '-vf', 'fps=4,scale=96:54', '-pix_fmt', 'gray', '-f', 'rawvideo']);
        const frame = 96 * 54;
        const audible = new Int16Array(audio.buffer, audio.byteOffset, audio.length / 2).some(
            (value) => Math.abs(value) > 200,
        );
        const changes = video.subarray(frame).some((pixel, i) => Math.abs(pixel - video[i]) > 12);
        result.sample = [
            audio.length / 16000 + 's audio',
            audible ? 'signal' : 'quiet',
            video.length / frame + ' frames',
            changes ? 'pixel changes' : 'static sample',
        ].join(' · ');
    } catch {
        result.sample = 'decode failed';
    }
    return result;
}
