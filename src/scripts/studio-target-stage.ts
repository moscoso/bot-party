import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const late = process.argv.includes('--late');
const folder = root + (process.argv.includes('--probe') ? 'target-probe' : late ? 'target-late' : 'target-stage');
const base = root + 'archive/target-warning';
const film = JSON.parse(readFileSync(base + '.json', 'utf8'));
const fps = 12;
const start = 10.75;
const count = 175;
const probe = process.argv.includes('--probe');
mkdirSync(folder, { recursive: true });
const raw = ff('-i', base + '.mp4', '-ar', '24000', '-ac', '1', '-f', 'f32le', '-');
const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
function pose(index: number) {
    const time = start + index / fps;
    function rise(at: number, length = 0.32) {
        const v = Math.min(1, Math.max(0, (time - at) / length));
        return v * v * (3 - 2 * v);
    }
    const beat = (a: number, b: number, d = 0.32) => rise(a, d) - rise(b, d);
    const blink = (...times: number[]) => Math.max(...times.map((t) => Math.max(0, 1 - 10 * Math.abs(t - time))));
    const offset = Math.round(time * 24000);
    const power = samples.subarray(offset, offset + 2000).reduce((sum, x) => sum + x * x, 0);
    const voice = Math.min(1, Math.sqrt(power / 2000) * 10);
    const point = beat(15.38, 16.98, 0.38);
    const check = beat(17.4, 18.44);
    const realization = beat(18.27, 20.35, 0.42);
    const retreat = rise(19.88, 0.73);
    const glance = beat(14.73, 16.27);
    const raise = rise(late ? 22.72 : 20.6, 0.84) - rise(24.83, 0.24);
    const lift = 0.54 * raise + 0.11 * beat(24.48, 24.83, 0.23) + 0.18 * rise(25.11, 0.22);
    const close = time >= 17.25 && time < 20.33;
    const detail = time >= 24.42;
    return {
        index,
        time,
        stage: 'debate',
        blue: {
            voice: time < 16.78 ? voice : 0,
            turn: 0.78 - 0.65 * check - 0.54 * retreat,
            look: 1 - check - 1.2 * retreat + (late ? beat(22.65, 24.45) : 0),
            shock: realization,
            pride: 0.55 + 0.39 * point - 0.55 * rise(17.23),
            slump: 0.45 * check + 0.93 * retreat - (late ? 0.39 * beat(22.92, 24.11) : 0),
            lean: 0.36 + 0.78 * point - 0.53 * retreat,
            lift: 0.45 * beat(12.05, 13.43),
            blink: blink(11.83, 14, 17.42, 20.25, 24.99),
            emphasis: 0,
        },
        red: {
            voice: time >= 16.78 ? voice : 0,
            turn: 0.63 + 0.34 * beat(16.3, 19.42) - 0.65 * rise(23.91),
            look: -1 + 0.82 * glance + 0.86 * rise(23.72),
            shock: 0.36 * beat(14.5, 14.96),
            pride: 0.08 + 0.86 * rise(15.82, 0.7) - 0.54 * rise(21.42),
            slump: 0.78 * glance + 0.5 * rise(24),
            lean: 0.86 * beat(17.02, 18.85) + 0.55 * rise(23.96),
            lift: 0.25 * beat(18.42, 19.4),
            blink: blink(12.5, 15.4, 19.91, 22.83),
            emphasis: 0,
        },
        point,
        grip: rise(15.1, 0.66),
        marked: time >= 25.07,
        stamp: [0.35 * (1 - rise(late ? 23.04 : 20.92, 0.78)), -0.9, 0.07 + lift],
        camera: detail
            ? [0.54, -2.87, 1.56]
            : close
              ? [0.39, -3.76, 1.42]
              : [-0.04, -5.42 + 0.19 * beat(11, 20.3, 2.3), 1.48],
        aim: detail ? [0, -0.89, 0.42] : close ? [-0.31, -0.23, 1.22] : [0, -0.38, 0.92],
    };
}
const frames = Array.from({ length: count }, (_, i) => pose(i));
if (!process.argv.includes('--edit')) {
    // Reuse the identical first 118 frames. Only the last shot sequence changes.
    const selected = probe ? [0, 63, 95, 138, 172].map(pose) : late ? frames.slice(118) : frames;
    if (late && !probe) {
        for (let index = 0; index < 118; index++) {
            const name = '/' + String(index).padStart(4, '0') + '.jpg';
            copyFileSync(root + 'target-stage' + name, folder + name);
        }
    }
    writeFileSync(folder + '/acting.json', JSON.stringify(selected));
    const lock = root + 'worker.lock';
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    try {
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/target-stage.py', '--', folder],
            { stdio: 'inherit', timeout: 300000, windowsHide: true },
        );
    } finally {
        if (readFileSync(lock, 'utf8').trim() === String(process.pid)) unlinkSync(lock);
    }
}
if (!probe) {
    const path = folder + '/labeled';
    function title(text: string, x: number, y: number, size: number, color: string) {
        return (
            "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
            text +
            "':fontsize=" +
            size +
            ':fontcolor=0x' +
            color +
            ':x=' +
            x +
            '-tw/2:y=' +
            y
        );
    }
    const labels = [
        title('Claude-1', 58, 130, 22, 'ffbd65'),
        title('OPUS 5.5', 58, 163, 16, 'fff4e1'),
        title('CHANCELLOR', 58, 194, 13, 'ffbd65'),
        title('GPT-1', 900, 130, 22, 'd6bcff'),
        title('GPT-6 LUNA', 900, 163, 15, 'fff4e1'),
        title('PRESIDENT', 900, 194, 13, 'd6bcff'),
        title('STAGED', 58, 324, 13, 'afc7cd'),
        title('12 FPS', 900, 324, 13, 'afc7cd'),
    ].join(',');
    const overlay =
        '[1:v]scale=724:362,setsar=1,pad=960:366:116:0:color=0x132737,' +
        labels +
        ',fps=24,setpts=PTS-STARTPTS+258[scene];[0:v][scene]overlay=eof_action=repeat:enable=between(t\\,10.75\\,25.36)[out]';
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        overlay,
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        path + '.mp4',
    );
    const audio = (file: string) => ff('-i', file + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(base).equals(audio(path)));
    ff(
        '-ss',
        '10',
        '-i',
        base + '.mp4',
        '-ss',
        '10',
        '-i',
        path + '.mp4',
        '-filter_complex',
        '[0:v]crop=960:366:0:0[a];[1:v]crop=960:366:0:0[b];[a][b]vstack[out]',
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-t',
        '17',
        folder + '/comparison.mp4',
    );
    writeFileSync(
        path + '.json',
        JSON.stringify(
            { ...film, base, acting: { fps, start, count, mode: 'Staged reaction and stamp. Synthetic voices.' } },
            null,
            2,
        ),
    );
}

// A short wooden knock and spring return. The first frame at rest is 172.
if (late && !probe) {
    const impact = start + 172 / fps;
    const rate = 44100;
    const effect = new Float32Array(Math.ceil(rate * 0.36));
    let seed = 183;
    for (let i = 0; i < effect.length; i++) {
        const t = i / rate;
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        const tone = (frequency: number) => Math.sin(2 * Math.PI * frequency * t);
        const wood = 0.31 * tone(143) * Math.exp(-35 * t) + 0.15 * tone(325) * Math.exp(-48 * t);
        const click = 0.29 * noise * Math.exp(-188 * t);
        const release = t < 0.114 ? 0 : (0.09 * noise + 0.04 * tone(630)) * Math.exp(-92 * (t - 0.114));
        effect[i] = wood + click + release;
    }
    const sound = folder + '/impact.f32';
    writeFileSync(sound, Buffer.from(effect.buffer));
    ff(
        '-i',
        folder + '/labeled.mp4',
        '-f',
        'f32le',
        '-ar',
        String(rate),
        '-ac',
        '1',
        '-i',
        sound,
        '-filter_complex',
        '[1:a]adelay=' +
            Math.round(impact * 1000) +
            ',apad[hit];[0:a][hit]amix=inputs=2:duration=first:dropout_transition=0,volume=2[mix]',
        '-map',
        '0:v',
        '-map',
        '[mix]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        folder + '/knock.mp4',
    );
    // Keep the second stream alive through the end or amix doubles the host after the hit.
    const decoded = (file: string) => {
        const pcm = ff('-i', file, '-ar', '24000', '-ac', '1', '-f', 'f32le', '-');
        return new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
    };
    const mix = decoded(folder + '/knock.mp4');
    const energy = (track: Float32Array) => track.slice(26 * 24000, 29 * 24000).reduce((sum, x) => sum + x * x, 0);
    assert(Math.abs(energy(mix) / energy(samples) - 1) < 0.05, 'Final host gain changed');
    assert(
        mix.every((x) => Math.abs(x) < 1),
        'Decoded sample overload',
    );
    const sheet = JSON.parse(readFileSync(folder + '/labeled.json', 'utf8'));
    writeFileSync(
        folder + '/knock.json',
        JSON.stringify({ ...sheet, effect: { impact, seed: 183 }, late: true }, null, 2),
    );
}
