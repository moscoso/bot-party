import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = 'exports/studio';
const rate = 16000;
const frame = rate / 100;
interface Cue {
    start?: number;
    t?: number;
    duration: number;
    text?: string;
}
interface Finding {
    cue: number;
    at: number;
    burst: number;
    gap: number;
    resume: number;
}

// Only inspect the start of a timed speech cue. A short word or a breath can also trigger this.
export function findOnsets(pcm: Int16Array, cues: Cue[]) {
    const findings: Finding[] = [];
    let checked = 0;
    for (const [index, cue] of cues.entries()) {
        const start = cue.start ?? cue.t;
        if (start === undefined || !Number.isFinite(start) || start < 0 || !(cue.duration >= 0.7) || !cue.text)
            continue;
        const offset = Math.round(start * rate);
        if (offset + 70 * frame > pcm.length) continue;
        checked++;
        const active = Array.from({ length: 70 }, (_, i) => {
            const chunk = pcm.subarray(offset + i * frame, offset + (i + 1) * frame);
            const power = chunk.reduce((sum, x) => sum + x * x, 0) / frame;
            return power > 32768 ** 2 * 10 ** (-40 / 10);
        });
        const first = active.indexOf(true);
        if (first < 0 || first > 20) continue;
        let last = first;
        while (last < active.length - 2 && (active[last + 1] || active[last + 2])) last++;
        if (!active[last]) last--;
        const length = last - first + 1;
        if (length < 2 || length > 9) continue;
        const next = active.indexOf(true, last + 1);
        if (next < 0 || next - last - 1 < 12 || active.slice(next, next + 15).filter(Boolean).length < 6) continue;
        findings.push({
            cue: index,
            at: Number((start + first / 100).toFixed(3)),
            burst: length / 100,
            gap: (next - last - 1) / 100,
            resume: Number((start + next / 100).toFixed(3)),
        });
    }
    return { checked, findings };
}

export function inspectOnsets(asset: string, hash: string) {
    if (!/^[a-z]+\/[a-z0-9-]+$/.test(asset) || existsSync(join(root, 'STOP'))) throw Error('Unavailable film');
    const path = join(root, asset);
    const movie = path + '.mp4';
    if (createHash('sha256').update(readFileSync(movie)).digest('hex') !== hash) throw Error('Changed film');
    const { timeline } = JSON.parse(readFileSync(path + '.json', 'utf8'));
    if (!Array.isArray(timeline)) throw Error('Missing timeline');
    // Reject the low bass bed so that a voice gap remains measurable in a finished mix.
    const bytes = execFileSync(
        'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        [
            '-v',
            'error',
            '-xerror',
            '-threads',
            '2',
            '-i',
            movie,
            '-vn',
            '-af',
            'highpass=f=750,highpass=f=750',
            '-ar',
            String(rate),
            '-ac',
            '1',
            '-f',
            's16le',
            '-',
        ],
        { windowsHide: true, timeout: 45000, maxBuffer: 32 * 1024 * 1024 },
    );
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    return {
        probe: 'speech-onset-v1',
        asset,
        hash,
        utc: new Date().toISOString(),
        ...findOnsets(pcm, timeline),
        limitation:
            'Short isolated sound before speech. Could be music, a whole word or an intentional hesitation. Listen before editing.',
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const directory = join(root, 'cycles');
    let checked = 0,
        films = 0;
    for (const id of readdirSync(directory)) {
        if (existsSync(join(root, 'STOP'))) break;
        const folder = join(directory, id);
        if (!existsSync(join(folder, 'report.json'))) continue;
        const { asset, sha256 } = JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8'));
        if (!/^(coaster|match|support|duel|campaign)\//.test(asset)) continue;
        const output = join(folder, 'onsets.json');
        const result = inspectOnsets(asset, sha256);
        writeFileSync(output + '.tmp', JSON.stringify(result, null, 2));
        renameSync(output + '.tmp', output);
        checked += result.checked;
        if (result.checked) films++;
        if (result.findings.length)
            console.log(
                id,
                result.findings.map((item) => item.at),
            );
    }
    console.log({ films, checked });
}
