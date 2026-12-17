import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { retake } from './studio-retake.ts';

interface Take {
    text: string;
    role: string;
    duration: number;
    gap: number;
    file: string;
}
interface Cue extends Take {
    index: number;
    t: number;
    eventId: number;
    speaker: string;
}
interface Film {
    mutedLead?: { file: string; seconds: number };
    timeline: Cue[];
    source: string;
    mode: string;
    clock: number;
    fps: number;
    variant: string;
    omitted: number[];
    evidence: number[];
}

const folder = 'exports/studio/coaster/';
const rate = 44100;
const load = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

export function stagePub(variant: string, output = variant): Film {
    assert(/^[a-z0-9-]+$/.test(output));
    const script = load('studio/coaster.json');
    const takes: Take[] = load(folder + 'takes.json').takes;
    const repair = output === 'clean-odds';
    const performance = repair ? retake('retake-f015dc9a4db124f0') : output.startsWith('retake-') ? retake(output) : undefined;
    if (performance) {
        variant = 'wager';
        takes[performance.line] = performance.take;
    }
    const game = load('data/games/' + script.source + '.json');
    const visible = game.events.filter(
        (event: { visibility: { scope: string } }) => event.visibility.scope === 'public',
    );
    const eventAt = (seq: number) => visible.find((event: { seq: number }) => event.seq === seq);
    const votes = [257, 258, 259, 260, 261];
    assert.equal(votes.filter((seq) => eventAt(seq).data.choice === 'Claude-2').length, 4);
    assert.equal(eventAt(267).data.role, 'Werewolf');
    assert.equal(eventAt(267).data.playerId, 'Claude-2');
    assert.equal(eventAt(267).data.detail, 'dealt Drunk');
    const timeline: Cue[] = [];
    let clock = 0.32;
    const orders: Record<string, number[]> = {
        house: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        odds: [13, 4, 5, 6, 7, 8, 10, 11],
        wager: [13, 4, 5, 6, 7, 8, 10, 11, 12],
        tab: [0, 1, 2, 4, 5, 6, 7, 8, 10, 11, 12],
    };
    const order = orders[variant];
    for (const index of order) {
        const take = takes[index];
        const [role, text, , , eventId] = script.lines[index];
        assert(take.role === role && take.text === text && /^[a-f0-9]{16}\.wav$/.test(take.file));
        const speaker = eventId ? eventAt(eventId).data.playerId : 'BARTENDER';
        if (eventId) assert(eventAt(eventId).data.text.includes(text));
        else assert.equal(role, 'bar');
        timeline.push({ ...take, t: clock, index, eventId, speaker });
        clock += take.duration + take.gap;
        if (index === 10) clock += 0.72;
    }
    clock += variant === 'tab' || variant === 'wager' ? 1.6 : 0.8;
    const film: Film = {
        timeline,
        source: script.source,
        clock,
        fps: 20,
        mode: script.mode,
        variant,
        evidence: [...votes, 263, 267, 269, 271, 273],
        omitted: visible
            .map((event: { seq: number }) => event.seq)
            .filter((seq: number) => !timeline.some((c) => c.eventId === seq)),
    };
    const samples = new Float32Array(Math.ceil(rate * clock));
    for (const cue of timeline) {
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-loglevel',
                'error',
                '-i',
                (performance?.line === cue.index ? performance.folder : folder) + cue.file,
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 8000000, timeout: 30000 },
        );
        const wave = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const gain = Math.min(3, 0.135 / Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length));
        if (repair && cue.index === 7) {
            // A false start at 81–141 ms precedes the actual words at 331 ms on this specific take.
            assert.equal(cue.file, 'e960c936e313b47c.wav');
            film.mutedLead = { file: cue.file, seconds: 0.22 };
            wave.fill(0, 0, Math.round(rate * film.mutedLead.seconds));
        }
        for (let j = 0; j < wave.length; j++) samples[Math.round(cue.t * rate) + j] = wave[j] * gain;
    }
    // An original walking bass line drops out for the vote. Glass harmonics mark the turn.
    const stop = timeline.find((c) => c.index === 10)!.t;
    const reveal = timeline.find((c) => c.index === 11)!.t;
    const notes = [110, 138.59, 164.81, 185, 196, 164.81, 146.83, 116.54];
    for (let j = 0; j < samples.length; j++) {
        const time = j / rate;
        const beat = time % 0.43;
        const frequency = notes[Math.floor(time / 0.43) % notes.length];
        const phase = 2 * Math.PI * frequency * beat;
        const bass = 0.055 * (Math.sin(phase) + 0.3 * Math.sin(phase * 2)) * Math.exp(-beat * 9);
        const age = time - reveal;
        const chime = age < 0 ? 0 : 0.047 * (Math.sin(age * 5200) + Math.sin(age * 7930)) * Math.exp(-age * 4);
        samples[j] = Math.tanh(samples[j] + (time < stop ? bass : 0) + chime);
    }
    writeFileSync(folder + output + '.f32', Buffer.from(samples.buffer));
    writeFileSync(folder + output + '.json', JSON.stringify(film, null, 2));
    return film;
}

// Canvas scene runs in the capture browser. Every prop is drawn from geometry.
export function drawPub(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= time).at(-1) ?? film.timeline[0];
    const elapsed = Math.max(0, time - cue.t);
    const scene = cue.index;
    const cream = '#fff0c8',
        pink = '#ff7761',
        teal = '#55e3c5',
        ink = '#201427',
        gold = '#ffbd46';
    const circle = (x: number, y: number, r: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    };
    function text(value: string, x: number, y: number, size: number, color: string, width = 880, font = 'Arial Black') {
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(value, x, y, width);
    }
    function polygon(points: number[], color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
        ctx.closePath();
        ctx.fill();
    }
    const wall = ctx.createRadialGradient(480, 240, 20, 480, 220, 520);
    wall.addColorStop(0, '#743442');
    wall.addColorStop(1, ink);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 960, 540);
    for (let i = 0; i < 12; i++) {
        const x = i * 87 + 5;
        ctx.fillStyle = '#150e2188';
        ctx.fillRect(x, 140 + (i % 3) * 13, 60, 200);
        ctx.fillRect(x + 19, 95 + (i % 3) * 13, 22, 80);
        ctx.fillStyle = '#97607133';
        ctx.fillRect(x + 5, 188, 50, 64);
    }
    ctx.fillStyle = '#984936';
    ctx.fillRect(0, 313, 960, 88);
    for (let j = 0; j < 8; j++) {
        ctx.fillStyle = '#743329';
        ctx.fillRect(0, 317 + j * 11, 960, 2);
    }
    ctx.shadowColor = teal;
    ctx.shadowBlur = 10;
    text('THE  LAST  ROUND', 480, 55, 39, teal, 530, 'Georgia');
    ctx.shadowBlur = 0;
    text('REPERFORMED GAME', 125, 43, 17, cream, 202, 'Consolas');
    text('ILLUSTRATED ODDS', 836, 43, 17, cream, 202, 'Consolas');
    function coaster(x: number, y: number, size: number, face: string, angle: number) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.scale(size, size);
        circle(4, 11, 110, '#190c1cb3');
        circle(0, 5, 108, '#bb8050');
        circle(0, 0, 108, cream);
        circle(0, 0, 99, ink);
        circle(0, 0, 94, face === 'wolf' ? pink : face === 'safe' ? teal : gold);
        for (let i = 0; i < 36; i++)
            circle(87 * Math.cos((i * Math.PI) / 18), 87 * Math.sin((i * Math.PI) / 18), 1.7, ink);
        if (face === 'receipt') {
            text('FINAL TAB', 0, -38, 22, ink);
            ctx.fillStyle = ink;
            ctx.fillRect(-64, -26, 128, 3);
            text(film.variant === 'wager' ? '1 BET' : '1 BEER', 0, 3, 25, ink);
            text('1 LIFE', 0, 32, 25, ink);
            text('PAID', 0, 63, 22, '#8c1f27');
        } else if (face === 'wolf') {
            polygon([-68, -58, -23, -35, 23, -35, 68, -58, 54, 12, 0, 65, -54, 12], ink);
            for (const side of [-1, 1]) {
                polygon([side * 43, -13, side * 10, 0, side * 35, 3], cream);
                polygon([side * 51, 9, 0, 29, 0, 56], cream);
            }
            circle(0, 33, 11, ink);
        } else if (face === 'beer') {
            ctx.strokeStyle = ink;
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.arc(39, 3, 30, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = ink;
            ctx.fillRect(-48, -42, 91, 104);
            ctx.fillStyle = cream;
            ctx.fillRect(-39, -36, 73, 88);
            ctx.fillStyle = '#ef8e23';
            ctx.fillRect(-32, -18, 59, 62);
            for (let i = 0; i < 4; i++) circle(-36 + i * 23, -37 - 9 * Math.sin(i * 2), 18, cream);
        } else text(face === 'safe' ? 'SAFE' : '?', 0, face === 'safe' ? 16 : 43, face === 'safe' ? 43 : 130, ink, 150);
        ctx.restore();
    }
    const reveal = scene === 11 || scene === 12;
    if (scene === 12 && (film.variant === 'tab' || film.variant === 'wager')) {
        const turn = Math.min(1, elapsed / 0.48) * Math.PI;
        ctx.save();
        ctx.translate(480, 211);
        ctx.scale(Math.abs(Math.cos(turn)), 1);
        coaster(0, 0, 1.22, turn < Math.PI / 2 ? 'wolf' : 'receipt', -0.08);
        ctx.restore();
    } else if (scene === 0 || scene === 1 || scene === 2 || scene === 3 || scene === 9 || reveal) {
        const position = scene === 1 ? 480 - 230 * Math.min(1, elapsed / 1.5) : 480;
        const scale = reveal ? 1.13 : 1;
        coaster(position, 212 + 6 * Math.sin(3 * time), scale, reveal ? 'wolf' : 'beer', 0.08 * Math.sin(time * 3));
        if (reveal) {
            text('DEALT', 188, 188, 23, cream);
            text('DRUNK', 188, 238, 43, gold);
            text('ENDED', 772, 188, 23, cream);
            text('WOLF', 772, 238, 43, pink);
        }
        if (scene === 2 && (film.variant !== 'tab' || elapsed > 2.65)) text('RUDE!', 719, 204, 43, pink);
        if (scene === 9) text('ROBBER FIRST   /   DRUNK SECOND', 480, 372, 26, cream);
    } else if (scene === 10) {
        text('VOTED OUT', 480, 153, 35, cream);
        text('CLAUDE-2', 480, 248, 92, pink);
        text('4  AGAINST  1', 480, 330, 42, cream);
    } else {
        const labels = ['wolf', 'safe', 'wolf'];
        for (let i = 0; i < 3; i++) {
            const delay = i * 0.12;
            const age = Math.max(0, elapsed - delay);
            const lift = scene === 13 || scene === 4 ? 450 * Math.exp(-age * 10) : 0;
            const hidden = scene === 5 || scene === 6;
            coaster(210 + i * 270, 200 - lift, 0.94, hidden ? 'back' : labels[i], 0.09 * Math.sin(time * 2 + i * 4));
        }
        text(
            scene === 8 ? 'THE MATH CHECKS OUT' : scene === 6 ? 'HER OWN NUMBERS' : 'IF EVERYONE IS HONEST',
            480,
            370,
            27,
            cream,
        );
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 397, 960, 143);
    text(
        cue.eventId ? cue.speaker + '   /   ' + cue.role.toUpperCase() : 'BARTENDER   /   COMMENTARY',
        480,
        427,
        19,
        teal,
        810,
        'Consolas',
    );
    const lines: string[] = [];
    let caption = cue.text;
    if (film.variant === 'tab') {
        if (scene === 2) caption = elapsed < 2.65 ? 'Wait, you stole my beer?' : 'Rude!';
        if (scene === 4)
            caption =
                elapsed < 3.3
                    ? "But do the math: if everyone's honest,"
                    : 'the center was two wolves plus Troublemaker, and I grabbed one blind.';
        if (scene === 7)
            caption = elapsed < 3.5 ? "Two-in-three you're holding a wolf right now." : 'Everybody vote Claude-2.';
    }
    for (const word of caption.split(' ')) {
        if (!lines.length || lines.at(-1)!.length + 1 + word.length > 54) lines.push(word);
        else lines[lines.length - 1] += ' ' + word;
    }
    lines.forEach((line, i) => text(line, 480, 493 + (i - (lines.length - 1) / 2) * 32, 29, cream, 880, 'Segoe UI'));
    return ctx.canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
}
