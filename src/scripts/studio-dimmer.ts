import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { stageOrbit } from './studio-orbit.ts';

const edition = 'orbit-theatre-dimmer';
const film = stageOrbit(edition);
const data = readFileSync('exports/studio/match/' + edition + '.f32');
const folder = 'exports/studio/dimmer';
mkdirSync(folder, { recursive: true });
const fps = 12;
const cast = ['Gemini', 'Claude', 'GPT'];

function direct(frame: number) {
    const t = frame / fps;
    const cue = film.timeline.filter((c) => c.t <= t).at(-1)!;
    const speaker = cast.indexOf(cue.speaker);
    const age = t - cue.t;
    function ease(at: number, length = 0.36) {
        const u = Math.max(0, Math.min(1, (t - at) / length));
        return u * u * (3 - 2 * u);
    }
    const beat = (a: number, b: number, d = 0.36) => ease(a, d) - ease(b, d);
    const mood = beat(21.96, 31.22, 0.53) + ease(39.18, 0.35);
    const contact = beat(20.83, 22.75, 0.48);
    const slider = -0.49 - 0.41 * ease(21.96, 0.53);
    const shock = beat(36.67, 37.82, 0.29);
    const win = ease(39.15);
    const caught = ease(36.72);
    const glare = beat(22.1, 23.44);
    let power = 0;
    for (let j = frame * 3675; j < Math.min(data.length / 4, (frame + 1) * 3675); j++)
        power += data.readFloatLE(j * 4) ** 2;
    const voice = Math.min(1, Math.sqrt(power / 3675) * 7);
    const actors = cast.map((name, i) => {
        const left = i === 0,
            center = i === 1,
            spy = i === 2;
        const talking = speaker === i;
        const gaze = left
            ? 0.45 + 0.24 * beat(12.05, 30.99) - 0.2 * caught
            : center
              ? -0.52 + 1.03 * beat(13.4, 36.51) - 0.19 * shock
              : -0.58 + 0.83 * beat(20.5, 22.42) + 0.25 * win;
        const accent = left
            ? beat(4.93, 6.23) + beat(13.53, 15.44)
            : center
              ? beat(7.74, 8.32) + beat(10.26, 11.5) + beat(31.14, 32.18)
              : beat(17.77, 19.1) + beat(26.61, 28.35) + win;
        const worry = spy ? beat(34.38, 36.96) : center ? caught : left ? glare : 0;
        const blink =
            beat(1.1 + i * 0.77, 1.21 + i * 0.77, 0.084) +
            beat(9 + i * 0.52, 9.1 + i * 0.52, 0.09) +
            beat(22.45 - i * 0.09, 22.58 - i * 0.09, 0.1) +
            beat(32 + i * 0.57, 32.1 + i * 0.57, 0.08);
        const recoil = center ? shock + 0.65 * glare : left ? 0.44 * glare : 0;
        return {
            yaw: gaze,
            look: gaze * 0.12,
            lean: 0.16 * Number(talking) + 0.09 * accent - 0.2 * recoil,
            shift: 0.13 * gaze + 0.12 * contact * Number(spy) - 0.11 * recoil,
            pitch: 0.075 * Math.sin(3 * t + i) + 0.21 * contact * Number(spy) + 0.23 * worry - 0.16 * recoil,
            roll: 0.03 * Math.sin(3.7 * t + i) + 0.14 * accent - 0.19 * recoil + 0.15 * worry,
            bob:
                0.015 * Math.sin(t * 3 + i) +
                0.035 * Number(talking) * voice +
                0.07 * recoil -
                0.13 * worry +
                0.08 * Number(spy) * win,
            eyes: (1 - 0.92 * blink) * (1 + 0.36 * recoil - 0.32 * Number(left) * glare),
            raise: 0.05 * recoil + 0.032 * worry,
            angle: 0.36 * worry - 0.26 * Number(talking),
            speech: talking ? voice : recoil * 0.52,
            smile: 0.025 - 0.085 * worry - 0.05 * Number(left) * caught + 0.056 * Number(spy) * win,
            lift: left
                ? 0.7 * accent + 0.52 * glare
                : center
                  ? 0.78 * accent + 0.94 * shock
                  : 0.77 * accent + 0.55 * beat(28.83, 30.22),
            other: left
                ? 0.46 * beat(5.55, 6.84)
                : center
                  ? 0.78 * shock + 0.44 * beat(32.71, 33.9)
                  : 0.72 * beat(27.91, 29.72) + 0.98 * win,
            side: left ? 1 : -1,
        };
    });
    const pose = { actors, mood, slider, contact, counts: [ease(35.38, 0.24), ease(36.38, 0.21), ease(36.64, 0.22)] };
    if (t >= 7.72 && t < 12.24)
        return { ...pose, camera: [-1.5, -5.38 + 0.42 * ease(7.72, 4), 1.68], aim: [-0.48, 0, 1.1] };
    if (t >= 16.9 && t < 22.65) return { ...pose, camera: [2.86, -4.68, 2.61], aim: [1.76, -0.24, 0.85] };
    if (t >= 24 && t < 30.72) return { ...pose, camera: [0.36, -5.28, 1.57], aim: [0.87, 0, 1.09] };
    if (t >= 30.72 && t < 34.36) return { ...pose, camera: [1.42, -4.04, 1.55], aim: [0, 0, 1.16] };
    return { ...pose, camera: [0.52 * Math.sin(t * 0.37), -7.75 + 0.26 * Math.cos(t * 0.51), 2.29], aim: [0, 0, 0.77] };
}
const frames = Array.from({ length: Math.ceil(film.clock * fps) }, (_, i) => direct(i));
writeFileSync(folder + '/poses.json', JSON.stringify(frames));
console.log(frames.length);
