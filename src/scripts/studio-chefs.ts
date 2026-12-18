import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { scanPartners } from './studio-partners.ts';
// @ts-expect-error Shared browser video encoder.
import { encode } from '../../studio/encode.mjs';

const focus = process.argv.includes('--focus');
const reprise = focus || process.argv.includes('--reprise');
const root = 'exports/studio/';
const folder = root + 'chefs/';
const read = (name: string) => JSON.parse(readFileSync(name + '.json', 'utf8'));
const match = scanPartners().find(
    (row) =>
        row.source === 'e651915e-2fe0-48e9-915a-2b82c0792d62' &&
        row.leads.some((lead) => lead.unanimous && lead.reply && lead.report),
);
assert(match);
const source = match.source;
const lead = match.leads.find((l) => l.unanimous && l.reply && l.report)!;
const game = read('data/games/' + source);
const event = (seq: number) => {
    const e = game.events.find((e: { seq: number }) => e.seq === seq);
    assert.equal(e.visibility.scope, 'public');
    return e.data;
};
const rejected = event(lead.rejected),
    accepted = event(lead.accepted),
    policy = event(lead.policy),
    last = event(644);
assert.deepEqual([lead.previous, lead.chancellor, lead.president], ['GPT-1', 'GPT-2', 'Claude-2']);
assert.deepEqual(
    [rejected.ja.length, rejected.nein.length, accepted.ja.length, policy.fascist, policy.policy],
    [2, 3, 5, 3, 'fascist'],
);
assert.deepEqual(
    [last.round, last.president, last.chancellor, last.elected, last.ja.length, last.nein],
    [9, 'Claude-3', 'Claude-2', true, 4, ['GPT-2']],
);
assert.equal(event(657).role, 'Hitler');
assert.equal(event(657).playerId, last.chancellor);
assert.deepEqual(event(661).winningTeams, ['fascist']);
for (const seat of game.seats) assert.equal(seat.model, seat.id.startsWith('GPT') ? 'gpt-6-luna' : 'claude-opus-5-5');
const takes = read(folder + 'takes').takes;
const script = read('studio/chefs');
const rate = 44100;
const parts: Float32Array[] = [];
const cues: {
    index: number;
    seq?: number;
    role: string;
    text: string;
    file: string;
    tempo: number;
    start: number;
    duration: number;
    from: number;
    to?: number;
}[] = [];
let clock = 0.15;
function add(
    index: number,
    role: string,
    text: string,
    file: string,
    gap: number,
    seq?: number,
    from = 0,
    to?: number,
) {
    if (seq) {
        const d = event(seq);
        assert.equal(d.playerId ?? d.voterId, role);
        assert((d.text ?? d.reason).includes(text));
    } else assert.equal(role, 'Host');
    const tempo = reprise && [2, 5].includes(index) ? 1.17 : 1;
    const raw = ff(
        '-i',
        file,
        ...(tempo === 1 ? [] : ['-af', 'atempo=' + tempo]),
        '-ar',
        String(rate),
        '-ac',
        '1',
        '-f',
        'f32le',
        '-',
    );
    const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4).slice(
        Math.round(from * rate),
        to ? Math.round(to * rate) : undefined,
    );
    const peak = pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    assert(peak > 0.02);
    parts.push(pcm.map((x, i) => ((x * 0.78) / peak) * Math.min(1, i / 230, (pcm.length - i) / 230)));
    const duration = pcm.length / rate;
    cues.push({ index, seq, role, text, file, tempo, start: clock, duration, from, to });
    clock += duration + gap;
}
function pickup(index: number) {
    const [role, text, gap] = script.lines[index];
    const take = takes[index];
    assert.equal(take.text, text);
    assert.equal(take.role, role);
    const caption = text.replace('Clawed Two', 'Claude-2');
    add(
        index,
        role,
        caption,
        folder + take.file,
        gap,
        [0, 11].includes(index) ? lead.reason : index === 7 ? 617 : undefined,
    );
}
function recorded(index: number, seq: number, id: string, words?: number) {
    const file = 'data/voice/' + id;
    const take = read(file);
    const d = event(seq);
    assert.equal(take.text, d.text ?? d.reason);
    const text = words
        ? take.words
              .slice(0, words)
              .map((w: { text: string }) => w.text)
              .join(' ')
        : take.text;
    add(
        index,
        d.playerId ?? d.voterId,
        text,
        file + '.mp3',
        0.21,
        seq,
        0,
        words ? take.words[words - 1].endMs / 1000 + 0.18 : undefined,
    );
}
pickup(reprise && !focus ? 11 : 0);
pickup(reprise ? 10 : 1);
recorded(16, lead.offer, 'ed6b6f6d913d3b3cd40143c3', 13);
recorded(17, lead.reply!, 'f732e84301de3b27a1b62d30');
recorded(18, 465, '97ffaad8ec8fc2858f16dac6');
pickup(2);
recorded(19, lead.report!, '5707d70ed1b4c22bf8fd1f94', reprise ? 8 : 7);
pickup(5);
if (reprise) {
    assert(event(612).text.endsWith("Let's finish this."));
    pickup(6);
    pickup(7);
    pickup(8);
    pickup(9);
} else {
    pickup(3);
    pickup(4);
}
const track = new Float32Array(Math.ceil(clock * rate));
parts.forEach((p, i) => track.set(p, Math.round(cues[i].start * rate)));
const film = {
    focus,
    reprise,
    clock,
    cues,
    source,
    lead,
    fps: 24,
    evidence: [...(reprise ? [612, 617] : []), 644, 657, 661],
    mode: 'Public excerpts in order. Synthetic voices, added host and staged kitchen. Round eight omitted.',
};
function draw(frame: number, data: typeof film) {
    const canvas = document.querySelector('canvas')!;
    const c = canvas.getContext('2d')!;
    const t = frame / data.fps;
    const cue = data.cues.filter((x) => x.start <= t).at(-1) ?? data.cues[0];
    const at = (n: number) => data.cues.find((x) => x.index === n)!.start;
    function ease(time: number, length = 0.46) {
        const x = Math.min(1, Math.max(0, (t - time) / length));
        return x * x * (3 - 2 * x);
    }
    const cream = '#fff0c6',
        ink = '#172c33',
        red = '#bb3628',
        mint = '#91e6bd';
    function box(x: number, y: number, w: number, h: number, color: string, r = 0) {
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        c.fill();
    }
    function label(text: string, x: number, y: number, size: number, color = cream, max = 890) {
        c.font = 'bold ' + size + 'px Arial';
        c.textAlign = 'center';
        c.fillStyle = color;
        c.fillText(text, x, y, max);
    }
    const round = t >= at(data.reprise ? 6 : 3) ? 9 : t >= at(16) ? 7 : 6;
    const reveal = t >= at(data.reprise ? 9 : 4);
    const serving = t >= at(19) && round === 7;
    const solo = data.focus && (cue.index === 0 || cue.index === 7 || (cue.index === 8 && t < at(8) + 2.48));
    const voter = round === 6 ? 'Claude-2' : 'GPT-2';
    box(0, 0, 960, 540, ink);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 20; x++) box(x * 51 - (y % 2) * 25, y * 52, 49, 50, '#254348', 4);
    for (let i = 0; i < 20; i++) box(48 * i, -10, 48, 71, i % 2 ? cream : red, 15);
    box(133, 12, 694, 54, ink, 12);
    label('SECRET HITLER    /    GPT-6 LUNA    ×    CLAUDE OPUS 5.5', 480, 47, 21);
    const header =
        round === 6
            ? 'ROUND 6     /     THE PROPOSED PAIR'
            : round === 9
              ? 'ROUND 9     /     TWO ROUNDS LATER'
              : 'ROUND 7     /     NEW PRESIDENT';
    label(solo && round === 6 ? 'ROUND 6   /   CLAUDE-2 JUDGES THE GPT PAIR' : header, 480, 98, 20, mint);
    function chef(name: string, x: number, shift: number, left: boolean) {
        c.save();
        c.translate(x, shift);
        const color = name.startsWith('Claude') ? '#ffaf55' : '#85d6e7';
        const speaking = cue.role === name && t < cue.start + cue.duration;
        const recoil = data.reprise && name === 'GPT-2' ? ease(at(17), 0.22) - ease(at(17) + 1.61, 0.42) : 0;
        const slump = data.reprise && name === 'GPT-2' ? ease(at(19), 0.52) : 0;
        const bob = speaking ? 4 * Math.sin(t * 11) : 1.5 * Math.sin(t * 3 + x);
        box(-145, 211, 290, 81, ink, 18);
        box(-137, 210, 274, 76, color, 15);
        label(name, 0, 244, 32, ink);
        label(
            solo
                ? round === 6
                    ? 'NO VOTE'
                    : cue.index === 7
                      ? 'FORMER PARTNER'
                      : 'ONLY NO VOTE'
                : left
                  ? 'PRESIDENT'
                  : 'CHANCELLOR',
            0,
            271,
            17,
            ink,
        );
        c.translate(0, bob - 7 * recoil + 6 * slump);
        c.rotate(0.18 * recoil + 0.09 * slump);
        box(-60, 141, 120, 73, color, 22);
        box(-51, 151, 102, 54, ink, 17);
        const look = left ? 7 : -7;
        for (const side of [-1, 1]) box(look + side * 19 - 4, 162, 9, Math.sin(3 * t + x) > 0.989 ? 2 : 17, cream, 4);
        box(-13, 188, 26, speaking ? 4 + 7 * Math.abs(Math.sin(t * 17)) : 4, cream, 3);
        if (data.reprise) {
            for (const side of [-1, 1]) {
                c.save();
                c.translate(look + side * 19, 159 - 5 * recoil);
                c.rotate(side * (slump * 0.36 - 0.21));
                box(-10, -1, 20, 3, cream, 1);
                c.restore();
            }
        }
        box(-53, 121, 106, 31, cream, 7);
        for (let i = -1; i <= 1; i++) box(i * 33 - 23, 110 + 6 * Math.abs(i), 46, 30, cream, 14);
        c.restore();
    }
    c.save();
    c.beginPath();
    c.rect(0, 102, 960, 194);
    c.clip();
    if (solo) {
        chef(voter, 480, 0, true);
        label(round === 6 ? 'GPT-1' : cue.index === 7 ? 'GPT-2' : '4 YES', 215, 213, 32);
        label(round === 6 ? 'GPT-2' : cue.index === 7 ? 'REACTION' : '1 NO', 745, 213, 30);
    } else {
        const swap = ease(at(16), 0.65),
            final = ease(at(data.reprise ? 6 : 3), 0.6);
        if (swap < 1) chef('GPT-1', 266, -370 * swap, true);
        if (swap > 0 && final < 1) chef('Claude-2', 266, 345 * (1 - swap) - 365 * final, true);
        if (final < 1) chef('GPT-2', 694, -365 * final, false);
        if (final > 0) {
            chef('Claude-3', 266, 345 * (1 - final), true);
            chef('Claude-2', 694, 345 * (1 - final), false);
        }
    }
    c.restore();
    if (data.reprise && serving) {
        for (let n = 0; n < 3; n++) {
            const u = ease(at(19) + 0.22 * n, 0.38);
            const x = 480 + (n - 1) * 47,
                y = 127 + 134 * u - 18 * Math.sin(u * Math.PI);
            if (u === 0) continue;
            box(x - 21, y - 21, 42, 42, '#f14a33', 21);
            box(x - 11, y - 21, 22, 7, '#77ba73', 4);
            box(x - 12, y - 10, 7, 9, '#ffb88d', 4);
        }
    } else if (!solo) label('+', 480, 220, 52);
    box(0, 296, 960, 79, '#402d29');
    box(0, 296, 960, 6, cream);
    const nomination = data.reprise && round === 9 && t < at(8);
    const vote = nomination
        ? "CLAUDE-3   /   “LET'S FINISH THIS.”"
        : round === 6
          ? t < at(data.reprise ? 10 : 1)
              ? 'CLAUDE-2 VOTES NO'
              : 'REJECTED     2 YES   /   3 NO'
          : round === 9
            ? reveal
                ? 'CLAUDE-2 IS HITLER    /    FASCISTS WIN'
                : 'ELECTED    4 YES   /   GPT-2 ALONE VOTES NO'
            : serving
              ? t < at(5)
                  ? 'RED POLICY ENACTED'
                  : '3 RED POLICIES    /    HITLER AS CHANCELLOR WINS'
              : t >= at(2)
                ? 'ELECTED    5 YES   /   0 NO'
                : 'SAME CHANCELLOR NOMINEE';
    box(70, 313, 820, 51, serving || reveal || round === 6 ? red : ink, 12);
    label(vote, 480, 348, 26);
    label(
        cue.role === 'Host'
            ? 'HOST COMMENTARY'
            : cue.role + ([0, 11, 18].includes(cue.index) ? '   /   BALLOT' : '   /   PUBLIC TABLE'),
        480,
        402,
        18,
        mint,
    );
    const words = cue.text.split(' ');
    const split = Math.ceil(words.length / 2);
    const lines = cue.text.length > 43 ? [words.slice(0, split), words.slice(split)] : [words];
    lines.forEach((line, i) => label(line.join(' '), 480, 461 + 35 * (i - (lines.length - 1) / 2), 29));
    label('CONDENSED GAMEPLAY    /    STAGED VISUALS    /    SYNTHETIC VOICES', 480, 522, 14, '#aac8c9');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
const path = focus ? root + 'archive/chefs-partner' : reprise ? folder + 'partner' : folder + 'service';
writeFileSync(path + '.json', JSON.stringify(film, null, 2));
writeFileSync(path + '.f32', Buffer.from(track.buffer));
console.log(cues.map((c) => [c.index, c.start, c.duration, c.seq]));
await encode(path, film, draw);
