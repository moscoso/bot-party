import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';
import type { DuelGame } from './studio-duel-search.ts';

const root = 'exports/studio/';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const hypotheses = {
    'two-seats-verdict': 'Does hearing the accusation and the answer explain the subsequent endorsement?',
    'two-seats-witness': 'Can the witness retort alone connect the two shots?',
    'two-seats-cards': 'Can viewers follow the discard and pass with the card names and both players visible?',
    'two-seats-slot': 'Does seeing the only blue card dropped and two reds passed make the objection intuitive?',
    'two-seats-carry': 'Does carrying the worried looks through the button press make the reveal feel continuous?',
    'two-seats-decision': 'Does watching the president choose GPT-2 connect the claim and the reveal?',
    'two-seats-loyalty': 'Does turning over the same claim at the reveal make the false endorsement easier to follow?',
    'two-seats-portrait': 'Does a staged double take make the host question feel personal?',
    'two-seats-contact': 'Does holding the hand against the chest through the smile make the reaction clearer?',
    'two-seats-name': 'Does the original recording identify GPT-1 clearly with a longer audio handle?',
    'two-seats-host': 'Does a spoken introduction separate the two GPT-2 seats without losing momentum?',
    'tables-rounds': 'Is the parallel joke clear when each game gets its own turn?',
    'tables-rally': 'Does the second game echo the first quickly enough to earn the parade?',
    'two-seats-straight': 'Do separate endings clarify the contrast between the two GPT-2 roles?',
    'two-seats-cross': 'Does interrupting the election help suspense without mixing up the games?',
};
type Edition = keyof typeof hypotheses;

export function editionPath(id: Edition) {
    assert(!existsSync(root + 'STOP'));
    if (!existsSync(root + 'cycles/' + id + '/report.json')) return root + 'match/' + id;
    // Reproductions must not replace the media attached to a review ticket.
    const directory = root + 'reproductions/' + id + '-' + Date.now();
    mkdirSync(directory, { recursive: true });
    return directory + '/' + id;
}

function publicEvent(source: string, seq: number) {
    assert(/^[a-f0-9-]{36}$/.test(source));
    const game: DuelGame = read('data/games/' + source + '.json');
    assert.equal(game.id, source);
    const event = game.events.find((e) => e.seq === seq && e.visibility.scope === 'public');
    assert(event, 'Missing public event ' + seq);
    return event;
}

// Only trusted local productions with known edit-list formats enter the queue.
// Record actual file completion, not the time a historical edit was registered.
export function registerEdition(id: Edition) {
    assert(Object.hasOwn(hypotheses, id));
    assert(!existsSync(root + 'STOP'));
    const asset = 'match/' + id;
    const stem = root + asset;
    const folder = root + 'cycles/' + id;
    const report = folder + '/report.json';
    const file = stem + '.mp4';
    const sha256 = hash(file);
    const editHash = hash(stem + '.json');
    if (existsSync(report)) {
        const previous = read(report);
        assert.equal(previous.sha256, sha256, 'Registered film changed. Use a fresh edition ID.');
        assert.equal(previous.editHash, editHash, 'Registered edit list changed.');
        return;
    }
    const edit = read(stem + '.json');
    const games = new Set<string>();
    if (id.startsWith('tables-')) {
        assert.equal(edit.timeline.length, 4);
        for (const cue of edit.timeline) {
            const e = publicEvent(cue.source, cue.seq);
            assert(['player.spoke', 'player.reacted'].includes(e.type));
            assert.equal(e.data.playerId, cue.player);
            assert(e.data.text?.includes(cue.text));
            assert.equal(publicEvent(cue.source, cue.policyEvent).type, 'secret-hitler.policy');
            games.add(cue.source);
        }
    } else {
        assert.equal(edit.timeline.length, 6);
        for (const input of edit.inputs) {
            assert(/^exports\/studio\/(archive|match)\/[a-z0-9-]+$/.test(input.file));
            assert.equal(hash(input.file + '.mp4'), input.sha256);
            assert.equal(read(input.file + '.json').source, input.game);
            games.add(input.game);
        }
        for (const cue of edit.timeline) {
            for (const seq of cue.refs) publicEvent(edit.inputs[cue.table].game, seq);
        }
    }
    assert.equal(games.size, 2);
    const pcm = ff('-i', file, '-map', '0:a', '-ar', '8000', '-ac', '1', '-f', 's16le', '-');
    const video = ff('-i', file, '-map', '0:v', '-vf', 'scale=16:9', '-pix_fmt', 'gray', '-f', 'rawvideo', '-');
    const seconds = pcm.length / 16000;
    assert(Math.abs(seconds - edit.clock) < 0.18 && Math.abs(video.length / (16 * 9 * 24) - edit.clock) < 0.18);
    assert(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2).some((s) => Math.abs(s) > 200));
    assert(video.some((pixel, i) => i >= 144 && Math.abs(pixel - video[i - 144]) > 20));
    const sources = [...games].sort();
    const record = {
        id,
        asset,
        sha256,
        editHash,
        source: sources.join('+'),
        sources,
        seconds,
        finished: statSync(file).mtime.toISOString(),
        registered: new Date().toISOString(),
        costUSD: 0,
        hypothesis: hypotheses[id],
        flags: [],
        probe: 'local-multi-game-v1',
        limitations:
            'Manually produced. Local assembly only. No worker duration attributed. Independent listening pending.',
    };
    mkdirSync(folder, { recursive: true });
    writeFileSync(report, JSON.stringify(record, null, 2), { flag: 'wx' });
    console.log(id, seconds);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    for (const id of Object.keys(hypotheses) as Edition[]) {
        if (existsSync(root + 'match/' + id + '.json')) registerEdition(id);
    }
}
