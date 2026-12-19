import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { missingReplies } from './studio-missing-replies.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

// A missing citation is a review lead. Edits sometimes reference their source
// through a parent film, so check the actual cut before adding a line.
export function scanReplies(root: string) {
    const available = new Set<string>();
    const voiceDir = 'data/voice';
    if (existsSync(voiceDir)) {
        for (const file of readdirSync(voiceDir)) {
            if (!/^[a-f0-9]{24}\.json$/.test(file)) continue;
            const voice = read(join(voiceDir, file));
            if (file === voice.id + '.json' && existsSync(join(voiceDir, voice.id + '.mp3')))
                available.add(voice.text);
        }
    }
    const games = new Map();
    const rows = [];
    for (const id of readdirSync(join(root, 'cycles')).sort()) {
        const report = join(root, 'cycles', id, 'report.json');
        if (!existsSync(report)) continue;
        const { source, asset, sha256 } = read(report);
        if (!/^[a-f0-9-]{36}$/.test(source) || !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(asset)) continue;
        const path = join(root, asset + '.json');
        const record = join('data/games', source + '.json');
        if (!existsSync(path) || !existsSync(record)) continue;
        if (!games.has(source)) games.set(source, read(record));
        const game = games.get(source);
        const film = read(path);
        if (game.id !== source || film.source !== source) continue;
        const references = [film.timeline, film.cues, film.lines].filter(Array.isArray).flat();
        const included = references.map((c) => c?.seq ?? c?.eventId).filter(Number.isInteger);
        if (!included.length) continue;
        const leads = missingReplies(game.events, included).map((lead) => ({
            ...lead,
            cached: available.has(lead.text),
        }));
        rows.push({ id, source, sha256, included, leads });
    }
    return rows;
}

export function shortlist(rows: ReturnType<typeof scanReplies>) {
    const selected = new Set<string>();
    return rows
        .flatMap((row) => row.leads.map((lead) => ({ ...lead, source: row.source, id: row.id })))
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
        .filter((lead) => {
            if (!lead.cached || lead.score < 3 || selected.has(lead.source)) return false;
            selected.add(lead.source);
            return true;
        });
}
