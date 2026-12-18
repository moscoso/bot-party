import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { reversals } from './studio-reversals.ts';

const root = 'exports/studio/';
const base = root + 'archive/divide-relief-room';
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const rate = 12;
const shots = [
    { start: 0, end: 5.25, title: 'GPT-6 LUNA    vs    CLAUDE OPUS 5.5' },
    { start: 18, end: 22, title: 'ROUND 6     /     GOVERNMENT ELECTED     4–3' },
    { start: 36.5, end: 39.04, title: 'LIBERALS WIN     /     GPT-4 ELIMINATED GPT-2' },
];
type Lead = ReturnType<typeof reversals>[number];

export function chamberPose(lead: Lead, seat: string, i: number, time: number) {
    const vote = time >= 18 && time < 22;
    const result = time >= 36.5;
    const wins = lead.winners.includes(seat);
    const yes = lead.ja.includes(seat);
    const phase = time * 3.7 + i * 1.53;
    const ease = (start: number, length = 0.36) =>
        0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, (time - start) / length)));
    const cheering = result && wins ? ease(36.54 + (i % 3) * 0.11) : 0;
    const loss = result && !wins ? ease(36.56 + i * 0.13) : 0;
    const doubt = vote ? ease(20.75 + i * 0.07) : 0;
    const split = vote ? ease(18.1, 0.27) - ease(20.84, 0.48) : 0;
    const attention = vote ? doubt : result ? ease(36.56) : ease(1.02 + i * 0.21) - ease(4.49);
    const turn = Math.sign(3 - i) * attention;
    return {
        lamp: result ? (wins ? 'winner' : 'off') : vote ? (yes ? 'yes' : 'no') : 'off',
        open: Math.abs(((time + i * 0.31) % 2.67) - 1.22) < 0.065 ? 0.11 : 1 - 0.36 * loss,
        smile: result
            ? cheering - loss
            : vote
              ? (yes ? 0.8 : -0.65) * (1 - doubt)
              : 0.53 * Math.sin(i + time * 0.75),
        lift: cheering * (0.91 + 0.08 * Math.sin(phase * 2)) + (yes ? split * 0.82 : 0),
        both: result && wins,
        pitch: 0.27 * loss + (vote && !yes ? 0.09 * split : 0) + 0.035 * Math.sin(phase),
        tilt: 0.06 * Math.cos(phase) + 0.19 * loss - 0.11 * cheering,
        bounce: 0.019 * Math.sin(phase) + cheering * (0.095 + 0.055 * Math.sin(phase * 2)) - 0.14 * loss,
        gaze: 0.064 * turn,
        turn: 0.42 * turn + (vote && !yes ? 0.19 * Math.sin(time * 10) * split : 0),
        lean: 0.095 * turn,
    };
}

export function chamberEdit() {
    const film: { source: string; lead: Lead; timeline: unknown[] } = read(base);
    const parent = hash(base + '.mp4');
    assert.equal(parent, read(root + 'cycles/divide-relief-room/report').sha256);
    const lead = reversals(read('data/games/' + film.source)).find((row) => row.vote === film.lead.vote);
    assert(lead);
    assert.deepEqual(lead, film.lead);
    assert.deepEqual(
        [lead.round, lead.finalRound, lead.president, lead.target, lead.wasHitler],
        [6, 8, 'GPT-4', 'GPT-2', true],
    );
    assert.deepEqual(lead.winners, ['Claude-1', 'Claude-2', 'Claude-3', 'GPT-4']);
    const seats = [...lead.ja, ...lead.nein];
    assert.deepEqual(seats, ['GPT-1', 'GPT-2', 'GPT-3', 'GPT-4', 'Claude-1', 'Claude-2', 'Claude-3']);
    return {
        ...film,
        chamber: {
            parent,
            seats,
            shots,
            rate,
            lead,
            direction:
                'Staged reactions to simultaneous public ballots and final team results. Gestures are illustrative.',
        },
    };
}

export function renderChamber(path: string) {
    const edit = chamberEdit();
    const { seats, lead } = edit.chamber;
    const frames = shots.flatMap(({ start, end }) =>
        Array.from({ length: Math.ceil((end - start) * rate) }, (_, n) =>
            seats.map((seat, i) => chamberPose(lead, seat, i, start + n / rate)),
        ),
    );
    const folder = renderSeats(seats, frames);
    const { events, line } = orbitSubtitles();
    const filters = ['[1:v]split=3[open][vote][end]'];
    let frame = 0;
    for (const [index, { start, end, title }] of shots.entries()) {
        const count = Math.ceil((end - start) * rate);
        const input = ['open', 'vote', 'end'][index];
        filters.push(
            '[' +
                input +
                ']trim=start_frame=' +
                frame +
                ':end_frame=' +
                (frame + count) +
                ',fps=24,setpts=PTS-STARTPTS+' +
                Math.round(start * 24) +
                '[shot' +
                index +
                ']',
        );
        frame += count;
        const previous = index ? 'mix' + (index - 1) : '0:v';
        filters.push(
            '[' +
                previous +
                '][shot' +
                index +
                "]overlay=0:0:enable='gte(t," +
                start +
                ')*lt(t,' +
                end +
                ")'[mix" +
                index +
                ']',
        );
        line(start, end, 'Title', title);
        seats.forEach((seat, i) => {
            const x = Math.round(480 + ((i - 3) * 1.66 * 960) / 11.9);
            const at = (y: number) => '{\\an5\\pos(' + x + ',' + y + ')\\fs23}';
            line(start, end, 'Line', at(299) + seat);
            const status =
                index === 1
                    ? lead.ja.includes(seat)
                        ? 'YES'
                        : 'NO'
                    : index === 2
                      ? lead.winners.includes(seat)
                          ? 'WINNER'
                          : seat === lead.target
                            ? 'HITLER'
                            : 'LOST'
                      : '';
            if (status) line(start, end, 'Title', at(335) + status);
        });
    }
    writeFileSync(path + '.ass', events.join('\n'));
    filters.push('[mix2]ass=' + path + '.ass[out]');
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        filters.join(';'),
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
    const audio = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(path).equals(audio(base)));
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}

function renderSeats(seats: string[], frames: unknown[]) {
    const colors = [
        [0.06, 0.4, 0.91],
        [0.03, 0.65, 0.43],
        [0.14, 0.77, 0.95],
        [0.9, 0.06, 0.04],
        [0.95, 0.47, 0.12],
        [1, 0.75, 0.37],
        [0.46, 0.16, 0.95],
    ];
    const data = JSON.stringify({ seats, frames, colors });
    const key = createHash('sha256')
        .update(data)
        .update(hash('studio/chamber.py'))
        .update(hash('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'chamber/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/acting.json', data);
    execFileSync(
        'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
        ['-b', '--factory-startup', '-t', '4', '--python-exit-code', '1', '-P', 'studio/chamber.py', '--', folder],
        {
            windowsHide: true,
            timeout: 360000,
            maxBuffer: 10000000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        },
    );
    return folder;
}

const ensemble = root + 'archive/divide-chamber';
export function closeEdit() {
    const edit = chamberEdit();
    const parent = hash(ensemble + '.mp4');
    assert.equal(parent, read(root + 'cycles/divide-chamber/report').sha256);
    assert.deepEqual(read(ensemble), edit);
    const game = read('data/games/' + edit.source);
    const exits = game.events.filter(
        (event: { type: string; visibility: { scope: string } }) =>
            event.type === 'secret-hitler.execution' && event.visibility.scope === 'public',
    );
    assert.equal(
        exits.find((event: { data: { round: number } }) => event.data.round === 7).data.target,
        'Claude-1',
    );
    return {
        ...edit,
        coverage: {
            parent,
            frames: [
                [126, 256],
                [528, 628],
            ],
            direction: 'Follow the endorsement and the eventual president. The round-seven exit is public.',
        },
    };
}

export function renderClose(path: string) {
    const edit = closeEdit();
    const { seats, lead } = edit.chamber;
    const sound = ff('-i', base + '.mp4', '-map', '0:a', '-ac', '1', '-ar', '12000', '-f', 'f32le', '-');
    const samples = new Float32Array(sound.buffer, sound.byteOffset, sound.length / 4);
    const frames = edit.coverage.frames.flatMap(([first, end], shot) =>
        Array.from({ length: (end - first) / 2 }, (_, frame) => {
            const t = (first + frame * 2) / 24;
            const age = frame / rate;
            const block = samples.slice(Math.round(t * 12000), Math.round(t * 12000) + 1000);
            const rms = Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / block.length);
            const ease = (start: number, length = 0.35) =>
                0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (age - start) / length)));
            return seats.map((seat, i) => {
                const actor = chamberPose(lead, seat, i, t);
                const camera =
                    shot === 0 ? [-3.32, 6.5] : [-0.7 + 0.7 * ease(0.05, 2.6), 7.35 - 1.16 * ease(0.35, 3.4)];
                const endorse = ease(0.43) - ease(2.04);
                if (shot === 0) {
                    if (i === 1) {
                        actor.turn = -0.57 * endorse + 0.26 * ease(2.28);
                        actor.gaze = -0.072 * endorse + 0.04 * ease(2.1);
                        actor.lift = 0.52 * endorse;
                        actor.smile = 0.64;
                    } else {
                        actor.turn = Math.sign(1 - i) * 0.46 * ease(0.55);
                        actor.smile = i === 0 ? 0.91 * ease(1.36) : -0.43 * ease(2.62);
                    }
                } else {
                    actor.turn = 0.47 * Math.sign(3 - i) * ease(0.1 + i * 0.1);
                    actor.gaze = 0.075 * Math.sign(3 - i);
                    actor.smile = i === 3 ? -0.92 * ease(0.61) : -0.32;
                    if (i === 3) {
                        actor.pitch = 0.24 * (ease(0.77) - ease(2.48));
                        actor.turn = -0.55 * ease(2.53);
                        actor.gaze = -0.08 * ease(2.39);
                    }
                    if (i === 4) actor.bounce = -2.8;
                }
                return { ...actor, camera, voice: shot === 0 && i === 1 ? Math.min(1, 5 * rms) : 0 };
            });
        }),
    );
    const folder = renderSeats(seats, frames);
    const { events, line } = orbitSubtitles();
    line(5.25, 10.66, 'Title', 'ROUND 6   /   ELECT GPT-3 + GPT-1?');
    ['GPT-1', 'GPT-2', 'GPT-3'].forEach((name, i) =>
        line(5.25, 10.66, 'Line', '{\\an5\\pos(' + (235 + 245 * i) + ',331)\\fs24}' + name),
    );
    line(22, 26.16, 'Title', 'ROUND 8   /   GPT-4 MUST ELIMINATE ONE');
    line(22, 26.16, 'Line', '{\\an5\\pos(480,333)\\fs23}CLAUDE-1 OUT IN ROUND 7     /     FIND HITLER TO WIN');
    writeFileSync(path + '.ass', events.join('\n'));
    const graph = [
        '[1:v]split=2[a][b]',
        '[a]trim=end_frame=65,fps=24,setpts=PTS-STARTPTS+126[endorse]',
        '[b]trim=start_frame=65,fps=24,setpts=PTS-STARTPTS+528[choice]',
        "[0:v][endorse]overlay=enable='between(n,126,255)'[one]",
        "[one][choice]overlay=enable='between(n,528,627)'[two]",
        "[two]drawbox=x=0:y=0:w=116:h=362:color=0x080e20:t=fill:enable='between(n,256,431)'," +
            "drawbox=x=844:y=0:w=116:h=362:color=0x080e20:t=fill:enable='between(n,256,431)',ass=" +
            path +
            '.ass,trim=end_frame=937[out]',
    ];
    ff(
        '-i',
        ensemble + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '/%04d.jpg',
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
    const audio = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(path).equals(audio(base)));
    const count = (stem: string) =>
        ff('-i', stem + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length;
    assert.equal(count(path), count(base));
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}
