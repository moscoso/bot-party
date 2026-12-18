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

export function challengerFrame(t: number, voice: number) {
    const pulse = (start: number, end: number, ramp = 0.25) =>
        Math.max(0, Math.min(1, (t - start) / ramp, (end - t) / ramp));
    const left = pulse(8.3, 11.8);
    const right = pulse(11.68, 13.52);
    const surprise = pulse(18.88, 19.98);
    const reveal = pulse(20.27, 22.6, 0.32);
    const blink = (at: number) => pulse(at - 0.1, at + 0.1, 0.1);
    return {
        stage: 'debate',
        challengers: true,
        time: t,
        track: 0,
        center: 0,
        push: -0.4,
        headroom: -0.04,
        blue: {
            look: 1,
            turn: 0.58 + 0.32 * left,
            lean: left,
            voice: t >= 8.394 && t < 11.78 ? voice : 0,
            blink: blink(10.25) + blink(14.6) + blink(19.86),
            lift: 0.69 * pulse(8.65, 9.8) + 0.75 * reveal,
            emphasis: 0.42 * pulse(10.6, 11.7),
            pride: 0.8 * pulse(10.3, 12.4),
            shock: surprise,
            slump: 0.32 * pulse(12.6, 14) + 0.94 * reveal,
        },
        red: {
            look: -1,
            turn: 0.56 + 0.34 * right,
            lean: right,
            voice: t >= 11.95 && t < 13.253 ? voice : 0,
            blink: blink(9.7) + blink(11.75) + blink(17.5) + blink(20.38),
            lift: 0.85 * right + 0.68 * surprise,
            emphasis: 0.36 * right,
            pride: 0.7 * right,
            shock: reveal,
            slump: 0.54 * pulse(10.7, 11.8) + 0.64 * surprise,
        },
    };
}

interface PublicEvent {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: Record<string, unknown>;
}

export function ballotEvidence(game: { events: PublicEvent[] }) {
    function publicData(seq: number, type: string) {
        const event = game.events.find((e) => e.seq === seq);
        assert(event && event.visibility.scope === 'public' && event.type === type);
        return event.data;
    }
    const tally = publicData(564, 'vote.tallied');
    assert.deepEqual(tally.counts, { 'Claude-1': 5, 'GPT-2': 3 });
    assert.equal(tally.outcome, 'Claude-1 dies');
    const eliminated = publicData(568, 'player.revealed');
    assert.equal(eliminated.playerId, 'Claude-1');
    assert.equal(eliminated.role, 'Villager');
    return [564, 568];
}

export function renderInterview(id: string) {
    assert(/^pressure-[a-f0-9]{8}-(mic|panel|cost)$/.test(id));
    const cost = id.endsWith('-cost');
    const split = cost || id.endsWith('-panel');
    const base = id.replace(/-(mic|panel|cost)$/, '-dodge');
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
    const first = split ? 100 : 0;
    const frames = Array.from({ length: Math.ceil(12 * film.clock) - first }, (_, index) => {
        const i = index + first;
        let power = 0;
        for (let j = i * 1000; j < Math.min(pcm.length / 2, (i + 1) * 1000); j++)
            power += (pcm.readInt16LE(j * 2) / 32768) ** 2;
        return (split ? challengerFrame : interviewFrame)(
            i / 12,
            Math.min(1, Math.max(0, (Math.sqrt(power / 1000) - 0.007) * 9)),
        );
    });
    const plates = target.replace(/-cost$/, '-panel');
    if (cost) {
        assert.deepEqual(read('archive/' + id.replace(/-cost$/, '-panel') + '/acting'), frames);
        film.interviewEvidence = ballotEvidence(
            JSON.parse(readFileSync('data/games/' + film.source + '.json', 'utf8')),
        );
    } else {
        mkdirSync(target, { recursive: true });
        writeFileSync(target + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', target],
            { timeout: 300000, maxBuffer: 16000000, windowsHide: true },
        );
    }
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
    const layout = [
        '[1:v]scale=720:360,split[left][right]',
        '[left]crop=304:360:72:0[l]',
        '[right]crop=304:360:344:0[r]',
        '[2:v]scale=720:360,split[wide][solo]',
        '[wide]pad=960:360:120:0:color=0x080d22,' +
            label('CLAUDE-2', 280, 7, 21, '0xffc860', '1') +
            ',' +
            label('GPT-3', 682, 7, 21, '0xd4afff', '1') +
            '[opening]',
        // Mirror only the isolated reaction so GPT looks toward the current speaker.
        cost
            ? "[solo]trim=start_frame=100,setpts=PTS-STARTPTS,crop=352:360:'184+140*max(0,1-n/7)':0,hflip[middle]"
            : '[solo]trim=start_frame=100,setpts=PTS-STARTPTS,crop=352:360:184:0[middle]',
        '[l][middle][r]hstack=inputs=3,' +
            label('CLAUDE-1', 152, 7, 21, '0x89dcff', '1') +
            ',' +
            label('GPT-3   /   GPT-6 LUNA', 480, 7, 19, '0xd4afff', '1') +
            ',' +
            label('GPT-1', 808, 7, 21, '0x66ffcc', '1') +
            ',' +
            'drawbox=x=302:y=0:w=4:h=360:c=black:t=fill,drawbox=x=654:y=0:w=4:h=360:c=black:t=fill,' +
            "drawbox=x=0:y=352:w=302:h=8:c=0x89dcff:t=fill:enable='lt(t,3.45)'," +
            "drawbox=x=658:y=352:w=302:h=8:c=0x66ffcc:t=fill:enable='between(t,3.61,4.92)'," +
            label('9 COMMENTS', 480, 313, 26, '0xffc860', 'between(t,5.09,8.37)') +
            ',' +
            label('WEREWOLF', 480, 313, 26, '0xff6477', 'gte(t,11.85)') +
            (cost
                ? ',' +
                  label('5 VOTES   /   OUT', 152, 272, 26, '0xffce72', 'gte(t,10.55)') +
                  ',' +
                  label('VILLAGER', 152, 313, 26, '0x89dcff', 'gte(t,11.85)')
                : '') +
            ',setpts=PTS+100/12/TB[three]',
        '[opening][three]overlay=0:0[panel]',
        '[0:v][panel]overlay=0:0[out]',
    ].join(';');
    ff(
        '-i',
        input,
        '-framerate',
        '12',
        '-i',
        plates + '/%04d.jpg',
        ...(split ? ['-framerate', '12', '-i', root + 'archive/' + base.replace(/-dodge$/, '-mic') + '/%04d.jpg'] : []),
        '-filter_complex',
        split ? layout : '[1:v]' + panel + '[panel];[0:v][panel]overlay=0:0[out]',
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
            {
                ...film,
                interview: {
                    baseline: report.sha256,
                    rate: 12,
                    ...(cost ? { mirrored: 'isolated GPT-3 reaction after frame 100' } : {}),
                    acting: split
                        ? 'Staged challenger reactions and microphone exchange'
                        : 'Staged microphone exchange',
                },
            },
            null,
            2,
        ),
    );
    renameSync(draft, target + '.mp4');
}
