import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = 'exports/studio';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
type Word = [number, number, string];
interface Cue {
    start?: number;
    t?: number;
    duration: number;
    text?: string;
    caption?: string;
    eventId?: number;
    turn?: number;
}
interface Recognition {
    hash: string;
    model: string;
    revision: string;
    settings: string;
    seconds: number;
    words: Word[];
}

function letters(value: string) {
    const numbers = [
        'zero',
        'one',
        'two',
        'three',
        'four',
        'five',
        'six',
        'seven',
        'eight',
        'nine',
        'ten',
        'eleven',
        'twelve',
        'thirteen',
        'fourteen',
        'fifteen',
    ];
    return value
        .toLowerCase()
        .replace(/\d+/g, (token) => numbers[Number(token)] ?? token)
        .replace(/[^a-z0-9]/g, '');
}

// Character distance tolerates uncertain word boundaries ("sun block" vs "sunblock").
function distance(a: string, b: string) {
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            current.push(
                Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1])),
            );
        }
        previous = current;
    }
    return previous[b.length];
}

export function inspectWords(timeline: Cue[], words: Word[]) {
    const mentions = new Map<string, number>();
    const common = new Set([
        'that',
        'with',
        'your',
        'this',
        'from',
        'what',
        'have',
        'they',
        'when',
        'will',
        'were',
        'just',
        'then',
        'still',
        'right',
        'only',
        'there',
        'does',
        'take',
        'takes',
    ]);
    return timeline.flatMap((cue, index) => {
        const at = cue.start ?? cue.t;
        const text = cue.text ?? cue.caption;
        if (!text || at === undefined || !Number.isFinite(at) || !(cue.duration > 0)) return [];
        const expected = letters(text);
        if (!expected) return [];
        const heard = words
            .filter(([a, b]) => (a + b) / 2 >= at && (a + b) / 2 < at + cue.duration)
            .map((w) => w[2])
            .join(' ');
        const observed = letters(heard);
        const errorRate = distance(expected, observed) / expected.length;
        const flags: string[] = [];
        if (!observed) flags.push('no recognized words');
        else if (expected.length >= 12 && errorRate >= 0.22) flags.push('transcript mismatch');
        // A single conjunction can change a probability even in an otherwise accurate take.
        if (/\btwo[ -]in[ -]three\b/i.test(text) && /\btwo and three\b/i.test(heard)) flags.push('ambiguous odds');
        if (/\bGPT-2\b/i.test(text) && !/(?:two|too|to)\b/i.test(heard)) flags.push('check seat number');
        // A short callback may be the only word that matters in an otherwise clear sentence.
        const repeated: string[] = [];
        for (const token of new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? [])) {
            if (common.has(token)) continue;
            const count = mentions.get(token) ?? 0;
            if (count >= 2 && !observed.includes(token)) repeated.push(token);
            mentions.set(token, count + 1);
        }
        if (repeated.length) flags.push('check repeated word: ' + repeated.join(', '));
        return [
            {
                cue: index,
                at: Number(at.toFixed(2)),
                eventId: cue.eventId,
                turn: cue.turn,
                text,
                heard,
                errorRate: Number(errorRate.toFixed(3)),
                flags,
                repeated,
            },
        ];
    });
}

export function checkSpeech(id: string, asset: string, hash: string) {
    if (
        !/^[a-z0-9-]+$/.test(id) ||
        !/^(coaster|match|campaign|support)\/[a-z0-9-]+$/.test(asset) ||
        existsSync(join(root, 'STOP'))
    )
        throw Error('Unavailable film');
    const folder = join(root, 'cycles', id);
    const input = join(root, asset + '.mp4');
    if (createHash('sha256').update(readFileSync(input)).digest('hex') !== hash) throw Error('Film changed');
    const film = read(join(root, asset + '.json'));
    if (!(film.clock > 0 && film.clock <= 300)) throw Error('Outside recognizer duration limit');
    const cache = join(folder, 'speech.json');
    if (!existsSync(cache)) {
        const output = execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/hear-film.py', input], {
            encoding: 'utf8',
            windowsHide: true,
            timeout: 150000,
            stdio: 'pipe',
        });
        writeFileSync(cache, JSON.stringify({ ...JSON.parse(output), hash }), { flag: 'wx' });
    }
    const audio: Recognition = read(cache);
    if (audio.hash !== hash || Math.abs(audio.seconds - film.clock) > 0.2 || !Number.isFinite(audio.seconds))
        throw Error('Recognition does not match the film');
    const cues = inspectWords(film.timeline, audio.words);
    const evidence = {
        probe: 'speech-agreement-v1',
        hash,
        asset,
        utc: new Date().toISOString(),
        model: audio.model,
        revision: audio.revision,
        settings: audio.settings,
        cues,
        limitation:
            'Recognition discrepancies only. Names, accents, homophones and timing can fool the recognizer. Listen before changing a take.',
    };
    const path = join(folder, 'clarity.json');
    writeFileSync(path + '.tmp', JSON.stringify(evidence, null, 2));
    renameSync(path + '.tmp', path);
    return evidence;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    for (const id of process.argv.slice(2)) {
        if (!/^[a-z0-9-]+$/.test(id)) throw Error('Invalid production ID');
        const report = read(join(root, 'cycles', id, 'report.json'));
        const result = checkSpeech(id, report.asset, report.sha256);
        console.log(
            id,
            result.cues.length,
            result.cues.filter((c) => c.flags.length).map((c) => [c.at, c.flags]),
        );
    }
}
