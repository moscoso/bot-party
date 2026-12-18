import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';

export function interviewFrame(t: number, voice: number) {
    function ease(start: number, length: number) {
        const p = Math.min(1, Math.max(0, (t - start) / length));
        return p * p * (3 - 2 * p);
    }
    const hold = (from: number, to: number, span = 0.3) => ease(from, span) - ease(to, span);
    const blink = (...times: number[]) => Math.max(...times.map((at) => Math.max(0, 1 - 10 * Math.abs(t - at))));
    const solo = ease(8.13, 0.74);
    const recoil = hold(6.37, 7.41, 0.26);
    const glance = hold(4.58, 5.25, 0.24);
    const unmask = ease(20.18, 0.24);
    const pull = ease(18.8, 1.25);
    const grin = ease(18.89, 0.35);
    return {
        stage: 'debate',
        time: t,
        track: -0.28 + 0.43 * ease(2.5, 3.5) + 0.59 * solo,
        center: 0.78 * solo,
        push: -0.19 + 1.32 * solo - 0.88 * pull,
        headroom: -0.08 + 0.27 * solo + 0.1 * pull,
        unmask,
        microphone: 0.46 - 1.01 * ease(6.05, 0.42) + 0.09 * ease(6.48, 0.13),
        blue: {
            turn: 0.68 + 0.32 * ease(3.5, 0.45),
            look: 1,
            blink: blink(2.9, 6.43, 8.1),
            shock: recoil,
            slump: 0.44 * ease(7.2, 0.43),
            pride: 0.65 * hold(0.25, 3.3),
            lean: hold(3.6, 5.4),
            lift: 0.75 * hold(0.5, 1.63) + 0.52 * hold(3.71, 5.2),
            emphasis: 0,
            voice: t < 5.3 ? voice : 0,
        },
        red: {
            look: -0.9 + 1.76 * hold(8.42, 11.64, 0.25) + 0.9 * ease(13.49, 0.27),
            turn: 0.92 - 0.73 * glance - 0.95 * ease(8.28, 0.4) - 1.06 * hold(8.7, 11.8) + 0.84 * hold(12, 13.4),
            lean: hold(5.15, 7.85) + 0.33 * hold(11.88, 13.3),
            pride: 0.72 * hold(5.32, 8.15) + grin,
            shock: 0.5 * hold(0.92, 1.48) + 0.48 * hold(12.07, 12.62),
            slump: 0.72 * glance + 0.38 * hold(9.5, 10.3) + 0.4 * hold(17.16, 18.28),
            blink: blink(0.72, 3.54, 4.98, 8.47, 11.78, 14.7, 17.2, 19.98),
            lift: 0.68 * hold(6.84, 7.68) + 0.51 * hold(12.33, 12.94) + 0.8 * hold(20.44, 21.48),
            emphasis: 0,
            grip: hold(5.33, 6.56, 0.42),
            voice: t >= 5.46 && t < 8.23 ? voice : 0,
        },
    };
}

const ff = (...args: string[]) =>
    execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', ['-v', 'error', '-xerror', '-y', ...args], {
        windowsHide: true,
        timeout: 90000,
        maxBuffer: 5000000,
    });
const root = 'exports/studio/';
const read = (path: string) => JSON.parse(readFileSync(root + path + '.json', 'utf8'));

export function renderInterview(id: string) {
    assert(/^pressure-[a-f0-9]{8}-mic$/.test(id));
    const base = id.replace(/-mic$/, '-dodge');
    const report = read('cycles/' + base + '/report');
    const input = root + 'archive/' + base + '.mp4';
    const target = root + 'archive/' + id;
    const film = read('archive/' + base);
    assert.equal(createHash('sha256').update(readFileSync(input)).digest('hex'), report.sha256);
    assert.deepEqual(
        film.timeline.map((c: { seq: number }) => c.seq),
        [307, 334, 366, 520],
    );
    assert.equal(film.role, 'Werewolf');
    assert.equal(film.lead.ballots, 0);
    const pcm = ff('-i', input, '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const frames = Array.from({ length: Math.ceil(12 * film.clock) }, (_, i) => {
        let power = 0;
        for (let j = i * 1000; j < Math.min(pcm.length / 2, (i + 1) * 1000); j++)
            power += (pcm.readInt16LE(j * 2) / 32768) ** 2;
        return interviewFrame(i / 12, Math.min(1, Math.max(0, (Math.sqrt(power / 1000) - 0.007) * 9)));
    });
    mkdirSync(target, { recursive: true });
    writeFileSync(target + '/acting.json', JSON.stringify(frames));
    execFileSync(
        'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
        ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', target],
        { timeout: 300000, maxBuffer: 16000000, windowsHide: true },
    );
    const label = (text: string, x: number, y: number, size: number, color: string, when: string) =>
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
        ":box=1:boxcolor=black@0.8:boxborderw=4:enable='" +
        when +
        "'";
    const panel = [
        'scale=720:360',
        'pad=960:360:120:0:color=0x080d22',
        label('CLAUDE-2', 280, 7, 21, '0xffc860', 'lt(t,8.35)'),
        label('GPT-3', 682, 7, 21, '0xd4afff', 'lt(t,8.35)'),
        label('GPT-3   /   GPT-6 LUNA', 480, 7, 19, '0xd4afff', 'gte(t,8.35)'),
        label('9 COMMENTS', 480, 313, 27, '0xffc860', 'between(t,13.42,16.7)'),
        label('VOTES AGAINST GPT-3', 480, 313, 27, '0xffc860', 'between(t,16.71,18.77)'),
        label('ZERO VOTES', 480, 313, 27, '0xffc860', 'between(t,18.78,20.16)'),
        label('WEREWOLF', 480, 313, 27, '0xff6477', 'gte(t,20.17)'),
    ].join(',');
    const draft = target + '.draft.mp4';
    ff(
        '-i',
        input,
        '-framerate',
        '12',
        '-i',
        target + '/%04d.jpg',
        '-filter_complex',
        '[1:v]' + panel + '[panel];[0:v][panel]overlay=0:0[out]',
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
        draft,
    );
    const audio = (path: string) => ff('-i', path, '-map', '0:a', '-f', 'hash', '-').toString();
    assert.equal(audio(input), audio(draft));
    writeFileSync(
        target + '.json',
        JSON.stringify(
            { ...film, interview: { baseline: report.sha256, rate: 12, acting: 'Staged microphone exchange' } },
            null,
            2,
        ),
    );
    renameSync(draft, target + '.mp4');
}
