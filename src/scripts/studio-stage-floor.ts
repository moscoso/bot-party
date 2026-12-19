import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
// @ts-expect-error Shared browser encoder
import { encode } from '../../studio/encode.mjs';

const folder = 'exports/studio/stage-floor/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
type Take = { role: string; text: string; duration: number; gap: number; file: string };
export function stageEdit(edition: string) {
    assert(['scrub', 'listen', 'tip', 'hinge', 'coverage', 'medium', 'dodge'].includes(edition));
    const script = read('studio/stage-floor.json');
    assert.equal(script.source, 'game-1770492817023');
    const game = read('data/games/' + script.source + '.json');
    const turn = game.turns[2];
    assert.equal(game.location, 'Theatre');
    assert.equal(game.endReason, 'Spy correctly guessed the location!');
    assert.deepEqual(
        game.players.filter((p: { isSpy: boolean }) => p.isSpy).map((p: { name: string }) => p.name),
        ['Claude'],
    );
    const takes: Take[] = read(folder + 'takes.json').takes;
    assert.equal(takes.length, 5);
    assert.deepEqual(
        takes.map((t) => t.role),
        ['host', 'Gemini', 'Claude', 'host', 'host'],
    );
    assert.deepEqual(
        takes.slice(1, 3).map((t) => [t.role, t.text]),
        [
            [turn.asker, turn.question],
            [turn.target, turn.answer],
        ],
    );
    let clock = 0;
    const timeline = takes.map((take, index) => {
        assert.deepEqual([take.role, take.text], script.lines[index].slice(0, 2));
        const start = clock;
        clock += take.duration + take.gap;
        return { ...take, start };
    });
    const track = new Float32Array(Math.ceil(clock * 44100));
    const mouth: number[] = [];
    const fps = 16;
    for (const cue of timeline) {
        const raw = ff('-i', folder + cue.file, '-ar', '44100', '-ac', '1', '-f', 'f32le', '-');
        const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
        const peak = samples.reduce((p, s) => Math.max(p, Math.abs(s)), 0.1);
        samples.forEach((s, i) => (track[Math.round(cue.start * 44100) + i] = (s * 0.82) / peak));
    }
    for (let i = 0; i < clock * fps; i++) {
        const segment = track.subarray((i * 44100) / fps, ((i + 1) * 44100) / fps);
        mouth.push(Math.min(1, Math.sqrt(segment.reduce((s, v) => s + v * v, 0) / segment.length) * 7));
    }
    const dodge = edition === 'dodge';
    const medium = dodge || edition === 'medium';
    const jointed = medium || edition === 'hinge' || edition === 'coverage';
    const finish = jointed || edition === 'tip';
    const react = finish || edition === 'listen';

    const film = {
        source: script.source,
        turn: 3,
        omitted: [1, 2],
        staging: 'Imagined physical business. Synthetic voices. Host commentary.',
        clock,
        fps,
        timeline,
        mouth,
        react,
        finish,
        ...(dodge ? { dodge } : {}),
        ...(jointed ? { jointed, coverage: medium || edition === 'coverage', ...(medium ? { medium } : {}) } : {}),
    };
    return { film, track };
}
export async function renderStage(edition: string, worker = false) {
    if (!existsSync(folder + 'takes.json')) {
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'stage-floor'], {
            windowsHide: true,
            timeout: 480000,
            env: worker ? { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) } : process.env,
        });
    }
    const { film, track } = stageEdit(edition);
    const path = worker ? 'exports/studio/archive/stage-floor-' + edition : folder + edition;
    writeFileSync(path + '.f32', Buffer.from(track.buffer));
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    await encode(path, film, draw);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await renderStage(process.argv[2]);
type filmData = ReturnType<typeof stageEdit>['film'];
function draw(frame: number, film: filmData) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.start <= t).at(-1)!;
    const beat = t - film.timeline[2].start;
    const ease = (x: number) => Math.min(1, Math.max(0, x));
    const surprise = film.react ? ease((beat + 1.15) * 5) * (1 - ease((beat - 0.05) * 2)) : 0;
    const won = t > film.timeline[3].start + 1;
    const ink = '#11192e',
        gold = '#ffd883',
        white = '#fff5da';
    function box(x: number, y: number, w: number, h: number, color: string, r = 0) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function label(text: string, x: number, y: number, size: number, color: string, max = 900) {
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.fillText(text, x, y, max);
    }
    function limb(x: number, y: number, endX: number, endY: number, width: number, color: string) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(endX, endY);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.stroke();
    }
    box(0, 0, 960, 540, ink);
    // Keep the viewer on the listener through the clue. Cut back before the physical reply.
    const close = film.coverage && beat > -2.3 && beat < 0.14;
    const reverse = film.coverage && beat > 2.75 && beat < 4.28;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 960, 395);
    ctx.clip();
    if (close || reverse) {
        const scale =
            close && film.dodge
                ? 1.14
                : close && film.medium
                  ? 1.23
                  : close
                    ? 1.68 + ease((beat + 2.3) / 2) * 0.12
                    : 1.65;
        ctx.translate(480, 215);
        ctx.scale(scale, scale);
        ctx.translate(
            close ? (film.dodge ? -525 : film.medium ? -566 : -627) : -315,
            close && film.medium ? -231 : -185,
        );
    }
    const glow = ctx.createRadialGradient(480, 300, 10, 480, 260, 500);
    glow.addColorStop(0, '#356075');
    glow.addColorStop(1, '#10142a');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 960, 320);
    for (let i = 0; i < 12; i++) {
        const x = i < 6 ? i * 24 - 36 : 844 + (i - 6) * 24;
        box(x, -50, 42, 380, i % 2 ? '#79233d' : '#aa3547', 18);
        box(x + 6, 0, 4, 300, '#ed846733');
    }
    box(0, 320, 960, 75, '#9e5539');
    for (let i = 0; i < 14; i++) limb(480 + (i - 7) * 65, 320, 480 + (i - 7) * 93, 395, 3, '#603443');
    for (let i = 0; i < 20; i++) box(411 + i * 6, 367 + Math.sin(i * 12) * 6, 12, 5, '#f6bc72', 2);
    const freeze = film.timeline[2].start - 1.15;
    const brush = 470 + 56 * Math.sin(8 * (film.react ? Math.min(t, freeze) : t));
    function arm(sx: number, sy: number, wx: number, wy: number, color: string, width: number) {
        if (!film.jointed) {
            limb(sx, sy, wx, wy, width, ink);
            limb(sx, sy, wx, wy, width - (width === 31 ? 12 : 11), color);
            return;
        }
        // Project a dropped elbow into the picture plane, folding farther as the wrist comes in.
        const dx = wx - sx,
            dy = wy - sy;
        const span = Math.hypot(dx, dy);
        const bend = Math.min(52, Math.sqrt(Math.max(0, 126 ** 2 - span ** 2 / 4)) * 0.65);
        const elbowX = (sx + wx) / 2 - (Math.sign(dx) * dy * bend) / span;
        const elbowY = (sy + wy) / 2 + (Math.abs(dx) * bend) / span;
        limb(sx, sy, elbowX, elbowY, width, ink);
        limb(elbowX, elbowY, wx, wy, width, ink);
        limb(sx, sy, elbowX, elbowY, width - 12, color);
        limb(elbowX, elbowY, wx, wy, width - 12, color);
        box(elbowX - 15, elbowY - 15, 30, 30, ink, 15);
        box(elbowX - 8, elbowY - 8, 16, 16, color, 8);
    }
    for (const left of [true, false]) {
        const name = left ? 'Gemini' : 'Claude';
        const color = left ? '#70ccff' : '#ff955b';
        const x = left ? 259 : 691;
        const speaking = cue.role === name;
        const lift = left ? 0 : surprise * 31;
        const y = 182 + Math.sin(t * 3 + (left ? 0 : 2)) * 4 - lift;
        const direction = left ? 1 : -1;
        box(x - 92, 328, 184, 18, '#52273599', 9);
        for (const side of [-1, 1]) {
            limb(x + side * 38, 285, x + side * 51, 323, 29, ink);
            box(x + side * 51 - 32, 312, 64, 24, color, 12);
        }
        box(x - 65, y + 42, 130, 310 - y - 42, color, 30);
        box(x - 54, 252, 108, 36, ink, 10);
        label(name, x, 278, 22, white);
        const settle = film.finish ? ease((beat - 3.6) * 1.6) : 0;
        const point = film.finish ? ease((t - film.timeline[4].start) * 3) : 0;
        const release = film.react ? ease((beat - 0.1) * 2) : 0;
        const handX = left ? 404 + point * 47 : brush + (561 + settle * 38 - brush) * release;
        const handY = left
            ? 260 - 40 * (speaking ? 1 : 0) + Math.sin(t * 4) * 9 + point * 78
            : 336 - release * (109 + 24 * Math.sin(beat * 3) * (1 - settle) - settle * 58);
        if (film.react) {
            const wristX = x - direction * (film.finish ? 145 : 106);
            const wristY = left ? 289 : 287 - release * (1 - settle) * (114 + 30 * Math.sin(beat * 3));
            arm(x - direction * 44, 247, wristX, wristY, color, 29);
            box(wristX - 18, wristY - 17, 36, 34, white, 13);
        }
        arm(x + direction * 48, 244, handX, handY, color, 31);
        box(handX - 21, handY - 19, 42, 38, white, 14);
        if (!left) {
            box(brush - 48, 349, 96, 14, gold, 6);
            for (let i = 0; i < 13; i++) box(brush - 44 + i * 7, 363, 5, 10, ink);
        }
        if (film.medium) {
            box(x - 54, 252, 108, 36, ink, 10);
            label(name, x, 278, 22, white);
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(
            direction * (0.05 + 0.035 * Math.sin(4 * t) + (speaking ? 0.07 : 0)) +
                0.19 * surprise * (left ? 0 : 1),
        );
        if (left) {
            limb(0, -40, 0, -88, 7, white);
            box(-12, -100, 24, 24, gold, 12);
        } else for (let i = -2; i <= 2; i++) limb(i * 23, -45, i * 30, -75, 12, color);
        box(-100, -63, 200, 121, color, left ? 57 : 29);
        box(-85, -51, 170, 96, ink, 40);
        const blink =
            !(film.finish && Math.abs(beat + 1) < 0.7) && Math.abs(Math.sin(t * 1.13 + (left ? 1 : 0))) < 0.07;
        for (const side of [-1, 1]) {
            const doubt = film.jointed && left ? ease((beat - 2.9) * 4) * (1 - ease((beat - 4.1) * 4)) : 0;
            const eyeHeight = blink ? 4 : 28 + lift * 0.56 - doubt * (side === 1 ? 16 : 7);
            const glance = left ? 10 : film.react && beat > -1 ? -12 : 0;
            box(side * 34 + glance - 10, -10 - eyeHeight / 2, 20, eyeHeight, white, 10);
        }
        box(-17, 19, 34, 4 + (speaking ? film.mouth[frame] * 19 : lift * 0.3), color, 11);
        ctx.restore();
    }
    ctx.restore();
    if (!film.medium || (!close && !reverse)) label('SPYFALL   /   GEMINI  vs  CLAUDE', 480, 34, 23, white);
    if (close || reverse) {
        if (!film.dodge)
            label(close ? 'CLAUDE   /   SPY' : 'GEMINI', close ? 168 : 796, film.medium ? 37 : 91, 24, gold);
    } else {
        box(362, 65, 236, 52, won ? gold : ink, 14);
        label(won ? 'THEATRE  /  WIN' : 'CLAUDE IS THE SPY', 480, 99, 22, won ? ink : gold, 220);
    }
    label(cue.role === 'host' ? 'HOST   /   COMMENTARY' : cue.role.toUpperCase(), 480, 421, 18, gold);
    const caption =
        film.react && cue.role === 'Gemini' && beat < -1.25
            ? cue.text.replace('stage floor?', '...')
            : film.react && cue === film.timeline[3] && !won
              ? 'Claude guessed...'
              : cue.text;
    const words = caption.split(' ');
    const split = words.length > 10 ? Math.ceil(words.length / 2) : words.length;
    label(words.slice(0, split).join(' '), 480, 461, 29, white);
    label(words.slice(split).join(' '), 480, 495, 29, white);
    label('LEGACY GAME   /   STAGED ACTION   /   SYNTHETIC VOICES', 480, 527, 14, '#9cbbcc');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
