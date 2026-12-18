import { screeningEvidence } from './studio-reviews.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const modes = ['secret', 'inside', 'relay', 'host', 'claim', 'pair', 'debate', 'close', 'ballot', 'accuse'];
const fingerprint = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

export function registerDuet(root: string, mode: string) {
    assert(modes.includes(mode));
    const original = join(root, 'duet', mode + '-edit');
    const archive = join(root, 'archive', 'duet-' + mode);
    const film = JSON.parse(readFileSync(original + '.json', 'utf8'));
    assert.equal(film.mode, mode);
    const sha256 = fingerprint(original + '.mp4');
    assert.equal(fingerprint(archive + '.mp4'), sha256);
    const timeline = film.lines.map(
        (line: { start: number; end: number; offset: number; words: { text: string }[] }) => ({
            ...line,
            t: line.start,
            duration: line.end - line.offset / 1000,
            text: line.words.map((word) => word.text).join(' '),
        }),
    );
    writeFileSync(
        archive + '.json',
        JSON.stringify({ ...film, clock: film.duration, timeline, linear: true, sha256 }, null, 2),
    );
}

export function duetTrials(root: string) {
    return modes.flatMap((mode) => {
        const id = 'duet-' + mode;
        const asset = 'archive/' + id;
        if (mode === 'accuse') {
            if (!existsSync(join(root, 'cycles', 'duet-ballot', 'report.json'))) return [];
            return [
                {
                    id,
                    asset,
                    impact: 32,
                    imported: false,
                    after: 'duet-ballot',
                    hypothesis:
                        'Open on the Seer pointing at the accused and preserve costume and seating through the vote.',
                },
            ];
        }
        if (mode === 'ballot') {
            if (!existsSync(join(root, 'cycles', 'duet-close', 'report.json'))) return [];
            return [
                {
                    id,
                    asset,
                    impact: 32,
                    imported: false,
                    after: 'duet-close',
                    hypothesis:
                        'Hold the role reveal until the host says both wolves and keep the same actors through the vote.',
                },
            ];
        }
        if (mode === 'close') {
            if (!existsSync(join(root, 'archive', 'duet-debate', '0184.jpg'))) return [];
            return [
                {
                    id,
                    asset,
                    impact: 30,
                    imported: false,
                    after: 'duet-debate',
                    hypothesis:
                        'Tighten the two-shot and keep the repeated words visible on both seats. Check for caption collisions.',
                },
            ];
        }
        if (mode === 'debate') {
            if (!existsSync(join(root, 'cycles', 'duet-pair', 'report.json'))) return [];
            return [
                {
                    id,
                    asset,
                    impact: 31,
                    imported: false,
                    after: 'duet-pair',
                    hypothesis:
                        'Use the same audio and two physical performances to make the second defense feel like a response. Check sight lines, identity and hand motion.',
                },
            ];
        }
        if (mode === 'pair') {
            const folder = join(root, 'cycles', 'duet-secret');
            const report = join(folder, 'report.json');
            if (!existsSync(report) || !existsSync(join(root, 'duet', 'takes.json'))) return [];
            const baseline = JSON.parse(readFileSync(report, 'utf8'));
            const { review } = screeningEvidence(folder, baseline, root);
            if (!review?.weaknesses.some((note) => /claude-3|center result/i.test(note))) return [];
            return [
                {
                    id,
                    asset,
                    impact: 30,
                    imported: false,
                    after: 'duet-host',
                    hypothesis:
                        'Show the conflicting claims as an unordered center pair after the independent reviewer found the defense unclear.',
                },
            ];
        }
        if (!['.mp4', '.json'].every((ext) => existsSync(join(root, asset + ext)))) return [];
        return [
            {
                id,
                asset,
                impact: 10,
                imported: true,
                hypothesis:
                    mode === 'claim'
                        ? 'Let viewers spot a single Seer card claimed in two places before judging the defense.'
                        : mode === 'host'
                          ? 'Keep the repeated words visible and let the audience hear the reversal without the picture.'
                          : mode === 'relay'
                            ? 'Let the listener lean in before echoing the accusation. Close mouths in the actual pauses.'
                            : mode === 'secret'
                              ? 'Withhold both wolves until the outcome so the refusal to join a pile-on lands twice.'
                              : 'Expose both wolves early so viewers can enjoy the repeated accusation as a bluff.',
            },
        ];
    });
}

export function verifyDuet(
    path: string,
    film: { mode: string; sha256: string; timeline: { seq: number }[] },
    game: { events: { seq: number; visibility: { scope: string }; data: Record<string, unknown> }[] },
) {
    assert(modes.includes(film.mode) && path.endsWith('duet-' + film.mode));
    assert.equal(fingerprint(path + '.mp4'), film.sha256);
    assert.deepEqual(
        film.timeline.map((line) => line.seq),
        ['claim', 'pair', 'debate', 'close', 'ballot', 'accuse'].includes(film.mode)
            ? [248, 196, 486, 511]
            : [248, 486, 511],
    );
    function event(seq: number) {
        const row = game.events.find((e) => e.seq === seq && e.visibility.scope === 'public');
        assert(row);
        return row.data;
    }
    if (['claim', 'pair', 'debate', 'close', 'ballot', 'accuse'].includes(film.mode)) {
        assert.equal(event(196).playerId, 'Claude-3');
        assert.match(JSON.stringify(event(18).entries), /, Seer, /);
    }
    assert.deepEqual(
        [248, 486, 511].map((seq) => event(seq).playerId),
        ['Claude-1', 'GPT-2', 'GPT-3'],
    );
    assert.deepEqual(
        [558, 559].map((seq) => [event(seq).voterId, event(seq).choice]),
        [
            ['GPT-2', 'Claude-1'],
            ['GPT-3', 'Claude-1'],
        ],
    );
    assert.deepEqual(event(564).counts, { 'GPT-2': 3, 'Claude-1': 5 });
    assert.equal(event(568).detail, 'dealt Seer');
    assert.deepEqual(
        [569, 570].map((seq) => [event(seq).playerId, event(seq).role]),
        [
            ['GPT-2', 'Werewolf'],
            ['GPT-3', 'Werewolf'],
        ],
    );
    assert.equal(event(578).reason, 'No werewolf died');
}
