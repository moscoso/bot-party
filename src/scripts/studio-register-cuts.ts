import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { registerFilm } from './asset-dependencies.ts';

const root = 'exports/studio/';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export function registerCuts(source: string, references: number[], voiceLines: number,
    duration: number, hypotheses: Record<string, string>,
    limitations = 'Local import. Render duration unavailable. Staged reactions and synthesized speech.',
    extraInputs: string[] = []) {
    let audioHash: string | undefined;
    for (const [id, hypothesis] of Object.entries(hypotheses)) {
        const asset = 'archive/' + id;
        const file = root + asset + '.mp4';
        assert.equal(read(root + asset).source, source);
        ff('-i', file, '-f', 'null', '-');
        const pcm = ff('-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-');
        audioHash ??= hash(pcm);
        assert.equal(hash(pcm), audioHash);
        const seconds = pcm.length / 16000;
        assert(Math.abs(seconds - duration) < 0.1);
        const folder = root + 'cycles/' + id;
        mkdirSync(folder, {recursive:true});
        const report = folder + '/report';
        const sha256 = hash(readFileSync(file));
        if (existsSync(report + '.json')) {
            assert.equal(read(report).sha256, sha256, 'Changed media needs a new screening identity');
            continue;
        }
        const producer = process.argv[1]?.replaceAll('\\','/').includes('/src/scripts/') ? process.argv[1] : 'src/scripts/studio-register-cuts.ts';
        registerFilm(file, producer, extraInputs);
        writeFileSync(report + '.json', JSON.stringify({
            id, asset, source, hypothesis, seconds, sha256, audioHash, references,
            finished: statSync(file).mtime, costUSD: 0, choices: 0, voiceLines,
            flags: [], probe: 'matched-import-v1', status: 'Independent review pending',
            limitations,
        }, null, 2), {flag:'wx'});
    }
}
