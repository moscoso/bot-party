import { registerPreview } from './studio-previews.ts';
import { reversals } from './studio-reversals.ts';
import { ff } from './studio-claims.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
// @ts-expect-error Shared JavaScript frame encoder.
import { encode } from '../../studio/encode.mjs';

const folder = 'exports/studio/divide/';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));
const source = 'c84d2380-b8a2-4ff1-a974-b665eec4f996';
const game = read('data/games/' + source);
const lead = reversals(game).find((l) => l.vote === 537);
assert(lead?.wasHitler && lead.president === 'GPT-4' && lead.target === 'GPT-2');
assert.deepEqual(lead.winners, [...lead.nein, lead.president]);
for (const seat of game.seats) assert.equal(seat.model, lead.ja.includes(seat.id) ? 'gpt-6-luna' : 'claude-opus-5-5');
const takes = read(folder + 'takes').takes;
const script = read('studio/divide');
const rate = 44100;
let clock = 0.12;
const parts: Float32Array[] = [];
const cues = script.lines.map((line: [string, string, number, string, number?], i: number) => {
    const [role, text, gap, , seq] = line;
    const take = takes[i];
    assert.equal(take.text, text);
    assert.equal(take.role, role);
    if (seq) {
        const event = game.events.find((e: { seq: number }) => e.seq === seq);
        assert.equal(event.visibility.scope, 'public');
        assert.equal(event.data.playerId ?? event.data.voterId, role);
        assert.equal(event.data.text ?? event.data.reason, text);
    } else assert.equal(role, 'Host');
    assert(/^[a-f0-9]{16}\.wav$/.test(take.file));
    const raw = ff('-i', folder + take.file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-');
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
    const peak = samples.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
    assert(peak > 0.02);
    parts.push(samples.map((x) => (x * 0.8) / peak));
    const start = clock,
        duration = samples.length / rate;
    clock += duration + gap;
    return { start, duration, text, role, seq, file: take.file };
}) as { start: number; duration: number; text: string; role: string; seq?: number; file: string }[];
clock += 1;
const mix = new Float32Array(Math.ceil(rate * clock));
parts.forEach((part, i) => mix.set(part, Math.round(rate * cues[i].start)));
const revised = process.argv.includes('--evidence');
const facts = [361, 386, 676].map(
    (seq) => game.events.find((e: { seq: number; visibility: {scope:string} }) => e.seq === seq && e.visibility.scope === 'public').data,
);
assert(facts[0].playerId === 'GPT-2' && facts[0].text.includes('discarded the Liberal'));
assert(facts[1].playerId === 'GPT-2' && facts[1].text.includes('I saw Liberal on GPT-1'));
assert(facts[2].target === 'Claude-1' && facts[2].round === 7);
const film = {
    revised,
    evidence: [361, 386, 676],
    source,
    lead,
    cues,
    clock,
    fps: 24,
    mode: 'Public voting reasons presented in sequence, not live debate. Rounds 6 and 8 with public context. Host narration added. Synthetic voices.',
};
function draw(frame: number, data: typeof film) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const time = frame / data.fps;
    const { lead, cues } = data;
    const i = Math.max(0, cues.filter((c) => time >= c.start).length - 1);
    const cue = cues[i],
        age = time - cue.start;
    const nextRound = time >= cues[3].start + 3.42;
    const ending = i === 5;
    const paper = '#fff6db',
        teal = '#50ecd1',
        orange = '#ffad68',
        ink = '#0b1021',
        red = '#ff6775';
    function ease(at: number, duration = 0.45) {
        const x = Math.max(0, Math.min(1, (time - at) / duration));
        return x * x * (3 - 2 * x);
    }
    function text(label: string, x: number, y: number, size: number, color = paper, width = 910) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, y, width);
    }
    const bg = ctx.createLinearGradient(0, 0, 960, 540);
    bg.addColorStop(0, '#162a3a');
    bg.addColorStop(1, '#21132b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 960, 540);
    const shift = ease(cues[5].start + 0.85, 0.84);
    const title = ending
        ? shift > 0.4
            ? 'LIBERAL WINNERS'
            : 'GPT-2 WAS HITLER'
        : nextRound
          ? 'ROUND 8    /    GPT-4 MUST ELIMINATE ONE'
          : i === 0
            ? 'GPT-6 LUNA    vs    CLAUDE OPUS 5.5'
            : i === 3
              ? 'GOVERNMENT ELECTED     4 – 3'
              : 'ROUND 6    /    ELECT GPT-3 + GPT-1?';
    text(title, 480, 50, 33);
    let note = 'SECRET HITLER     /     NUMBERS IDENTIFY SEATS';
    if (data.revised) {
        if (i === 1 || i === 2) note = 'ROUND 4   /   GPT-2 CLAIMED GPT-1 WAS LIBERAL';
        if (nextRound && !ending) note = 'ELIMINATE HITLER TO WIN';
        if (i === 4 && age > 1)
            note =
                age < 3.1
                    ? 'ROUND 4   /   GPT-2 ADMITTED DISCARDING A LIBERAL POLICY'
                    : 'ROUND 4   /   GPT-2 VOUCHED FOR GPT-1';
        if (ending) note = 'GPT-4 ELIMINATED GPT-2    /    LIBERALS WIN';
    }
    text(note, 480, 80, data.revised ? 19 : 15, '#adbdce');
    for (const [index, seat] of [...lead.ja, ...lead.nein].entries()) {
        const yes = index < 4,
            person = yes ? index : index - 4;
        const target = seat === lead.target,
            president = seat === lead.president;
        const active = seat === cue.role;
        const color = yes ? teal : orange;
        const highlight = nextRound && president && !ending;
        const focus = active || highlight;
        const chosen = target && i >= 4;
        const x = yes ? 165 + 210 * person : 270 + 210 * person - 105 * shift;
        const y =
            (yes ? 161 : 291) +
            (president ? 130 * shift : 0) -
            Number(active) * 6 * Math.sin(Math.min(1, Math.max(0, age) * 3) * Math.PI);
        const eliminated = ending && target;
        ctx.save();
        const enter = data.revised ? ease(0.12 + index * 0.21, 0.46) : 1;
        ctx.translate(x, y + 28 * (1 - enter));
        const pulse = 1 + (focus ? 0.06 : 0) + 0.11 * Math.sin(Math.PI * ease(cues[3].start + 0.045 * index, 0.42));
        ctx.scale(pulse * enter, pulse * enter);
        ctx.globalAlpha = ending && yes && !president && !target ? 1 - 0.73 * shift : 1;
        ctx.fillStyle = eliminated ? red : focus ? color : ink;
        ctx.strokeStyle = chosen ? red : color;
        ctx.lineWidth = chosen || focus ? 5 : 2;
        ctx.beginPath();
        ctx.roundRect(-88, -48, 176, 96, 17);
        ctx.fill();
        ctx.stroke();
        const label =
            data.revised && nextRound && !ending && seat === 'Claude-1'
                ? 'OUT IN R7'
                : eliminated
                  ? 'HITLER'
                  : shift > 0.5 && lead.winners.includes(seat)
                    ? 'WINNER'
                    : highlight
                      ? 'PRESIDENT'
                      : chosen
                        ? 'TARGET'
                        : i === 3 && !nextRound
                          ? yes
                              ? 'YES'
                              : 'NO'
                          : yes
                            ? 'GPT-6 LUNA'
                            : 'OPUS 5.5';
        text(seat, 0, -1, 31, focus || eliminated ? ink : paper);
        text(label, 0, 28, 16, focus || eliminated ? ink : chosen ? red : color);
        ctx.restore();
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 365, 960, 175);
    text(
        cue.role === 'Host' ? 'HOST' : cue.role + (i === 4 ? '    /    FINAL CHOICE' : '    /    BALLOT REASON'),
        480,
        400,
        20,
        cue.role.startsWith('GPT') ? teal : orange,
    );
    let caption = cue.text;
    if (data.revised) {
        if (i === 0) caption = age < 3.67 ? 'Four copies of GPT against three Claudes.' : 'Or so it looks.';
        if (i === 1) caption = age < 2.32 ? 'I called GPT-1 Liberal;' : 'let’s give this government a fair test.';
        if (i === 2)
            caption =
                age < 3.68
                    ? cue.text.split('. ')[0] + '.'
                    : age < 5.49
                      ? "That's not a reference,"
                      : "that's an alibi.";
        if (i === 3)
            caption =
                age < 1.66
                    ? 'Every GPT voted yes.'
                    : age < 3.47
                      ? 'Every Claude voted no.'
                      : cue.text.slice(cue.text.indexOf('Two rounds'));
        if (i === 4)
            caption =
                age < 5.39 ? cue.text.split('. ')[0] + '.' : age < 6.41 ? 'I’m sorry,' : 'but this is our best shot.';
        if (i === 5) caption = age < 1.12 ? 'He got Hitler.' : 'The only GPT on the winning team.';
    }
    const lines = [''];
    for (const word of caption.split(' ')) {
        if (lines.at(-1)!.length + word.length > 58) lines.push('');
        lines[lines.length - 1] += word + ' ';
    }
    lines.forEach((line, n) => text(line.trim(), 480, 454 + (n - (lines.length - 1) / 2) * 34, 28));
    text('PUBLIC EXCERPTS     /     SIMULTANEOUS BALLOTS     /     SYNTHETIC VOICES', 480, 525, 14, '#acb7ce');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
const path = 'exports/studio/archive/divide' + (revised ? '-evidence' : '');
writeFileSync(path + '.json', JSON.stringify(film, null, 2));
writeFileSync(path + '.f32', Buffer.from(mix.buffer));
console.log(cues.map((c) => c.start));
await encode(path, film, draw);

registerPreview(revised ? 'divide-evidence' : 'divide');
