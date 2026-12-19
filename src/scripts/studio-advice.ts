import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface Event {
    type: string;
    seq: number;
    visibility?: { scope: string };
    data: {
        playerId?: string;
        text?: string;
        ballot?: string;
        voterId?: string;
        choice?: string;
        counts?: Record<string, number>;
    };
}

function recommendation(text: string, seats: string[]) {
    const line = text.replaceAll('’', "'")
        .replace(/\b(?:said|says|asked|told)\s+["“']?(?:vote together|don't split|vote (?:for )?[\w-]+)/gi, '')
        .replace(/\b(?:don't|never|do not) (?:spread|split|scatter) (?:the |our |your )?votes\b/gi, 'vote together').replace(/\bdon't split\b/gi, 'vote together');
    if (/\b(?:vote together|stick together|unite|consolidate)\b/i.test(line)) return 'together';
    if (/\b(?:spread|split|scatter) (?:the |your |our )?votes\b/i.test(line)) return 'spread';
    for (const match of line.matchAll(/\bvote (?:for )?([a-z0-9-]+)/gi)) {
        if (/\b(?:don't|not|never)\s*$/i.test(line.slice(0, match.index))) continue;
        const seat = seats.find(id => id.toLowerCase() === match[1].toLowerCase());
        if (seat) return seat;
    }
}

// Require a complete, reconciled ballot. Suppressed votes could turn a tie into a majority.
export function adviceLeads(events: Event[], seats: string[]) {
    const audience = events.filter(event => event.visibility?.scope === 'public');
    const votes = audience.filter(event => event.type === 'vote.cast' && event.data.ballot === 'final');
    const tally = audience.find(event => event.type === 'vote.tallied' && event.data.ballot === 'final');
    if (!tally?.data.counts || !seats.length || votes.length !== seats.length ||
        seats.some(id => votes.filter(vote => vote.data.voterId === id).length !== 1) ||
        votes.some(vote => !seats.includes(vote.data.choice ?? '') || vote.seq >= tally.seq)) return null;
    const counts = new Map(seats.map(id => [id, votes.filter(vote => vote.data.choice === id).length]));
    if (seats.some(id => counts.get(id) !== (tally.data.counts?.[id] ?? 0)) ||
        Object.keys(tally.data.counts).some(id => !counts.has(id))) return null;
    const peak = Math.max(...counts.values());
    const leaders = seats.filter(id => counts.get(id) === peak);
    const first = Math.min(...votes.map(vote => vote.seq));
    const leads = [];
    for (const event of audience) {
        const speaker = event.data.playerId;
        if (event.type !== 'player.spoke' || !speaker || !counts.has(speaker) || event.seq >= first) continue;
        const advice = recommendation(event.data.text ?? '', seats);
        if (!advice || peak < 2) continue;
        const tied = leaders.length > 1;
        const targeted = leaders.includes(speaker);
        if (advice === 'together' ? !tied : !targeted || leaders.includes(advice)) continue;
        leads.push({speaker, advice, statement:event.seq, leaders, peak, tally:tally.seq,
            ballots:votes.map(vote => vote.seq), targeted, tied,
            score: Number(targeted) * 2 + Number(!tied) + peak / seats.length});
    }
    return leads.sort((a,b) => b.score - a.score || b.statement - a.statement);
}

// A hindsight comparison only. Players could not see the other simultaneous
// ballots when choosing, and a team winning doesn't imply a sound decision.
export function matchingVoteAlternative(events:Event[], seats:string[], voter:string, partner:string) {
    if (!seats.includes(voter) || !seats.includes(partner) || new Set(seats).size!==seats.length) return null;
    const leads = adviceLeads(events,seats);
    if (!leads) return null;
    const audience = events.filter(event=>event.visibility?.scope==='public');
    const ballots = audience.filter(event=>event.type==='vote.cast' && event.data.ballot==='final');
    if (ballots.some(event=>event.data.voterId===event.data.choice)) return null;
    const original = ballots.find(event=>event.data.voterId===voter)!;
    const other = ballots.find(event=>event.data.voterId===partner)!;
    if (other.data.choice===voter || original.data.choice===other.data.choice) return null;
    const count = (match:boolean) => {
        const choices = ballots.map(event=>match && event===original ? other.data.choice : event.data.choice);
        const counts = seats.map(name=>choices.filter(choice=>choice===name).length);
        const peak = Math.max(...counts);
        return {
            counts:Object.fromEntries(seats.map((name,index)=>[name,counts[index]])),
            eliminated:seats.filter((_,index)=>peak>=2 && counts[index]===peak),
        };
    };
    return {
        voter,partner,original:original.data.choice,alternative:other.data.choice,
        ballots:ballots.map(event=>event.seq),actual:count(false),ifMatched:count(true),
    };
}

// Deliberately abstain on reported speech, groups and ambiguous pronouns.
// A table-wide tie alone says nothing about whether a requested pair split.
export function directedSplits(events:Event[], seats:string[]) {
    const findings = [];
    for (const lead of adviceLeads(events,seats) ?? []) {
        if (lead.advice!=='together') continue;
        const statement = events.find(event=>event.seq===lead.statement && event.visibility?.scope==='public');
        const request = /(?:^|[.!?]\s+)([\w-]+),\s+(?:we|let['’]s)\s+(?:vote|stick) together[.!]/i
            .exec(statement?.data.text ?? '');
        if (!request) continue;
        const partner = seats.find(name=>name.toLowerCase()===request[1].toLowerCase());
        if (!partner) continue;
        const comparison = matchingVoteAlternative(events,seats,lead.speaker,partner);
        if (comparison) findings.push({statement:lead.statement,...comparison});
    }
    return findings;
}

export function scanAdvice(directory: string) {
    const selector = createHash('sha256').update(readFileSync(import.meta.filename)).digest('hex');
    const rows = [];
    for (const name of readdirSync(directory).sort()) {
        if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
        const body = readFileSync(join(directory, name));
        const game = JSON.parse(body.toString('utf8'));
        if (game.gameType !== 'onuw' || game.id + '.json' !== name ||
            !game.seats?.length || game.seats.some((seat: {provider:string}) => seat.provider === 'demo')) continue;
        const seats = game.seats.map((seat:{id:string}) => seat.id);
        const leads = adviceLeads(game.events,seats);
        const splits = directedSplits(game.events,seats);
        rows.push({ source:String(game.id), hash:createHash('sha256').update(body).digest('hex'), leads, splits });
    }
    return {selector, rows};
}
