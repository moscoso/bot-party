import { inspectSeats } from './studio-seat-check.ts';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { ff } from './studio-claims.ts';
import { doubleEdit } from './studio-double.ts';

const root = 'exports/studio';
const base = root + '/archive/seer-grip';
const folder = root + '/seer-table';
const blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
type Voice = Parameters<typeof doubleEdit>[0];
interface Cue {
    t: number;
    shot: string;
    speaker?: string;
    seq?: number;
    start?: number;
    caption: string;
}
const start = 279 / 18;
const opening = 224 / 18;
const durationFrames = 1162 - 279;
const voters = (t: number) =>
    (t >= 26.45 && t < 29.86) ||
    (t >= 31.59 && t < 33.4) ||
    (t >= 39.39 && t < 42.51) ||
    (t >= 47.15 && t < 50.02) ||
    (t >= 57.55 && t < 62);

export function tableShowTrials(dir: string) {
    const prior = join(dir, 'cycles', 'seer-grip');
    const notes = join(prior, 'producer.json');
    const report = join(prior, 'report.json');
    if (![notes, report, blender].every((f) => existsSync(f))) return [];
    const previous = read(report);
    const review = read(notes);
    if (
        review.hash !== previous.sha256 ||
        !review.recommendations.some((text: string) => text.includes('physical claims through the vote'))
    )
        return [];
    const reportPath = join(dir, 'cycles', 'seer-table', 'report.json');
    const checkPath = join(dir, 'archive', 'seer-table.seats.json');
    const correction =
        existsSync(reportPath) &&
        existsSync(checkPath) &&
        read(checkPath).sha256 === read(reportPath).sha256 &&
        read(checkPath).mismatches.length > 0;
    const retry = correction
        ? [
              {
                  id: 'seer-ballots',
                  after: 'seer-table',
                  asset: 'archive/seer-ballots',
                  impact: 80,
                  baseline: previous.sha256,
                  story: previous.story,
                  hypothesis:
                      'Can frame-aligned names and a voter breakdown make the split legible through the reaction shots?',
              },
          ]
        : [];
    const votes = join(dir, 'cycles', 'seer-ballots');
    const ballotNotes = join(votes, 'producer.json');
    const ballotReport = join(votes, 'report.json');
    const recap =
        existsSync(ballotNotes) &&
        existsSync(ballotReport) &&
        read(ballotNotes).hash === read(ballotReport).sha256 &&
        read(ballotNotes).recommendations.some((s: string) => s.includes('Enlarge the voting recap'));
    const recapTrials = recap
        ? [
              {
                  id: 'seer-split',
                  after: 'seer-ballots',
                  asset: 'archive/seer-split',
                  impact: 81,
                  baseline: previous.sha256,
                  story: previous.story,
                  hypothesis: 'Can the audience see the broken pact from the cross-model vote split?',
              },
          ]
        : [];
    return [
        ...recapTrials,
        ...retry,
        {
            id: 'seer-table',
            after: 'seer-grip',
            asset: 'archive/seer-table',
            impact: 79,
            baseline: previous.sha256,
            story: previous.story,
            hypothesis: 'Does keeping both pairs on the same stage make the price of the split easier to follow?',
        },
    ];
}

export function showEdit(voice: Voice, expected: string, aligned = false, recap = false) {
    assert.equal(hash(base + '.mp4'), expected);
    const original = doubleEdit(voice, read(root + '/cycles/seer-grip/report.json').baseline, true, true);
    assert.deepEqual(read(base + '.json'), original);
    const events = read('data/games/' + original.source + '.json').events.filter(
        (e: { visibility: { scope: string } }) => e.visibility.scope === 'public',
    );
    const ballots = events
        .filter((e: { type: string }) => e.type === 'vote.cast')
        .map((e: { seq: number; data: { voterId: string; choice: string } }) => [
            e.seq,
            e.data.voterId,
            e.data.choice,
        ]);
    assert.deepEqual(ballots, [
        [209, 'GPT-1', 'Claude-1'],
        [210, 'Claude-1', 'GPT-1'],
        [211, 'Claude-2', 'GPT-1'],
        [212, 'GPT-2', 'Claude-1'],
    ]);
    for (const [seq, playerId, role] of [
        [216, 'GPT-1', 'Seer'],
        [217, 'Claude-1', 'Werewolf'],
    ]) {
        const reveal = events.find((e: { seq: number }) => e.seq === seq);
        assert.equal(reveal.type, 'player.revealed');
        assert.equal(reveal.data.playerId, playerId);
        assert.equal(reveal.data.role, role);
    }
    const cues: Cue[] = original.timeline.filter((cue: Cue) => cue.shot !== 'title');
    const timeline = cues.map((cue) => {
        if (cue.t < opening) return cue;
        const t = cue.t - start + opening;
        if (cue.seq !== 73) return { ...cue, t };
        assert.equal(cue.caption, 'I’m Seer. I saw Claude-1 as a Werewolf.');
        return {
            ...cue,
            t: opening,
            start: Math.round((start - cue.t) * 1000),
            caption: 'I saw Claude-1 as a Werewolf.',
        };
    });
    return {
        ...original,
        baseline: expected,
        timeline,
        clock: original.clock - start + opening,
        ballots,
        ...(recap ? { recap } : {}),
        ...(aligned ? { aligned } : {}),
        segments: [
            [0, 224],
            [279, null],
        ],
        mode: 'Edited public gameplay, synthetic voices and staged acting. Simultaneous ballots revealed in groups. Preview at 12 then 9 fps.',
    };
}

function performance(t: number, volume: number, speaker?: string) {
    const ease = (at: number, d = 0.32) => {
        const u = Math.max(0, Math.min(1, (t - at) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.32) => ease(a, d) - ease(b, d);
    const blink = (...at: number[]) => Math.max(0, ...at.map((x) => 1 - Math.abs(t - x) * 7));
    const other = voters(t);
    const left = speaker === (other ? 'GPT-2' : 'GPT-1');
    const right = speaker === (other ? 'Claude-2' : 'Claude-1');
    const surprise = beat(17.84, 18.55) + beat(32.04, 32.8) + beat(50.12, 50.85);
    const demand = beat(33.51, 34.94) + beat(36.53, 38.52);
    const cost = ease(50.43, 0.6);
    const replay = t >= 62;
    const win = ease(54.28, 0.5);
    const compare = beat(18.46, 25.23);
    const aside = beat(29.7, 44.78);
    const ordinary = {
        time: t,
        stage: 'debate',
        center: 0,
        headroom: t >= 54 && t < 57.55 ? 0.09 : -0.06,
        track: 0.36 * Math.sin(t * 0.63),
        push: -0.96 + 0.38 * demand + 0.26 * beat(23, 24.65) - 0.43 * win,
    };
    if (other)
        return {
            ...ordinary,
            voters: true,
            blue: {
                voice: left ? volume : 0,
                turn: 0.92 - 0.58 * beat(31.54, 33.15) - 0.74 * beat(47.72, 48.87),
                look: 0.94 - 1.5 * beat(31.51, 33.03) - 1.51 * beat(47.53, 48.68),
                shock: 0.6 * beat(27.45, 28.22) + beat(49.15, 49.83),
                slump: 0.83 * ease(39.6),
                pride: 0.75 * beat(28.1, 33),
                lean: 0.89 * beat(31.5, 32.75),
                lift: 0.84 * beat(31.6, 32.7) + 0.64 * beat(48.93, 49.65),
                blink: blink(28.73, 32.78, 40.66, 48.56, 59.79),
                emphasis: beat(28.51, 29.21),
            },
            red: {
                voice: right ? volume : 0,
                turn: 0.98 - 0.75 * beat(39.5, 41.77) - 0.52 * beat(47.36, 49.13),
                look: -1 + 1.37 * beat(39.4, 41.58) + 1.46 * beat(47.17, 49.05),
                shock: 0.78 * beat(32.07, 32.63),
                slump: 0.72 * beat(31.82, 42.22) + 0.87 * ease(58.97),
                pride: 0.71 * beat(26.45, 29.43) + 0.53 * beat(47, 49.8),
                lean: 0.86 * beat(26.54, 28.91) + 0.89 * beat(40.2, 41.67),
                lift: 0.79 * beat(26.48, 27.55) + 0.73 * beat(39.47, 40.08) + 0.67 * beat(47.78, 49.14),
                emphasis: beat(28.16, 29.47) + beat(40.88, 41.89),
                blink: blink(27.92, 32.82, 41.08, 47.69, 59.37),
            },
        };
    return {
        ...ordinary,
        single_wolf: true,
        unmask: replay ? 0 : win,
        blue: {
            voice: left ? volume : 0,
            low_grip: true,
            paddle: beat(15.51, 24.78) + 0.26 * beat(16.44, 16.97) + beat(51.58, 56.81),
            tilt: -0.08 + 0.26 * surprise,
            turn: 0.88 - 0.58 * aside - 0.33 * cost,
            look: 0.93 - 1.43 * aside - 0.67 * cost,
            shock: surprise,
            slump: 0.57 * beat(18.53, 22.43) + 0.57 * aside + cost,
            pride: 0.81 * beat(15.54, 17.63),
            lean: 0.85 * beat(15.72, 17.32),
            lift:
                0.74 * beat(16.26, 17.26) +
                0.94 * beat(19.28, 20.28) +
                0.54 * beat(34.78, 35.79) +
                0.72 * beat(51.14, 52.09),
            emphasis: 0,
            blink: blink(17.47, 20.82, 24.36, 30.54, 35.77, 38.82, 43.72, 46.33, 51.12, 55.73, 63.32),
        },
        red: {
            voice: right ? volume : 0,
            low_grip: true,
            paddle: beat(18.36, 25.67) + 0.19 * beat(20.18, 21.22) + beat(33.55, 37.24),
            tilt: 0.07 - 0.17 * demand,
            turn: 0.91 - 0.72 * aside - 0.37 * cost,
            look: -1 + 1.55 * aside + 0.84 * cost,
            shock: beat(16.61, 17.25) + surprise,
            slump: 0.49 * beat(15.8, 17.66) + 0.78 * beat(33.58, 36.33) + (replay ? 0 : cost),
            pride: 0.82 * compare + 0.74 * beat(29.75, 31.5) + 0.86 * beat(42.39, 44.83) + (replay ? 0.83 : 0),
            lean: 0.82 * demand + 0.64 * beat(20.2, 22.71),
            lift:
                0.85 * beat(18.04, 19.32) +
                0.59 * beat(23.31, 24.85) +
                0.78 * demand +
                0.7 * beat(43, 44.08) +
                0.88 * beat(62.18, 63.26),
            emphasis: 0,
            blink: blink(
                16.05,
                19.61,
                22.79,
                25.68,
                30.15,
                34.39,
                37.79,
                43.39,
                46.41,
                50.91,
                53.69,
                56.13,
                63.73,
            ),
        },
    };
}

function capture(cues: Cue[]) {
    const buffer = ff('-ss', String(start), '-i', base + '.mp4', '-ar', '18000', '-ac', '1', '-f', 'f32le', '-');
    const pcm = new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / 4);
    const poses = Array.from({ length: Math.ceil(durationFrames / 2) }, (_, index) => {
        const t = start + index / 9;
        const cue = cues.filter((c) => c.t <= t).at(-1);
        const power = pcm.subarray(index * 2000, index * 2000 + 2000).reduce((total, v) => total + v * v, 0);
        return performance(t, Math.min(1, Math.sqrt(power / 2000) * 7), cue?.speaker);
    });
    for (const second of [true, false]) {
        const selected = poses
            .map((pose, index) => ({ pose, index }))
            .filter(({ pose }) => voters(pose.time) === second);
        const dir = folder + (second ? '/voters' : '/rivals');
        mkdirSync(dir, { recursive: true });
        const json = JSON.stringify(selected.map(({ pose }) => pose));
        const cache = createHash('sha256')
            .update(json)
            .update(hash('studio/echo-stage.py'))
            .update(hash('studio/discard-stage.py'))
            .digest('hex');
        const marker = dir + '/completed.txt';
        if (!existsSync(marker) || readFileSync(marker, 'utf8') !== cache) {
            writeFileSync(dir + '/acting.json', json);
            execFileSync(
                blender,
                [
                    '-b',
                    '--factory-startup',
                    '-t',
                    '4',
                    '--python-exit-code',
                    '1',
                    '-P',
                    'studio/echo-stage.py',
                    '--',
                    dir,
                ],
                { timeout: 400000, windowsHide: true, maxBuffer: 32000000 },
            );
            writeFileSync(marker, cache);
        }
        selected.forEach(({ index }, i) =>
            copyFileSync(
                dir + '/' + String(i).padStart(4, '0') + '.jpg',
                folder + '/' + String(index).padStart(4, '0') + '.jpg',
            ),
        );
    }
}

export function renderTableShow(path: string, voice: Voice, expected: string) {
    const recap = path.endsWith('seer-split');
    const aligned = recap || path.endsWith('seer-ballots');
    const edit = showEdit(voice, expected, aligned, recap);
    const original = read(base + '.json');
    capture(original.timeline);
    const { events, line } = orbitSubtitles();
    function label(a: number, b: number, x: number, y: number, size: number, text: string, gold = false) {
        // A 9 fps camera exposes a new pair only on even output frames.
        // Floor to ASS centiseconds so rounding never delays a boundary.
        const time = (value: number) =>
            aligned ? Math.floor((Math.ceil((value - start) * 9 - 1e-6) * 100) / 9) / 100 : value - start;
        line(
            time(a),
            time(b),
            gold ? 'Title' : 'Line',
            '{\\an5\\pos(' + x + ',' + y + ')\\fs' + size + '}' + text,
        );
    }
    const end = 1162 / 18;
    const changes = [start, 26.45, 29.86, 31.59, 33.4, 39.39, 42.51, 47.15, 50.02, 57.55, 62, end];
    changes.slice(0, -1).forEach((a, i) => {
        const b = changes[i + 1],
            num = voters(a) ? 2 : 1;
        label(a, b, 91, 163, 29, 'GPT-' + num);
        label(a, b, 868, 163, 29, 'CLAUDE-' + num);
        label(a, b, 91, 205, 19, 'GPT-6 LUNA', true);
        label(a, b, 868, 205, 19, 'OPUS 5.5', true);
    });
    if (aligned) {
        label(
            start,
            19.95,
            480,
            25,
            25,
            recap ? 'EARLIER    /    THE ACCUSATION' : 'EARLIER    /    THE FIRST ACCUSATION',
            true,
        );
        label(19.95, 26.45, 480, 25, 25, 'ONE NIGHT WEREWOLF    /    ONLY ONE SEER', true);
    } else label(start, 26.45, 480, 25, 25, 'ONE NIGHT WEREWOLF    /    ONLY ONE SEER', true);
    label(26.45, 45.05, 480, 25, 26, 'FOUR VOTES    /    A TIE ELIMINATES BOTH', true);
    if (aligned) {
        label(45.05, 47.15, 480, 25, 24, 'SIMULTANEOUS VOTE    /    3 OF 4 SHOWN', true);
        if (recap) {
            label(45.05, 47.15, 480, 400, 31, 'BOTH GPTs VOTED FOR CLAUDE-1', true);
            label(45.05, 47.15, 480, 465, 31, 'Claude-1 voted for GPT-1.');
            label(
                start,
                26.45,
                480,
                353,
                16,
                'PUBLIC EXCERPTS    /    STAGED REACTIONS    /    SYNTHETIC VOICES',
                true,
            );
        }
        label(45.05, 47.15, 91, 256, 20, '1 VOTE', true);
        label(45.05, 47.15, 868, 256, 20, '2 VOTES', true);
        if (!recap) label(45.05, 47.15, 91, 296, 20, 'Claude-1');
        if (!recap) label(45.05, 47.15, 868, 296, 20, 'GPT-1 + GPT-2');
        label(47.15, 50.02, 480, 25, 27, 'FOURTH BALLOT    /    CLAUDE-2 VOTED FOR GPT-1', true);
        label(50.02, 54.27, 91, 255, 21, 'VOTED BY', true);
        label(50.02, 54.27, 868, 255, 21, 'VOTED BY', true);
        label(50.02, 54.27, 91, 298, 21, recap ? 'Both Claudes' : 'Claude-1 + 2');
        label(50.02, 54.27, 868, 298, 21, recap ? 'Both GPTs' : 'GPT-1 + 2');
        label(50.02, 54.27, 480, 25, 30, '2–2    /    BOTH ELIMINATED', true);
    } else {
        label(45.05, 50.02, 480, 25, 24, 'SIMULTANEOUS VOTE    /    3 OF 4 SHOWN', true);
        label(45.05, 47.15, 480, 399, 24, 'GPT-1   1     /     CLAUDE-1   2', true);
        label(45.05, 47.15, 480, 468, 34, 'A tie eliminates both.');
        label(50.02, 54.27, 480, 25, 28, 'GPT-1   2      /      CLAUDE-1   2     •     BOTH OUT', true);
    }
    label(54.27, 57.55, 480, 25, 30, 'SEER                  /                  WEREWOLF', true);
    label(57.55, 62, 480, 25, 25, 'CLAUDE-2 VOTED FOR GPT-1    /    2–2', true);
    label(62, end, 480, 25, 26, 'EARLIER    /    CLAUDE-1', true);
    const cues: Cue[] = original.timeline;
    for (const [i, cue] of cues.entries()) {
        if (cue.t < 14.5 || !cue.caption) continue;
        const a = Math.max(start, cue.t),
            b = cues[i + 1]?.t ?? end;
        const text = cue.seq === 73 ? 'I saw Claude-1 as a Werewolf.' : cue.caption;
        const tag =
            cue.shot === 'price'
                ? 'COMMENTARY'
                : cue.shot === 'fourth'
                  ? aligned
                      ? 'CLAUDE-2   /   2–2'
                      : 'CLAUDE-2   /   VOTED GPT-1'
                  : cue.speaker?.toUpperCase();
        label(a, b, 480, 399, 22, tag ?? '', true);
        label(a, b, 480, 474, 32, text);
    }
    writeFileSync(path + '.ass', events.join('\n'));
    const graph = [
        '[0:v]fps=18,trim=end_frame=224,setpts=PTS-STARTPTS,setsar=1[open]',
        '[1:v]fps=18,trim=end_frame=' +
            durationFrames +
            ',scale=600:300,setsar=1,pad=960:540:180:58:0x0b1119,ass=' +
            path +
            '.ass[scene]',
        '[open][scene]concat=n=2:v=1:a=0,settb=1/18,setpts=N[out]',
        '[0:a]asplit[before][after]',
        '[before]atrim=end=' + opening + ',asetpts=PTS-STARTPTS[a]',
        '[after]atrim=start=' + start + ',asetpts=PTS-STARTPTS,afade=t=in:d=0.008[b]',
        '[a][b]concat=n=2:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '9',
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[out]',
        '-map',
        '[sound]',
        '-r',
        '18',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        path + '.mp4',
    );
    assert.equal(
        ff('-i', path + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length,
        224 + durationFrames,
    );
    const inspection = inspectSeats(path);
    writeFileSync(path + '.seats.json', JSON.stringify(inspection, null, 2));
    if (aligned) {
        const packets = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
        assert(packets(path).equals(packets(root + '/archive/seer-table')));
    }
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}
