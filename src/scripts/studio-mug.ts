import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { missingReplies } from './studio-missing-replies.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';

const root = 'exports/studio/';
const baseline = root + 'archive/homework-continuous';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const cut = 2.375;
const fps = 12;
const voice = '83701525dfab94c74a73d6f7';

export function mugEdit(variant = 'swap-mug') {
    const trim = variant === 'swap-mug-fast' ? 0.5 : 0;
    const delay = 4 - trim;
    const report = read(root + 'cycles/swap-continuous/report');
    assert.equal(hash(baseline + '.mp4'), report.sha256);
    assert.equal(hash(baseline + '.json'), report.editHash);
    const film = read(baseline);
    const game = read('data/games/' + film.source);
    const shown = film.cues.map((cue: { eventId: number }) => cue.eventId).filter(Number.isInteger);
    const leads = missingReplies(game.events, [...shown, 192, 201]);
    const reply = leads[0];
    assert.equal(reply.setup, shown[0]);
    assert.equal(reply.playerId, 'Claude-2');
    const take = read('data/voice/' + voice);
    assert.equal(take.text, reply.text);
    assert.equal(take.id, voice);
    assert(take.durationMs <= 4000);
    const timeline = film.cues.map((cue: { start: number }) => ({
        ...cue,
        start: cue.start + (cue.start > cut ? delay : 0),
    }));
    timeline.splice(1, 0, {
        seq: reply.seq,
        role: reply.playerId,
        id: voice,
        text: reply.text,
        start: cut,
        duration: take.durationMs / 1000 - trim,
    });
    return {
        source: film.source,
        baseline: report.sha256,
        clock: film.clock + delay,
        insert: film.insert + delay,
        ...(variant === 'swap-mug' ? {} : { variant, removedReplySeconds: trim ? [2.5, 3] : [] }),
        timeline,
        lines: film.lines,
        reply,
        voiceHash: hash('data/voice/' + voice + '.mp3'),
        mode: 'Recorded public excerpts, synthetic voices. Staged mug theft. Added host commentary.',
    };
}

function direct(frame: number, pcm: Buffer) {
    const t = frame / fps;
    function ease(at: number, length = 0.28) {
        const x = Math.min(1, Math.max(0, (t - at) / length));
        return x * x * (3 - 2 * x);
    }
    const snatch = ease(0.36, 0.56);
    const outrage = ease(1.06) - ease(2.19);
    const insult = ease(3.04, 0.15) - ease(3.68);
    const correction = ease(4.18) - ease(6.65);
    const easeBack = ease(4.35);
    const chunk = pcm.subarray(frame * 2000, (frame + 1) * 2000);
    let energy = 0;
    for (let n = 0; n < chunk.length; n += 2) energy += chunk.readInt16LE(n) ** 2;
    const level = Math.min(1, Math.sqrt(energy / 1000) / 3700);
    const idle = {
        voice: 0,
        blink: 0,
        turn: 0.74,
        look: 1,
        pride: 0,
        shock: 0,
        slump: 0,
        lean: 0,
        lift: 0,
        emphasis: 0,
    };
    const blue = {
        ...idle,
        look: -1 + 2 * ease(4.07),
        turn: -0.26 + 1.2 * ease(4.28),
        pride: 0.71 * snatch * (1 - easeBack),
        slump: 0.76 * ease(5.14),
        shock: 0.46 * (ease(4.82) - ease(5.4)),
        blink: ease(4.12, 0.08) - ease(4.2, 0.1),
    };
    const claude = {
        ...idle,
        voice: t < 4 ? level : 0,
        slump: 0.53 * snatch - 0.38 * outrage,
        shock: 0.84 * (ease(0.14) - ease(0.96)) + 0.77 * insult,
        lean: outrage,
        lift: 0.65 * outrage + 0.92 * insult,
        turn: 0.36 + 0.58 * snatch,
        blink: ease(2.67, 0.09) - ease(2.77, 0.09),
    };
    const red = {
        ...idle,
        voice: t >= 4 ? level : 0,
        look: -1,
        turn: 0.89,
        lean: correction,
        pride: 0.68 * correction,
        emphasis: ease(5.12) - ease(5.95),
    };
    const close = t > 2.52 && t < 4;
    const counter = t >= 4;
    const theory = {
        eye: counter ? [-0.44, -4.75, 1.48] : close ? [-1.86, -3.88, 1.35] : [-1.15, -5.22, 1.63],
        aim: counter ? [0.01, 0, 1.11] : close ? [-2.22, 0, 1.23] : [-1.54, -0.35, 0.95],
    };
    return {
        time: t,
        stage: 'debate',
        observatory: true,
        encore: true,
        track: 0,
        push: 0,
        blue,
        red,
        claude,
        theory,
        mug: [-1.86 + 0.91 * snatch, -0.99, 0.029],
        grip: ease(0.02, 0.33) - ease(1.09, 0.42),
    };
}

export function renderMug(output: string) {
    const variant = output.split('/').at(-1);
    const edit = mugEdit(variant);
    const fast = variant === 'swap-mug-fast';
    const wide = variant !== 'swap-mug';
    const audio = 'data/voice/' + voice + '.mp3';
    const reply = ff('-i', audio, '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const rebuttal = ff(
        '-ss',
        String(cut),
        '-i',
        baseline + '.mp4',
        '-t',
        '3.5',
        '-ar',
        '12000',
        '-ac',
        '1',
        '-f',
        's16le',
        '-',
    );
    const pcm = Buffer.alloc(8 * 24000);
    reply.copy(pcm);
    rebuttal.copy(pcm, 4 * 24000);
    const poses = Array.from({ length: 88 }, (_, i) => direct(i, pcm));
    const direction = JSON.stringify(poses);
    const key = createHash('sha256')
        .update(direction)
        .update(hash('studio/echo-stage.py'))
        .update(hash('studio/observatory.py'))
        .update(hash('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'mug/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/acting.json', direction);
    if (poses.some((_, i) => !existsSync(folder + '/' + String(i).padStart(4, '0') + '.jpg'))) {
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            [
                '-b',
                '--factory-startup',
                '-t',
                '4',
                '--python-exit-code',
                '1',
                '-P',
                'studio/echo-stage.py',
                '--',
                folder,
            ],
            { timeout: 480000, windowsHide: true, maxBuffer: 16000000 },
        );
    }
    const { events, line } = orbitSubtitles();
    line(0, 4, 'Title', 'CLAUDE-2    /    OPUS 5.5           GPT-3    /    GPT-6 LUNA');
    line(0, 1, 'Line', 'Claude-2    /    Wait,');
    line(1, 2.97, 'Line', 'Claude-2    /    you stole my beer?');
    line(3.05, 4, 'Line', 'Claude-2    /    Rude!');
    const titles = folder + '/mug.ass';
    writeFileSync(titles, events.join('\n') + '\n');
    const filters = [
        '[0:v]split=2[first][last]',
        '[first]trim=end_frame=57,setpts=PTS-STARTPTS[intro]',
        '[last]trim=start_frame=57,setpts=PTS-STARTPTS[rest]',
        '[1:v]fps=24,split=2[reply][counter]',
        '[reply]trim=end_frame=96,' +
            (wide
                ? 'scale=872:436,setsar=1,pad=960:540:44:50:0x080e20,ass='
                : 'crop=600:262:0:17,scale=960:420,setsar=1,pad=960:540:0:53:0x080e20,ass=') +
            titles +
            (fast ? " ,select='lt(n,60)+gte(n,72)',setpts=N/(24*TB)" : '') +
            '[joke]',
        '[counter]trim=start_frame=96,setpts=PTS-STARTPTS,crop=600:242:0:30,scale=960:380,setsar=1[answer]',
        wide
            ? "[rest][answer]overlay=eof_action=repeat:enable='lt(n,81)',drawbox=x=0:y=407:w=960:h=13:color=0x080e20:t=fill:enable='lt(n,81)'[tail]"
            : '[rest][answer]overlay=eof_action=pass:enable=lt(n\\,80)[tail]',
        '[intro][joke][tail]concat=n=3:v=1:a=0[video]',
        '[0:a]asplit[a][b]',
        '[a]atrim=end=2.375,asetpts=PTS-STARTPTS[a1]',
        '[b]atrim=start=2.375,asetpts=PTS-STARTPTS[a2]',
        fast
            ? "[2:a]apad,atrim=duration=4,asetnsamples=n=24:p=0,aselect='lt(t,2.5)+gte(t,3)',asetpts=N/SR/TB[voice]"
            : '[2:a]apad,atrim=duration=4,asetpts=PTS-STARTPTS[voice]',
        '[a1][voice][a2]concat=n=3:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        baseline + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '/%04d.jpg',
        '-i',
        audio,
        '-filter_complex_threads',
        '2',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-r',
        '24',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
