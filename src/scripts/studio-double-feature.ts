import { editionPath } from './studio-register-edits.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import type { DuelGame } from './studio-duel-search.ts';
import { pathToFileURL } from 'node:url';

const root = 'exports/studio/';
const films = ['archive/refrain-c84d2380-double', 'match/outfit-curtain'];
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

function source(index: number) {
    const file = root + films[index];
    const edit = read(file + '.json');
    const game: DuelGame = read('data/games/' + edit.source + '.json');
    assert.equal(game.seats.find((s) => s.id === 'GPT-2')?.model, 'gpt-6-luna');
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const role = (player: string) =>
        events.find((e) => e.type === 'player.revealed' && e.data.playerId === player)?.data.role;
    if (index === 0) {
        assert.equal(role('GPT-2'), 'Hitler');
        assert.equal(role('GPT-1'), 'Fascist');
        assert.equal(events.find((e) => e.seq === 386)?.data.text?.includes('Liberal'), true);
    } else {
        assert.equal(role('GPT-2'), 'Liberal');
        assert.equal(role('Claude-2'), 'Hitler');
        const election = events.find((e) => e.seq === 644 && e.type === 'secret-hitler.government')?.data as {
            nein: string[];
        };
        assert.deepEqual(election.nein, ['GPT-2']);
        assert.equal(edit.objection, events.find((e) => e.seq === 641)?.data.reason);
    }
    return {
        file,
        game: game.id,
        sha256: createHash('sha256')
            .update(readFileSync(file + '.mp4'))
            .digest('hex'),
    };
}

export function doubleFeature(intercut: boolean) {
    const inputs = films.map((_, index) => source(index));
    const stem = editionPath(intercut ? 'two-seats-cross' : 'two-seats-straight');
    const { line, events } = orbitSubtitles();
    events[events.indexOf('PlayResY: 540')] = 'PlayResY: 604';
    const parts = [
        {
            table: 0,
            from: 4.06,
            to: 14.36,
            refs: [361, 367, 386],
            note: 'GPT-2 says he threw away blue. Can you trust him?',
        },
        { table: 0, from: 14.36, to: 23.72, refs: [766], note: 'Later   /   Can GPT-4 spot Hitler?' },
        {
            table: 0,
            from: 23.72,
            to: 31.04,
            refs: [767, 777, 780, 785],
            note: 'Eliminate Hitler and the Liberals win.',
        },
        { table: 1, from: 8.37, to: 18.02, refs: [586, 612], note: 'Elect Hitler now and the Liberals lose.' },
        {
            table: 1,
            from: 18.02,
            to: 31.4,
            refs: [617, 641, 644],
            note: 'GPT-2 is the only NO vote. Does the evidence hold up?',
        },
        {
            table: 1,
            from: 31.4,
            to: 40.85,
            refs: [643, 657, 658, 659, 661],
            note: 'GPT-2 voted no. The other four voted yes.',
        },
    ];
    const order = intercut ? [3, 4, 0, 1, 2, 5] : [0, 1, 2, 3, 4, 5];
    let clock = 0;
    const filters: string[] = [];
    const timeline = order.map((part, i) => {
        const cue = parts[part];
        const t = clock;
        clock = Math.round((clock + cue.to - cue.from) * 100) / 100;
        const id = cue.table;
        const tag = id ? 'B' : 'A';
        const color = id ? 'E8D691' : '89C7FF';
        const prefix = '{\\an4\\pos(22,572)\\fs26\\c&H' + color + '&}';
        line(t, clock, 'Title', prefix + 'GAME ' + tag);
        line(t, part === 5 ? t + 5.5 : clock, 'Line', '{\\an4\\pos(163,572)\\fs24}' + cue.note);
        if (part === 5) {
            line(
                t + 5.5,
                clock,
                'Line',
                '{\\an4\\pos(163,572)\\fs24}GPT-2 was Hitler in A. In B, the only vote against Hitler.',
            );
        }
        // Drop stale montage frames at the edit, holding the first claim image
        // for the same three frames to keep the complete spoken opening.
        const pictureStart = part === 0 ? 4.2 : cue.from;
        const hold = part === 0 ? 'loop=loop=3:size=1:start=0,setpts=N/(24*TB),' : '';
        filters.push(
            '[' +
                id +
                ':v]fps=24,trim=start=' +
                pictureStart +
                ':end=' +
                cue.to +
                ',setpts=PTS-STARTPTS,' +
                hold +
                'scale=960:540,setsar=1,format=yuv420p[v' +
                i +
                ']',
        );
        filters.push(
            '[' +
                id +
                ':a]atrim=start=' +
                cue.from +
                ':end=' +
                cue.to +
                ',asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=mono,afade=t=in:d=0.008,afade=t=out:st=' +
                (cue.to - cue.from - 0.012) +
                ':d=0.012[a' +
                i +
                ']',
        );
        return { ...cue, t };
    });
    assert(clock < 60);
    filters.push(order.map((_, i) => '[v' + i + '][a' + i + ']').join('') + 'concat=n=6:v=1:a=1[combined][speech]');
    filters.push('[combined]pad=960:604:0:0:0x0f141d,ass=' + stem + '.ass[video]');
    writeFileSync(stem + '.ass', events.join('\n') + '\n');
    writeFileSync(
        stem + '.json',
        JSON.stringify(
            {
                inputs,
                timeline,
                clock,
                mode: 'Two separate games. Edited public remarks, synthetic voices, staged animation, added commentary. Omitted earlier rounds and game A opening montage.',
            },
            null,
            2,
        ),
    );
    ff(
        ...inputs.flatMap((s) => ['-i', s.file + '.mp4']),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[speech]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '17',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        stem + '.mp4',
    );
    const decoded = ff('-i', stem + '.mp4', '-map', '0:a', '-ar', '8000', '-ac', '1', '-f', 's16le', '-');
    assert(Math.abs(decoded.length / 16000 - clock) < 0.18, 'Audio timing drift');
    const frames = ff(
        '-i',
        stem + '.mp4',
        '-map',
        '0:v',
        '-vf',
        'scale=16:9',
        '-pix_fmt',
        'gray',
        '-f',
        'rawvideo',
        '-',
    );
    assert(Math.abs(frames.length / (16 * 9 * 24) - clock) < 0.18, 'Video timing drift');
    console.log(stem, clock);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    doubleFeature(process.argv.includes('--cross'));
