import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

interface SpeakingCue {
    t: number;
    duration: number;
    turn: number;
    speaker: string;
}

interface Frame {
    t: number;
    level: number;
    height: number;
}

export function assessPauses(frames: Frame[]) {
    const quiet = frames.filter((frame) => frame.level < 0.005);
    const loud = frames.filter((frame) => frame.level > 0.04);
    const open = (frame: Frame) => frame.height >= 10;
    const fraction = (group: Frame[]) => (group.length ? group.filter(open).length / group.length : null);
    const quietOpen = fraction(quiet);
    const loudOpen = fraction(loud);
    return {
        quietFrames: quiet.length,
        loudFrames: loud.length,
        quietOpen,
        loudOpen,
        suspectTimes: quiet
            .filter(open)
            .filter((frame, index, all) => index === 0 || frame.t - all[index - 1].t > 0.25)
            .slice(0, 12)
            .map((frame) => Number(frame.t.toFixed(3))),
        needsTrial: quiet.length >= 24 && loud.length >= 24 && quietOpen !== null && quietOpen > 0.35,
    };
}

function decode(file: string, options: string[]) {
    return execFileSync(
        'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        ['-v', 'error', '-xerror', '-i', file, ...options, '-'],
        { timeout: 60000, maxBuffer: 32000000, windowsHide: true },
    );
}

// The three portrait centres are fixed in this renderer. Read only their narrow mouth strips.
// No access to voice envelopes, performance settings, text or the creative verdict.
export function measureArticulation(file: string, cues: SpeakingCue[], fps: number) {
    assert.equal(fps, 24);
    const audio = decode(file, ['-vn', '-ar', '24000', '-ac', '1', '-f', 's16le']);
    const strips = decode(file, [
        '-an',
        '-filter_complex',
        'split=3[a][b][c];[a]crop=16:44:160:232[d];[b]crop=16:44:472:232[e];[c]crop=16:44:784:232[f];[d][e][f]hstack=inputs=3,format=gray',
        '-vsync',
        '0',
        '-f',
        'rawvideo',
    ]);
    const stride = 48 * 44;
    assert.equal(strips.length % stride, 0);
    assert(Math.abs(audio.length / 48000 - strips.length / stride / fps) < 0.1);
    const frames: Frame[] = [];
    for (const cue of cues) {
        if (!cue.turn) continue;
        const face = ['Gemini', 'Claude', 'GPT'].indexOf(cue.speaker);
        assert(face >= 0);
        // Exclude the opening chime and cut boundary.
        for (let n = Math.ceil((cue.t + 0.28) * fps); n + 1 < (cue.t + cue.duration) * fps; n++) {
            let height = 0;
            for (let y = 0; y < 44; y++) {
                const start = n * stride + y * 48 + face * 16;
                let lit = 0;
                for (let x = 0; x < 16; x++) if (strips[start + x] > 200) lit++;
                if (lit >= 10) height++;
            }
            let energy = 0;
            for (let j = 0; j < 1000; j++) energy += (audio.readInt16LE(n * 2000 + j * 2) / 32768) ** 2;
            frames.push({ t: n / fps, level: Math.sqrt(energy / 1000), height });
        }
    }
    assert(
        frames.length && frames.filter((frame) => frame.height > 0).length > frames.length * 0.85,
        'Portrait crop incompatible',
    );
    return {
        critic: 'portrait-pauses-v1',
        measuredAt: new Date().toISOString(),
        settings: '24 fps, 24 kHz mono. Open at 10 bright rows. Quiet RMS below .005. Loud above .04.',
        limits: 'Only the three-seat archive renderer. Energy is not phoneme alignment or acting quality. Inspect flagged frames.',
        pcmHash: createHash('sha256').update(audio).digest('hex'),
        ...assessPauses(frames),
    };
}

export function inspectArchiveFilm(root: string, id: string) {
    if (!/^[a-z0-9-]+$/.test(id) || existsSync(join(root, 'STOP'))) throw Error('Invalid request or paused studio');
    const folder = join(root, 'cycles', id);
    const report = JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8'));
    assert(/^match\/orbit-[a-z-]+$/.test(report.asset));
    const base = join(root, report.asset);
    const hash = createHash('sha256')
        .update(readFileSync(base + '.mp4'))
        .digest('hex');
    assert.equal(hash, report.sha256);
    const { timeline, fps } = JSON.parse(readFileSync(base + '.json', 'utf8'));
    const result = { hash, ...measureArticulation(base + '.mp4', timeline, fps) };
    const output = join(folder, 'articulation.json');
    writeFileSync(output + '.tmp', JSON.stringify(result, null, 2));
    renameSync(output + '.tmp', output);
    return result;
}
