import { registerPreview } from './studio-previews.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
// @ts-expect-error Shared browser renderer is JavaScript.
import { encode } from '../../studio/encode.mjs';

const source = '755f8b71-fde4-4660-adf4-943248fe228d';
const revised = process.argv.includes('--retake');
const project = revised ? 'blind-retake' : 'blind-swap';
const folder = 'exports/studio/' + project + '/';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const game = read('data/games/' + source + '.json');
function publicEvent(seq: number, type: string) {
    const event = game.events.find((e: { seq: number }) => e.seq === seq);
    assert.equal(event.visibility.scope, 'public');
    assert.equal(event.type, type);
    return event.data;
}
assert.equal(publicEvent(262, 'vote.tallied').counts['Claude-2'], 4);
for (const [seq, id, role, detail] of [
    [267, 'Claude-2', 'Werewolf', 'dealt Drunk'],
    [269, 'GPT-3', 'Drunk', 'dealt Robber'],
] as const) {
    const reveal = publicEvent(seq, 'player.revealed');
    assert.deepEqual([reveal.playerId, reveal.role, reveal.detail], [id, role, detail]);
}
const script = read('studio/' + project + '.json');
const takes = read(folder + 'takes.json').takes;
const rate = 44100;
let clock = 0.22;
const chunks: Float32Array[] = [];
const cues = [0, 1, 3, 2, 4].map((index) => {
    const { text, role, file, gap } = takes[index];
    const eventId = script.lines[index][4];
    assert.equal(script.lines[index][1], text);
    assert.equal(script.lines[index][0], role);
    if (eventId) {
        const speech = publicEvent(eventId, 'player.spoke');
        assert.equal(speech.playerId, role);
        assert(speech.text.includes(text));
    } else assert.equal(role, 'Host');
    assert(/^[a-f0-9]{16}\.wav$/.test(file));
    const raw = ff('-i', folder + file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-');
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
    const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    assert(peak > 0.01);
    chunks.push(samples.map((v) => (v * 0.82) / peak));
    const start = clock;
    const duration = samples.length / rate;
    clock += duration + gap;
    return { start, duration, role: String(role), text: String(text), file, eventId };
});
clock += 1;
const film = {
    revised,
    clock,
    cues,
    source,
    fps: 24,
    evidence: [262, 267, 269],
    mode: 'Public excerpts, staged night reconstruction. Host lines added. One selected center card shown.',
};
const audio = new Float32Array(Math.ceil(clock * rate));
chunks.forEach((chunk, i) => audio.set(chunk, Math.round(cues[i].start * rate)));

function draw(frame: number, film: { revised: boolean; fps: number; cues: typeof cues }) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const [first, , host, pitch, vote] = film.cues;
    const cue = film.cues.filter((c) => c.start <= t).at(-1) ?? first;
    const ease = (start: number, duration: number) => {
        const u = Math.max(0, Math.min(1, (t - start) / duration));
        return u * u * (3 - 2 * u);
    };
    const steal = ease(0.78, 1.32);
    const swap = ease(host.start + 0.6, 1.75);
    const flip = ease(vote.start + vote.duration * 0.48, 0.54);
    const cream = '#ffefcb',
        mint = '#64eacb',
        gold = '#ffbc60',
        red = '#ff645a';
    const field = ctx.createRadialGradient(480, 222, 50, 480, 222, 520);
    field.addColorStop(0, '#154a4f');
    field.addColorStop(1, '#071126');
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, 960, 540);
    function text(str: string, x: number, y: number, size: number, color = cream, width = 900) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.fillText(str, x, y, width);
    }
    text('ONE NIGHT WEREWOLF      /      THE BLIND SWAP', 480, 36, 22);
    const labels = ['GPT-3', 'Claude-2', 'Center'];
    labels.forEach((name, i) => {
        const x = 182 + 298 * i;
        text(name, x, 88, 29, [mint, gold, cream][i]);
        text(['GPT-6 LUNA', 'CLAUDE OPUS 5.5', 'ONE OF THREE'][i], x, 111, 15);
        ctx.strokeStyle = '#ffffff55';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x - 70, 135, 140, 173, 15);
        ctx.stroke();
    });
    function card(x: number, y: number, name: string, color: string, angle: number, scale = 1) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        const travel = film.revised ? Math.max(arc1, arc2) : 0;
        const size = 1 - 0.5 * travel;
        ctx.scale(scale * size, size);
        ctx.shadowColor = '#000b';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 9;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(-66, -82, 132, 164, 13);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#102239';
        ctx.beginPath();
        ctx.roundRect(-61, -77, 122, 154, 10);
        ctx.fill();
        text({ DRUNK: '🍺', ROBBER: '🔑', WOLF: '🐺' }[name as 'DRUNK' | 'ROBBER' | 'WOLF'] ?? '?', 0, 15, 62, color);
        text(name, 0, 56, 20, color);
        ctx.restore();
    }
    const arc1 = Math.sin(Math.PI * steal),
        arc2 = Math.sin(Math.PI * swap);
    card(
        182 + 298 * (steal + swap),
        222 + (film.revised ? 54 : 81) * (arc1 + arc2),
        'ROBBER',
        mint,
        0.25 * (arc1 + arc2),
    );
    card(480 - 298 * steal, 222 - (film.revised ? 54 : 81) * arc1, 'DRUNK', gold, -0.25 * arc1);
    card(
        778 - 298 * swap,
        222 - (film.revised ? 54 : 81) * arc2,
        flip > 0.5 ? 'WOLF' : 'HIDDEN',
        flip > 0.5 ? red : cream,
        -0.25 * arc2,
        Math.abs(Math.cos(Math.PI * flip)),
    );
    const age = t - pitch.start;
    const theory = film.revised && age >= 0 && t < vote.start;
    if (theory) {
        const options = ['WOLF', 'WOLF', 'TROUBLEMAKER'];
        const progress = age / pitch.duration;
        ctx.fillStyle = '#0d2436';
        ctx.fillRect(0, 48, 960, 273);
        options.forEach((option, i) => {
            const show = ease(pitch.start + pitch.duration * [0.39, 0.48, 0.59][i], 0.27);
            const gather = ease(pitch.start + pitch.duration * 0.81, 0.45);
            const x = 480 + (i - 1) * 232 * (1 - gather);
            ctx.save();
            ctx.translate(x, 205 - 10 * show);
            ctx.scale(1 + 0.06 * show, 1 + 0.06 * show);
            ctx.fillStyle = show > 0.5 && gather < 0.5 ? (i === 2 ? gold : red) : cream;
            ctx.beginPath();
            ctx.roundRect(-94, -64, 188, 128, 14);
            ctx.fill();
            text(show > 0.5 && gather < 0.5 ? option : '?', 0, 10, option.length > 5 ? 21 : 31, '#102239', 173);
            ctx.restore();
        });
        text('CLAUDE-2’S THEORY    /    ORIGINAL CENTER CARDS', 480, 92, 20, gold);
    }
    const status = theory
        ? age / pitch.duration > 0.81
            ? 'ONE BLIND DRAW'
            : 'IF EVERYONE IS HONEST…'
        : t >= vote.start
          ? '4–1    /    CLAUDE-2 VOTED OUT'
          : t >= host.start
            ? '02    /    CLAUDE-2 SWAPS BLIND'
            : '01    /    GPT-3 STEALS THE DRUNK CARD';
    text(status, 480, 351, 22, flip > 0.5 ? red : cream);
    ctx.fillStyle = '#080e20';
    ctx.fillRect(0, 370, 960, 170);
    text(
        cue.role === 'Host'
            ? 'HOST COMMENTARY'
            : cue.role + '    /    ' + (cue.role === 'GPT-3' ? 'GPT-6 LUNA' : 'CLAUDE OPUS 5.5'),
        480,
        404,
        19,
        cue.role === 'GPT-3' ? mint : gold,
    );
    let caption = cue.text;
    if (theory) {
        const parts = caption.split(/(?<=math:|honest,|Troublemaker,) /);
        caption =
            parts[
                age / pitch.duration < 0.2 ? 0 : age / pitch.duration < 0.39 ? 1 : age / pitch.duration < 0.81 ? 2 : 3
            ] ?? caption;
    }
    if (film.revised && cue === vote && flip < 0.5) caption = caption.split('.')[0] + '.';
    const lines = [''];
    for (const word of caption.split(' ')) {
        if (lines.at(-1)!.length + word.length > 58) lines.push('');
        lines[lines.length - 1] += word + ' ';
    }
    lines.forEach((line, i) => text(line.trim(), 480, 454 + (i - (lines.length - 1) / 2) * 35, 28));
    text('NIGHT RECONSTRUCTION     /     PUBLIC EXCERPTS     /     SYNTHETIC VOICES', 480, 523, 14, '#95abc4');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
const path = 'exports/studio/archive/' + project;
writeFileSync(path + '.json', JSON.stringify(film, null, 2));
writeFileSync(path + '.f32', Buffer.from(audio.buffer));
await encode(path, film, draw);

registerPreview(project);
