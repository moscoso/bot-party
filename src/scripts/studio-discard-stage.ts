import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const root = 'exports/studio/match/';
const source = root + 'discard-cover';
const stage = root + 'discard-stage/';
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
const first = 120;
const last = 297;
const rate = 12;

function framePath(frame: number) {
    return stage + String(frame).padStart(4, '0') + '.jpg';
}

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

export function composeDiscardStage(asset: string) {
    assert.equal(asset, 'match/discard-cinema');
    const output = 'exports/studio/' + asset;
    const film = JSON.parse(readFileSync(source + '.json', 'utf8'));
    assert.deepEqual(
        film.timeline.slice(0, 2).map((cue: { playerId: string; model: string }) => [cue.playerId, cue.model]),
        [
            ['GPT-2', 'gpt-6-luna'],
            ['Claude-1', 'claude-opus-5-5'],
        ],
    );
    const frames = Array.from({ length: last - first + 1 }, (_, index) => framePath(first + index));
    if (!frames.every(existsSync)) {
        assert.equal(readFileSync('exports/studio/worker.lock', 'utf8').trim(), String(process.pid));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/discard-stage.py', '--', 'all'],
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
        events: [361, 367],
        cutFrames: [166, 198, 237],
        direction:
            'Illustrative replay of the discard during Claude’s challenge. Hand movement and reactions are staged.',
    };
    // The first input keeps the original captions. The overlay covers only the top 400 pixels.
    const filters = [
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
