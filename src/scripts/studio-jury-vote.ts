import { opposingBallots } from './studio-opposing-ballots.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { briskEdit } from './studio-night-court.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const parent = root + 'archive/court-brisk.mp4';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const fps = 10;
const cut = 26.8;
const duration = 9;

export function juryEdit(grouped = false) {
    const film = briskEdit();
    const game = read('data/games/' + film.source + '.json');
    const report = read(root + 'cycles/court-brisk/report.json');
    assert.equal(report.sha256, hash(parent));
    // Reveal choices together. The order of the audio quotes is editorial.
    const reasons = [
        { seq: 212, voter: 'GPT-2', choice: 'Claude-1', id: '6377f4db47ec8817dcc184d2', start: 0.15 },
        { seq: 211, voter: 'Claude-2', choice: 'GPT-1', id: 'e0a161cffb1939c6b42d6377', start: 4.98 },
    ].map((row) => {
        const event = game.events.find((e: { seq: number }) => e.seq === row.seq);
        assert.equal(event.visibility.scope, 'public');
        assert.equal(event.type, 'vote.cast');
        assert.equal(event.data.voterId, row.voter);
        assert.equal(event.data.choice, row.choice);
        const voice = read('data/voice/' + row.id + '.json');
        assert.equal(voice.id, row.id);
        assert.equal(voice.text, event.data.reason);
        return {
            ...row,
            text: voice.text as string,
            duration: voice.durationMs / 1000,
            hash: hash('data/voice/' + row.id + '.mp3'),
        };
    });
    assert(reasons[0].start + reasons[0].duration < reasons[1].start);
    assert(reasons[1].start + reasons[1].duration < duration);
    if (grouped) {
        assert.deepEqual(opposingBallots(game), [
            { model: 'gpt-6-luna', target: 'Claude-1', voters: ['GPT-1', 'GPT-2'] },
            { model: 'claude-opus-5-5', target: 'GPT-1', voters: ['Claude-1', 'Claude-2'] },
        ]);
        // These are observed ballots, not a claim about coordination or model loyalty.
        assert.deepEqual(
            film.sides.map((side) => [side.name, side.votes.map((v) => v.voter).sort()]),
            [
                ['GPT-1', ['Claude-1', 'Claude-2']],
                ['Claude-1', ['GPT-1', 'GPT-2']],
            ],
        );
    }
    const skip = grouped ? 1.6 : 0;
    return {
        ...film,
        ...(grouped ? { grouped, skip } : {}),
        parentHash: report.sha256,
        clock: film.clock + duration - skip,
        ballotAt: cut,
        host: film.host.map((h) => ({ ...h, t: h.t + duration - skip })),
        reasons,
        timeline: [
            ...film.timeline,
            ...reasons.map((r) => ({
                speaker: r.voter,
                t: r.start + cut,
                id: r.id,
                text: r.text,
                duration: r.duration,
                ballotSeq: r.seq,
            })),
        ],
        mode: 'Public claims and simultaneous votes. Recorded reasons presented in reverse event order. Staged actions, synthetic voices and host commentary.',
    };
}

export function renderJuryVote(output: string) {
    const grouped = output.endsWith('-grouped');
    const edit = juryEdit(grouped);
    const resume = cut + (edit.skip ?? 0);
    const mix = new Float32Array(44100 * duration);
    for (const r of edit.reasons) {
        const bytes = ff('-i', 'data/voice/' + r.id + '.mp3', '-ar', '44100', '-ac', '1', '-f', 'f32le', '-');
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        mix.set(samples, Math.round(r.start * 44100));
    }
    const cast = [
        { name: 'GPT-2', front: 'VOTE: CLAUDE-1' },
        { name: 'GPT-1', front: 'SAYS SEER' },
        { name: 'Claude-1', front: 'SAYS SEER' },
        { name: 'Claude-2', front: 'VOTE: GPT-1' },
    ].map((person) => ({ ...person, role: 'hidden' }));
    const frames = Array.from({ length: duration * fps }, (_, frame) => {
        const t = frame / fps;
        const ease = (at: number, d = 0.32) => {
            const p = Math.min(1, Math.max(0, (t - at) / d));
            return p * p * (3 - 2 * p);
        };
        const samples = mix.subarray(frame * 4410, (frame + 1) * 4410);
        const voice = Math.min(1, Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / 4410) * 7);
        const second = t >= 4.9;
        const side = second ? 1 : -1;
        const wide = t < 1.35 || t > 8.25;
        const actors = cast.map((_, i) => {
            const speaking = i === (second ? 3 : 0);
            const sign = i < 2 ? 1 : -1;
            const target = i === (second ? 1 : 2);
            const companion = i === (second ? 2 : 1);
            const accent = second ? ease(6.18) - ease(7.52) : ease(1.64) - ease(2.52);
            const doubt = companion ? (second ? ease(5.65) - ease(7.78) : ease(2.4) - ease(4.05)) : 0;
            const blink = (t + i * 0.63) % 3.7 < 0.1;
            return {
                board: 1,
                flip: 0,
                yaw: sign * (speaking ? 0.42 : 0.23 - 0.61 * doubt),
                shift: speaking ? sign * 0.09 * accent : 0,
                look: sign * (0.055 - 0.123 * doubt),
                lean: speaking ? 0.14 * accent : -0.08 * doubt,
                pitch: 0.03 * Math.sin(t * 4 + i) + 0.17 * doubt,
                roll: sign * (0.12 * doubt + 0.04 * Math.sin(2 * t + i)),
                bob: 0.02 * Math.sin(3 * t + i) - Number(target) * 0.046,
                eyes: blink ? 0.09 : 1 - 0.28 * doubt,
                raise: 0.048 * doubt,
                angle: speaking ? -0.22 * accent : 0.08 * doubt,
                speech: speaking ? voice : 0,
                smile: target ? -0.045 : 0.018 + 0.037 * doubt,
                inner: speaking ? 0.85 * accent : 0,
                outer: speaking ? 0.35 * accent : 0,
            };
        });
        return {
            actors,
            opinion: 'SAYS SEER',
            press: 0,
            touch: 0,
            lit: false,
            camera: wide ? [0, -10.8, 2.28] : [side * 1.07, -6.76, 2.05],
            aim: wide ? [0, 0, 0.9] : [side * 1.73, 0, 0.93],
        };
    });
    const direction = JSON.stringify({ cast, frames });
    const key = createHash('sha256')
        .update(direction)
        .update(hash('studio/night-court.py'))
        .update(hash('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'night-court/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/direction.json', direction);
    writeFileSync(folder + '/jury.f32', Buffer.from(mix.buffer));
    if (frames.some((_, i) => !existsSync(folder + '/' + String(i).padStart(4, '0') + '.jpg'))) {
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
                'studio/night-court.py',
                '--',
                folder,
            ],
            { timeout: 420000, windowsHide: true, maxBuffer: 16000000 },
        );
    }
    const { events, line } = orbitSubtitles();
    if (grouped) {
        line(0, 4.9, 'Title', '2–2 TIE     /     Both GPTs voted against Claude-1');
        line(4.9, duration, 'Title', '2–2 TIE     /     Both Claudes voted against GPT-1');
    } else
        line(
            0,
            duration,
            'Title',
            'SIMULTANEOUS VOTE     /     GPT-2 chose Claude-1     •     Claude-2 chose GPT-1',
        );
    for (const r of edit.reasons) {
        const split = r.seq === 212 ? 2.9 : 1.5;
        const boundary = r.text.indexOf(r.seq === 212 ? ' so ' : ' Covering');
        assert(boundary > 0);
        line(r.start, r.start + split, 'Line', r.voter + '    /    ' + r.text.slice(0, boundary));
        line(r.start + split, r.start + r.duration, 'Line', r.voter + '    /    ' + r.text.slice(boundary + 1));
    }
    const titles = folder + (grouped ? '/grouped.ass' : '/votes.ass');
    writeFileSync(titles, events.join('\n') + '\n');
    const filters = [
        '[0:v]split[a][b]',
        '[a]trim=end=' + cut + ',setpts=PTS-STARTPTS[before]',
        '[b]trim=start=' + resume + ',setpts=PTS-STARTPTS[after]',
        '[1:v]scale=960:450,format=yuv420p,pad=960:576:0:58:0x0f141d,setsar=1,ass=' + titles + '[insert]',
        '[0:a]asplit[c][d]',
        '[c]atrim=end=' + cut + ',asetpts=PTS-STARTPTS[intro]',
        '[d]atrim=start=' + resume + ',asetpts=PTS-STARTPTS[outro]',
        '[before][intro][insert][2:a][after][outro]concat=n=3:v=1:a=1[video][audio]',
    ];
    ff(
        '-i',
        parent,
        '-framerate',
        '10',
        '-i',
        folder + '/%04d.jpg',
        '-f',
        'f32le',
        '-ar',
        '44100',
        '-ac',
        '1',
        '-i',
        folder + '/jury.f32',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[audio]',
        '-r',
        '10',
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
