// Local media integration test. Run after discard-cinema reaches the report stage.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { verifyDiscard } from '../src/scripts/studio-discard.ts';

const folder = 'exports/studio/match/discard-';
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const baseline = read(folder + 'cover.json');
const feature = process.argv.includes('--feature');
const edition = feature ? 'feature' : 'cinema';
const candidate = read(folder + edition + '.json');
const game = read('data/games/' + baseline.source + '.json');
verifyDiscard(candidate, game);
const { shots, ...preserved } = candidate;
assert.deepEqual(preserved, baseline);
assert.deepEqual(shots.events, feature ? [361, 367, 386, 407, 766] : [361, 367]);
assert.deepEqual([shots.first, shots.last, shots.rate], feature ? [0, Math.ceil(baseline.clock*24)-1, 24] : [120, 297, 12]);

const misattributed = structuredClone(candidate);
misattributed.timeline[1].playerId = 'GPT-2';
assert.throws(() => verifyDiscard(misattributed, game));
const hidden = structuredClone(game);
hidden.events.find(event => event.seq === 367).visibility.scope = 'private';
assert.throws(() => verifyDiscard(candidate, hidden));

function decode(edit, args) {
    return execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        ['-v', 'error', '-xerror', '-i', folder + edit + '.mp4', ...args, '-'],
        { timeout: 60000, maxBuffer: 4000000 });
}
const sound = ['-map', '0:a', '-f', 'hash'];
assert.deepEqual(decode('cover', sound), decode(edition, sound));

// Check for a missing overlay or one that persists past the cut. Allow minor H.264 differences.
const pixels = ['-vf','fps=2,scale=96:54','-pix_fmt','gray','-f','rawvideo'];
const before = decode('cover', pixels);
const after = decode(edition, pixels);
assert.equal(before.length, after.length);
function difference(second) {
    const start = second * 2 * 96 * 54;
    let change = 0;
    for (let i = start; i < start + 96 * 40; i++) change += Math.abs(before[i] - after[i]);
    return change / (96 * 40);
}
if (feature) {
    for (let second = 0; second < 66; second += 0.5) assert(difference(second) > 10, 'Missing 3D frame at ' + second);
} else {
    for (const second of [2, 9, 25, 31, 58, 64]) assert(difference(second) < 4, 'Unexpected overlay at ' + second);
}
for (const second of [10, 14, 17, 19, 23, 24]) assert(difference(second) > 10, 'Missing scene at ' + second);
console.log('Verified public attribution, edit list, decoded audio and camera insert boundaries.');

