import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { composeStage, ff, frameVolume, juryFrame, payoffFrame, renderStage, title } from './studio-claims.ts';

const base = 'seer-216836d8-button';
const root = 'exports/studio/';
const windows = [
    [0, 45],
    [99, 148],
    [236, 273],
];
const fps = 12;

export function roomEdit() {
    const report = JSON.parse(readFileSync(root + 'cycles/' + base + '/report.json', 'utf8'));
    return {
        baseline: report.sha256,
        windows,
        fps,
        seed: 304,
        stage: 'Two pairs at one desk. Face-down center cards and reactions are staged. No extra dialogue.',
    };
}

export function roomFrame(t: number, volume: number) {
    const claims = payoffFrame(t, volume);
    const voters = juryFrame(t, volume);
    const ease = (start: number, length = 0.28) => {
        const p = Math.min(1, Math.max(0, (t - start) / length));
        return p * p * (3 - 2 * p);
    };
    const hold = (from: number, to: number) => ease(from) - ease(to);
    const opening = t < 5;
    const center = t >= 8 && t < 13;
    const pan = ease(0, 3.75);
    const dip = hold(8.5, 11.48);
    if (opening) {
        claims.blue.turn = 0.35 + 0.34 * ease(1.94);
        claims.blue.look = 0.91;
        voters.blue.turn = 0.1 + 0.7 * hold(2.1, 3.14);
        voters.blue.look = -0.92 + 1.86 * hold(2.07, 3.18);
        voters.red.look = -1;
        voters.red.turn = 0.66;
        voters.red.slump = 0.67 * ease(2.7);
        voters.red.shock = 0.7 * ease(3.12);
        voters.red.blink = hold(2.01, 2.13);
    } else if (center) {
        // Keep the hearing public. A glance at the cards does not turn them over.
        voters.blue.slump = 0.83 * dip;
        voters.blue.look = -0.95;
        voters.red.look = -1;
        voters.red.turn = 0.72;
        voters.red.pride = 0.81 * ease(10.12);
        voters.red.blink = hold(9.44, 9.53);
        claims.red.look = 0.92;
        claims.red.turn = -0.62;
        claims.red.slump = 0.46 * dip;
        claims.red.lift = 0.48 * hold(8.5, 9.87);
    } else {
        claims.blue.shock = 0.86 * hold(20.08, 20.85);
        claims.blue.turn = 0.62;
        claims.blue.look = 0.95;
        claims.red.turn = -0.54;
        claims.red.look = 0.94;
        claims.red.pride = 0.91 * ease(20.11);
        voters.red.turn = 0.77;
        voters.red.look = -1;
        voters.red.pride = 0.7 * hold(20.07, 22.21);
    }
    const camera = opening
        ? [-0.96 + pan * 1.44, -9.18 + 0.8 * pan, 3.1 - 0.99 * pan]
        : center
          ? [0.35 - 0.65 * ease(8.25, 4), -8.83, 3.16 + dip * 0.88]
          : [0.73 - 1.42 * ease(19.67, 3.08), -8.42, 2.39];
    return { claims, voters, camera, aim: [0, -0.23, center ? 0.71 : 0.87] };
}

export function renderRoom(id: string) {
    assert.equal(id, 'seer-216836d8-room');
    const target = root + 'archive/' + id;
    const input = root + 'archive/' + base + '.mp4';
    const edit = roomEdit();
    assert.equal(createHash('sha256').update(readFileSync(input)).digest('hex'), edit.baseline);
    const film = JSON.parse(readFileSync(root + 'archive/' + base + '.json', 'utf8'));
    const pcm = ff('-i', input, '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const indices = windows.flatMap(([start, end]) => Array.from({ length: end - start }, (_, i) => i + start));
    renderStage(
        target,
        indices.map((i) => roomFrame(i / fps, frameVolume(pcm, i))),
        'studio/moon-stage.py',
    );
    const scene = [
        'scale=960:376',
        title('CLAUDE-1', 154, 9, '0x9adfff', 20),
        title('CLAUDE-3', 380, 9, '0xffcc67', 20),
        title('GPT-4', 580, 9, '0x81ffcb', 20),
        title('GPT-2', 806, 9, '0xff8778', 20),
        title('CLAUDE OPUS 5.5     /     ONE NIGHT WEREWOLF     /     GPT-6 LUNA', 480, 343, 'white', 17, 'lt(t,3.75)'),
        title('THREE CENTER CARDS    /    ONLY ONE SEER IN THE GAME', 480, 343, '0xffd077', 17, 'between(t,3.75,7.82)'),
        title('GPT-2    /    WEREWOLF', 480, 343, '0xff8778', 18, 'gte(t,7.83)'),
    ].join(',');
    const filter =
        '[1:v]' +
        scene +
        ",setpts='PTS+(54*gte(N,45)+88*gte(N,94))/12/TB'[room];" +
        "[0:v][room]overlay=0:0:eof_action=pass:enable='lt(t,3.75)+between(t,8.25,12.332)+between(t,19.666,22.749)'[out]";
    const draft = composeStage(input, target, target, filter);
    writeFileSync(target + '.json', JSON.stringify({ ...film, room: edit }, null, 2));
    renameSync(draft, target + '.mp4');
}

const coverage = [
    [45, 99],
    [148, 236],
    [273, 387],
    [420, 471],
];

export function coverageEdit(framed = false) {
    const previous = JSON.parse(readFileSync(root + 'cycles/seer-216836d8-room/report.json', 'utf8'));
    return {
        baseline: previous.sha256,
        windows: coverage,
        fps,
        ...(framed ? { reuse: 'seer-216836d8-coverage', layout: 'Seat and role margins' } : {}),
        stage: 'Close angles of the same four seats. Retain the hand insert and tally.',
    };
}

export function coverageFrame(t: number, volume: number) {
    const claims = payoffFrame(t, volume);
    const voters = juryFrame(t, volume);
    const village = (t >= 12 && t < 20) || (t >= 27 && t < 34);
    const side = village ? 1 : -1;
    const beat = (start: number, duration: number) => {
        const x = Math.min(1, Math.max(0, (t - start) / duration));
        return x * x * (3 - 2 * x);
    };
    // Dolly along the front of the desk. Never cross the line between the pairs.
    const motion =
        t < 10
            ? beat(4, 3.5)
            : t < 20
              ? beat(13, 6)
              : t < 27
                ? beat(22.75, 3.6)
                : t < 34
                  ? beat(27.2, 4.9)
                  : beat(35.2, 3.55);
    const camera = [-side * (0.46 + 0.55 * motion), -5.51 + 0.32 * motion, 1.86 - 0.27 * motion];
    const aim = [side * 1.87, 0, village ? 1.04 : 1];
    if (t >= 35) {
        voters.red.lift = 0.65 * beat(35.33, 0.3);
        voters.red.pride = 0.84;
        voters.blue.slump = 0.85;
    }
    return { claims, voters, camera, aim };
}

function roleStrip(x: number, name: string, role: string, color: string, when: string) {
    const rule = (y: number) =>
        'drawbox=x=' + (x - 43) + ':y=' + y + ':w=86:h=2:color=' + color + ":t=fill:enable='" + when + "'";
    return [rule(143), title(name, x, 157, color, 22, when), title(role, x, 195, 'white', 16, when), rule(226)];
}

export function renderCoverage(framed = false) {
    const previous = 'seer-216836d8-room';
    const input = root + 'archive/' + previous + '.mp4';
    const target = root + 'archive/seer-216836d8-' + (framed ? 'seats' : 'coverage');
    const edit = coverageEdit(framed);
    assert.equal(createHash('sha256').update(readFileSync(input)).digest('hex'), edit.baseline);
    const film = JSON.parse(readFileSync(root + 'archive/' + previous + '.json', 'utf8'));
    const pcm = ff('-i', input, '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const indices = coverage.flatMap(([from, to]) => Array.from({ length: to - from }, (_, i) => i + from));
    const frames = indices.map((i) => coverageFrame(i / fps, frameVolume(pcm, i)));
    const plates = edit.reuse ? root + 'archive/' + edit.reuse : target;
    if (framed) assert.deepEqual(JSON.parse(readFileSync(plates + '/acting.json', 'utf8')), frames);
    else renderStage(target, frames, 'studio/moon-stage.py');
    const positions = "setpts='PTS+(45+49*gte(N,54)+37*gte(N,142)+33*gte(N,256))/12/TB'";
    const visible = coverage.map(([start, end]) => 'between(n,' + start * 2 + ',' + (end * 2 - 1) + ')').join('+');
    const claudes = 'between(t,3.75,8.249)+between(t,22.75,26.999)+gte(t,35)';
    const gpts = 'between(t,12.33,19.665)+between(t,27,32.249)';
    const labels = [
        title('CLAUDE-1    /    DEALT SEER', 365, 9, '0x8bffcc', 20, claudes),
        title('CLAUDE-3    /    MINION', 654, 9, '0xffd077', 20, claudes),
        title('GPT-4    /    VILLAGE', 306, 9, '0x8bffcc', 20, gpts),
        title('GPT-2    /    WOLF', 595, 9, '0xff7768', 20, gpts),
        title(
            'GPT-2 IS THE WOLF    /    THE MINION HELPS THE WOLVES',
            480,
            342,
            '0xffd077',
            18,
            'between(t,3.75,8.249)',
        ),
        title('GPT-6 LUNA    /    ONE NIGHT WEREWOLF', 480, 342, 'white', 18, 'between(t,12.33,19.665)'),
        title('CLAUDE-3 SAYS THE SEER CARD WAS IN THE MIDDLE', 480, 342, '0xffd077', 18, 'between(t,27,30.24)'),
        title('THEN HOW COULD CLAUDE-1 HAVE BEEN DEALT IT?', 480, 342, '0xffd077', 18, 'between(t,30.25,32.249)'),
        title('CLAUDE-1 OUT    /    WOLVES WIN', 480, 342, '0xffd077', 20, 'gte(t,35)'),
    ];
    if (framed) {
        labels.splice(
            0,
            4,
            ...roleStrip(64, 'CLAUDE-1', 'DEALT SEER', '0x9adfff', claudes),
            ...roleStrip(896, 'CLAUDE-3', 'MINION', '0xffcc67', claudes),
            ...roleStrip(64, 'GPT-4', 'VILLAGE', '0x81ffcb', gpts),
            ...roleStrip(896, 'GPT-2', 'WOLF', '0xff8778', gpts),
        );
    }
    // The listener on the opposite wing is partly in frame. Offset the two crops symmetrically.
    const crop = framed
        ? "crop=560:300:'120-32*(between(n,54,141)+between(n,193,255))':0,scale=702:376,pad=960:376:130:0:color=0x06131f"
        : 'scale=960:376';
    const filter =
        '[1:v]' +
        crop +
        ',' +
        positions +
        '[stage];[0:v][stage]overlay=0:0:eof_action=pass:enable=' +
        "'" +
        visible +
        "'," +
        labels.join(',') +
        '[out]';
    const draft = composeStage(input, target, plates, filter);
    writeFileSync(target + '.json', JSON.stringify({ ...film, coverage: edit }, null, 2));
    renameSync(draft, target + '.mp4');
}
