import { registerPreview } from './studio-previews.ts';
import { cardPaths } from './studio-card-paths.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import { conflicts } from './studio-conflicts.ts';
// @ts-expect-error Shared JavaScript browser encoder.
import { encode } from '../../studio/encode.mjs';

const root = 'exports/studio/';
const folder = root + 'swap-cards/';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const source = '75e58726-af0c-4742-9224-39e878458a15';
const game = read('data/games/' + source);
const lead = conflicts(game).find((l) => l.kind === 'reciprocal-reveal');
assert.deepEqual(lead?.players, ['Claude-1', 'GPT-2']);
function publicEvent(seq: number, type: string) {
    const event = game.events.find((e: { seq: number }) => e.seq === seq);
    assert.equal(event.visibility.scope, 'public');
    assert.equal(event.type, type);
    return event.data;
}
const seats = ['Claude-1', 'GPT-2', 'GPT-1', 'Claude-2'];
const roles = ['Robber', 'Insomniac', 'Seer', 'Werewolf'];
[137, 139, 138, 140].forEach((seq, i) => {
    const reveal = publicEvent(seq, 'player.revealed');
    assert.equal(reveal.playerId, seats[i]);
    assert.equal(reveal.role, roles[i]);
    assert.equal(
        game.seats.find((s: { id: string }) => s.id === seats[i]).model,
        seats[i].startsWith('GPT') ? 'gpt-6-luna' : 'claude-opus-5-5',
    );
});
assert.equal(game.seats.length, 4);
assert.equal(publicEvent(134, 'vote.tallied').counts['Claude-2'], 3);
const script = read('studio/swap-cards');
const takes = read(folder + 'takes').takes;
const ballot = process.argv.includes('--ballot');
if (ballot) {
    script.lines.splice(6, 1, ...read('studio/swap-ballot').lines);
    takes.splice(6, 1, ...read(root + 'swap-ballot/takes').takes);
}
const rate = 44100;
const parts: Float32Array[] = [];
let clock = 0.15;
const cues = takes.map((take: { role: string; text: string; file: string; gap: number }, index: number) => {
    const [role, text, , , seq] = script.lines[index];
    assert.equal(take.text, text);
    assert.equal(take.role, role);
    if (seq === 132) {
        const vote = publicEvent(seq, 'vote.cast');
        assert.equal(vote.voterId, role);
        assert.equal(vote.reason, text);
        assert.equal(vote.choice, 'Claude-2');
    } else if (seq) {
        const event = publicEvent(seq, 'player.spoke');
        assert.equal(event.playerId, role);
        assert(event.text.includes(text));
    } else assert.equal(role, 'Host');
    assert(/^[a-f0-9]{16}\.wav$/.test(take.file));
    const raw = ff(
        '-i',
        (ballot && [6, 7].includes(index) ? root + 'swap-ballot/' : folder) + take.file,
        '-ar',
        String(rate),
        '-ac',
        '1',
        '-f',
        'f32le',
        '-',
    );
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
    const peak = samples.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
    assert(peak > 0.02);
    parts.push(samples.map((x) => (x * 0.8) / peak));
    const start = clock,
        duration = samples.length / rate;
    clock += duration + take.gap;
    return { start, duration, role, text, seq, file: take.file };
}) as { start: number; duration: number; role: string; text: string; seq?: number; file: string }[];
assert.deepEqual(
    cues.map((c) => c.seq),
    [68, 74, 68, 85, 85, 101, 101, ...(ballot ? [132] : []), undefined],
);
const audio = new Float32Array(Math.ceil(clock * rate));
parts.forEach((p, i) => audio.set(p, Math.round(rate * cues[i].start)));
const film = {
    ballot,
    paths: cardPaths(),
    source,
    lead,
    roles,
    seats,
    cues,
    clock,
    fps: 24,
    evidence: [134, 137, 138, 139, 140],
    mode: 'Public excerpts. Event 68 split around 74. The first and second swaps illustrate claims until the public reveal. Added host. Synthetic voices.',
};

function draw(frame: number, data: typeof film) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / data.fps;
    const { cues, seats } = data;
    const index = Math.max(0, cues.filter((c) => c.start <= t).length - 1);
    const cue = cues[index];
    function ease(start: number, d = 0.42) {
        const v = Math.max(0, Math.min(1, (t - start) / d));
        return v * v * (3 - 2 * v);
    }
    const first = ease(cues[3].start + cues[3].duration * 0.37, 1.5);
    const second = ease(cues[5].start + cues[5].duration * 0.44, 1.5);
    const host = cues.at(-1)!;
    const reveal = ease(host.start + host.duration * 0.49, 0.85);
    const last = second - reveal;
    const ink = '#0b1123',
        ivory = '#fff0d8',
        mint = '#64e9c2',
        amber = '#ffb264',
        red = '#ff667b';
    function text(str: string, x: number, y: number, size: number, color = ivory, max = 900) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.fillText(str, x, y, max);
    }
    function box(x: number, y: number, w: number, h: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 14);
        ctx.fill();
    }
    const field = ctx.createLinearGradient(0, 0, 0, 540);
    field.addColorStop(0, '#0d1831');
    field.addColorStop(0.58, '#193f4d');
    field.addColorStop(1, ink);
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, 960, 540);
    text('ONE NIGHT WEREWOLF     /     GPT-6 LUNA   ×   CLAUDE OPUS 5.5', 480, 32, 17, mint);
    const title = [
        'WHO TOOK THE INSOMNIAC?',
        'BEFORE THE SWAP',
        'WHO TOOK THE INSOMNIAC?',
        'GPT-2’S ACCOUNT',
        'ONE PLAYER LEFT TO EXPLAIN',
        'CLAUDE-2’S ACCOUNT',
        'IF CLAUDE-2 IS RIGHT…',
        ...(data.ballot ? ['SWAP OR NO SWAP... WHERE ARE THE WOLVES?'] : []),
        'CLAUDE-2 OUT    /    3 – 1',
    ];
    text(reveal > 0.6 ? 'ONLY THE FIRST SWAP HAPPENED' : title[index], 480, 81, 33);
    const x = (i: number) => 156 + 216 * i;
    seats.forEach((name, i) => {
        const active = name === cue.role;
        const color = name.startsWith('GPT') ? mint : amber;
        box(x(i) - 95, 110, 190, 51, active ? color : ink);
        text(name, x(i), 145, 27, active ? ink : color);
    });
    const cards = [
        ['INSOMNIAC', '☾', '#af9bff'],
        ['ROBBER', '◆', amber],
        ['SEER', '◉', mint],
        ['TROUBLEMAKER', '⇄', '#ffd56a'],
    ];
    const positions = data.paths.original.map(
        (seat, i) => seat + (data.paths.first[i] - seat) * first + (data.paths.claimed[i] - data.paths.first[i]) * last,
    );
    cards.forEach(([name, icon, color], i) => {
        const motion =
            i === 0
                ? -Math.sin(first * Math.PI) - Math.sin(last * Math.PI)
                : i === 1
                  ? Math.sin(first * Math.PI)
                  : i === 2
                    ? Math.sin(last * Math.PI)
                    : 0;
        const hidden =
            (i === 1 && t < cues[1].start + 2.1) ||
            (i === 2 && t < cues[1].start + 0.63) ||
            (i === 3 && t < cues[5].start + 1.25);
        const wolf = i === 3 && reveal > 0.5;
        const tint = hidden ? '#647998' : wolf ? red : color;
        ctx.save();
        ctx.translate(x(positions[i]), 254 + 57 * motion);
        ctx.rotate(0.12 * motion);
        const size = 1 - 0.39 * Math.abs(motion);
        ctx.scale(size * (i === 3 ? Math.abs(Math.cos(Math.PI * reveal)) : 1), size);
        box(-90, -57, 180, 114, tint);
        box(-86, -53, 172, 106, ink);
        text(hidden ? '?' : wolf ? 'W' : icon, 0, 8, 54, tint);
        text(hidden ? 'UNKNOWN' : wolf ? 'WEREWOLF' : name, 0, 38, 19, tint, 160);
        ctx.restore();
    });
    text(
        reveal > 0.55
            ? 'FINAL CARDS    /    VILLAGE WINS'
            : index === 0
              ? 'CLAUDE-1 SAYS THE CARD CHANGED'
              : cue.role === 'Host'
                ? 'CHECKING THE CLAIMS'
                : 'CLAIMED CARDS    /    HIDDEN UNTIL THE VOTE',
        480,
        361,
        18,
        ivory,
    );
    ctx.fillStyle = ink;
    ctx.fillRect(0, 377, 960, 163);
    text(
        cue.role === 'Host' ? 'HOST COMMENTARY' : cue.seq === 132 ? 'GPT-2   /   BALLOT REASON' : cue.role,
        480,
        410,
        20,
        cue.role.startsWith('GPT') ? mint : amber,
    );
    const progress = (t - cue.start) / cue.duration;
    let caption = cue.text;
    if (index === 3)
        caption =
            progress < 0.34
                ? 'Claude-1’s story checks out:'
                : progress < 0.74
                  ? 'I robbed him, saw Insomniac, and took it;'
                  : 'he got my Robber card.';
    if (index === 5)
        caption =
            progress < 0.32
                ? "Relax, I'm the Troublemaker."
                : progress < 0.76
                  ? 'I swapped GPT-1 and GPT-2,'
                  : 'so you two traded cards.';
    if (data.ballot && index === 6)
        caption =
            progress < 0.65
                ? 'Do the math: no wolves at this table, both are in the center.'
                : 'Spread your votes, nobody dies.';
    if (cue.seq === 132)
        caption =
            progress < 0.35
                ? 'Claude-2’s swap claim may be true,'
                : progress < 0.79
                  ? 'but their certainty that nobody at the table is a wolf'
                  : 'is pure guesswork.';
    if (cue.role === 'Host')
        caption = progress < 0.56 ? 'Three votes against Claude Two.' : 'The only wolf at the table.';
    const lines = [''];
    for (const word of caption.split(' ')) {
        if (lines.at(-1)!.length + word.length > 59) lines.push('');
        lines[lines.length - 1] += word + ' ';
    }
    lines.forEach((line, n) => text(line.trim(), 480, 464 + (n - (lines.length - 1) / 2) * 35, 28));
    text('PUBLIC EXCERPTS     /     REORDERED     /     SYNTHETIC VOICES', 480, 524, 14, '#9cb0c8');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
const path = root + (ballot ? 'archive/swap-ballot' : 'archive/swap-cards');
writeFileSync(path + '.json', JSON.stringify(film, null, 2));
writeFileSync(path + '.f32', Buffer.from(audio.buffer));
console.log(cues.map((c) => [c.start, c.duration]));
await encode(path, film, draw);

registerPreview(ballot ? 'swap-ballot' : 'swap-cards');
