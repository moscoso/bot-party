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

const voteStart = 28.6;
const revealStart = 32.6;
const voteFps = 15;

export function ballotFrame(time: number) {
    const frame = debateFrame(voteStart, 0);
    function ease(at: number, span: number) {
        const u = Math.min(1, Math.max(0, (time - at) / span));
        return u * u * (3 - 2 * u);
    }
    const pullback = ease(29.1, 2.8);
    const unmask = ease(revealStart, 0.23);
    const bump = (delay: number) => ease(32.68 + delay, 0.32) - ease(33.42, 0.46);
    return {
        ...frame,
        time,
        unmask,
        track: frame.track * (1 - pullback),
        push: frame.push - 1.22 * pullback,
        headroom: 0.14 * pullback,
        blue: {
            ...frame.blue,
            look: -0.95 + 1.95 * ease(29.33, 0.19),
            turn: ease(29.53, 0.42) - 0.74 * ease(32.44, 0.4),
            shock: 0.67 * (ease(28.65, 0.23) - ease(29.22, 0.34)),
            pride: 0.48 * ease(30, 0.48) + 0.52 * unmask,
            blink: Math.max(0, 1 - Math.abs(time - 31.3) * 9),
            reach: bump(0),
        },
        red: {
            ...frame.red,
            lean: 1 - ease(28.83, 0.74),
            look: -0.37 - 0.63 * ease(30.15, 0.18),
            turn: ease(30.34, 0.48) - 0.74 * ease(32.5, 0.44),
            slump: 0.48 * (ease(30.88, 0.27) - ease(31.32, 0.31)),
            blink: Math.max(0, 1 - Math.abs(time - 31.16) * 10),
            pride: unmask,
            reach: bump(0.16),
        },
    };
}

export function accusationFrame(time: number, voice: number) {
    const frame = debateFrame(13.25, 0);
    function ease(at: number, span: number) {
        const u = Math.min(1, Math.max(0, (time - at) / span));
        return u * u * (3 - 2 * u);
    }
    const point = ease(1.78, 0.43) - ease(3.55, 0.58);
    const swivel = ease(1.29, 0.56);
    const shock = ease(2.18, 0.2) - ease(2.72, 0.48);
    return {
        ...frame,
        time,
        center: -1.66 + 0.26 * swivel,
        track: -1.94 + 0.66 * swivel,
        push: 0.07 + 0.18 * swivel,
        headroom: 0.06,
        claude: {
            ...frame.blue,
            voice,
            point,
            turn: 0.28 + 0.71 * swivel,
            look: swivel,
            emphasis: ease(0, 0.38) - ease(1.32, 0.33),
            lean: point,
            pride: 0.75,
            blink: Math.max(0, 1 - Math.abs(time - 1.33) * 9),
        },
        blue: {
            ...frame.blue,
            shock,
            turn: 0,
            look: -1,
            slump: 0.65 * ease(3.22, 0.4),
            blink: Math.max(0, 1 - Math.abs(time - 2.2) * 11),
        },
    };
}

export function renderBallot(opening = false) {
    const source = opening ? 'exports/studio/archive/duet-ballot' : 'exports/studio/archive/duet-close';
    const target = opening ? 'exports/studio/archive/duet-accuse' : 'exports/studio/archive/duet-ballot';
    const film = JSON.parse(readFileSync(source + '.json', 'utf8'));
    const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
    assert.equal(hash(source + '.mp4'), film.sha256);
    assert.deepEqual(
        film.commentary.map((line: { text: string }) => line.text),
        ['They voted out Claude.', 'Those last two voices? Both wolves.'],
    );
    const pcm = ffmpeg('-i', source + '.mp4', '-ac', '1', '-ar', '12000', '-f', 's16le', '-');
    const frames = opening
        ? Array.from({ length: 64 }, (_, i) => {
              let power = 0;
              for (let j = 0; j < 800; j++) power += (pcm.readInt16LE((i * 800 + j) * 2) / 32768) ** 2;
              return accusationFrame(i / voteFps, Math.min(1, Math.max(0, (Math.sqrt(power / 800) - 0.007) * 9)));
          })
        : Array.from({ length: 81 }, (_, i) => ballotFrame(voteStart + i / voteFps));
    mkdirSync(target, { recursive: true });
    writeFileSync(target + '/acting.json', JSON.stringify(frames));
    execFileSync(
        'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
        ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', target],
        { timeout: 240000, windowsHide: true, maxBuffer: 10000000 },
    );
    assert(existsSync(target + (opening ? '/0063.jpg' : '/0080.jpg')));
    const text = (title: string, x: number, y: number, size: number, color: string, when = '1') =>
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        title +
        "':x=" +
        x +
        '-tw/2:y=' +
        y +
        ':fontsize=' +
        size +
        ':fontcolor=' +
        color +
        ":box=1:boxcolor=black@0.85:boxborderw=5:enable='" +
        when +
        "'";
    const panel = opening
        ? [
              'scale=864:432',
              'pad=960:432:48:0:color=0x101329',
              text('CLAUDE-1   /   OPUS 5.5', 240, 8, 20, '0xffc860'),
              text('GPT-2   /   LUNA', 720, 8, 21, '0x5ad7e4'),
              text('CLAIMS SEER', 240, 392, 22, '0xffc860', 'gte(t,0.75)'),
              text('ACCUSED', 720, 392, 22, '0xff6477', 'gte(t,2.2)'),
          ].join(',')
        : [
              'scale=864:432',
              'pad=960:540:48:0:color=0x101329',
              text('GPT-2   /   LUNA', 240, 8, 21, '0x5ad7e4'),
              text('GPT-3   /   LUNA', 720, 8, 21, '0xd4afff'),
              text('CLAUDE-1 OUT     5 - 3', 480, 389, 26, '0xffc860', 'lt(t,4)'),
              text('WEREWOLF', 240, 389, 26, '0xff6477', 'gte(t,4)'),
              text('WEREWOLF', 720, 389, 26, '0xff6477', 'gte(t,4)'),
              text('They voted out Claude.', 480, 449, 34, '0xffc860', 'lt(t,2.25)'),
              text('Those last two voices?', 480, 449, 34, '0xffc860', 'between(t,2.25,3.99)'),
              text('Both wolves.', 480, 449, 34, '0xffc860', 'gte(t,4)'),
              text('HOST COMMENTARY   /   SYNTHETIC VOICE', 480, 513, 13, '0x9babc6'),
              'setpts=PTS+429',
          ].join(',');
    ffmpeg(
        '-i',
        source + '.mp4',
        '-framerate',
        String(voteFps),
        '-i',
        target + '/%04d.jpg',
        '-filter_complex',
        '[1:v]' + panel + "[end];[0:v][end]overlay=enable='" + (opening ? 'lt(t,4.25)' : 'gte(t,28.6)') + "'[out]",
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
    const sha256 = hash(target + '.draft.mp4');
    writeFileSync(
        target + '.json',
        JSON.stringify(
            {
                ...film,
                mode: opening ? 'accuse' : 'ballot',
                sha256,
                ...(opening
                    ? { opening: { start: 0, end: 4.25, fps: voteFps, baseline: film.sha256 } }
                    : { ballot: { start: voteStart, revealStart, fps: voteFps, baseline: film.sha256 } }),
            },
            null,
            2,
        ),
    );
    renameSync(target + '.draft.mp4', target + '.mp4');
}
