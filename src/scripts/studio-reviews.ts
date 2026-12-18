import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

interface Production {
    asset: string;
    sha256: string;
    seconds: number;
}

// Coverage is a claim by the reviewer. Check its arithmetic without treating it as proof of listening.
export function nextScreeningWindow(windows: unknown, seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) throw Error('Invalid running time');
    const ranges: [number, number][] = [];
    for (const window of Array.isArray(windows) ? windows : []) {
        if (typeof window !== 'string') continue;
        const match = /^\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*s?\s*$/.exec(window);
        if (!match) continue;
        const start = Number(match[1]);
        const end = Number(match[2]);
        if (end > start && end <= seconds + 0.1) ranges.push([start, end]);
    }
    let covered = 0;
    for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
        if (start > covered + 0.01) return { start: covered, end: Math.min(start, covered + 10) };
        covered = Math.max(covered, end);
    }
    if (covered > 0 && covered >= seconds - 0.1) return null;
    return { start: covered, end: Math.min(seconds, covered + 10) };
}

export function coversMovie(windows: unknown, seconds: number) {
    return Number.isFinite(seconds) && seconds > 0 && nextScreeningWindow(windows, seconds) === null;
}

export function independentListening(record: Record<string, unknown>) {
    if (
        record.role !== 'independent' ||
        record.heardAudio !== true ||
        record.sawFrames !== true ||
        typeof record.priorExposure !== 'boolean'
    )
        return false;
    const filled = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
    if (![record.reviewer, record.model, record.verdict, record.limitations].every(filled)) return false;
    if (
        ![record.strengths, record.weaknesses, record.recommendations].every(
            (items) => Array.isArray(items) && items.length && items.every(filled),
        )
    )
        return false;
    const scores = record.scores as Record<string, unknown> | undefined;
    return (
        !!scores &&
        (Number.isFinite(scores.sound) || Number.isFinite(scores.performances)) &&
        Object.values(scores).every(
            (score) => score === null || (typeof score === 'number' && score >= 1 && score <= 5),
        )
    );
}

export function screeningEvidence(directory: string, production: Production, root = 'exports/studio') {
    function load(name: string) {
        const file = join(directory, name);
        if (!existsSync(file)) return;
        try {
            const record = JSON.parse(readFileSync(file, 'utf8'));
            if ((record?.role === 'producer') !== (name === 'producer.json')) return;
            if (record?.productionPath !== root + '/' + production.asset + '.mp4') return;
            const legacy = name === 'independent.json' && !record.hash && record.scores?.performances === null;
            if (!legacy && (!production.sha256 || record.hash !== production.sha256)) return;
            if (!legacy && !coversMovie(record.windows, production.seconds)) return;
            if (!record.windows?.length || !record.verdict || !record.limitations || !record.scores) return;
            const visual = legacy || name === 'visual-only.json';
            if (!visual && name !== 'producer.json' && !independentListening(record)) return;
            if (visual && ['performances', 'sound', 'sync'].some((key) => record.scores[key] != null)) return;
            if (!visual && !['performances', 'sound'].some((key) => Number.isFinite(record.scores[key]))) return;
            const suggestions = [record.recommendations].flat().filter((value) => typeof value === 'string');
            return {
                visual,
                legacy,
                priorExposure: record.priorExposure,
                verdict: String(record.verdict),
                limitations: String(record.limitations),
                recommendations: suggestions,
                weaknesses: [record.weaknesses].flat().filter((value) => typeof value === 'string'),
                clockMismatch: Date.parse(record.reviewedAtUtc) > statSync(file).mtimeMs + 60000,
            };
        } catch {
            // A reviewer may still be writing. Recheck on the next poll.
            return;
        }
    }
    const original = load('independent.json');
    const visualReview = load('visual-only.json') ?? (original?.visual ? original : undefined);
    const review = load('audiovisual.json') ?? (original?.visual ? undefined : original);
    // Producer notes never satisfy an independent ticket, even with complete coverage.
    return { review, visualReview, producer: load('producer.json') };
}

// Selected scenes and unscored listening notes are useful for discovery, but
// cannot establish full coverage, sound assessment or an independent verdict.
export function producerObservation(directory: string, production: Production, root = 'exports/studio') {
    const path = join(directory, 'producer.json');
    if (!existsSync(path) || !production.sha256 || !Number.isFinite(production.seconds)) return;
    try {
        const note = JSON.parse(readFileSync(path, 'utf8'));
        if (
            note.role !== 'producer' ||
            note.hash !== production.sha256 ||
            note.productionPath !== root + '/' + production.asset + '.mp4' ||
            !Array.isArray(note.windows) ||
            !note.windows.length ||
            typeof note.verdict !== 'string' ||
            !note.verdict.trim() ||
            typeof note.limitations !== 'string' ||
            !note.limitations.trim()
        )
            return;
        const windows: string[] = note.windows;
        for (const window of windows) {
            if (typeof window !== 'string') return;
            const match = /^\s*(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*s?\s*$/.exec(window);
            if (!match || Number(match[2]) <= Number(match[1]) || Number(match[2]) > production.seconds + 0.1) return;
        }
        return { windows, verdict: String(note.verdict), limitations: String(note.limitations) };
    } catch {
        return;
    }
}
