import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const folder = root + 'orbit-full/';
const parent = root + 'match/orbit-name';
const edit = JSON.parse(readFileSync(parent + '.json', 'utf8'));
assert.equal(edit.source, 'game-1791134786867');
const rate = 12;
const names = ['Gemini', 'Claude', 'GPT'];
const samples = ff('-i', parent + '.mp4', '-vn', '-ac', '1', '-ar', '12000', '-f', 's16le', '-');
const middle = JSON.parse(readFileSync(root + 'orbit-table/poses.json', 'utf8'));
assert.equal(middle.length, 164);
mkdirSync(folder, { recursive: true });
function direct(frame: number) {
    if (frame >= 220 && frame < 384) {
        const file = (n: number) => String(n).padStart(4, '0') + '.jpg';
        copyFileSync(root + 'orbit-table/' + file(frame - 220), folder + file(frame));
        return middle[frame - 220];
    }
    const t = frame / rate;
    const cue = edit.timeline.filter((c: { t: number }) => c.t <= t).at(-1);
    const speaker = names.indexOf(cue.speaker);
    function ease(start: number, duration = 0.35) {
        const u = Math.max(0, Math.min(1, (t - start) / duration));
        return u * u * (3 - 2 * u);
    }
    const beat = (a: number, b: number, d = 0.35) => ease(a, d) - ease(b, d);
    let energy = 0;
    for (let j = frame * 1000; j < Math.min(samples.length / 2, (frame + 1) * 1000); j++)
        energy += samples.readInt16LE(j * 2) ** 2;
    const voice = Math.min(1, Math.sqrt(energy / 1000) / 4200);
    const drop = beat(8.15, 9.56),
        floor = beat(10, 11.32),
        wander = beat(15.88, 17.68, 0.55);
    const strap = beat(35.84, 37.18),
        bump = beat(39.26, 39.58, 0.15);
    const caught = ease(41.8),
        loss = ease(46.94),
        snack = ease(48.7);
    const actors = names.map((_, i) => {
        const left = i === 0,
            center = i === 1,
            spy = i === 2;
        const talking = i === speaker;
        const blink = beat(1 + i * 0.57, 1.11 + i * 0.57, 0.085);
        const thought = spy ? beat(43.75, 46.6) : 0;
        const gaze =
            t < 6
                ? [0.3, -0.19, -0.23][i]
                : t < 18.32
                  ? [0.52, -0.55 + 0.78 * wander, -0.48][i]
                  : [0.57, 0.49 - 0.99 * beat(35.67, 41.6), -0.6][i];
        const follow = Math.max(-0.64, Math.min(0.64, (-3.55 + (t - 48.67) * 1.62 - (i - 1) * 1.73) * 0.58));
        const yaw = gaze * (1 - snack) + follow * snack;
        const win = spy ? 0 : loss;
        const accent = left ? drop + strap + bump : center ? beat(12.43, 13.35) + wander : beat(33.16, 34.76) + thought;
        const duck = spy ? 0.16 * loss + 0.09 * caught : 0.1 * bump * Number(left);
        return {
            yaw,
            look: yaw * 0.112,
            lean: 0.15 * Number(talking) + 0.06 * accent - (spy ? 0.17 * caught : 0),
            shift: 0.13 * yaw + 0.08 * Math.sin(t * 4) * accent,
            bob: 0.017 * Math.sin(t * 3 + i) + 0.042 * voice * Number(talking) - duck + 0.06 * win,
            pitch: 0.19 * floor + 0.12 * thought - 0.11 * wander + 0.13 * snack + 0.038 * Math.sin(t * 4 + i),
            roll: 0.045 * Math.sin(t * 2 + i) + 0.15 * accent + (spy ? 0.2 * loss : 0),
            eyes:
                1 -
                0.9 *
                    (blink +
                        beat(10.6 + i * 0.67, 10.71 + i * 0.67, 0.085) +
                        beat(36 + i * 1.55, 36.11 + i * 1.55, 0.085) +
                        beat(47.42 + i * 0.25, 47.53 + i * 0.25, 0.085)) +
                0.26 * snack,
            raise: 0.044 * accent + 0.04 * snack,
            angle: spy ? 0.38 * caught : -0.25 * Number(talking),
            speech: talking ? voice : 0,
            smile: spy ? 0.02 - 0.095 * caught : 0.022 + 0.054 * win - 0.046 * floor,
            lift: left
                ? 0.8 * drop + 0.56 * strap + 1.18 * bump + 0.94 * beat(47.3, 48.88)
                : center
                  ? 0.58 * beat(12.5, 13.45) + 0.95 * wander + 0.9 * beat(41.9, 43.12) + 0.85 * beat(47.6, 49)
                  : 0.8 * beat(33.65, 34.92) + 0.96 * thought,
            side: left ? 1 : center && t > 40 ? 1 : -1,
            other: left ? 0.55 * strap : center ? 0.7 * beat(15.3, 16.42) : 0.6 * beat(41.96, 42.83),
        };
    });
    // Keep seat order through the singles. The wide catches the snack passing all three.
    if (t >= 12.5 && t < 15.83) return { actors, camera: [-1.75, -4.1, 1.62], aim: [0, 0, 1.14] };
    if (t >= 43.75 && t < 46.75)
        return { actors, camera: [0.45, -4.3 + 0.46 * ease(43.75, 3), 1.67], aim: [1.73, 0, 1.08] };
    if (t >= 38.5 && t < 40.75) return { actors, camera: [-0.35, -4.34, 1.64], aim: [-1.73, 0, 1.14] };
    return { actors, camera: [0.52 * Math.cos(t * 0.18), -7.85 + 0.53 * Math.sin(t * 0.28), 2.24], aim: [0, 0, 0.79] };
}
writeFileSync(folder + 'poses.json', JSON.stringify(Array.from({ length: 632 }, (_, i) => direct(i))));
