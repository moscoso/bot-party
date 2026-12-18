import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ff } from './studio-claims.ts';

interface Cue {
    start?: number;
    t?: number;
    duration: number;
    text?: string;
}
const version = 'speech-break-v1';
const rate = 8000;
const block = rate / 50;

// Find the pause closest to a plausible clause boundary. Never infer the words
// actually displayed from metadata. That takes a separate picture check.
export function speechBreak(samples: Int16Array, cue: Cue) {
    const start = cue.start ?? cue.t;
    if (
        typeof start !== 'number' ||
        !Number.isFinite(start) ||
        start < 0 ||
        !Number.isFinite(cue.duration) ||
        cue.duration < 1.6 ||
        cue.duration > 14 ||
        start + cue.duration > samples.length / rate + 0.15 ||
        typeof cue.text !== 'string'
    )
        return;
    const words = cue.text.trim().split(/\s+/);
    const boundaries = words.flatMap((word, i) =>
        /[.!?…:]["'”’]?$/.test(word) && i < words.length - 1 ? [i + 1] : [],
    );
    if (!boundaries.length) return;
    const offset = Math.round(start * rate);
    let quiet = 0,
        heard = false;
    const matches = [];
    for (let i = 0; i + block <= cue.duration * rate; i += block) {
        let energy = 0;
        for (let j = offset + i; j < offset + i + block; j++) energy += samples[j] ** 2;
        if (energy / block < 220 ** 2) {
            quiet += block;
            continue;
        }
        if (heard && quiet >= 0.32 * rate && i - quiet >= 0.32 * rate && cue.duration - i / rate >= 0.35) {
            const fraction = (i - quiet) / (cue.duration * rate - quiet);
            const boundary = boundaries.reduce((a, b) =>
                Math.abs(a / words.length - fraction) < Math.abs(b / words.length - fraction) ? a : b,
            );
            const error = Math.abs(boundary / words.length - fraction);
            if (error <= 0.23)
                matches.push({
                    pauseStart: start + (i - quiet) / rate,
                    resume: start + i / rate,
                    seconds: quiet / rate,
                    boundary,
                    error,
                });
        }
        heard = true;
        quiet = 0;
    }
    return matches.sort((a, b) => b.seconds - a.seconds || a.error - b.error)[0];
}

const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
export function scanBreaks(root = 'exports/studio') {
    const ranked = [];
    const cycles = join(root, 'cycles');
    for (const id of readdirSync(cycles).sort()) {
        if (existsSync(join(root, 'STOP'))) throw Error('Cancelled');
        if (!/^[a-z0-9-]+$/.test(id)) continue;
        const folder = join(cycles, id);
        const report = join(folder, 'report.json');
        if (!existsSync(report)) continue;
        const { asset, sha256, source } = read(report);
        if (!/^[a-z]+\/[a-z0-9-]+$/.test(asset)) continue;
        const movie = join(root, asset + '.mp4'),
            sheet = join(root, asset + '.json');
        if (!existsSync(movie) || !existsSync(sheet)) continue;
        const edit = read(sheet);
        const cues: Cue[] = edit.cues ?? edit.timeline;
        if (!Array.isArray(cues)) continue;
        const cache = join(folder, 'breaks.json');
        const editHash = digest(sheet);
        let result = existsSync(cache) ? read(cache) : null;
        if (result?.version !== version || result.hash !== sha256 || result.editHash !== editHash) {
            if (digest(movie) !== sha256) continue;
            const raw = ff('-i', movie, '-vn', '-ar', String(rate), '-ac', '1', '-f', 's16le', '-');
            const samples = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
            const hits = cues.flatMap((cue, i) => {
                const hit = speechBreak(samples, cue);
                return hit ? [{ ...hit, index: i }] : [];
            });
            result = { version, hash: sha256, editHash, hits };
            writeFileSync(cache + '.tmp', JSON.stringify(result, null, 2));
            renameSync(cache + '.tmp', cache);
        }
        for (const hit of result.hits) {
            const cue = cues[hit.index];
            ranked.push({ id, source, ...hit, text: cue.text });
        }
    }
    return ranked.sort((a, b) => b.seconds - a.seconds || a.error - b.error);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const hits = scanBreaks();
    const seen = new Set();
    console.log(hits.length, 'candidates');
    for (const hit of hits)
        if (!seen.has(hit.text)) {
            seen.add(hit.text);
            if (seen.size <= 16) console.log(hit.id, hit.resume.toFixed(2), hit.seconds, hit.text.slice(0, 116));
        }
}
