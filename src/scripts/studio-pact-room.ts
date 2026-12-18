import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { showEdit } from './studio-table-show.ts';

const base = 'exports/studio/archive/seer-split';
const blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const firstFrame = 422;
const lastFrame = 548;
const fps = 18;
type Voice = Parameters<typeof showEdit>[0];

export function pactRoomTrials(root: string) {
    const dir = join(root, 'cycles', 'seer-split');
    const feedback = join(dir, 'producer.json');
    const report = join(dir, 'report.json');
    if (![feedback, report, blender].every((f) => existsSync(f))) return [];
    const previous = read(report),
        review = read(feedback);
    if (
        previous.sha256 !== review.hash ||
        !review.recommendations.some((s: string) => s.includes('shared four-seat angle'))
    )
        return [];
    const prior = join(root, 'cycles', 'seer-room');
    const notes = join(prior, 'producer.json'),
        rendered = join(prior, 'report.json');
    const ready =
        existsSync(notes) &&
        existsSync(rendered) &&
        read(notes).hash === read(rendered).sha256 &&
        read(notes).recommendations.some((s: string) => s.includes('four-seat promise'));
    const replay = ready
        ? [
              {
                  id: 'seer-together',
                  asset: 'archive/seer-together',
                  after: 'seer-room',
                  impact: 83,
                  baseline: read(rendered).sha256,
                  story: previous.story,
                  hypothesis:
                      'Does seeing the actual voting blocs over the original promise give the last line a second meaning?',
              },
          ]
        : [];
    return [
        ...replay,
        {
            id: 'seer-room',
            asset: 'archive/seer-room',
            after: 'seer-split',
            impact: 82,
            baseline: previous.sha256,
            story: previous.story,
            hypothesis:
                'Does the offer of a pact feel more precarious if the rival who agrees and the voter who never does are both visible?',
        },
    ];
}
export function pactRoomEdit(voice: Voice, expected: string) {
    const source = showEdit(voice, read('exports/studio/cycles/seer-split/report.json').baseline, true, true);
    assert.equal(hash(base + '.mp4'), expected);
    assert.deepEqual(read(base + '.json'), source);
    assert.deepEqual(
        source.timeline
            .filter((cue: { t: number }) => cue.t > 23 && cue.t < 30)
            .map((cue: { seq: number }) => cue.seq),
        [135, 144, 152],
    );
    return {
        ...source,
        baseline: expected,
        room: {
            firstFrame,
            lastFrame,
            fps,
            staged: true,
            seats: ['GPT-1', 'GPT-2', 'Claude-2', 'Claude-1'],
            direction: 'A hand offered and withdrawn. Neither voter touches the other.',
        },
    };
}

export function stagePact(index: number, volume: number) {
    const t = index / fps;
    const rise = (at: number, d = 0.28) => {
        const u = Math.max(0, Math.min(1, (t - at) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.28) => rise(a, d) - rise(b, d);
    const blink = (...times: number[]) => Math.max(0, ...times.map((x) => 1 - Math.abs(t - x) * 10));
    const agreement = beat(3.28, 4.94);
    const recoil = rise(6.18, 0.26);
    const offer = beat(1.21, 4.37, 0.46);
    const listen = beat(3.55, 4.99);
    const rival = { paddle: 0, tilt: 0, low_grip: true, emphasis: 0 };
    return {
        camera: [-0.43 + 0.86 * rise(2.51, 3.6), -8.65 + 0.4 * rise(0.4, 5.8), 1.86],
        target: [0, 0, 0.94],
        rivals: {
            stage: 'debate',
            time: t,
            blue: {
                ...rival,
                voice: 0,
                look: 0.93 - 0.65 * beat(1.51, 2.21),
                turn: 0.89 - 0.32 * beat(1.58, 2.36),
                blink: blink(0.92, 4.87),
                lean: 0.64 * listen,
                slump: 0.51 + 0.3 * agreement - 0.76 * recoil,
                pride: 0.69 * recoil,
                shock: 0.53 * beat(3.61, 3.92),
                lift: 0.4 * recoil,
            },
            red: {
                ...rival,
                voice: t >= 3.36 && t < 5.09 ? volume : 0,
                turn: 0.88 - 0.54 * agreement + 0.25 * recoil,
                look: -0.98 + 0.64 * agreement,
                blink: blink(1.8, 4.64),
                lean: 0.78 * agreement - 0.42 * recoil,
                shock: beat(6.08, 6.57, 0.16),
                pride: 0.39 + 0.52 * agreement - 0.39 * recoil,
                slump: 0.91 * recoil,
                lift: 0.78 * beat(3.39, 4.45) + 0.34 * beat(6.19, 6.48, 0.2),
            },
        },
        voters: {
            stage: 'debate',
            voters: true,
            time: t,
            blue: {
                voice: t >= 5.09 ? volume : 0,
                turn: 0.85 - 0.57 * beat(1.64, 2.83) + 0.26 * rise(3.63),
                look: 1 - 1.36 * beat(1.49, 2.68),
                blink: blink(0.5, 3.08, 5.86),
                lean: 0.7 * beat(5.09, 6.51),
                shock: 0.43 * beat(0.28, 0.78),
                slump: 0.73 * beat(1.46, 3.03),
                pride: 0.53 * rise(4.83),
                lift: 0.75 * beat(5.54, 6.52),
                emphasis: 0.79 * beat(2.13, 2.87),
            },
            red: {
                voice: t < 3.36 ? volume : 0,
                turn: 1 - 3.06 * listen,
                look: -0.97 + 1.93 * beat(3.41, 4.87),
                blink: blink(0.66, 3.6, 5.12),
                lean: 0.87 * offer,
                slump: 0.61 * recoil,
                pride: 0.63 * offer,
                shock: 0.57 * beat(3.53, 3.97) + 0.6 * beat(6.15, 6.65),
                lift: 0.6 * beat(0.24, 1.23),
                emphasis: 0,
                reach: offer,
            },
        },
    };
}

export function renderPactRoom(path: string, voice: Voice, expected: string) {
    const edit = pactRoomEdit(voice, expected);
    const audio = ff(
        '-ss',
        String(firstFrame / fps),
        '-i',
        base + '.mp4',
        '-t',
        '7',
        '-ar',
        '18000',
        '-ac',
        '1',
        '-f',
        'f32le',
        '-',
    );
    const pcm = new Float32Array(audio.buffer, audio.byteOffset, audio.length / 4);
    const poses = Array.from({ length: lastFrame - firstFrame }, (_, i) => {
        const power = pcm.subarray(i * 1000, (i + 1) * 1000).reduce((total, v) => total + v * v, 0);
        return stagePact(i, Math.min(1, Math.sqrt(power / 1000) * 7));
    });
    const folder = renderSharedRoom(poses);
    const { events, line } = orbitSubtitles();
    edit.room.seats.forEach((id: string, i: number) => {
        const x = [146, 368, 592, 814][i];
        line(0, 7, 'Line', '{\\an5\\pos(' + x + ',345)\\fs24}' + id);
    });
    writeFileSync(path + '.ass', events.join('\n'));
    const graph =
        '[1:v]setsar=1,pad=960:540:0:46:0x0b1119,ass=' +
        path +
        '.ass,crop=960:320:0:46,setpts=PTS-STARTPTS+422/18/TB[room];[0:v][room]overlay=0:46:eof_action=pass:enable=between(n\\,422\\,547)[out]';
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '18',
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        graph,
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        path + '.mp4',
    );
    const packets = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(packets(path).equals(packets(base)));
    assert.equal(
        ff('-i', path + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length,
        1107,
    );
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}

interface SpokenCue {
    t: number;
    seq?: number;
    speaker?: string;
    id?: string;
    start?: number;
    end?: number;
    caption: string;
}

export function closingReplay(timeline: SpokenCue[], seats: string[], ballots: [number, string, string][]) {
    const final = timeline.at(-1);
    if (
        !final?.seq ||
        !final.id ||
        !final.speaker ||
        final.start === undefined ||
        final.end === undefined ||
        final.end <= final.start
    )
        return;
    const first = timeline.find(
        (cue) =>
            cue.seq === final.seq &&
            cue.speaker === final.speaker &&
            cue.id === final.id &&
            cue.start === final.start &&
            cue.end === final.end &&
            cue.caption === final.caption &&
            cue.t < final.t,
    );
    if (
        !first ||
        !seats.includes(final.speaker) ||
        ballots.length !== seats.length ||
        new Set(seats).size !== seats.length
    )
        return;
    const choices = seats.map((seat) => ballots.find((row) => row[1] === seat)?.[2]);
    if (!choices.every((choice) => choice && seats.includes(choice))) return;
    const middle = seats.length / 2;
    const left = choices[0],
        right = choices[middle];
    if (!left || !right || left === right || !choices.every((choice, i) => choice === (i < middle ? left : right)))
        return;
    return {
        first: Math.round(first.t * fps),
        last: 2 * Math.ceil((final.t * fps) / 2),
        frames: Math.ceil(((final.end - final.start) * fps) / 1000),
        left,
        right,
        seq: final.seq,
    };
}

const room = 'exports/studio/archive/seer-room';
export function callbackEdit(voice: Voice, expected: string) {
    const edit = pactRoomEdit(voice, read('exports/studio/cycles/seer-room/report.json').baseline);
    assert.equal(hash(room + '.mp4'), expected);
    assert.deepEqual(read(room + '.json'), edit);
    const callback = closingReplay(edit.timeline, edit.room.seats, edit.ballots);
    assert(callback && callback.first >= firstFrame && callback.first + callback.frames <= lastFrame);
    return { ...edit, baseline: expected, callback };
}

export function renderCallback(path: string, voice: Voice, expected: string) {
    const edit = callbackEdit(voice, expected);
    const { first, last, frames, left, right } = edit.callback;
    const { events, line } = orbitSubtitles();
    const remaining = 1107 - last;
    for (const [x, choice] of [
        [240, left],
        [720, right],
    ] as const) {
        line(0.78, remaining / fps, 'Title', '{\\an5\\pos(' + x + ',401)\\fs30}VOTED FOR ' + choice.toUpperCase());
    }
    writeFileSync(path + '.ass', events.join('\n'));
    // Freeze the last spoken frame before GPT-2 begins a different sentence.
    const graph = [
        '[0:v]fps=18,split[main][copy]',
        '[copy]trim=start_frame=' +
            first +
            ':end_frame=' +
            (first + frames) +
            ',setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=' +
            (remaining - frames) +
            ',drawbox=x=0:y=367:w=960:h=66:color=0x0b1119:t=fill,ass=' +
            path +
            '.ass,crop=960:386:0:46,setpts=PTS-STARTPTS+' +
            last +
            '/18/TB[echo]',
        '[main][echo]overlay=0:46:eof_action=pass:enable=gte(n\\,' + last + ')[out]',
    ];
    ff(
        '-i',
        room + '.mp4',
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        path + '.mp4',
    );
    const packets = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(packets(path).equals(packets(room)));
    assert.equal(
        ff('-i', path + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length,
        1107,
    );
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}

export function renderSharedRoom(poses: unknown[]) {
    const json = JSON.stringify(poses);
    const cache = createHash('sha256')
        .update(json)
        .update(hash('studio/pact-room.py'))
        .update(hash('studio/spectrum.py'))
        .update(hash('studio/echo-stage.py'))
        .update(hash('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 12);
    const folder = 'exports/studio/pact-room/' + cache;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/acting.json', json);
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
            'studio/pact-room.py',
            '--',
            folder,
        ],
        {
            timeout: 360000,
            maxBuffer: 20000000,
            windowsHide: true,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        },
    );
    return folder;
}
