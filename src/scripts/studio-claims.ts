import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';

const root = 'exports/studio/';
const base = 'seer-216836d8-call';
const read = (path: string) => JSON.parse(readFileSync(root + path + '.json', 'utf8'));

export function claimFrame(t: number, volume: number) {
    function smooth(start: number, duration: number) {
        const p = Math.max(0, Math.min(1, (t - start) / duration));
        return p * p * (3 - 2 * p);
    }
    const beat = (start: number, end: number, ramp = 0.25) => smooth(start, ramp) - smooth(end, ramp);
    const blink = (...times: number[]) => Math.max(...times.map((at) => Math.max(0, 1 - 10 * Math.abs(t - at))));
    const copy = smooth(5.89, 0.38);
    const surprise = beat(6.24, 7.1, 0.21);
    const doubleTake = beat(7.07, 7.84, 0.2) + beat(12.65, 13.62, 0.23);
    const check = beat(5.15, 5.68, 0.19);
    const answer = beat(8.32, 11.34, 0.34);
    return {
        stage: 'debate',
        time: t,
        center: 0,
        headroom: -0.085,
        track: -0.26 + 0.5 * smooth(3.6, 3.4) - 0.27 * smooth(11, 3),
        push: -0.47 + 0.25 * smooth(4.2, 2) - 0.24 * smooth(12, 1.5),
        blue: {
            voice: t >= 0.15 && t < 5.15 ? volume : 0,
            blink: blink(0.83, 3.48, 6.3, 7.98, 10.86, 14.77),
            paddle: smooth(0.97, 0.43) - 0.47 * doubleTake - 0.29 * beat(9.64, 10.5) - 0.96 * smooth(15.53, 0.59),
            tilt: -0.2 * surprise - 0.28 * doubleTake + 0.08 * beat(1, 1.25),
            turn: 0.29 + 0.53 * smooth(5.34, 0.51) - 0.62 * doubleTake - 0.35 * smooth(14.9, 0.35),
            look: 0.2 + 0.8 * smooth(5.3, 0.26) - 0.91 * doubleTake,
            pride: 0.83 * beat(0.37, 2.54) + 0.43 * beat(3.74, 5.29),
            shock: surprise + 0.4 * beat(10.08, 10.66),
            slump: 0.91 * doubleTake + 0.44 * beat(8.7, 9.9) + 0.66 * smooth(14.72, 0.53),
            lift: 0.75 * beat(2.19, 3.05) + 0.49 * beat(4, 4.65) + 0.72 * surprise + 0.65 * beat(10.15, 11.6),
            emphasis: 0,
            lean: 0.69 * beat(3.36, 4.7) + 0.82 * beat(8.16, 9.66),
        },
        red: {
            voice: t >= 5.33 && t < 12.18 ? volume : 0,
            blink: blink(1.37, 4.1, 5.78, 8.9, 11.73, 13.89),
            paddle: copy - 0.25 * beat(8.42, 9.64) + 0.18 * beat(14.73, 15.18),
            tilt: 0.11 * beat(6.14, 6.4) - 0.12 * beat(10.17, 11.2),
            turn: 0.33 + 0.62 * beat(1.23, 4.82) + 0.46 * beat(6.25, 7.27) + 0.61 * beat(13, 15.73),
            look: -0.36 - 0.64 * beat(0.84, 5.18) + 0.63 * answer - 0.54 * beat(13.2, 15.53),
            pride: 0.44 * beat(2, 3.34) + 0.72 * beat(5.92, 7.04) + 0.5 * answer + 0.94 * smooth(15.2, 0.41),
            slump: 0.75 * check + 0.33 * beat(12.41, 13.64),
            shock: 0.66 * beat(3.93, 4.51),
            lift: 0.91 * beat(5.21, 5.94, 0.15) + 0.74 * beat(8.65, 9.56) + 0.42 * beat(10.34, 11.93),
            lean: 0.6 * check + 0.72 * beat(5.71, 6.88) + 0.48 * answer,
            emphasis: 0,
        },
    };
}

export function payoffFrame(t: number, volume: number) {
    const original = claimFrame(t, volume);
    const blue = { ...original.blue, spin: 0 };
    const red = { ...original.red, spin: 0 };
    const frame = { ...original, blue, red };
    if (t < 17) return frame;
    const ease = (at: number, span = 0.3) => {
        const p = Math.min(1, Math.max(0, (t - at) / span));
        return p * p * (3 - 2 * p);
    };
    const beat = (start: number, end: number) => ease(start) - ease(end);
    const blink = (at: number) => Math.max(0, 1 - Math.abs(t - at) * 10);
    if (t < 30) {
        // The pause before the sarcastic thanks gives the listener time to react.
        const thanks = beat(24.62, 26.45);
        blue.voice = t >= 21.77 && t < 26.81 ? volume : 0;
        blue.turn = 0.24 + 0.61 * beat(23.64, 24.6);
        blue.look = -0.63 + 1.55 * beat(23.56, 24.61);
        blue.blink = blink(22.5) + blink(24.68);
        blue.pride = 0.87 * beat(21.77, 23.78) + thanks;
        blue.slump = 0.47 * beat(23.9, 24.44);
        blue.lean = 0.61 * thanks;
        blue.lift = 0.74 * beat(21.77, 22.94) + 0.64 * thanks;
        blue.paddle = beat(22.64, 23.93);
        red.turn = 0.9 - 0.71 * beat(23.97, 25.4);
        red.look = -0.92 + 1.71 * beat(23.87, 25.41);
        red.blink = blink(23.12) + blink(25.38);
        red.pride = 0.62 - 0.62 * beat(22.35, 25.14);
        red.slump = 0.6 * beat(23.2, 24.49);
        red.paddle = 1 - ease(23.39, 0.54);
        red.lift = 0.44 * beat(25.27, 26.23);
    } else {
        const flip = ease(36.37, 0.41);
        blue.turn = 0.32 + 0.62 * ease(36.63);
        blue.look = 0.13 + 0.87 * ease(36.42);
        blue.shock = beat(36.61, 37.36);
        blue.slump = 0.49 + 0.45 * ease(37.21) - 0.44 * blue.shock;
        blue.blink = blink(35.9) + blink(37.39);
        blue.lift = 0.55 * blue.shock;
        red.paddle = ease(35.4, 0.52);
        red.spin = flip;
        red.turn = 0.82 - 0.57 * ease(36.16);
        red.look = -0.96 + 0.98 * ease(36.09);
        red.blink = blink(36.15);
        red.pride = 0.25 + 0.74 * flip;
        red.lift = 0.81 * beat(36.8, 38.3);
        red.lean = 0.63 * ease(37);
    }
    return frame;
}

function ff(...args: string[]) {
    return execFileSync(
        'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        ['-v', 'error', '-xerror', '-y', ...args],
        { timeout: 90000, windowsHide: true, maxBuffer: 5000000 },
    );
}

export function claimEdit(payoff = false, explain = false) {
    const baseline = read('cycles/' + base + '/report');
    return {
        baseline: baseline.sha256,
        ...(explain ? { ballotContext: [155, 196, 561, 578], reuse: 'seer-216836d8-turn' } : {}),
        start: 0,
        frames: payoff ? 316 : 202,
        ...(payoff
            ? {
                  windows: [
                      [0, 202],
                      [261, 324],
                      [420, 471],
                  ],
                  ending: 'Staged Minion paddle reversal',
              }
            : {}),
        fps: 12,
        action: 'Staged claim paddles. Original deal visible to audience. Offscreen GPT-2 at 12.36.',
    };
}

// Each frame spans 1000 mono samples at 12 kHz. Pad the final partial frame with silence.
export function frameVolume(pcm: Buffer, index: number) {
    let power = 0;
    const end = Math.min((index + 1) * 1000, Math.floor(pcm.length / 2));
    for (let j = index * 1000; j < end; j++) power += (pcm.readInt16LE(j * 2) / 32768) ** 2;
    return Math.max(0, Math.min(1, (Math.sqrt(power / 1000) - 0.008) * 9));
}

export function renderClaims(id: string) {
    const explain = id === 'seer-216836d8-ballot';
    const payoff = explain || id === 'seer-216836d8-turn';
    assert(payoff || id === 'seer-216836d8-paddles');
    const film = read('archive/' + base);
    const input = root + 'archive/' + base + '.mp4';
    const target = root + 'archive/' + id;
    const edit = claimEdit(payoff, explain);
    assert.equal(createHash('sha256').update(readFileSync(input)).digest('hex'), edit.baseline);
    assert.deepEqual(
        film.timeline.slice(0, 3).map((cue: { seq: number; t: number }) => [cue.seq, Number(cue.t.toFixed(2))]),
        [
            [155, 0.15],
            [196, 5.33],
            [209, 12.36],
        ],
    );
    const pcm = ff('-i', input, '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const indices = (edit.windows ?? [[0, 202]]).flatMap(([start, end]) =>
        Array.from({ length: end - start }, (_, i) => start + i),
    );
    assert.equal(indices.length, edit.frames);
    const direct = payoff ? payoffFrame : claimFrame;
    const frames = indices.map((index) => direct(index / edit.fps, frameVolume(pcm, index)));
    const plates = edit.reuse ? root + 'archive/' + edit.reuse : target;
    if (edit.reuse) {
        assert.deepEqual(read('archive/' + edit.reuse + '/acting'), frames);
    } else {
        mkdirSync(target, { recursive: true });
        writeFileSync(target + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', target],
            { windowsHide: true, timeout: 300000, maxBuffer: 16000000 },
        );
    }
    function title(text: string, x: number, y: number, color: string, size: number, when = '1') {
        return (
            "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
            text +
            "':x=" +
            x +
            '-tw/2:y=' +
            y +
            ':fontsize=' +
            size +
            ':fontcolor=' +
            color +
            ":box=1:boxcolor=black@0.84:boxborderw=4:enable='" +
            when +
            "'"
        );
    }
    const scene = [
        'scale=752:376',
        'pad=960:376:104:0:color=0x06131f',
        title(payoff ? 'CLAUDE-1    /    DEALT SEER' : 'CLAUDE-1    /    SEER', 305, 8, '0x8bffcc', 22),
        title('CLAUDE-3    /    MINION', 655, 8, '0xffd077', 22),
        title('CLAUDE OPUS 5.5     /     ONE NIGHT WEREWOLF', 480, 342, 'white', 18, 'lt(t,3.8)'),
        title(
            'GPT-2 IS THE WOLF     /     THE MINION HELPS THE WOLVES',
            480,
            342,
            '0xffd077',
            18,
            'between(t,3.8,12.32)',
        ),
        title('GPT-2     /     GPT-6 LUNA     /     WEREWOLF', 480, 342, '0xff7768', 19, 'between(t,12.33,16.84)'),
        ...(payoff
            ? [
                  title(
                      explain ? 'CLAUDE-1 OUT    /    WOLVES WIN' : 'CLAUDE-1    /    5 VOTES    /    OUT',
                      480,
                      342,
                      '0xffd077',
                      19,
                      'gte(t,22.08)',
                  ),
              ]
            : []),
    ].join(',');
    const context = explain
        ? ',' +
          [
              "drawbox=x=0:y=0:w=960:h=91:c=0x06131f:t=fill:enable='between(t,27,33.39)'",
              title('GPT-4 VOTES AGAINST CLAUDE-1', 480, 9, '0xffd077', 19, 'between(t,27,33.39)'),
              title('Claude-3 says the Seer card was in the middle.', 480, 39, 'white', 31, 'between(t,27,30.24)'),
              title(
                  'Then how could Claude-1 have been dealt that card?',
                  480,
                  39,
                  'white',
                  30,
                  'between(t,30.25,33.39)',
              ),
          ].join(',')
        : '';
    // The image sequence skips two board inserts. Put it back on the audio clock.
    const filter = payoff
        ? '[1:v]' +
          scene +
          ",setpts='PTS+(59*gte(N,202)+96*gte(N,265))/12/TB'[stage];" +
          "[0:v][stage]overlay=0:0:eof_action=pass:enable='lt(t,16.833)+between(t,21.75,26.999)+gte(t,35)'" +
          context +
          '[out]'
        : '[1:v]' + scene + '[stage];[0:v][stage]overlay=0:0:eof_action=pass[out]';
    const draft = target + '.draft.mp4';
    ff(
        '-i',
        input,
        '-framerate',
        '12',
        '-i',
        plates + '/%04d.jpg',
        '-filter_complex',
        filter,
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '17',
        draft,
    );
    const audio = (file: string) => ff('-i', file, '-map', '0:a', '-f', 'hash', '-').toString();
    assert.equal(audio(input), audio(draft));
    writeFileSync(target + '.json', JSON.stringify({ ...film, claims: edit }, null, 2));
    renameSync(draft, target + '.mp4');
}
