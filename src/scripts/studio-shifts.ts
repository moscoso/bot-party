import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { DuelGame } from './studio-duel-search.ts';

// A change in confidence is a lead for a human or model critic. New evidence
// might justify it, or a concrete claim could still be unverified.
const tentative =
    /\b(?:unverifiable|unverified|unsure|uncertain|doubt|skeptical|maybe|unclear|might|could|guess|unproven|suspicious|possible)\b/gi;
const emphatic =
    /\b(?:concrete|proved|proof|definitely|confirmed|certain|obviously|clear|must|certainly|guaranteed|impossible|definitive|proven|absolutely|exact|trust)\b/gi;
const ignore = new Set(
    'which their would should about think because still never again other there where these those before really someone nobody everybody always every something anything claim claims claimed vote voters voting could might player after another people means myself first'.split(
        ' ',
    ),
);
const terms = (text: string) =>
    new Set((text.toLowerCase().match(/[a-z]+-\d+|[a-z]{5,}/g) ?? []).filter((word) => !ignore.has(word)));
const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w));

export function findShifts(game: DuelGame) {
    const rows = game.events.flatMap((e) => {
        const text = e.data.text,
            speaker = e.data.playerId;
        if (
            e.visibility.scope !== 'public' ||
            !['player.spoke', 'player.reacted'].includes(e.type) ||
            !text ||
            !speaker
        )
            return [];
        return [
            {
                seq: e.seq,
                speaker,
                terms: terms(text),
                weak: text.match(tentative) ?? [],
                strong: text.toLowerCase().match(emphatic) ?? ([] as string[]),
            },
        ];
    });
    const hits = [];
    for (const [i, now] of rows.entries()) {
        if (!now.strong.length) continue;
        for (const earlier of rows.slice(0, i)) {
            if (now.speaker !== earlier.speaker || !earlier.weak.length) continue;
            const shared = overlap(now.terms, earlier.terms);
            const subject = shared.filter((s) => !s.includes('-'));
            if (!subject.length) continue;
            const echo = rows
                .slice(i + 1, i + 6)
                .find(
                    (r) =>
                        r.speaker !== now.speaker &&
                        r.strong.some((s) => now.strong.includes(s)) &&
                        subject.some((s) => r.terms.has(s)),
                );
            const score =
                Number(!!echo) * 6 +
                Number(shared.length > 1) * 2 +
                Number(shared.some((s) => s.includes('-'))) * 2 +
                Math.min(3, subject.length);
            hits.push({
                speaker: now.speaker,
                before: earlier.seq,
                after: now.seq,
                response: echo?.seq ?? null,
                shared,
                score,
            });
        }
    }
    return hits.sort((a, b) => b.score - a.score || a.before - b.before);
}

export function shiftAudit() {
    const rows = [];
    for (const file of readdirSync('data/games').sort()) {
        if (!/^[a-f0-9-]{36}\.json$/.test(file)) continue;
        const input = readFileSync('data/games/' + file);
        const game = JSON.parse(input.toString());
        if (!Array.isArray(game.events)) continue;
        rows.push({ source: file, hash: createHash('sha256').update(input).digest('hex'), hits: findShifts(game) });
    }
    const code = readFileSync(new URL(import.meta.url));
    const key = createHash('sha256').update(code).update(JSON.stringify(rows)).digest('hex').slice(0, 16);
    const folder = 'exports/studio/shift-audit/' + key;
    mkdirSync(folder, { recursive: true });
    if (!existsSync(folder + '/raw.json')) {
        writeFileSync(folder + '/selector.ts', code);
        writeFileSync(folder + '/raw.json', JSON.stringify(rows, null, 2));
    }
    return { key, rows };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { key, rows } = shiftAudit();
    console.log(key);
    for (const row of rows) console.log(row.source.slice(0, 8), row.hits.length, row.hits.slice(0, 2));
}
