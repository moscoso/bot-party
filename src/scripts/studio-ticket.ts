import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { changesOfPartner } from './studio-partners.ts';

const root = 'exports/studio';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const baseline = 'archive/chefs-partner';
const ballotFrames = 66;
const fps = 24;

interface Cue {
    index: number;
    role: string;
    seq?: number;
    text: string;
    start: number;
    duration: number;
}
interface Ballot {
    ja: string[];
    nein: string[];
}

export function voterChanges(before: Ballot, after: Ballot) {
    const voters = [...after.ja, ...after.nein].sort();
    assert.equal(new Set(voters).size, voters.length);
    assert.deepEqual([...before.ja, ...before.nein].sort(), voters);
    return voters.map((name) => ({ name, previous: before.ja.includes(name), current: after.ja.includes(name) }));
}

// A producer's observation may open an experiment. It never supplies a command
// or counts as a vote for either version.
export function ticketTrials(directory = root) {
    const folder = join(directory, 'cycles', 'chefs-partner');
    const report = join(folder, 'report.json'),
        notes = join(folder, 'producer.json');
    if (!existsSync(report) || !existsSync(notes)) return [];
    const parent = read(report),
        review = read(notes);
    if (
        parent.asset !== baseline ||
        review.role !== 'producer' ||
        review.hash !== parent.sha256 ||
        !Array.isArray(review.weaknesses) ||
        !review.weaknesses.some((s: unknown) => typeof s === 'string' && /same chancellor.*sounds like/i.test(s))
    )
        return [];
    const follow = [];
    const cycle = join(directory, 'cycles', 'ticket-switch');
    const prior = join(cycle, 'report.json'),
        probe = join(cycle, 'holds.json');
    if (existsSync(prior) && existsSync(probe)) {
        const outcome = read(prior),
            holds = read(probe);
        if (
            outcome.asset === 'archive/ticket-switch' &&
            holds.asset === outcome.asset &&
            holds.hash === outcome.sha256 &&
            holds.probe === 'quiet-hold-v1' &&
            Array.isArray(holds.windows) &&
            holds.windows.some(
                (w: { start: number; end: number }) => Math.min(w.end, 26.42) - Math.max(w.start, 23.66) >= 1.75,
            )
        ) {
            follow.push({
                id: 'ticket-turn',
                asset: 'archive/ticket-turn',
                impact: 49,
                after: 'ticket-switch',
                hypothesis:
                    'Use the measured quiet hold to separate the earlier and current results. Reveal all five new votes together.',
            });
        }
    }
    const turn = join(directory, 'cycles', 'ticket-turn');
    if (existsSync(join(turn, 'report.json')) && existsSync(join(turn, 'producer.json'))) {
        const record = read(join(turn, 'report.json'));
        const critique = read(join(turn, 'producer.json'));
        if (
            record.asset === 'archive/ticket-turn' &&
            critique.hash === record.sha256 &&
            critique.role === 'producer' &&
            Array.isArray(critique.weaknesses) &&
            critique.weaknesses.some((w: unknown) => typeof w === 'string' && /round.*headings compete/i.test(w))
        ) {
            follow.push({
                id: 'ticket-groups',
                asset: 'archive/ticket-groups',
                impact: 49,
                after: 'ticket-turn',
                hypothesis: 'Group matching voter histories by model and show only one election heading at a time.',
            });
        }
    }
    const groups = join(directory, 'cycles', 'ticket-groups', 'report.json');
    if (existsSync(groups) && read(groups).asset === 'archive/ticket-groups') {
        for (const style of ['columns', 'families']) {
            follow.push({
                id: 'ticket-' + style,
                asset: 'archive/ticket-' + style,
                impact: 49,
                after: 'ticket-groups',
                hypothesis:
                    'Hold the ' + style + ' ballot through the outgoing caption. Preserve the next word and timing.',
            });
        }
    }
    return [
        ...follow,
        {
            id: 'ticket-unanimous',
            asset: 'archive/ticket-unanimous',
            impact: 49,
            hypothesis:
                'Replace the unclear host call with the five simultaneous votes and a service bell. Keep every player line.',
        },
        {
            id: 'ticket-switch',
            asset: 'archive/ticket-switch',
            impact: 49,
            after: 'ticket-unanimous',
            trigger: 'unseen-switches',
            hypothesis:
                'Show previous ballots beside the new ones. Can viewers spot which voters changed sides before the tomato line?',
        },
    ];
}

export function captionTail(nextStart: number, lastAudioFrame: number) {
    return Math.max(0, Math.ceil(nextStart * fps) - lastAudioFrame);
}

export function isTicket(id: string) {
    return [
        'ticket-unanimous',
        'ticket-switch',
        'ticket-turn',
        'ticket-groups',
        'ticket-columns',
        'ticket-families',
    ].includes(id);
}
export function ticketEdit(id: string) {
    assert(isTicket(id));
    const compare = id !== 'ticket-unanimous',
        grouped = id === 'ticket-groups' || id === 'ticket-families',
        turn = grouped || id === 'ticket-turn';
    const file = join(root, baseline);
    const report = read(join(root, 'cycles/chefs-partner/report.json'));
    assert.equal(hash(file + '.mp4'), report.sha256);
    assert.equal(hash(file + '.json'), report.editHash);
    const original = read(file + '.json');
    assert.equal(original.source, 'e651915e-2fe0-48e9-915a-2b82c0792d62');
    const game = read('data/games/' + original.source + '.json');
    const lead = changesOfPartner(game.events).find((l) => l.reason === 415);
    assert(lead);
    assert.deepEqual(lead, original.lead);
    const at = (seq: number) =>
        game.events.find(
            (e: { seq: number; visibility: { scope: string } }) => e.seq === seq && e.visibility.scope === 'public',
        ).data;
    const votes = voterChanges(at(lead.rejected), at(lead.accepted));
    assert(votes.length === 5 && votes.every((v) => v.current));
    if (grouped) {
        assert.deepEqual(
            votes.map((v) => v.name),
            ['Claude-1', 'Claude-2', 'Claude-3', 'GPT-1', 'GPT-2'],
        );
        for (const vote of votes) {
            const model = game.seats.find((seat: { id: string }) => seat.id === vote.name).model;
            assert.equal(model, vote.previous ? 'gpt-6-luna' : 'claude-opus-5-5');
        }
    }
    const cues: Cue[] = original.cues;
    const index = cues.findIndex((c) => c.index === 2 && c.role === 'Host' && /^Same chancellor/.test(c.text));
    assert(index > 0 && cues[index + 1].seq === lead.report);
    const first = Math.floor(cues[index].start * fps),
        last = Math.ceil((cues[index].start + cues[index].duration) * fps);
    assert(first / fps >= cues[index - 1].start + cues[index - 1].duration && last / fps < cues[index + 1].start);
    // The renderer displays a caption through the gap before the next voice.
    const extraFrames =
        id === 'ticket-columns' || id === 'ticket-families' ? captionTail(cues[index + 1].start, last) : 0;
    const removed = (last - first - ballotFrames) / fps;
    const timeline = cues.map((cue, i) => {
        if (i === index)
            return {
                kind: 'ballot',
                t: first / fps,
                duration: (ballotFrames + extraFrames) / fps,
                role: 'Table',
                text: '5 YES • 0 NO',
            };
        if (cue.seq) {
            const data = at(cue.seq);
            assert.equal(data.playerId ?? data.voterId, cue.role);
            assert((data.text ?? data.reason).includes(cue.text));
        }
        const t = cue.start - (i > index ? removed : 0);
        return { ...cue, start: t, t };
    });
    return {
        ...(extraFrames ? { extraFrames } : {}),
        ...(grouped ? { grouped } : {}),
        ...(turn ? { revealAt: 1.04 } : {}),
        source: original.source,
        baseline,
        sha256: report.sha256,
        first,
        last,
        compare,
        linear: true,
        clock: original.clock - removed,
        omitted: cues[index],
        timeline,
        votes,
        lead,
        effect: 'Synthetic service bell',
        mode: original.mode,
    };
}

function label(text: string, x: number, y: number, size: number, color: string) {
    return (
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':x=" +
        x +
        '-tw/2:y=' +
        y +
        ':fontsize=' +
        size +
        ':fontcolor=0x' +
        color
    );
}
export function renderTicket(id: string) {
    const film = ticketEdit(id);
    const path = join(root, 'archive', id);
    const { first, last, votes, compare } = film;
    const turn = film.revealAt !== undefined;
    const ink = '172c33',
        cream = 'fff0c6',
        mint = '91e6bd';
    const filters = [label('ROUND 7     /     CLAUDE-2  +  GPT-2', 480, 26, 26, cream)];
    votes.forEach(({ name, previous }, i) => {
        const x = 128 + 176 * i;
        filters.push(
            'drawbox=x=' + (x - 80) + ':y=96:w=160:h=276:c=0x' + cream + ':t=fill',
            label(name, x, 120, 27, ink),
            label(compare ? 'ROUND 6' : 'ROUND 7', x, 183, 18, ink),
            label(compare ? (previous ? 'YES' : 'NO') : 'VOTE', x, 210, 28, previous || !compare ? ink : 'b33126'),
            label(compare ? 'ROUND 7' : '', x, 268, 18, ink),
            label('YES', x, 290, 44, '096143'),
        );
    });
    filters.push(
        label('ELECTED    /    5 TO 0', 480, 397, 40, mint),
        label(compare ? 'THREE VOTERS SWITCHED FROM NO TO YES' : 'ALL FIVE PLAYERS VOTED YES', 480, 471, 22, cream),
    );
    if (turn) {
        // Keep the full receipt beneath the mask so all five votes land on one frame.
        const showEarlier = ":enable='lt(t,1.04)'";
        filters.push(
            'drawbox=x=0:y=260:w=960:h=280:c=0x172c33:t=fill' + showEarlier,
            label('ROUND 6     /     REJECTED    2 TO 3', 480, 320, 38, cream) + showEarlier,
            label('NOW CLAUDE-2 REPLACES GPT-1', 480, 406, 26, mint) + showEarlier,
        );
    }
    if (film.grouped) {
        filters.length = 0;
        for (const current of [false, true]) {
            const visible = current ? ":enable='gte(t,1.04)'" : ":enable='lt(t,1.04)'";
            filters.push(
                label(
                    current ? 'ROUND 7    /    CLAUDE-2 + GPT-2' : 'ROUND 6    /    GPT-1 + GPT-2',
                    480,
                    42,
                    32,
                    cream,
                ) + visible,
                label(current ? 'ELECTED   5 - 0' : 'REJECTED   2 - 3', 480, 408, 47, current ? mint : cream) + visible,
            );
            for (const [i, title] of ['3 CLAUDES', '2 GPTs'].entries()) {
                const x = 260 + 440 * i;
                const yes = current || i === 1;
                filters.push(
                    'drawbox=x=' + (x - 192) + ':y=136:w=384:h=218:c=0x' + cream + ':t=fill' + visible,
                    label(title, x, 163, 34, ink) + visible,
                    label(yes ? 'YES' : 'NO', x, 222, 84, yes ? '096143' : 'b33126') + visible,
                );
            }
        }
    }
    const video =
        '[0:v]split[a][b];[a]trim=end_frame=' +
        first +
        ',setpts=PTS-STARTPTS[v0];' +
        '[b]trim=start_frame=' +
        (last + (film.extraFrames ?? 0)) +
        ',setpts=PTS-STARTPTS[v2];' +
        'color=c=0x' +
        ink +
        ':s=960x540:r=24:d=3.5,trim=end_frame=' +
        (ballotFrames + (film.extraFrames ?? 0)) +
        ',' +
        filters.join(',') +
        '[v1];' +
        '[v0][v1][v2]concat=n=3:v=1:a=0[v]';
    const sound =
        '[0:a]aresample=44100,asplit[c][d];[c]atrim=end=' +
        first / fps +
        ',asetpts=PTS-STARTPTS[a0];' +
        '[d]atrim=start=' +
        last / fps +
        ',asetpts=PTS-STARTPTS[a2];' +
        'aevalsrc=0.115*sin(2*PI*1180*t)*exp(-3*t)+0.04*sin(2*PI*1820*t)*exp(-6*t):s=44100:d=2.75[a1];' +
        '[a0][a1][a2]concat=n=3:v=0:a=1[a]';
    ff(
        '-i',
        join(root, baseline + '.mp4'),
        '-filter_complex',
        video + ';' + sound,
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        path + '.mp4',
    );
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
}
