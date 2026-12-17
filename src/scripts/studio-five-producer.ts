import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { play, settle, type Round } from './studio-five.ts';

const root = 'exports/studio/five/';
const deck = [1, 2, 3, 4, 5, 6];
const teams = ['Blue', 'Gold'];

function remaining(history: Round[], seat: number) {
    return deck.filter((card) => !history.some((r) => r.moves[seat] === card));
}

// Enumerate the legal last plays using only the information before the reveal.
export function possibleWinners(history: Round[], prize: number) {
    const outcomes = new Set<number>();
    for (const a of remaining(history, 0))
        for (const b of remaining(history, 1)) {
            const { scores } = settle(prize, [a, b], history, deck);
            outcomes.add(Math.sign(scores[0] - scores[1]));
        }
    return [...outcomes];
}
export function evidence(history: Round[]) {
    assert.equal(history.length, 5);
    history.forEach((r, i) => assert.deepEqual(r, settle(r.prize, r.moves, history.slice(0, i), deck)));
    const outcomes = possibleWinners(history.slice(0, 4), history[4].prize);
    const leads = history.map((r) => Math.sign(r.scores[0] - r.scores[1])).filter(Boolean);
    const changes = leads.filter((leader, i) => i > 0 && leader !== leads[i - 1]).length;
    const ties = history.filter((r) => r.moves[0] === r.moves[1]).length;
    return { bothCanWin: outcomes.includes(1) && outcomes.includes(-1), outcomes, changes, ties };
}

export function callMatch(history: Round[], analysis: boolean) {
    const lines: string[] = [];
    for (const [i, r] of history.entries()) {
        const before = history.slice(0, i);
        const previous = before.at(-1);
        const carry = r.pot - r.prize;
        const hands = [remaining(before, 0), remaining(before, 1)];
        const high = hands.map((cards) => Math.max(...cards));
        const advantage = high[0] > high[1] ? 0 : 1;
        let setup = carry
            ? 'The pot climbs to ' + r.pot + '.'
            : r.pot === 1
              ? 'One point.'
              : r.pot + ' points up for grabs.';
        if (i === 0) setup = 'Two copies of the same AI. Higher card wins. Use each card once.';
        else if (i === 4) {
            const outcomes = possibleWinners(before, r.prize);
            if (outcomes.includes(1) && outcomes.includes(-1)) setup = 'Last bid. Either side can still win.';
            else if (outcomes.length === 1 && outcomes[0] !== 0)
                setup = teams[outcomes[0] > 0 ? 0 : 1] + ' has clinched it. One hand left.';
            else setup = 'Last hand. A tie burns the pot.';
        }
        if (analysis && i > 0 && i < 4) {
            if (high[0] !== high[1])
                setup = teams[advantage] + ' still has the ' + high[advantage] + '. Nothing beats it.';
            else if (previous && carry) setup = 'That tie just made this worth ' + r.pot + ' points.';
            else setup = 'Both still have a ' + high[0] + '. Who spends it first?';
        }
        const [a, b] = r.moves;
        const winner = a > b ? 0 : 1;
        const points = r.pot === 1 ? 'one point' : r.pot + ' points';
        let result =
            a === b
                ? 'Two ' + ['', 'ones', 'twos', 'threes', 'fours', 'fives', 'sixes'][a] + '. Carry it over.'
                : teams[winner] + ' takes ' + points + '.';
        if (i === 4) {
            const diff = r.scores[0] - r.scores[1];
            result =
                (a === b ? 'A tie! The pot disappears. ' : '') +
                (diff === 0
                    ? 'They finish level.'
                    : teams[diff > 0 ? 0 : 1] +
                      ' wins, ' +
                      Math.max(...r.scores) +
                      ' to ' +
                      Math.min(...r.scores) +
                      '.');
        } else if (
            a !== b &&
            previous &&
            previous.scores[winner] < previous.scores[1 - winner] &&
            r.scores[winner] > r.scores[1 - winner]
        ) {
            result = teams[winner] + ' takes ' + points + ' and steals the lead!';
        }
        lines.push(setup, result);
    }
    return lines;
}

export function decisiveCard(history: Round[]) {
    assert.equal(history.length, 4);
    const hands = [remaining(history, 0), remaining(history, 1)];
    const high = hands.map((hand) => Math.max(...hand));
    if (high[0] === high[1]) return null;
    const seat = high[0] > high[1] ? 0 : 1;
    return { seat, card: high[seat], opposing: high[1 - seat] };
}

// Swap the seats for the entire game, never independently within a round.
export function matchPattern(history: Round[]) {
    const views = [0, 1].map((seat) =>
        JSON.stringify(history.map((round) => [round.prize, round.moves[seat], round.moves[1 - seat]])),
    );
    return views.sort()[0];
}

// Only describe consecutive public results. Neither seat knew the next prize.
export function spendingCall(previous: Round, current: Round) {
    const seat = previous.moves.indexOf(6);
    if (seat < 0 || previous.pot !== 1 || previous.moves[1 - seat] === 6) return null;
    if (current.pot < 4 || current.moves[seat] >= current.moves[1 - seat]) return null;
    return teams[seat] + ' spent a six on one point. ' + teams[1 - seat] + ' just took ' + current.pot + '!';
}

// Only schedule this story when publicly played cards show a genuine tradeoff.
// The final hand must still be competitive. Never select based on who won it.
export function strategyStory(history: Round[]) {
    if (history.length !== 5) return;
    const opening = history.slice(0, 2);
    const [blue, gold] = opening[1].scores;
    if (blue < 4 || gold !== 0 || opening[1].moves[0] !== 6) return;
    if (!remaining(opening, 1).includes(6)) return;
    const beforeFinal = history.slice(0, 4);
    const outcomes = possibleWinners(beforeFinal, history[4].prize);
    const last = decisiveCard(beforeFinal);
    if (!outcomes.includes(-1) || !outcomes.includes(1) || last?.seat !== 1) return;
    if (history[3].scores[0] <= history[3].scores[1]) return;
    return { lead: blue, ...last };
}

export function seriesPlan(series: number) {
    assert(Number.isInteger(series) && series >= 1 && series <= 999);
    const batch = 'series-' + series;
    const archive = root + batch + '/prior.json';
    const prior: string[] = existsSync(archive) ? JSON.parse(readFileSync(archive, 'utf8')) : [];
    const games = [0, 1, 2].map((index) => {
        const source = batch + '-' + index;
        const record = JSON.parse(readFileSync(root + source + '.json', 'utf8'));
        assert.equal(record.model, 'Qwen2.5-1.5B-Instruct');
        assert.deepEqual(record.deck, deck);
        const pattern = matchPattern(record.history);
        return {
            source,
            history: record.history as Round[],
            pattern,
            repeat: prior.includes(pattern),
            ...evidence(record.history),
        };
    });
    games.sort(
        (a, b) =>
            Number(b.bothCanWin) - Number(a.bothCanWin) ||
            Number(a.repeat) - Number(b.repeat) ||
            b.changes - a.changes ||
            b.ties - a.ties,
    );
    const chosen = games[0];
    const calls = callMatch(chosen.history, false);
    const lines = [...calls];
    const alternate = callMatch(chosen.history, true).map((line, i) => {
        if (line === calls[i]) return i;
        return lines.push(line) - 1;
    });
    const close = [...alternate];
    const last = chosen.bothCanWin ? decisiveCard(chosen.history.slice(0, 4)) : null;
    if (last && chosen.bothCanWin) {
        // Avoid repeating the "nothing beats it" call directly before the last bid.
        close[6] = 6;
        const { seat, card, opposing } = last;
        const scores = chosen.history[3].scores;
        const stakes = scores[seat] < scores[1 - seat] ? 'trails' : 'can win';
        close[8] =
            lines.push(
                teams[seat] +
                    ' ' +
                    stakes +
                    '. ' +
                    teams[1 - seat] +
                    ' can only go as high as ' +
                    opposing +
                    '. Does ' +
                    teams[seat] +
                    ' play the ' +
                    card +
                    '?',
            ) - 1;
    }
    const finish = [...close];
    // A repeated prediction gives away the next beat. Revert to the price of the hand.
    for (const i of [4, 6]) {
        if (lines[finish[i]].endsWith('Nothing beats it.') && lines[finish[i - 2]].endsWith('Nothing beats it.'))
            finish[i] = i;
    }
    const callback = [...finish];
    // Preserve the final score call and append takes so earlier cuts remain reproducible.
    for (let round = 1; round < chosen.history.length - 1; round++) {
        const line = spendingCall(chosen.history[round - 1], chosen.history[round]);
        if (line) callback[round * 2 + 1] = lines.push(line) - 1;
    }
    const strategy = [...finish];
    const story = series >= 4 && strategyStory(chosen.history);
    if (story) {
        strategy[0] =
            lines.push('Same AI. Blue wants an early lead. Gold saves the big cards. Higher card wins. No repeats.') -
            1;
        strategy[3] = lines.push('Blue leads ' + story.lead + ' to nothing. But there goes the six.') - 1;
        strategy[4] = lines.push('Gold still has a six. Is it time?') - 1;
        strategy[8] = lines.push('Gold trails. One hand left. That ' + story.card + ' beats everything Blue has.') - 1;
        const [blue, gold] = chosen.history[4].scores;
        if (gold > blue) {
            strategy[9] = lines.push('From ' + story.lead + ' down, Gold wins ' + gold + ' to ' + blue + '!') - 1;
        }
    }
    const script = {
        seed: 71000 + series * 20,
        voices: { host: ['aiden', 'English. Lively sports commentator, quick and clear.'] },
        lines: lines.map((text) => ['host', text, 0.12, text.includes('!') ? 'Excited.' : 'Natural, concise.']),
    };
    return { batch, source: chosen.source, games, script, alternate, close, finish, callback, last, strategy, story };
}

export async function prepareSeries(series: number) {
    await play(series);
    // Freeze what was previously selected so resuming a partial render cannot change the match.
    const archive = root + 'series-' + series + '/prior.json';
    if (series >= 3 && !existsSync(archive)) {
        const prior = new Set<string>();
        for (let i = 1; i < series; i++) {
            const path = root + 'series-' + i + '/selection.json';
            if (existsSync(path)) prior.add(matchPattern(JSON.parse(readFileSync(path, 'utf8'))[0].history));
        }
        mkdirSync(root + 'series-' + series, { recursive: true });
        writeFileSync(archive, JSON.stringify([...prior]), { flag: 'wx' });
    }
    const plan = seriesPlan(series);
    const folder = root + plan.batch + '/';
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + 'selection.json', JSON.stringify(plan.games, null, 2));
    const spec = JSON.stringify(plan.script, null, 2);
    const cached =
        existsSync(folder + 'script.json') &&
        readFileSync(folder + 'script.json', 'utf8') === spec &&
        existsSync(folder + 'takes.json');
    if (cached) {
        // An interrupted recording can leave the new script beside the preceding take list.
        const { takes } = JSON.parse(readFileSync(folder + 'takes.json', 'utf8'));
        if (
            takes.length === plan.script.lines.length &&
            plan.script.lines.every((line, i) => {
                const take = takes[i];
                return (
                    take.text === line[1] &&
                    take.seed === plan.script.seed + i &&
                    /^[a-f0-9]{16}\.wav$/.test(take.file) &&
                    existsSync(folder + take.file)
                );
            })
        )
            return;
    }
    writeFileSync(folder + 'script.json', spec);
    execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', plan.batch], {
        timeout: 300000,
        windowsHide: true,
        env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
    });
}
