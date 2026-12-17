import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, mkdirSync, writeFileSync, unlinkSync, readFileSync, renameSync } from 'node:fs';

const root = 'exports/studio/';
export const cards = [1, 2, 3, 4, 5];
export interface Round {
    prize: number;
    pot: number;
    moves: number[];
    scores: number[];
}
export function settle(prize: number, moves: number[], history: Round[], deck = cards, equal = false): Round {
    assert(history.length < 5);
    assert(equal ? prize === 1 : cards.includes(prize) && !history.some((r) => r.prize === prize));
    assert.equal(moves.length, 2);
    moves.forEach((card, i) => assert(deck.includes(card) && !history.some((r) => r.moves[i] === card)));
    const last = history.at(-1);
    const pot = prize + (last && last.moves[0] === last.moves[1] ? last.pot : 0);
    const scores = last ? [...last.scores] : [0, 0];
    if (moves[0] !== moves[1]) scores[moves[0] > moves[1] ? 0 : 1] += pot;
    return { prize, pot, moves: [...moves], scores };
}
export function requestFor(seat: number, prize: number, history: Round[], seed: number, deck = cards, equal = false) {
    const hands = [seat, 1 - seat].map((i) => deck.filter((c) => !history.some((r) => r.moves[i] === c)));
    const style =
        seat === 0
            ? 'Play aggressively. Try to grab an early lead.'
            : 'Play patiently. Save strength for expensive prizes.';
    const last = history.at(-1);
    const pot = prize + (last && last.moves[0] === last.moves[1] ? last.pot : 0);
    const log = history
        .map((r) => 'You played ' + r.moves[seat] + ', rival played ' + r.moves[1 - seat] + ', pot ' + r.pot)
        .join('. ');
    return {
        seed,
        temperature: 0.85,
        choices: hands[0],
        prompt: [
            'Win a five-round card game. Highest score wins. Both play simultaneously. Higher card wins the pot. Each card is used once.',
            'Ties carry the pot to next round. A final tie discards the last pot. ' +
                (equal ? 'Every new prize is one point.' : 'Prizes 1 through 5 appear once in unknown order.'),
            style + (deck.length === 6 ? ' Leave one card unused.' : ''),
            log,
            'Your score ' + (last?.scores[seat] ?? 0) + ', rival ' + (last?.scores[1 - seat] ?? 0) + '.',
            'Your cards: ' + hands[0].join(', ') + '. Rival cards: ' + hands[1].join(', ') + '.',
            'New prize ' + prize + '. Pot now worth ' + pot + '. Output only the digit of your chosen card.',
        ].join(' '),
    };
}
export async function play(series?: number) {
    const folder = root + 'five/';
    mkdirSync(folder, { recursive: true });
    const lock = root + 'worker.lock';
    if (existsSync(root + 'STOP')) throw Error('Studio paused');
    if (series !== undefined) {
        assert(Number.isInteger(series) && series > 0 && series <= 999);
        assert.equal(readFileSync(lock, 'utf8').trim(), String(process.pid));
        if ([0, 1, 2].every((i) => existsSync(folder + 'series-' + series + '-' + i + '.json'))) return;
    } else writeFileSync(lock, String(process.pid), { flag: 'wx' });
    const child = spawn('tts-server/.venv/Scripts/python.exe', ['studio/card-model.py'], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'inherit'],
    });
    const timeout = setTimeout(() => child.kill(), 180000);
    const responses = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    try {
        const prizeOrders = [
            [2, 4, 1, 5, 3],
            [1, 3, 5, 2, 4],
            [4, 2, 3, 1, 5],
        ];
        for (const [match, prizes] of prizeOrders.entries()) {
            const equal = process.argv.includes('--equal');
            const spare = series !== undefined || equal || process.argv.includes('--spare');
            const deck = spare ? [...cards, 6] : cards;
            const path =
                folder +
                (series ? 'series-' + series + '-' : equal ? 'equal-' : spare ? 'spare-' : 'game-') +
                match +
                '.json';
            if (existsSync(path)) continue;
            const history: Round[] = [];
            const requests = [];
            for (const prize of equal ? [1, 1, 1, 1, 1] : prizes) {
                const moves: number[] = [];
                for (const seat of [0, 1]) {
                    if (existsSync(root + 'STOP')) throw Error('Cancelled');
                    const request = requestFor(
                        seat,
                        prize,
                        history,
                        60291 + (series ?? 0) * 30 + match * 10 + history.length * 2 + seat,
                        deck,
                        equal,
                    );
                    requests.push(request);
                    child.stdin.write(JSON.stringify(request) + '\n');
                    const reply = await responses.next();
                    if (reply.done) throw Error('Model stopped before choosing');
                    moves.push(JSON.parse(reply.value).card);
                }
                history.push(settle(prize, moves, history, deck, equal));
            }
            writeFileSync(
                path + '.tmp',
                JSON.stringify({ model: 'Qwen2.5-1.5B-Instruct', match, deck, history, requests }, null, 2),
                { flag: 'w' },
            );
            renameSync(path + '.tmp', path);
            console.log(match, history);
        }
    } finally {
        child.stdin.end();
        if (child.exitCode === null) await new Promise((resolve) => child.once('close', resolve));
        clearTimeout(timeout);
        if (series === undefined) unlinkSync(lock);
    }
}
if (process.argv[1]?.endsWith('studio-five.ts')) await play();
