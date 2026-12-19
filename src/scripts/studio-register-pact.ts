import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerCuts } from './studio-register-cuts.ts';
const root = 'exports/studio/';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const source = '41f6cde4-acc9-4134-ab14-4b1ad542711f';
const replay = read('data/games/' + source);
const publicEvents = replay.events.filter((event: {visibility: {scope: string}}) => event.visibility.scope === 'public');
const eventAt = (seq: number) => publicEvents.find((event: {seq: number}) => event.seq === seq);
const edit = read(root + 'archive/pact-replay').edit;
const references: number[] = edit.flatMap((part: {shots: {seq?: number}[]}) =>
    part.shots.map(shot => shot.seq).filter(Boolean));
assert.deepEqual(references, [73,79,79,135,144,152,164,180,190,211,214,223,135]);
for (const seq of references) assert(eventAt(seq));
for (const [seq, voter, choice] of [[211,'Claude-2','GPT-1'],[212,'GPT-2','Claude-1']] as const) {
    const ballot = eventAt(seq);
    assert.equal(ballot.type, 'vote.cast');
    assert.equal(ballot.data.voterId, voter);
    assert.equal(ballot.data.choice, choice);
}

const hypotheses = {
    'pact-replay': 'Does replaying the promise make the cost of the split clear?',
    'pact-hands': 'Does the unanswered offer help viewers follow the promise?',
    'pact-choices': 'Does staging contact and showing actual ballots clarify or distort the agreement?',
};
registerCuts(source, references, references.length, 38.89, hypotheses);
