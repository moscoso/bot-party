import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/match/';
const source = root + 'discard-cover';
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';

function media(...args: string[]) {
    return execFileSync(ffmpeg, ['-nostdin', '-hide_banner', '-v', 'error', '-xerror', ...args], {
        windowsHide: true,
        timeout: 90000,
        maxBuffer: 2000000,
    });
}

function soundtrack(path: string) {
    return media('-i', path, '-map', '0:a', '-f', 'hash', '-').toString().trim();
}

// Keep model badges at the top edge so the camera can move without covering the card.
function badge(text: string, right: boolean, range: string) {
    const x = right ? 'w-tw-15' : '15';
    const color = right ? '0x86ffe1' : '0xffbd86';
    return (
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':x=" +
        x +
        ':y=10:fontsize=17:fontcolor=' +
        color +
        ":box=1:boxcolor=0x05131f@0.85:boxborderw=6:enable='" +
        range +
        "'"
    );
}

// Scores are the public results of the rounds being discussed, including the policy just played.
function caption(
    text: string,
    start: number,
    end: number,
    y: number,
    size = 22,
    background = '0x05131f@0.90',
    x = '(w-tw)/2',
) {
    return (
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':x=" +
        x +
        ':y=' +
        y +
        ':fontsize=' +
        size +
        ':fontcolor=0xfff2d9:box=1:boxcolor=' +
        background +
        ":boxborderw=8:enable='gte(t," +
        start +
        ')*lt(t,' +
        end +
        ")'"
    );
}

export function featureGraphics() {
    return [
        badge(
            'Claude-1   /   claude-opus-5-5',
            false,
            'lt(t,34.656)*not(between(t,16.48,19.7)+between(t,25.09,30.67))',
        ),
        badge('Claude-3   /   claude-opus-5-5', false, 'gte(t,34.656)*lt(t,49.494)*not(between(t,41.21,43.11))'),
        badge('GPT-4   /   gpt-6-luna', false, 'gte(t,49.494)*not(between(t,52.37,54.84))'),
        badge(
            'GPT-2   /   gpt-6-luna',
            true,
            'not(between(t,13.8,16.48)+between(t,35.69,39.79)+between(t,44.9,48.12)+between(t,55.63,58.57))',
        ),
        caption('SECRET HITLER    /    ROUND 4', 0, 5.73, 10, 17),
        caption('ROUND 4     BLUE 2    RED 2', 5.73, 34.656, 10, 17),
        caption('ROUND 5     BLUE 3    RED 2', 34.656, 48.14, 10, 17),
        caption('ROUND 8     BLUE 3    RED 5', 49.494, 66.3, 10, 17),
        caption('GPT-2 CLAIMS', 0, 1.11, 95, 19),
        caption('TWO REDS + A BLUE', 0, 1.11, 137, 20),
        caption('TWO REDS + A BLUE', 1.11, 2.52, 343, 20),
        caption('BLUE DISCARDED', 2.65, 4.21, 183, 20, '0x12518e', 'w-tw-38'),
        caption('TWO REDS TO CLAUDE-1', 4.32, 5.73, 351, 21, '0x943937'),
        caption('TWO REDS TO CLAUDE-1', 5.73, 7.06, 157, 17, '0x943937'),
        caption('NO CHOICE?', 7.48, 10.72, 144, 24),
        caption('GPT-2 CLAIMS', 30.7, 34.65, 116, 17),
        caption('GPT-1 IS LIBERAL', 30.7, 34.65, 155, 22, '0x12518e'),
        caption('EXPIRED', 40.61, 41.19, 191, 34, '0xac3029'),
        caption('THREE RED POLICIES LATER', 48.14, 49.494, 175, 27),
        caption('ONE MORE RED LOSES', 49.494, 52.33, 108, 19, '0x943937'),
        caption('FIND HITLER TO WIN', 49.494, 52.33, 151, 19),
        caption('GPT-2 OUT', 58.67, 60.16, 140, 26),
        caption('GPT-2 WAS HITLER', 60.16, 62.91, 118, 22, '0x943937'),
        caption('LIBERALS WIN', 60.16, 62.91, 172, 26, '0x12518e'),
        caption('AND GPT-1?', 62.91, 63.93, 140, 24),
        caption('GPT-1 WAS FASCIST', 63.93, 66.3, 140, 22, '0x943937'),
    ];
}

export function composeDiscardStage(asset: string) {
    const feature = asset === 'match/discard-feature';
    assert(feature || asset === 'match/discard-cinema');
    const output = 'exports/studio/' + asset;
    const film = JSON.parse(readFileSync(source + '.json', 'utf8'));
    assert.deepEqual(
        film.timeline.slice(0, 2).map((cue: { playerId: string; model: string }) => [cue.playerId, cue.model]),
        [
            ['GPT-2', 'gpt-6-luna'],
            ['Claude-1', 'claude-opus-5-5'],
        ],
    );
    const rate = feature ? 24 : 12;
    const first = feature ? 0 : 120;
    const last = feature ? Math.ceil(film.clock * rate) - 1 : 297;
    const stage = root + (feature ? 'discard-feature24/' : 'discard-stage/');
    if (feature) {
        assert.deepEqual(
            film.timeline.slice(2).map((cue: { playerId: string; model: string }) => [cue.playerId, cue.model]),
            [
                ['GPT-2', 'gpt-6-luna'],
                ['Claude-3', 'claude-opus-5-5'],
                ['GPT-4', 'gpt-6-luna'],
            ],
        );
    }
    const frames = Array.from(
        { length: last - first + 1 },
        (_, index) => stage + String(first + index).padStart(4, '0') + '.jpg',
    );
    if (!frames.every(existsSync)) {
        assert.equal(readFileSync('exports/studio/worker.lock', 'utf8').trim(), String(process.pid));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            [
                '-b',
                '--factory-startup',
                '--python-exit-code',
                '1',
                '--python',
                'studio/discard-stage.py',
                '--',
                ...(feature ? ['feature'] : []),
                'all',
            ],
            { windowsHide: true, timeout: 460000, maxBuffer: 4000000 },
        );
    }
    const digest = createHash('sha256');
    for (const path of frames) {
        const bytes = readFileSync(path);
        assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9);
        digest.update(bytes);
    }
    const shots = {
        renderer: 'Blender Cycles / OptiX',
        first,
        last,
        rate,
        framesHash: digest.digest('hex'),
        scriptHash: createHash('sha256').update(readFileSync('studio/discard-stage.py')).digest('hex'),
        events: feature ? [361, 367, 386, 407, 766] : [361, 367],
        cutFrames: feature
            ? [
                  1.11, 5.73, 13.8, 16.48, 19.7, 25.09, 30.67, 34.656, 35.69, 39.79, 41.21, 43.11, 44.9, 48.12, 49.494,
                  52.37, 54.84, 55.63, 58.57,
              ].map((t) => Math.ceil(t * rate))
            : [166, 198, 237],
        direction:
            'Illustrative replay of the discard during Claude’s challenge. Hand movement and reactions are staged.',
    };
    // The first input keeps the original captions. The overlay covers only the top 400 pixels.
    const filters = feature
        ? ['[1:v]format=yuv420p', ...featureGraphics(), 'setsar=1[scene];[0:v][scene]overlay=repeatlast=1[out]'].join(
              ',',
          )
        : [
              '[1:v]fps=24,format=yuv420p',
              badge('Claude-1   /   claude-opus-5-5', false, 'lt(t,6.5)+gte(t,9.75)'),
              badge('GPT-2   /   gpt-6-luna', true, 'lt(t,3.8333)+gte(t,6.5)'),
              'setpts=PTS+10/TB[scene];[0:v][scene]overlay=eof_action=pass:repeatlast=0[out]',
          ].join(',');
    const draft = output + '.draft.mp4';
    media(
        '-y',
        '-i',
        source + '.mp4',
        '-framerate',
        String(rate),
        '-start_number',
        String(first),
        '-i',
        stage + '%04d.jpg',
        '-filter_complex',
        filters,
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        draft,
    );
    assert.equal(soundtrack(draft), soundtrack(source + '.mp4'));
    media('-y', '-ss', '11.5', '-i', draft, '-frames:v', '1', output + '.jpg');
    writeFileSync(output + '.json', JSON.stringify({ ...film, shots }, null, 2));
    renameSync(draft, output + '.mp4');
}

// Keep the ending experiment separate from the 3D master. No Blender rerender is necessary.
export function callDiscardResult(asset: string) {
    const timed = asset === 'match/discard-verdict';
    assert(timed || asset === 'match/discard-commentary');
    const input = root + 'discard-feature';
    const output = 'exports/studio/' + asset;
    const film = JSON.parse(readFileSync(input + '.json', 'utf8'));
    const script = JSON.parse(readFileSync('studio/discard.json', 'utf8'));
    const folder = 'exports/studio/discard/';
    const { takes } = JSON.parse(readFileSync(folder + 'takes.json', 'utf8'));
    assert.equal(script.source, film.source);
    assert.equal(takes.length, 2);
    const game = JSON.parse(readFileSync('data/games/' + film.source + '.json', 'utf8'));
    for (const [seq, id, role] of [
        [777, 'GPT-1', 'Fascist'],
        [780, 'GPT-2', 'Hitler'],
    ]) {
        const reveal = game.events.find((event: { seq: number }) => event.seq === seq);
        assert.equal(reveal.visibility.scope, 'public');
        assert.equal(reveal.type, 'player.revealed');
        assert.equal(reveal.data.playerId, id);
        assert.equal(reveal.data.role, role);
    }
    const commentary = [59.32, 62.59].map((start, index) => {
        const take = takes[index];
        assert.equal(take.text, script.lines[index][1]);
        assert.equal(take.role, 'host');
        assert.match(take.file, /^[a-f0-9]{16}\.wav$/);
        const tempo = index === 0 ? 1 : 1.08;
        assert(start + take.duration / tempo < (index === 0 ? 62.59 : film.clock));
        return { start, tempo, file: take.file, text: take.text };
    });
    assert(commentary[0].start > film.result);
    const filters =
        [
            '[0:v]drawbox=x=0:y=402:w=960:h=138:color=0x091b22:t=fill:enable=gte(t\\,59.15)',
            caption('HOST   /   COMMENTARY', 59.15, 66.3, 425, 18),
            ...(timed
                ? [
                      caption('GPT-2…', 59.15, 60.16, 469, 32),
                      caption('was Hitler!', 60.16, 61.18, 469, 32),
                      caption('Liberals win!', 61.18, 62.54, 469, 32),
                      caption('And GPT-1?', 62.54, 64.26, 469, 32),
                      caption('A fellow fascist.', 64.26, 66.3, 469, 32),
                  ]
                : [
                      caption('GPT-2 was Hitler! Liberals win!', 59.15, 62.54, 469, 32),
                      caption('And GPT-1? A fellow fascist.', 62.54, 66.3, 469, 32),
                  ]),
        ].join(',') + '[video]';
    const narration = commentary.map(
        (cue, i) =>
            '[' +
            (i + 1) +
            ':a]atempo=' +
            cue.tempo +
            ',aresample=44100,adelay=' +
            Math.round(cue.start * 1000) +
            '[host' +
            i +
            ']',
    );
    // Older FFmpeg builds normalize amix by the input count. Keep all three streams live to the end.
    const mix = '[0:a][host0][host1]amix=inputs=3:duration=first:dropout_transition=100000,volume=3[audio]';
    const draft = output + '.draft.mp4';
    media(
        '-y',
        '-i',
        input + '.mp4',
        '-i',
        folder + commentary[0].file,
        '-i',
        folder + commentary[1].file,
        '-filter_complex',
        [filters, ...narration, mix].join(';'),
        '-map',
        '[video]',
        '-map',
        '[audio]',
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
        draft,
    );
    media('-y', '-ss', '11.5', '-i', draft, '-frames:v', '1', output + '.jpg');
    if (timed) assert.equal(soundtrack(draft), soundtrack(root + 'discard-commentary.mp4'));
    writeFileSync(output + '.json', JSON.stringify({ ...film, commentary, hostEvents: script.events, timed }, null, 2));
    renameSync(draft, output + '.mp4');
}
