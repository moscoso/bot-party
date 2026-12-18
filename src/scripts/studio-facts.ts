// Post-screening only. Return a small public record rather than dumping source game JSON.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { verifyMidway } from './studio-midway.ts';

const ticket = process.argv[2];
assert(/^blind-[0-9a-f]{20}$/.test(ticket), 'Use the completed blind ticket after recording audience notes.');
const screen = JSON.parse(
    execFileSync(process.execPath, ['src/scripts/studio-screen.ts', ticket, '--reveal'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 30000,
    }),
);
const asset = screen.productionPath.slice('exports/studio/'.length, -4);
const film = JSON.parse(readFileSync('exports/studio/' + asset + '.json', 'utf8'));
assert(/^[a-z0-9-]+$/.test(film.source));
const game = JSON.parse(readFileSync('data/games/' + film.source + '.json', 'utf8'));
let evidence;
if (asset.startsWith('match/midway-')) {
    verifyMidway(film, game, asset);
    evidence = {
        turns: game.turns.map(
            (turn: { asker: string; target: string; question: string; answer: string }, index: number) => ({
                number: index + 1,
                asker: turn.asker,
                target: turn.target,
                question: turn.question,
                answer: turn.answer,
            }),
        ),
        location: film.location,
        spy: film.spy,
        winner: game.winner,
        endReason: game.endReason,
        limitation:
            'Legacy record. Host commentary is editorial. The exact incorrect guess is not established by the ending label.',
    };
} else if (Array.isArray(game.events)) {
    const references = new Set([
        ...(film.references ?? []),
        ...(film.hostEvents ?? []),
        ...film.timeline.map((cue: { seq?: number }) => cue.seq),
    ]);
    const allowed = new Set([
        'vote.cast',
        'game.ended',
        'player.revealed',
        'secret-hitler.policy',
        'secret-hitler.execution',
    ]);
    const facts = [];
    for (const event of game.events) {
        if (event.visibility?.scope !== 'public') continue;
        if (event.type === 'player.spoke' && references.has(event.seq)) {
            facts.push({ seq: event.seq, speaker: event.data.playerId, text: event.data.text });
        } else if (allowed.has(event.type) && (references.has(event.seq) || event.type !== 'secret-hitler.policy')) {
            const { voterId, choice, playerId, role, detail, winningTeams, liberal, fascist, target, president } =
                event.data;
            facts.push({
                seq: event.seq,
                type: event.type,
                voterId,
                reason: event.type === 'vote.cast' && references.has(event.seq) ? event.data.reason : undefined,
                choice,
                playerId,
                role,
                detail,
                winningTeams,
                liberal,
                fascist,
                target,
                president,
            });
        }
    }
    evidence = {
        facts,
        limitation: 'Public event subset. Compare with the screening. Dialogue claims are not necessarily true.',
    };
} else throw Error('Unsupported source format. Check public events manually after reveal.');
console.log(JSON.stringify({ ...screen, source: film.source, evidence }, null, 2));
