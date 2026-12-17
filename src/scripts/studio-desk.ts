import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spyLead } from './studio-spy-leads.ts';

interface GameEvent {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        playerId?: string;
        voterId?: string;
        role?: string;
        to?: string;
        text?: string;
        reason?: string;
        choice?: string;
        ballot?: string;
        label?: string;
        team?: string;
        winningTeams?: string[];
    };
}

interface Cycle {
    started: string;
    finished?: string;
    stage: string;
    source?: string;
    id: string;
    asset: string;
    workerSeconds?: number;
    seconds?: number;
    costUSD?: number;
    review?: { verdict: string };
    visualReview?: { verdict: string; recommendations: string[]; legacy: boolean };
}

export interface Lead {
    format: 'election' | 'defense';
    finalRole: string;
    source: string;
    premise: string;
    evidence: number[];
    line: string;
    test: string;
    impact: number;
}

/** Only public information enters the brief. Role reveals are retrospective evidence. */
export function discoverDissent(source: string, events: GameEvent[]): Lead[] {
    const publicEvents = events.filter((event) => event.visibility.scope === 'public');
    const ending = publicEvents.find((event) => event.type === 'game.ended');
    const votes = publicEvents.filter((event) => event.type === 'vote.cast');
    const last = votes.at(-1);
    if (!ending || !last || ending.seq <= last.seq || !last.data.ballot) return [];
    const ballot = votes.filter((event) => event.data.ballot === last.data.ballot);
    if (ballot.length < 3 || new Set(ballot.map((event) => event.data.voterId)).size !== ballot.length) return [];
    const choices = [...new Set(ballot.map((event) => event.data.choice))];
    if (choices.length !== 2) return [];
    const lone = ballot.find((vote) => ballot.filter((other) => other.data.choice === vote.data.choice).length === 1);
    if (!lone?.data.voterId) return [];
    const majority = ballot.find((event) => event !== lone)!.data.choice;
    const election = last.data.ballot.startsWith('election-');
    if (election && (majority !== 'Ja!' || lone.data.choice !== 'Nein')) return [];
    const speaker = lone.data.voterId;
    const speech = publicEvents.filter(
        (event) =>
            event.seq < ballot[0].seq && ['player.spoke', 'player.reacted'].includes(event.type) && event.data.text,
    );
    const objection = speech.filter((event) => event.data.playerId === speaker).at(-1);
    if (!objection?.data.text) return [];
    const nomination = speech
        .filter((event) => event.data.to && event.data.label === 'nominates ' + event.data.to)
        .at(-1);
    const subject = election ? nomination?.data.to : majority;
    if (!subject || (!election && speaker !== subject)) return [];
    const reveal = publicEvents.find(
        (event) =>
            event.type === 'player.revealed' &&
            event.data.playerId === subject &&
            event.seq > last.seq &&
            event.seq < ending.seq,
    );
    if (!reveal?.data.role || !reveal.data.team || !ending.data.winningTeams) return [];
    if (
        election &&
        (!nomination ||
            nomination.seq >= objection.seq ||
            objection.data.to !== nomination.data.playerId ||
            !ending.data.reason?.includes('(' + subject + ') was elected Chancellor'))
    )
        return [];
    const won = ending.data.winningTeams.includes(reveal.data.team);
    const premise = election
        ? speaker + ' alone voted against ' + subject + '. The new Chancellor was ' + reveal.data.role + '.'
        : subject +
          ' was the only player outside a ' +
          (ballot.length - 1) +
          '–1 majority against them. Their final role was ' +
          reveal.data.role +
          '.';
    return [
        {
            format: election ? 'election' : 'defense',
            finalRole: reveal.data.role,
            source,
            premise,
            line: objection.data.text,
            evidence: [
                ...(election ? [nomination!.seq] : []),
                objection.seq,
                ...ballot.map((event) => event.seq),
                reveal.seq,
                ending.seq,
            ],
            test: election
                ? 'Play the nomination as a job interview. Compare a hidden résumé with a role reveal before the interview.'
                : 'Let the accused make the closing argument. Compare an immediate reveal with a viewer verdict.',
            impact: election && won ? 9 : 7,
        },
    ];
}

export function researchDesk(cycles: Cycle[], games = 'data/games', now = Date.now()) {
    const reports = cycles.filter((cycle) => cycle.stage === 'report');
    const covered = new Set(reports.map((cycle) => cycle.source));
    // The original pilot predates per-edition cycle reports.
    if (games === 'data/games' && existsSync('exports/studio/pilot/thief.mp4')) {
        covered.add('99a292c9-3a24-4520-8f8d-a72661a726e6');
    }
    const leads: Lead[] = [];
    const spyStories = [];
    let unreadable = 0;
    for (const file of existsSync(games) ? readdirSync(games) : []) {
        if (!/^(?:[a-f0-9-]{36}|game-\d+)\.json$/.test(file)) continue;
        try {
            const game = JSON.parse(readFileSync(join(games, file), 'utf8'));
            if (file.startsWith('game-')) {
                const story = spyLead(file.slice(0, -5), game);
                if (story && !covered.has(story.source)) spyStories.push(story);
                continue;
            }
            if (
                game.id + '.json' !== file ||
                !['onuw', 'secret-hitler'].includes(game.gameType) ||
                !game.seats.length ||
                game.seats.some((seat: { provider: string }) => seat.provider === 'demo')
            )
                continue;
            leads.push(...discoverDissent(game.id, game.events));
        } catch {
            unreadable++;
        }
    }
    const ranked = leads
        .map((lead) => ({ ...lead, fresh: !covered.has(lead.source) }))
        .sort((a, b) => Number(b.fresh) - Number(a.fresh) || b.impact - a.impact);
    const recent = cycles.filter((cycle) => {
        const age = now - Date.parse(cycle.finished ?? cycle.started);
        return age >= 0 && age < 86400000;
    });
    const renders = recent.filter((cycle) => cycle.stage === 'report');
    const dates = new Map<string, { completed: number; failed: number; reviewed: number }>();
    for (const cycle of cycles) {
        const day = (cycle.finished ?? cycle.started).slice(0, 10);
        const row = dates.get(day) ?? { completed: 0, failed: 0, reviewed: 0 };
        if (cycle.stage === 'report') row.completed++;
        if (cycle.stage === 'failed') row.failed++;
        if (cycle.review) row.reviewed++;
        dates.set(day, row);
    }
    return {
        spyStories: spyStories.sort((a, b) => a.conflicts.length - b.conflicts.length || a.turns - b.turns),
        ranked,
        unreadable,
        lastDay: {
            renders: renders.length,
            failed: recent.filter((c) => c.stage === 'failed').length,
            seconds: renders.reduce((sum, c) => sum + (c.seconds ?? 0), 0),
            workerSeconds: renders.reduce((sum, c) => sum + (c.workerSeconds ?? 0), 0),
            costUSD: recent.reduce((sum, c) => sum + (c.costUSD ?? 0), 0),
        },
        pendingReviews: reports.filter((c) => !c.review).map((c) => c.id),
        visualFindings: reports
            .filter((c) => c.visualReview && !c.review)
            .map((c) => ({
                id: c.id,
                ...c.visualReview,
            })),
        history: [...dates].sort(([a], [b]) => b.localeCompare(a)),
    };
}
