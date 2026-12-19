import { checkTheoryShots } from './studio-coverage.ts';
import { changesOfPartner } from './studio-partners.ts';
import { conflicts } from './studio-conflicts.ts';
import { cardPaths } from './studio-card-paths.ts';
import { reversals } from './studio-reversals.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const source = '755f8b71-fde4-4660-adf4-943248fe228d';
const other = '75e58726-af0c-4742-9224-39e878458a15';
const entries = [
    ['high-straight', 'high-five-straight', 'Does the card reveal alone resolve the accusation?'],
    ['high-palm', 'high-five-high-five', 'Does a delayed gesture pay off the accusation?'],
    ['high-rewind', 'high-five-rewind', 'Does the earlier public deduction make the ballot explanation land?'],
    ['chefs-partner', 'chefs-partner', 'Does the rejected pairing make the sole opposing vote feel like a payoff?'],
    ['target-objection', 'target-objection', 'Does a silent interrupted objection add a payoff to the elimination?'],
    ['target-quiet', 'target-quiet', 'Do in-room signs convey the roles and the immediate result?'],
    ['target-stage', 'target-stage', 'Does a visible reaction and a stamp clarify the reversal?'],
    ['target-knock', 'target-knock', 'Does a contact sound make the decision land more clearly?'],
    ['target-warning', 'target-warning', 'Does advance knowledge of the execution power make the threat funnier?'],
    ['target-surprise', 'target-surprise', 'Does withholding the rule give the reversal a stronger payoff?'],
    ['swap-grin', 'homework-grin', 'Does the silent witness add a second joke or distract from the speaker?'],
    ['swap-wide', 'homework-wide', 'Can the group shot keep the evidence and the reaction legible together?'],
    ['proof-short', 'swap-cards', 'Can viewers distinguish the two swaps?'],
    ['proof-ballot', 'swap-ballot', 'Does the voter’s explanation make the bluff more satisfying?'],
    [
        'divide-seat',
        'divide-booth-seat',
        'Does the physical sign clarify the ballot reason while keeping the voter identifiable?',
    ],
    ['divide-alibi', 'divide-booth-sync', 'Does turning the endorsement over make the challenge easier to understand?'],
    ['swap-continuous', 'homework-continuous', 'Does the new silhouette persist through the final frame of the reply?'],
    ['swap-encore', 'homework-encore-faces', 'Does a continuous silhouette through the reply keep the accused identifiable?'],
    ['swap-observatory', 'homework-observatory-faces', 'Can distinct silhouettes and an observatory set clarify the witness reaction?'],
    ['swap-theory', 'homework-table-faces', 'Do the three possible cards and witness reaction clarify the accusation?'],
    [
        'divide-choice',
        'divide-decision-close',
        'Does seeing the hesitation and button press clarify who chooses and why?',
    ],
    ['divide-ballot', 'divide', 'Can viewers follow a model split and the later elimination?'],
    ['divide-proof', 'divide-evidence', 'Do the public statements and delayed captions clarify the reversal?'],
    [
        'swap-homework',
        'homework-odds',
        'Does the table turning the odds against Claude make the outcome more satisfying?',
    ],
    ['swap-original', 'blind-swap', 'Can viewers follow two successive exchanges?'],
    ['swap-retake', 'blind-retake', 'Does showing the conditional deduction help viewers track the blind draw?'],
    ['swap-witness', 'blind-witness-clean', 'Can viewers distinguish the speaker from the player holding the card?'],
    ['host-result', 'parallel-a8587bae-result-mix', 'Does calling the elimination clarify the ending?'],
    ['host-twist', 'parallel-a8587bae-twist-mix', 'Does the original role give the vote a better payoff?'],
];

export function registerPreview(name: string) {
    const entry = entries.find(([, asset]) => asset === name);
    assert(entry);
    const [id, , hypothesis] = entry;
    const asset = 'archive/' + name;
    const file = root + asset + '.mp4';
    const edit = read(root + asset + '.json');
    const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
    const sha256 = hash(file);
    const folder = root + 'cycles/' + id + '/';
    const report = folder + 'report.json';
    assert(!existsSync(root + 'STOP'));
    const editFile = root + asset + '.json';
    const editHash = hash(editFile);
    function preserveInputs() {
        // Rerendering a preview can overwrite the gallery file. Keep a recoverable copy of the reviewed edition.
        for (const [input, digest, extension] of [
            [file, sha256, '.mp4'],
            [editFile, editHash, '.json'],
        ]) {
            const backup = folder + digest + extension;
            if (!existsSync(backup)) copyFileSync(input, backup, constants.COPYFILE_EXCL);
            assert.equal(hash(backup), digest);
        }
    }
    if (existsSync(report)) {
        assert.equal(read(report).editHash, editHash, 'Edit sheet changed');
        assert.equal(read(report).sha256, sha256, 'Changed media needs a new trial ID');
        preserveInputs();
        return;
    }
    function event(game: string, seq: number, type: string) {
        assert([source, other].includes(game));
        const record = read('data/games/' + game + '.json').events.find((e: { seq: number }) => e.seq === seq);
        assert.equal(record.type, type);
        assert.equal(record.visibility.scope, 'public');
        return record.data;
    }
    const host = id.startsWith('host-');
    const divide = id.startsWith('divide-');
    const proof = id.startsWith('proof-');
    const target = id.startsWith('target-');
    const chefs = id === 'chefs-partner';
    if (id.startsWith('high-')) {
        assert.equal(edit.source, source);
        const rewind = id === 'high-rewind';
        const expected = rewind ? [224, 233, 143, 257] : [224, 233, 257];
        assert.deepEqual(edit.timeline.filter((c: {seq?:number}) => c.seq).map((c: {seq:number}) => c.seq), expected);
        for (const cue of edit.timeline) {
            if (!cue.seq) {
                assert.equal(cue.role, 'Host');
                continue;
            }
            const type = cue.seq === 257 ? 'vote.cast' : cue.seq === 233 ? 'player.reacted' : 'player.spoke';
            const data = event(source, cue.seq, type);
            assert.equal(data.playerId ?? data.voterId, cue.role);
            assert((data.text ?? data.reason).includes(cue.text));
        }
        assert.deepEqual(event(source,262,'vote.tallied').counts, {'Claude-2':4,'Claude-1':1});
        for (const [i, role] of ['Seer','Villager','Werewolf'].entries()) {
            const data = event(source,265+i,'player.revealed');
            assert.equal(data.role, role);
            assert.equal(data.playerId, ['Claude-1','GPT-1','Claude-2'][i]);
        }
        assert.equal(event(source,267,'player.revealed').detail,'dealt Drunk');
        assert.deepEqual(event(source,273,'game.ended').winningTeams,['village']);
        if (id === 'high-palm') {
            const audio = (path:string) => ff('-i',path,'-map','0:a','-c','copy','-f','adts','-');
            assert(audio(file).equals(audio(root+'archive/high-five-straight.mp4')));
        }
    } else if (chefs) {
        assert.equal(edit.source, 'e651915e-2fe0-48e9-915a-2b82c0792d62');
        const game = read('data/games/' + edit.source + '.json');
        assert.deepEqual(
            edit.lead,
            changesOfPartner(game.events).find((l) => l.reason === 415),
        );
        const records = game.events.filter((e: { visibility: { scope: string } }) => e.visibility.scope === 'public');
        const at = (seq: number) => records.find((e: { seq: number }) => e.seq === seq).data;
        assert.deepEqual(
            edit.cues.filter((c: { seq?: number }) => c.seq).map((c: { seq: number }) => c.seq),
            [415, 437, 442, 465, 490, 617],
        );
        for (const cue of edit.cues) {
            if (cue.seq) {
                const data = at(cue.seq);
                assert.equal(data.playerId ?? data.voterId, cue.role);
                assert((data.text ?? data.reason).includes(cue.text));
            } else {
                assert.equal(cue.role, 'Host');
                assert.equal(cue.text, read('studio/chefs.json').lines[cue.index][1].replace('Clawed Two', 'Claude-2'));
            }
        }
        assert.equal(at(481).fascist, 3);
        assert.deepEqual(at(644).nein, ['GPT-2']);
        assert.equal(at(644).chancellor, at(657).playerId);
        assert.equal(at(657).role, 'Hitler');
        assert.deepEqual(at(661).winningTeams, ['fascist']);
    } else if (target) {
        assert.equal(edit.source, 'c84d2380-b8a2-4ff1-a974-b665eec4f996');
        const game = read('data/games/' + edit.source + '.json');
        const publicRecord = (seq: number) => {
            const item = game.events.find((e: { seq: number }) => e.seq === seq);
            assert.equal(item.visibility.scope, 'public');
            return item.data;
        };
        const early = id !== 'target-surprise';
        if (id === 'target-objection' || id === 'target-quiet') {
            const parent = read(root + 'cycles/target-knock/report.json');
            assert.equal(edit.base, root + parent.asset);
            assert.equal(hash(edit.base + '.mp4'), parent.sha256);
            assert.equal(hash(edit.base + '.json'), parent.editHash);
            assert.deepEqual(edit.cues, read(edit.base + '.json').cues);
            assert.equal(edit.ending.start, 609 / 24);
            assert.equal(edit.ending.gag, id === 'target-objection');
            assert.equal(edit.ending.objectionCut, true);
            assert.equal(publicRecord(777).playerId, 'GPT-1');
            assert.equal(publicRecord(778).playerId, 'Claude-1');
            const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
            assert(audio(file).equals(audio(edit.base + '.mp4')));
        }
        if (id === 'target-stage' || id === 'target-knock') {
            const baseline = read(root + 'cycles/target-warning/report.json');
            assert.equal(edit.base, root + baseline.asset);
            assert.equal(hash(edit.base + '.mp4'), baseline.sha256);
            assert.equal(hash(edit.base + '.json'), baseline.editHash);
            assert.deepEqual(edit.cues, read(edit.base + '.json').cues);
            assert.equal(edit.acting.count, 175);
            if (id === 'target-stage') {
                const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
                assert(audio(file).equals(audio(edit.base + '.mp4')));
            } else {
                const silent = read(root + 'cycles/target-stage/report.json');
                const picture = (path: string) => ff('-i', path, '-map', '0:v', '-c', 'copy', '-f', 'hash', '-');
                assert.equal(hash(root + silent.asset + '.mp4'), silent.sha256);
                assert(picture(file).equals(picture(root + silent.asset + '.mp4')));
                assert.equal(edit.effect.impact, 10.75 + 172 / 12);
            }
        }
        assert.equal(edit.early, early);
        assert.deepEqual(
            edit.cues.map((c: { index: number }) => c.index),
            early ? [0, 1, 8, 2, 3, 5, 6, 7] : [0, 1, 2, 3, 8, 5, 6, 7],
        );
        const script = read('studio/first-target.json').lines;
        for (const cue of edit.cues) {
            const [role, text, , , seq] = script[cue.index];
            assert.equal(cue.role, role);
            assert.equal(cue.seq, seq);
            assert.equal(cue.text, cue.index === 1 ? 'I drew three Fascist policies' : text);
            if (seq) {
                const data = publicRecord(seq);
                assert.equal(data.playerId ?? data.voterId, role);
                assert((data.text ?? data.reason).includes(cue.text));
            } else assert.equal(role, 'Host');
        }
        assert.equal(publicRecord(645).fascist, 4);
        assert.equal(publicRecord(676).target, 'Claude-1');
        assert.equal(publicRecord(676).president, 'GPT-1');
        assert.equal(publicRecord(777).role, 'Fascist');
        assert.equal(publicRecord(778).role, 'Liberal');
    } else if (proof) {
        assert.equal(edit.source, other);
        assert.deepEqual(edit.paths, cardPaths());
        const game = read('data/games/' + other + '.json');
        assert.deepEqual(
            edit.lead,
            conflicts(game).find((l) => l.kind === 'reciprocal-reveal'),
        );
        assert.deepEqual(
            edit.cues.map((c: { seq?: number }) => c.seq),
            [68, 74, 68, 85, 85, 101, 101, ...(id === 'proof-ballot' ? [132] : []), undefined],
        );
        for (const cue of edit.cues) {
            if (cue.seq === 132) {
                const vote = event(other, 132, 'vote.cast');
                assert.equal(vote.reason, cue.text);
                assert.equal(vote.voterId, cue.role);
            } else if (cue.seq) {
                const speech = event(other, cue.seq, 'player.spoke');
                assert.equal(speech.playerId, cue.role);
                assert(speech.text.includes(cue.text));
            } else assert.equal(cue.text, read('studio/swap-cards.json').lines.at(-1)[1]);
        }
        [137, 139, 138, 140].forEach((seq, i) => {
            const reveal = event(other, seq, 'player.revealed');
            assert.equal(reveal.playerId, edit.seats[i]);
            assert.equal(reveal.role, edit.roles[i]);
        });
    } else if (divide) {
        assert.equal(edit.source, 'c84d2380-b8a2-4ff1-a974-b665eec4f996');
        const game = read('data/games/' + edit.source + '.json');
        assert.deepEqual(
            reversals(game).find((l) => l.vote === 537),
            edit.lead,
        );
        assert(edit.lead?.wasHitler);
        if (id === 'divide-alibi' || id === 'divide-seat') {
            const previous = read(root + 'cycles/divide-choice/report.json');
            assert.equal(edit.base, root + previous.asset);
            assert.equal(hash(edit.base + '.mp4'), previous.sha256);
            const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
            assert(audio(file).equals(audio(edit.base + '.mp4')));
            assert.deepEqual(edit.cues, read(edit.base + '.json').cues);
            const claim = game.events.find(
                (e: { seq: number; visibility: { scope: string } }) => e.seq === 386 && e.visibility.scope === 'public',
            );
            assert.equal(claim.data.playerId, 'GPT-2');
            assert(claim.data.text.includes('I saw Liberal on GPT-1'));
        }
        if (id === 'divide-choice') {
            const baseline = read(root + 'cycles/divide-proof/report.json');
            assert.equal(edit.base, root + baseline.asset);
            assert.equal(hash(edit.base + '.mp4'), baseline.sha256);
            const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
            assert(audio(file).equals(audio(edit.base + '.mp4')));
            assert.deepEqual(edit.cues, read(edit.base + '.json').cues);
        }
        const script = read('studio/divide.json');
        assert.equal(edit.cues.length, script.lines.length);
        for (const [index, cue] of edit.cues.entries()) {
            const [role, text, , , seq] = script.lines[index];
            assert.deepEqual([cue.role, cue.text, cue.seq], [role, text, seq]);
            if (role === 'Host') continue;
            const event = game.events.find(
                (e: { seq: number; visibility: { scope: string } }) => e.seq === seq && e.visibility.scope === 'public',
            );
            assert.equal(event.data.voterId ?? event.data.playerId, role);
            assert.equal(event.data.reason ?? event.data.text, text);
        }
    } else if (host) {
        assert.equal(edit.base, 'archive/parallel-a8587bae-cut');
        assert.equal(
            hash(root + edit.base + '.mp4'),
            read(root + 'cycles/' + edit.base.split('/')[1] + '/report.json').sha256,
        );
        assert.equal(
            edit.addedCommentary.text,
            read('studio/parallel-host.json').lines[id === 'host-result' ? 0 : 2][1],
        );
        assert.deepEqual(
            edit.evidence.map((e: { source: string }) => e.source),
            [source, other],
        );
        for (const e of edit.evidence) {
            assert.equal(event(e.source, e.tally, 'vote.tallied').outcome, 'Claude-2 dies');
            const reveal = event(e.source, e.reveal, 'player.revealed');
            assert.equal(reveal.playerId, 'Claude-2');
            assert.equal(reveal.role, 'Werewolf');
            if (e.source === source) assert.equal(reveal.detail, 'dealt Drunk');
        }
    } else {
        assert.equal(edit.source, source);
        assert.deepEqual(
            edit.cues.map((c: { eventId?: number }) => c.eventId),
            [95, 111, undefined, 143, undefined],
        );
        const script = read('studio/' + (id === 'swap-original' ? 'blind-swap' : 'blind-retake') + '.json');
        for (const cue of edit.cues) {
            if (cue.role === 'Host') {
                assert(script.lines.some((line: string[]) => line[0] === 'Host' && line[1] === cue.text));
            } else {
                const speech = event(source, cue.eventId, 'player.spoke');
                assert.equal(speech.playerId, cue.role);
                assert(cue.text && speech.text.includes(cue.text));
            }
        }
        assert.equal(event(source, 262, 'vote.tallied').counts['Claude-2'], 4);
        assert.equal(event(source, 267, 'player.revealed').role, 'Werewolf');
        assert.equal(event(source, 269, 'player.revealed').role, 'Drunk');
        if (id === 'swap-grin' || id === 'swap-wide') {
            const parent = read(
                root + 'cycles/' + (id === 'swap-grin' ? 'swap-theory' : 'swap-homework') + '/report.json',
            );
            assert.equal(edit.base, root + parent.asset);
            assert.equal(hash(edit.base + '.mp4'), parent.sha256);
            assert.equal(hash(edit.base + '.json'), parent.editHash);
            const original = read(edit.base + '.json');
            assert.deepEqual(edit.lines, original.lines);
            assert.deepEqual(edit.cues, original.cues);
            const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
            assert(audio(file).equals(audio(edit.base + '.mp4')));
            const frames = (path: string) =>
                ff('-i', path, '-vf', 'scale=80:44', '-pix_fmt', 'gray', '-f', 'rawvideo', '-');
            const baseline = frames(edit.base + '.mp4');
            const candidate = frames(file);
            assert.equal(candidate.length, baseline.length);
            const size = 80 * 44;
            const first = id === 'swap-grin' ? 565 : 393;
            let changed = 0;
            for (let offset = 0; offset < baseline.length; offset += size) {
                const frame = offset / size;
                let difference = 0;
                for (let i = offset; i < offset + size; i++) difference += Math.abs(candidate[i] - baseline[i]);
                // Allow quantization noise outside the staged insert.
                if (frame < first || frame >= 633) assert(difference / size < 3, 'Unexpected change at frame ' + frame);
                else if (difference / size > 4) changed++;
            }
            assert(changed > (633 - first) / 2, 'Replacement shot missing');
        }
        if (['swap-theory', 'swap-observatory', 'swap-encore', 'swap-continuous'].includes(id)) {
            if (id === 'swap-observatory' || id === 'swap-encore' || id === 'swap-continuous') {
                const baseline=read(root+'archive/homework-table-faces.json');
                assert.deepEqual(edit.lines,baseline.lines);
                assert.deepEqual(edit.cues,baseline.cues);
                assert.equal(edit.acting.count, id==='swap-observatory' ? 86 : 120);
                if(id==='swap-encore'||id==='swap-continuous'){
                    assert.equal(edit.acting.design,'observatory continuous');
                    const shots = checkTheoryShots(root+'archive/homework-table-faces.mp4',file);
                    assert(shots.every(shot=>shot.covered), 'Missing observatory shot: '+JSON.stringify(shots));
                    if(id==='swap-continuous') assert(shots.every(shot=>shot.longestGap===0),'Incomplete replacement');
                    writeFileSync(root+'encore/'+id+'-coverage.json',JSON.stringify(shots,null,2));
                    const reaction = event(source,201,'player.reacted');
                    assert.equal(reaction.playerId,edit.lines[2].role);
                    assert.equal(reaction.text,edit.lines[2].text);
                }
                assert.equal(edit.acting.start,baseline.acting.start);
            }
            assert.equal(edit.base, root + 'archive/homework-odds');
            assert.equal(hash(edit.base + '.mp4'), read(root + 'cycles/swap-homework/report.json').sha256);
            assert.deepEqual(edit.lines, read(edit.base + '.json').lines);
            const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
            assert(audio(file).equals(audio(edit.base + '.mp4')));
        }
        if (id === 'swap-homework') {
            assert.equal(hash(edit.base + '.mp4'), read(root + 'cycles/swap-witness/report.json').sha256);
            assert.deepEqual(
                edit.lines.map((line: { seq: number }) => line.seq),
                [192, 192, 201],
            );
            for (const line of edit.lines) {
                const speech = event(source, line.seq, line.seq === 201 ? 'player.reacted' : 'player.spoke');
                assert.equal(speech.playerId, line.role);
                assert(line.text && speech.text.includes(line.text));
            }
        }
        if (id === 'swap-witness') {
            const stream = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
            assert(stream(file).equals(stream(root + 'archive/blind-retake.mp4')));
        }
    }
    // Count decoded pictures without retaining full-resolution frames. These previews are 24 fps.
    const frames = ff(
        '-i',
        file,
        '-map',
        '0:v',
        '-vf',
        'scale=1:1',
        '-pix_fmt',
        'gray',
        '-vsync',
        '0',
        '-f',
        'rawvideo',
        '-',
    );
    const seconds = frames.length / 24;
    const sound = ff('-i', file, '-map', '0:a', '-ac', '1', '-ar', '16000', '-f', 's16le', '-');
    assert(Math.abs(seconds - (edit.clock ?? edit.duration)) < 0.05);
    assert(Math.abs(sound.length / 32000 - seconds) < 0.1 && sound.some((byte) => byte !== 0));
    mkdirSync(folder, { recursive: true });
    preserveInputs();
    writeFileSync(
        report,
        JSON.stringify(
            {
                id,
                asset,
                hypothesis,
                source: chefs || target || divide || proof ? edit.source : source,
                sha256,
                seconds,
                // Older live dashboard processes require a string. Empty means unknown.
                started: '',
                finished: statSync(file).mtime.toISOString(),
                costUSD: 0,
                origin: 'Local producer preview',
                editHash: hash(root + asset + '.json'),
                status: 'Decoded and checked against public events. Awaiting independent review.',
                limitations: 'Manual preview. Worker time and original render revision not recorded.',
            },
            null,
            2,
        ),
        { flag: 'wx' },
    );
    console.log(id, seconds);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    for (const [, name] of entries) if (existsSync(root + 'archive/' + name + '.mp4')) registerPreview(name);
}
