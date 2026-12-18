import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import assert from 'node:assert/strict';

const fps = 12;
const start = 13.25;
const end = 28.6;
const ffmpeg = (...args: string[]) =>
    execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', ['-v', 'error', '-xerror', '-y', ...args], {
        windowsHide: true,
        timeout: 90000,
        maxBuffer: 6000000,
    });

export function debateFrame(time: number, voice: number) {
    function ease(at: number, span: number) {
        const x = Math.max(0, Math.min(1, (time - at) / span));
        return x * x * (3 - 2 * x);
    }
    const hold = (at: number, until: number, span = 0.34) => ease(at, span) - ease(until, span);
    const blink = (...times: number[]) => Math.max(...times.map((at) => Math.max(0, 1 - Math.abs(time - at) * 9)));
    const handoff = hold(20.45, 22.75, 0.46);
    const agreement = hold(21.42, 21.77, 0.24);
    const reply = ease(22.1, 0.48);
    return {
        stage: 'debate',
        time,
        track: -0.32 + 0.64 * ease(19.9, 3.1),
        push: 0.37 * ease(13.25, 12),
        blue: {
            pride: 0.36 * hold(13.35, 16.55) + 0.71 * hold(20.3, 22.5),
            shock: 0.45 * hold(22.66, 23.12),
            slump: 0.3 * hold(16.7, 17.6),
            lean: hold(14, 16.45) + 0.72 * hold(18, 20.1),
            turn: handoff,
            look: -0.95 + 1.95 * hold(20.2, 24.1, 0.22),
            blink: blink(14.08, 17.25, 20.6, 25.42),
            voice: time < 22.35 ? voice : 0,
            lift: 0.81 * hold(14.24, 15.7) + 0.72 * hold(19.88, 21.2),
            emphasis: hold(17.38, 19.52),
        },
        red: {
            pride: 0.45 * agreement + 0.88 * hold(23.34, 25.65),
            shock: 0.63 * hold(18.25, 19.11),
            slump: 0.84 * agreement,
            lean: 0.54 * handoff + reply,
            turn: 0.93 * hold(17.49, 22.1),
            look: -0.95 + 0.58 * reply,
            blink: blink(15.75, 19.33, 21.67, 26.33),
            voice: time >= 22.35 ? voice : 0,
            lift: 0.86 * hold(23.07, 24.88) + 0.69 * hold(26.66, 27.74),
            emphasis: 0.66 * hold(20.84, 22.22),
        },
    };
}

export function renderDebate(close = false) {
    const source = 'exports/studio/archive/duet-pair';
    const stage = 'exports/studio/archive/duet-debate';
    const target = close ? 'exports/studio/archive/duet-close' : stage;
    const film = JSON.parse(readFileSync(source + '.json', 'utf8'));
    assert.equal(
        createHash('sha256')
            .update(readFileSync(source + '.mp4'))
            .digest('hex'),
        film.sha256,
    );
    const pcm = ffmpeg('-i', source + '.mp4', '-ac', '1', '-ar', '12000', '-f', 's16le', '-');
    const frames = Array.from({ length: Math.ceil((end - start) * fps) }, (_, index) => {
        const time = start + index / fps;
        const offset = Math.round(time * 12000);
        let power = 0;
        for (let i = 0; i < 1000; i++) power += (pcm.readInt16LE((offset + i) * 2) / 32768) ** 2;
        return debateFrame(time, Math.min(1, Math.max(0, (Math.sqrt(power / 1000) - 0.007) * 9)));
    });
    if (!close) {
        mkdirSync(target, { recursive: true });
        writeFileSync(target + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', target],
            { timeout: 300000, windowsHide: true, maxBuffer: 12000000 },
        );
    } else {
        assert.deepEqual(JSON.parse(readFileSync(stage + '/acting.json', 'utf8')), frames);
    }
    assert(existsSync(stage + '/0184.jpg'));
    const label = (text: string, x: number, y: number, color: string, size: number) =>
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':x=" +
        x +
        '-tw/2:y=' +
        y +
        ':fontcolor=' +
        color +
        ':fontsize=' +
        size;
    const panel = [
        'pad=960:326:180:12:color=0x101329',
        label('GPT-2', 90, 124, '0x5ad7e4', 30),
        label('GPT-3', 870, 124, '0xd4afff', 30),
        label('LUNA', 90, 170, 'white', 17),
        label('LUNA', 870, 170, 'white', 17),
        'setpts=PTS+' + start + '/TB',
    ].join(',');
    const tight = [
        'scale=864:432',
        'pad=960:432:48:0:color=0x101329',
        label('GPT-2   /   LUNA', 240, 8, '0x5ad7e4', 21) + ':box=1:boxcolor=black@0.85:boxborderw=5',
        label('GPT-3   /   LUNA', 720, 8, '0xd4afff', 21) + ':box=1:boxcolor=black@0.85:boxborderw=5',
        ...[240, 720].map(
            (x, index) =>
                label('KEEPS DEMANDING', x, 394, '0xffc860', 21) +
                ":box=1:boxcolor=black@0.85:boxborderw=6:enable='gte(t," +
                (index ? 10.7 : 1.65) +
                ")'",
        ),
        'setpts=PTS+' + start + '/TB',
    ].join(',');
    ffmpeg(
        '-i',
        source + '.mp4',
        '-framerate',
        String(fps),
        '-i',
        stage + '/%04d.jpg',
        '-filter_complex',
        '[1:v]' +
            (close ? tight : panel) +
            '[panel];[0:v][panel]overlay=0:' +
            (close ? 0 : 105) +
            ":enable='between(t,13.25,28.59)'[out]",
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        target + '.draft.mp4',
    );
    const audio = (file: string) => ffmpeg('-i', file, '-map', '0:a', '-f', 'hash', '-').toString();
    assert.equal(audio(source + '.mp4'), audio(target + '.draft.mp4'));
    const sha256 = createHash('sha256')
        .update(readFileSync(target + '.draft.mp4'))
        .digest('hex');
    writeFileSync(
        target + '.json',
        JSON.stringify(
            { ...film, mode: close ? 'close' : 'debate', sha256, insert: { start, end, fps, baseline: film.sha256 } },
            null,
            2,
        ),
    );
    renameSync(target + '.draft.mp4', target + '.mp4');
}
