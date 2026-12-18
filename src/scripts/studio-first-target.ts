import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
// @ts-expect-error Shared JavaScript browser encoder.
import { encode } from '../../studio/encode.mjs';

const root = 'exports/studio/';
const folder = root + 'first-target/';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const source = 'c84d2380-b8a2-4ff1-a974-b665eec4f996';
const game = read('data/games/' + source);
function event(seq: number, type: string) {
    const item = game.events.find((e: { seq: number }) => e.seq === seq);
    assert.equal(item.visibility.scope, 'public');
    assert.equal(item.type, type);
    return item.data;
}
const government = event(636, 'secret-hitler.government');
assert.equal(government.president, 'GPT-1');
assert.equal(government.chancellor, 'Claude-1');
assert(government.ja.includes('Claude-1'));
const policy = event(645, 'secret-hitler.policy');
assert.equal(policy.fascist, 4);
assert.equal(policy.policy, 'fascist');
assert.equal(event(658, 'secret-hitler.claim').claim, 'FF');
const decision = event(676, 'secret-hitler.execution');
assert.equal(decision.target, 'Claude-1');
assert.equal(decision.president, 'GPT-1');
for (const [seq, id, role] of [
    [777, 'GPT-1', 'Fascist'],
    [778, 'Claude-1', 'Liberal'],
] as const) {
    const data = event(seq, 'player.revealed');
    assert.equal(data.playerId, id);
    assert.equal(data.role, role);
    assert.equal(
        game.seats.find((s: { id: string }) => s.id === id).model,
        id === 'GPT-1' ? 'gpt-6-luna' : 'claude-opus-5-5',
    );
}
const tight = process.argv.includes('--tight');
const early = process.argv.includes('--early');
const takes = read(folder + 'takes').takes;
const lines = read('studio/first-target').lines;
const fullOrder = early ? [0, 1, 8, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 8, 5, 6, 7];
const order = fullOrder.filter((i) => !tight || i !== 4);
const parts: Float32Array[] = [];
let clock = 0.18;
const rate = 44100;
const cues = order.map((index) => {
    const [role, original, gap, , seq] = lines[index] as [string, string, number, string, number?];
    const take = takes[index];
    assert.equal(take.text, original);
    const shortened = tight && index === 1;
    const text = shortened ? 'I drew three Fascist policies' : original;
    assert.equal(take.role, role);
    if (seq) {
        const record = event(seq, seq === 629 ? 'vote.cast' : seq === 668 ? 'player.reacted' : 'player.spoke');
        assert.equal(record.playerId ?? record.voterId, role);
        assert((record.text ?? record.reason).includes(text));
    } else assert.equal(role, 'Host');
    const raw = ff(
        '-i',
        folder + take.file,
        ...(shortened ? ['-af', 'atrim=end=3.71,afade=t=out:st=3.63:d=0.08,atempo=1.18'] : []),
        '-ar',
        String(rate),
        '-ac',
        '1',
        '-f',
        'f32le',
        '-',
    );
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
    const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    assert(peak > 0.02);
    parts.push(samples.map((x) => (x * 0.78) / peak));
    const start = clock,
        duration = samples.length / rate;
    clock += duration + gap;
    return { start, duration, role, text, seq, index, file: take.file };
});
const audio = new Float32Array(Math.ceil(clock * rate));
parts.forEach((part, i) => audio.set(part, Math.round(cues[i].start * rate)));
const film = {
    audioEdit: tight ? 'Take 1 trimmed at 3.71 seconds and sped up 1.18x. Reaction 668 omitted.' : null,
    tight,
    source,
    cues,
    early,
    clock,
    fps: 24,
    evidence: [636, 645, 658, 670, 676, 777, 778],
    mode: 'Condensed public excerpts with a cut within 659, added commentary, synthetic voices and endgame roles shown after the execution.',
};
function draw(frame: number, data: typeof film) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / data.fps;
    const cue = data.cues.filter((c) => c.start <= t).pop() ?? data.cues[0];
    const at = (i: number) => data.cues.find((c) => c.index === i)!.start;
    const ease = (time: number, d = 0.42) => {
        const u = Math.min(1, Math.max(0, (t - time) / d));
        return u * u * (3 - 2 * u);
    };
    const red = '#bc302a',
        ink = '#132737',
        paper = '#fff3d7';
    function label(text: string, x: number, y: number, size: number, color = ink, max = 900) {
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.font = 'bold ' + size + 'px Arial';
        ctx.fillText(text, x, y, max);
    }
    function box(x: number, y: number, w: number, h: number, color: string) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    }
    box(0, 0, 960, 540, ink);
    box(0, 50, 960, 316, '#234147');
    for (let i = 0; i < 960; i += 24) box(i, 50, 1, 316, '#27464a');
    label(
        'SECRET HITLER     /     ROUND 7                                      GPT-6 LUNA   vs   CLAUDE OPUS 5.5',
        480,
        32,
        18,
        paper,
    );
    const final = t >= at(7);
    const ruled = t >= at(8);
    const enacted = t >= at(1);
    const threatened = t >= at(3);
    const title = final
        ? 'ENDGAME ROLES'
        : ruled
          ? 'THE PRESIDENT CAN ELIMINATE ONE PLAYER'
          : enacted
            ? 'FOURTH RED POLICY PASSES'
            : 'CLAUDE-1 VOTES YES FOR GPT-1';
    label(title, 480, 87, 25, paper);
    for (const left of [true, false]) {
        const role = left ? 'Claude-1' : 'GPT-1';
        const active = role === cue.role;
        const x = left ? 223 : 737;
        const rise = active ? ease(cue.start, 0.2) * 9 : 0;
        ctx.save();
        ctx.translate(x, 225 - rise);
        ctx.rotate(left ? -0.037 : 0.037);
        box(-178, -98, 364, 219, '#152e32');
        box(-182, -104, 364, 218, active ? '#ffca70' : '#d6bd8c');
        box(-173, -95, 346, 200, paper);
        label(left ? 'CHANCELLOR' : 'PRESIDENT', 0, -59, 20);
        box(-146, -44, 292, 2, ink);
        label(role, 0, 8, 43);
        const note = final
            ? left
                ? 'LIBERAL'
                : 'FASCIST'
            : !enacted
              ? left
                  ? 'WANTS BLUE'
                  : 'CONTROLS THE DRAW'
              : left
                ? data.tight && t < at(1) + 2.5
                    ? 'AWAITING REPORT'
                    : 'REPORTS TWO REDS'
                : 'CLAIMS THREE REDS';
        label(note, 0, 47, 19, final && !left ? red : ink);
        if (final && left) {
            ctx.rotate(-0.14);
            const scale = 1 + 0.5 * (1 - ease(at(7), 0.19));
            ctx.scale(scale, scale);
            box(-115, 59, 230, 39, red);
            label('ELIMINATED', 0, 88, 26, paper);
        } else if (ruled && !left && !final) {
            box(-149, 61, 298, 37, red);
            label('ONE EXECUTION', 0, 87, 22, paper);
        }
        ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
        const p = i === 3 ? ease(at(1), 0.34) : 1;
        box(452, 115 + i * 47, 56, 37, '#172a2d');
        box(452, 115 + i * 47, 56 * p, 37, red);
        if (p > 0.8) label(String(i + 1), 480, 142 + i * 47, 22, paper);
    }
    label('RED', 480, 321, 16, paper);
    if (data.tight && enacted && !final) {
        const travel = ease(at(1) + 1.64, 0.91);
        for (let i = 0; i < 3; i++) {
            const x = 673 + 64 * i - (i < 2 ? 487 * travel : 0);
            const y = 301 - 30 * Math.sin(Math.PI * travel) * (i < 2 ? 1 : 0);
            if (travel < 1 || i < 2) {
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate((i - 1) * 0.12);
                box(-24, -18, 48, 36, paper);
                box(-21, -15, 42, 30, red);
                label('F', 0, 8, 20, paper);
                ctx.restore();
            }
        }
    }
    if (threatened && !final) {
        const reverse = ease(at(5) + 0.42, 0.7);
        ctx.save();
        ctx.translate(480, data.tight ? 112 : 215);
        ctx.rotate(Math.PI * reverse);
        ctx.fillStyle = '#ffbf4a';
        ctx.beginPath();
        ctx.moveTo(-68, -7);
        ctx.lineTo(36, -7);
        ctx.lineTo(36, -22);
        ctx.lineTo(74, 0);
        ctx.lineTo(36, 22);
        ctx.lineTo(36, 7);
        ctx.lineTo(-68, 7);
        ctx.fill();
        ctx.restore();
    }
    label(
        cue.role === 'Host'
            ? 'HOST COMMENTARY'
            : cue.role +
                  (cue.seq === 629
                      ? '    /    BALLOT'
                      : '    /    ' + (cue.role.startsWith('GPT') ? 'GPT-6 LUNA' : 'CLAUDE OPUS 5.5')),
        480,
        397,
        20,
        '#ffc469',
    );
    const words = cue.text.split(' '),
        split = Math.ceil(words.length / 2);
    const lines = cue.text.length > 45 ? [words.slice(0, split), words.slice(split)] : [words];
    lines.forEach((line, i) => label(line.join(' '), 480, 461 + (i - (lines.length - 1) / 2) * 36, 29, paper, 904));
    label('PUBLIC EXCERPTS    /    SYNTHETIC VOICES    /    CONDENSED', 480, 522, 14, '#a4c6c9');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
const path = (tight ? root + 'archive/target-' : folder) + (early ? 'warning' : 'surprise');
writeFileSync(path + '.json', JSON.stringify(film, null, 2));
writeFileSync(path + '.f32', Buffer.from(audio.buffer));
console.log(cues.map((c) => [c.index, c.start.toFixed(2)]));
await encode(path, film, draw);
