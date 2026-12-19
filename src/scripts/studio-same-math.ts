import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ff } from './studio-claims.ts';
// @ts-expect-error Shared local browser encoder
import { encode } from '../../studio/encode.mjs';

import { missedTickets, type Replay } from './studio-ticket-irony.ts';
const folder = 'exports/studio/same-math/';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
type Line = [string, string, number, string, number];
type Take = { file: string; duration: number; role: string; text: string; gap: number };
export function mathEdit(early: boolean, tight = false, recast = false) {
    const script: { source: string; lines: Line[] } = read('studio/same-math.json');
    const game: Replay = read('data/games/' + script.source + '.json');
    assert.deepEqual(missedTickets(game), [{ voter: 'Claude-1', rejected: 419, accepted: 644, result: 661 }]);
    const event = (seq: number) => {
        const e = game.events.find((row) => row.seq === seq && row.visibility.scope === 'public');
        assert(e);
        return e.data;
    };
    assert.equal(event(220).policy, 'fascist');
    assert.deepEqual([event(220).president, event(220).chancellor], ['GPT-2', 'GPT-1']);
    assert.deepEqual(
        [event(419).president, event(419).chancellor, event(419).ja?.length, event(419).nein?.length],
        ['GPT-1', 'GPT-2', 2, 3],
    );
    assert.deepEqual(
        [event(644).president, event(644).chancellor, event(644).ja?.length, event(644).nein?.length],
        ['Claude-3', 'Claude-2', 4, 1],
    );
    assert.equal(event(661).reason, 'Hitler (Claude-2) was elected Chancellor');
    for (const seat of game.seats)
        assert.equal(seat.model, seat.id.startsWith('GPT') ? 'gpt-6-luna' : 'claude-opus-5-5');
    if (recast)
        for (const [seq, count] of [
            [357, 3],
            [572, 4],
        ]) {
            const policy = event(seq) as { liberal?: number };
            assert.equal(policy.liberal, count);
        }
    const takes: Take[] = read(folder + 'takes.json').takes;
    const pickups: Take[] = recast ? read(folder.slice(0, -1) + '-recast/takes.json').takes : [];
    let clock = 0.16;
    const timeline = script.lines
        .map(([role, text, gap, , reference], index) => {
            const take = recast && role === 'Claude-1' ? pickups.find((item) => item.text === text) : takes[index];
            assert(take);
            assert.equal(take.role, role);
            assert.equal(take.text, text);
            assert.match(take.file, /^[a-f0-9]{16}\.wav$/);
            const data = event(reference);
            if (role !== 'Host') {
                assert.equal(data.voterId ?? data.playerId, role);
                assert((data.reason ?? data.text)?.replace('Claude-3', 'Claude Three').includes(text));
            }
            const start = clock;
            if (!tight || reference !== 640) clock += take.duration + gap;
            return {
                start,
                duration: take.duration,
                role,
                text,
                reference,
                file: take.file,
                ...(role === 'Host' ? {} : { seq: reference }),
            };
        })
        .filter((cue) => !tight || cue.reference !== 640);
    const used = new Set([
        220,
        ...(recast ? [357, 572] : []),
        655,
        656,
        657,
        658,
        659,
        ...timeline.map((t) => t.reference),
    ]);
    return {
        source: game.id,
        clock: clock + 0.48,
        fps: 24,
        early,
        ...(tight ? { tight: true } : {}),
        ...(recast ? { recast: true } : {}),
        timeline,
        mode: 'Public ballot reasons with synthetic voices, host commentary and staged files. Final line is an earlier round-two excerpt. Number names spoken aloud.',
        omitted: game.events.filter((e) => e.visibility.scope === 'public' && !used.has(e.seq)).map((e) => e.seq),
        references: [...used],
    };
}

export async function renderMath(path: string, early: boolean) {
    if (!existsSync(folder + 'takes.json')) {
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'same-math'], {
            windowsHide: true,
            timeout: 480000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        });
    }
    const recast = path.includes('same-math-recast-');
    if (recast && !existsSync('exports/studio/same-math-recast/takes.json')) {
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'same-math-recast'], {
            windowsHide: true,
            timeout: 480000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        });
    }
    const edit = mathEdit(early, recast || path.includes('same-math-cut-'), recast);
    const scan = readdirSync('data/games')
        .filter((file) => /^[a-f0-9-]{36}\.json$/.test(file))
        .map((file) => {
            const game = read('data/games/' + file);
            return { source: game.id, leads: missedTickets(game) };
        });
    writeFileSync(folder + 'scan.json', JSON.stringify(scan, null, 2));
    const track = new Float32Array(Math.ceil(edit.clock * 44100));
    for (const cue of edit.timeline) {
        const directory = edit.recast && cue.role === 'Claude-1' ? 'exports/studio/same-math-recast/' : folder;
        const raw = ff('-i', directory + cue.file, '-ar', '44100', '-ac', '1', '-f', 'f32le', '-');
        const sound = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
        const peak = sound.reduce((p, x) => Math.max(p, Math.abs(x)), 0.1);
        sound.forEach((v, i) => (track[Math.round(44100 * cue.start) + i] = (0.8 * v) / peak));
    }
    writeFileSync(path + '.f32', Buffer.from(track.buffer));
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
    await encode(path, edit, draw);
}

function draw(frame: number, film: ReturnType<typeof mathEdit>) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const time = frame / film.fps;
    const cues = film.timeline;
    const active = cues.reduce((index, cue, n) => (time >= cue.start ? n : index), 0);
    const cue = cues[active];
    // Keep the original script indices for both edits even when the bad take is removed.
    const i = film.tight && active >= 4 ? active + 1 : active;
    const at = (index: number) => cues[film.tight && index > 4 ? index - 1 : index].start;
    const age = Math.max(0, time - cue.start);
    const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
    const ink = '#172434',
        paper = '#fff0cf',
        red = '#bc3428',
        teal = '#12615c';
    function box(x: number, y: number, w: number, h: number, color: string, r = 0) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function label(text: string, x: number, y: number, size: number, color = ink, width = 900, mono = false) {
        ctx.font = 'bold ' + size + 'px ' + (mono ? 'Consolas' : 'Segoe UI');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, width);
    }
    function stamp(text: string, x: number, y: number, color: string, progress: number) {
        if (progress <= 0) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.09);
        const scale = 1 + 0.55 * (1 - ease(progress / 0.16));
        ctx.scale(scale, scale);
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        box(-114, -20, 228, 40, paper);
        ctx.strokeRect(-114, -20, 228, 40);
        label(text, 0, 0, 29, color, 215, true);
        ctx.restore();
    }
    const verdict = i >= 6;
    const slide = ease((time - cues[2].start + 0.13) / 0.47);
    const compare = ease((time - at(6) + 0.18) / 0.53);
    const background = ctx.createRadialGradient(480, 165, 20, 480, 160, 600);
    background.addColorStop(0, '#24534f');
    background.addColorStop(1, '#081a20');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 960, 540);
    for (let n = 0; n < 960; n += 6) box(n, 0, 1, 540, '#ffffff04');
    box(0, 0, 960, 52, ink);
    label(
        film.tight && i >= 8
            ? film.recast
                ? 'CLAUDE-1    /    LIBERAL    /    TWO WRONG READS'
                : 'CLAUDE-1 WAS LIBERAL    /    BOTH VOTES BACKFIRED'
            : 'SECRET HITLER     /     GPT-6 LUNA    ×    CLAUDE OPUS 5.5',
        480,
        26,
        20,
        paper,
        920,
        true,
    );
    function file(late: boolean) {
        const x = late ? 480 + 720 * (1 - slide) + 219 * compare : 480 - 720 * slide + 501 * compare;
        const y = 223 + 9 * Math.sin(Math.PI * (late ? slide : compare));
        ctx.save();
        ctx.translate(x, y);
        const push = film.tight ? 0.055 * (1 - compare) * ease((time - (late ? at(2) : 0)) / 5) : 0;
        ctx.scale(1 + push, 1 + push);
        ctx.rotate((late ? 0.023 : -0.021) * (1 - compare));
        box(-193, -127, 402, 286, '#03111590', 10);
        box(-202, -133, 404, 286, '#d59d51', 9);
        box(-202, -152, 187, 30, '#d59d51', 7);
        label(late ? 'ROUND 09' : 'ROUND 06', -110, -137, 19, ink, 162, true);
        box(-191, -120, 382, 261, paper, 4);
        const ids = late ? ['Claude-3', 'Claude-2'] : ['GPT-1', 'GPT-2'];
        ids.forEach((id, j) => {
            const row = -88 + 60 * j;
            const reveal =
                film.recast && film.early && late && j === 1
                    ? cues[2].start + 2.22
                    : film.early && !film.recast
                      ? late
                          ? cues[2].start + 0.4
                          : 0
                      : late
                        ? at(6) + (j ? 0.56 : 2.24)
                        : at(8);
            const flip = ease((time - reveal) / 0.37);
            const known = flip > 0.5;
            const role = late ? (j ? 'HITLER' : 'FASCIST') : 'LIBERAL';
            label(id, -99, row, 29, ink, 161);
            ctx.save();
            ctx.translate(84, row);
            ctx.scale(1, Math.abs(Math.cos(flip * Math.PI)) + 0.001);
            box(-86, -21, 172, 42, known ? (late ? red : teal) : ink, 4);
            label(known ? role : j ? 'CHANCELLOR' : 'PRESIDENT', 0, 0, 22, paper, 157, true);
            ctx.restore();
        });
        box(-170, 3, 340, 2, '#cbb891');
        label(late ? 'ONE BLUE SHORT OF VICTORY' : 'LAST TIME TOGETHER: RED', 0, 24, 20, ink, 351, true);
        const ballot = late ? cues[3].start : cues[0].start;
        if (time >= ballot) label('Claude-1 voted ' + (late ? 'YES' : 'NO'), 0, 57, 25, late ? teal : red, 355);
        stamp(late ? 'ELECTED  4–1' : 'REJECTED  3–2', 0, 103, late ? teal : red, time - at(late ? 5 : 1) - 0.2);
        ctx.restore();
    }
    file(false);
    file(true);
    if (film.recast && !verdict) {
        const ballot = i >= 2 ? cues[3] : cues[0];
        const color = i >= 2 ? '#4ed6b0' : '#fa866e';
        const action = time - ballot.start;
        const leaning = Math.sin(Math.PI * ease(action / 0.57));
        ctx.save();
        ctx.translate(130, 212 + 12 * Math.sin(time * 2.4) - leaning * 16);
        ctx.rotate(-0.08 + 0.13 * leaning);
        box(-92, -110, 184, 230, '#08161c', 17);
        box(-89, -107, 178, 224, '#d9ccb2', 15);
        box(-79, -96, 158, 33, ink, 5);
        label('THE VOTER', 0, -80, 19, paper, 144, true);
        box(-63, -44, 126, 92, '#bb5729', 26);
        box(-56, -39, 112, 76, ink, 22);
        const eyeHeight = Math.abs((time % 2.4) - 1.7) < 0.07 ? 3 : 17;
        for (const side of [-1, 1]) {
            box(side * 24 + 4, -19, 8, eyeHeight, '#ffe2a7', 4);
            ctx.save();
            ctx.translate(side * 24 + 7, -26);
            ctx.rotate(side * (0.25 + 0.2 * leaning));
            box(-14, -2, 28, 4, paper, 2);
            ctx.restore();
        }
        ctx.beginPath();
        ctx.moveTo(-16, 16);
        ctx.quadraticCurveTo(0, 22 + 6 * Math.sin(time * 20) * Number(cue.role === 'Claude-1'), 19, 12);
        ctx.strokeStyle = paper;
        ctx.lineWidth = 5;
        ctx.stroke();
        label('Claude-1', 0, 82, 28, ink, 145);
        ctx.restore();
        if (action >= 0) {
            const mark = ease(action / 0.46);
            ctx.beginPath();
            ctx.moveTo(228, 250);
            ctx.lineTo(228 + 86 * mark, 250 + 27 * mark);
            ctx.strokeStyle = color;
            ctx.lineWidth = 4;
            ctx.stroke();
            if (mark === 1) {
                ctx.beginPath();
                ctx.moveTo(300, 262);
                ctx.lineTo(316, 277);
                ctx.lineTo(296, 281);
                ctx.stroke();
            }
        }
        const n = i >= 2 ? 9 : 6;
        label('ROUND ' + n, 822, 153, 24, paper, 165, true);
        label('BLUE POLICIES', 822, 205, 19, paper, 169, true);
        for (let j = 0; j < 5; j++)
            box(745 + j * 32, 228, 25, 41, j < (n === 9 ? 4 : 3) ? '#63c4ff' : '#112a36', 4);
        label(n === 9 ? '4 OF 5' : '3 OF 5', 822, 298, 21, paper, 164, true);
    }
    if (verdict && i === 9) {
        const length = 354 * ease((age - cue.duration * 0.56) / 0.4);
        if (film.tight) {
            for (const x of [261, 699]) box(x - 113, 297, length * 0.64, 5, red, 2);
        } else box(485 - length / 2, 383, length, 5, '#ffd871', 2);
    }
    box(0, 391, 960, 149, ink);
    const credit =
        cue.role === 'Host'
            ? 'HOST   /   COMMENTARY'
            : i === 9
              ? 'CLAUDE-1   /   EARLIER IN ROUND 2'
              : cue.role.toUpperCase() + '   /   BALLOT REASON';
    label(credit, 480, 412, 19, '#efbc74', 840, true);
    const text = cue.text
        .replace('G P Ts', 'GPTs')
        .replace('G P T', 'GPT')
        .replaceAll('Claude Three', 'Claude-3')
        .replaceAll('Claude Two', 'Claude-2');
    const words = text.split(' ');
    const half =
        text.length > 48
            ? words.findIndex((_, n) => words.slice(0, n + 1).join(' ').length >= text.length * 0.46) + 1
            : words.length;
    const two = half < words.length;
    label(words.slice(0, half).join(' '), 480, two ? 449 : 464, 29, paper, 893);
    if (two) label(words.slice(half).join(' '), 480, 484, 29, paper, 893);
    label(
        'PUBLIC EXCERPTS    /    SYNTHETIC VOICES    /    ' +
            (film.recast && film.early
                ? 'AUDIENCE PREVIEW'
                : film.early
                  ? 'AUDIENCE SEES ROLES'
                  : 'ROLES REVEALED AT END'),
        480,
        522,
        14,
        '#b9cfd0',
        910,
        true,
    );
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
