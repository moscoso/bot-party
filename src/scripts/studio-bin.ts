import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { verifyDiscard } from './studio-discard.ts';

const root = 'exports/studio/';
const sources = ['discard-verdict', 'discard-seated'];
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const path = (index: number) => root + 'match/' + sources[index];
const fps = 24;

interface Excerpt {
    seq: number;
    from: number;
    to: number;
    text: string;
    context?: string;
}

// Times are in the two parent films. Source cuts inside a speech get fresh subtitles.
export function binEdit(cold: boolean) {
    const parents = sources.map((id, index) => {
        const film = read(path(index) + '.json');
        const hash = createHash('sha256')
            .update(readFileSync(path(index) + '.mp4'))
            .digest('hex');
        assert.equal(hash, read(root + 'cycles/' + id + '/report.json').sha256);
        assert.equal(film.fps, fps);
        verifyDiscard(film, read('data/games/' + film.source + '.json'));
        return { film, hash };
    });
    const [stage, replay] = parents.map((parent) => parent.film);
    assert.equal(stage.source, replay.source);
    const opening = { seq: 367, from: 20.33, to: 21.96, text: 'Nobody bins blue.' };
    const excerpts: Excerpt[] = [
        ...(cold ? [opening] : []),
        {
            seq: 361,
            from: 0.25,
            to: 4.08,
            text: 'I drew FFL, discarded the Liberal,',
            context: cold ? 'MOMENTS EARLIER' : 'ROUND 4',
        },
        { seq: 367, from: 16.46, to: 18.62, text: 'you drew a Liberal and THREW IT AWAY?' },
        ...(!cold ? [opening] : []),
        {
            seq: 386,
            from: 24.96,
            to: 28.38,
            text: 'I saw Liberal on GPT-1.',
            context: 'LATER   /   INVESTIGATION CLAIM',
        },
        {
            seq: 468,
            from: 34.67,
            to: 42.37,
            text: 'Drew two reds and a blue, tossed a red, gave Claude-2 a real choice. He picked blue!',
        },
        {
            seq: 468,
            from: 44.83,
            to: 53.5,
            text: "GPT-2, see? That's how you handle a Liberal card. Gently. With love.",
        },
        { seq: 766, from: 49.5, to: 66 + 7 / 24, text: stage.timeline.at(-1).text },
    ];
    let frames = 0;
    const timeline = excerpts.map(({ seq, from, to, text, context }) => {
        const input = seq === 468 ? 1 : 0;
        const cue = parents[input].film.timeline.find((line: { seq: number }) => line.seq === seq);
        assert(cue.text.includes(text));
        const first = Math.round(from * fps);
        const last = Math.round(to * fps);
        const start = frames / fps;
        frames += last - first;
        return {
            seq,
            input,
            first,
            last,
            start,
            duration: (last - first) / fps,
            text,
            id: cue.id,
            speaker: cue.playerId,
            context: context ?? '',
        };
    });
    const offset = timeline.at(-1)!.start - 49.5;
    return {
        source: stage.source,
        mode: 'Public excerpts, staged 3D, tactical replay and synthetic host',
        cold,
        inputs: sources.map((id, i) => ({ id, sha256: parents[i].hash })),
        fps,
        clock: frames / fps,
        timeline,
        omitted: replay.omitted,
        references: replay.references,
        hostEvents: stage.hostEvents,
        commentary: stage.commentary.map((cue: { start: number }) => ({ ...cue, start: cue.start + offset })),
    };
}

function label(text: string, y: number, size: number, when = '1') {
    return (
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':x=(w-tw)/2:y=" +
        y +
        ':fontcolor=white:fontsize=' +
        size +
        ":enable='" +
        when +
        "'"
    );
}

export function renderBin(asset: string) {
    const edit = binEdit(asset.endsWith('-cold'));
    const graph: string[] = [];
    const streams = edit.timeline.map((shot, i) => {
        const { first, last, input, duration, seq } = shot;
        const filters = ['trim=start_frame=' + first + ':end_frame=' + last, 'setpts=PTS-STARTPTS'];
        if (seq !== 766) {
            filters.push(
                'drawbox=x=0:y=402:w=960:h=138:color=0x071b23:t=fill',
                label(
                    shot.speaker +
                        '   /   ' +
                        (shot.context || (seq === 468 ? 'TACTICAL REPLAY' : 'PUBLIC EXCERPT')),
                    421,
                    19,
                ),
            );
            if (seq === 468) {
                const lines = shot.text.startsWith('Drew')
                    ? [
                          'Drew two reds and a blue, tossed a red,',
                          'gave Claude-2 a real choice.',
                          'He picked blue!',
                      ]
                    : ['GPT-2, see?', 'That’s how you handle a Liberal card.', 'Gently. With love.'];
                const [a, b] = shot.text.startsWith('Drew') ? [3.56, 6.28] : [2.57, 5.47];
                assert.equal(
                    lines.join(' '),
                    shot.text.replaceAll(String.fromCharCode(39), String.fromCharCode(8217)),
                );
                filters.push(
                    label(lines[0], 465, 32, 'lt(t,' + a + ')'),
                    label(lines[1], 465, 32, 'gte(t,' + a + ')*lt(t,' + b + ')'),
                    label(lines[2], 465, 32, 'gte(t,' + b + ')'),
                );
            } else filters.push(label(shot.text, 465, 32));
        }
        graph.push(
            '[' + input + ':v]' + filters.join(',') + '[v' + i + ']',
            '[' +
                input +
                ':a]atrim=start=' +
                first / fps +
                ':end=' +
                last / fps +
                ',asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st=' +
                (duration - 0.012) +
                ':d=0.012[a' +
                i +
                ']',
        );
        return '[v' + i + '][a' + i + ']';
    });
    graph.push(streams.join('') + 'concat=n=' + streams.length + ':v=1:a=1[v][a]');
    const out = root + asset;
    ff(
        '-i',
        path(0) + '.mp4',
        '-i',
        path(1) + '.mp4',
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        out + '.mp4',
    );
    writeFileSync(out + '.json', JSON.stringify(edit, null, 2));
}

const gentleFrames = root + 'discard/gentle-v2/';
const baseline = root + 'match/discard-cold.mp4';

export function gentleEdit() {
    const edit = binEdit(true);
    const parent = read(root + 'cycles/discard-cold/report.json');
    assert.equal(createHash('sha256').update(readFileSync(baseline)).digest('hex'), parent.sha256);
    assert.deepEqual(read(root + 'match/discard-cold.json'), edit);
    const shots = edit.timeline.filter((shot) => shot.seq === 468);
    const first = Math.round(shots[0].start * fps);
    const end = Math.round((shots[1].start + shots[1].duration) * fps);
    assert.deepEqual([first, end], [265, 658]);
    return {
        ...edit,
        insert: {
            first,
            end,
            rate: 12,
            frames: Math.ceil((end - first) / 2),
            parent: parent.sha256,
            direction:
                'Staged reconstruction of the claimed discard and pass. Claude-2 chose blue. Listener reactions are invented.',
        },
    };
}

function badge(text: string, x: string, y: number, when: string) {
    return label(text, y, 17, when).replace('x=(w-tw)/2', 'x=' + x) + ':box=1:boxcolor=0x05131f@0.86:boxborderw=6';
}

export function renderGentle(asset: string) {
    const edit = gentleEdit();
    const { first, end, frames } = edit.insert;
    if (!existsSync(gentleFrames + '0196.jpg')) {
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '-t', '4', '--python-exit-code', '1', '-P', 'studio/gentle.py', '--', gentleFrames],
            { windowsHide: true, timeout: 360000, maxBuffer: 4000000 },
        );
    }
    for (let index = 0; index < frames; index++) {
        const jpeg = readFileSync(gentleFrames + String(index).padStart(4, '0') + '.jpg');
        assert.equal(jpeg.readUInt16BE(jpeg.length - 2), 0xffd9);
    }
    // Insert spans an odd number of 24 fps frames. Keep the last exposure for one frame.
    const during = 'gte(n,' + first + ')*lt(n,' + end + ')';
    const filters = [
        '[1:v]scale=960:400,fps=24,setpts=PTS-STARTPTS+' +
            first +
            "[room];[0:v][room]overlay=0:0:enable='" +
            during +
            "'",
        badge('Claude-3   /   claude-opus-5-5', '15', 10, during + '*not(between(t,19.32,21.4))*lt(t,25.33)'),
        badge('GPT-2   /   gpt-6-luna', 'w-tw-15', 10, during + '*not(between(t,21.41,23.49))'),
        badge('ROUND 5    /    CLAIMED DRAW', '(w-tw)/2', 10, 'between(t,11.05,14.3)'),
        badge('CLAUDE-3 DISCARDS RED', '(w-tw)/2', 356, 'between(t,13.4,14.52)'),
        badge('CLAUDE-2 GETS A CHOICE', '(w-tw)/2', 356, 'between(t,14.53,17.44)'),
        badge('CLAUDE-2 PLAYS BLUE', '(w-tw)/2', 10, 'between(t,17.45,19.25)'),
        badge('ROUND 5    BLUE 3    RED 2', '(w-tw)/2', 10, 'between(t,19.26,27.39)'),
    ];
    const out = root + asset;
    ff(
        '-i',
        baseline,
        '-framerate',
        '12',
        '-i',
        gentleFrames + '%04d.jpg',
        '-filter_complex',
        filters.join(',') + '[v]',
        '-map',
        '[v]',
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
        '-movflags',
        '+faststart',
        out + '.mp4',
    );
    const audio = (file: string) => ff('-i', file, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(baseline).equals(audio(out + '.mp4')));
    writeFileSync(out + '.json', JSON.stringify(edit, null, 2));
}
