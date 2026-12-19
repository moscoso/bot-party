import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { recurringTargets } from './studio-targets.ts';

interface Event {
    type: string;
    visibility?: { scope: string };
    seq: number;
    data: Omit<Parameters<typeof recurringTargets>[0][number], 'seq'>;
}

export function publicRetries(events: Event[]) {
    const audience = events.filter(event => event.visibility?.scope === 'public');
    if (!audience.some(event => event.type === 'codenames.result')) return null;
    const turns = audience.filter(event => event.type === 'codenames.turn');
    if (!turns.length || turns.some(({data}) => !Array.isArray(data?.intended))) return null;
    return recurringTargets(turns.map(({seq, data}) => ({ ...data, seq })));
}

export function scanRetries(directory: string) {
    const hash = (body: Buffer) => createHash('sha256').update(body).digest('hex');
    const selector = hash(readFileSync(new URL('./studio-targets.ts', import.meta.url)));
    const rows = readdirSync(directory).filter(name => /^[a-f0-9-]{36}\.json$/.test(name)).flatMap(name => {
        const body = readFileSync(join(directory, name));
        const game = JSON.parse(body.toString('utf8'));
        if (game.gameType !== 'codenames' || name !== game.id + '.json' ||
            !game.seats?.length || game.seats.some((seat: {provider: string}) => seat.provider === 'demo')) return [];
        return [{
            source: String(game.id),
            development: game.id === '93535607-2226-497a-b468-5d8397b54e7f',
            digest: hash(body),
            ranked: publicRetries(game.events),
        }];
    });
    return { selector, rows };
}

