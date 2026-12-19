import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';
import { recordEdit } from './studio-red-record.ts';

const root = 'exports/studio/';
const original = root + 'archive/red-counter';
const fps = 8;
const cut = 6.75;
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

export function benchEdit() {
    const edit = recordEdit(false);
    const report = JSON.parse(readFileSync(root + 'cycles/red-counter/report.json', 'utf8'));
    assert.equal(report.sha256, hash(original + '.mp4'));
    assert.deepEqual(edit, JSON.parse(readFileSync(original + '.json', 'utf8')));
    return {
        ...edit,
        baseline: report.sha256,
        previewFps: fps,
        staging: 'Pointing, reactions and a presidential button are dramatized. Same edit and sound.',
    };
}

function perform(t: number, level: number) {
    function ease(start: number, length = 0.28) {
        const x = Math.max(0, Math.min(1, (t - start) / length));
        return x * x * (3 - 2 * x);
    }
    const beat = (start: number, end: number, ramp = 0.28) => ease(start, ramp) - ease(end, ramp);
    const blink = (at: number) => beat(at, at + 0.12, 0.11);
    const warning = beat(7.77, 9.14);
    const realization = ease(9.25, 0.55);
    const recoil = beat(16.76, 17.27, 0.2);
    const press = ease(16.67, 0.14);
    const glance = beat(10.04, 11.21, 0.35);
    const blue = {
        voice: t < 8.98 ? level : 0,
        point: warning,
        pride: 0.88 * (1 - realization),
        turn: 0.68 + 0.35 * warning - 0.37 * glance - 0.4 * recoil,
        look: 1 - 0.63 * glance,
        shock: beat(9.22, 10.3) + recoil,
        slump: 0.56 * glance + 0.95 * ease(17.41, 0.57),
        lift: 0.36 * beat(6.89, 7.58) + 0.51 * recoil,
        lean: warning - 0.48 * realization,
        emphasis: 0,
        blink: blink(9.08) + blink(12.57) + blink(17.41),
    };
    const red = {
        voice: t >= 8.98 ? level : 0,
        pride: 0.64 * beat(9.38, 12.37) + 0.3 * press,
        turn: 0.56 + 0.4 * ease(8.04) - 0.68 * beat(12.42, 13.27),
        look: -1 + 0.65 * beat(12.24, 13.1),
        shock: 0.46 * beat(8.18, 8.7),
        slump: 0.5 * beat(12.49, 13.16),
        lift: 0.35 * beat(11.17, 12.02),
        lean: 0.9 * beat(13.2, 16.88),
        emphasis: 0,
        blink: blink(7.53) + blink(12.29) + blink(16.99),
        contact: ease(13.26, 1),
        hover: 0.17 + 0.18 * beat(13.67, 16.26) - 0.17 * ease(16.45, 0.22),
    };
    if (t < cut) {
        const interruption = ease(2.53);
        const count = beat(4.68, 5.71);
        const protest = beat(0.38, 1.93);
        blue.voice = t >= 2.7 ? level : 0;
        blue.pride *= ease(2.9, 0.53);
        blue.slump = 0.48 * beat(0.78, 2.36);
        blue.shock = 0.47 * beat(0.32, 0.93);
        blue.blink = blink(1.95) + blink(4.16);
        blue.lean = 0.94 * beat(2.48, 5.76);
        blue.lift = 0.58 * beat(2.61, 3.46);
        blue.emphasis = count;
        blue.turn += 0.34 * beat(2.6, 3.5) - 0.54 * count;
        blue.look -= 1.62 * count;
        red.voice = t < 2.7 ? level : 0;
        red.lift = 0.62 * protest;
        red.lean = 0.74 * protest;
        red.turn += 0.41 * beat(2.81, 5.48);
        red.blink = blink(2.65) + blink(5.42);
        red.shock = 0.52 * beat(2.89, 3.56);
        red.slump = 0.47 * beat(5.09, 6.21);
        red.hover += 0.13 * beat(1.3, 2.67);
        red.pride = 0.25 * (1 - interruption);
    }
    const close = t >= 9.12 && t < 12.5;
    const bench = close
        ? { eye: [-0.48, -3.36, 1.37], aim: [-0.35, 0, 1.17] }
        : { eye: [0.12, -5.42 + 0.42 * beat(13, 16.4, 1.3), 1.53], aim: [0, 0, 0.93] };
    return { stage: 'debate', time: t, blue, red, single_button: true, track: 0, push: 0, press, bench };
}

export function benchFrames(opening = false) {
    const start = opening ? 0 : cut;
    const edit = benchEdit();
    const pcm = ff('-ss', String(start), '-i', original + '.mp4', '-ar', '12000', '-ac', '1', '-f', 's16le', '-');
    const poses = Array.from({ length: Math.ceil((opening ? cut : edit.clock - start) * fps) }, (_, i) => {
        const samples = pcm.subarray(i * 3000, (i + 1) * 3000);
        let power = 0;
        for (let n = 0; n < samples.length; n += 2) power += samples.readInt16LE(n) ** 2;
        return perform(start + i / fps, Math.min(1, Math.sqrt(power / 1500) / 3700));
    });
    return renderBenchPoses(poses);
}

export function renderBenchPoses(poses: object[], scenery?: string) {
    const json = JSON.stringify(poses);
    const key = createHash('sha256')
        .update(json)
        .update(scenery ? hash(scenery) : '')
        .update(hash('studio/echo-stage.py'))
        .update(hash('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'bench/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/acting.json', json);
    if (poses.some((_, i) => !existsSync(folder + '/' + String(i).padStart(4, '0') + '.jpg'))) {
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            [
                '-b',
                '--factory-startup',
                '-t',
                '4',
                '--python-exit-code',
                '1',
                '-P',
                'studio/echo-stage.py',
                '--',
                folder,
            ],
            { windowsHide: true, timeout: 480000, maxBuffer: 16000000 },
        );
    }
    return folder;
}

export function renderBench(output: string, closeup = false, latch = false) {
    const edit = benchEdit();
    const folder = benchFrames();
    // Preserve the evidence board and all speech captions. Replace only the
    // diagram during the confrontation, keeping the decision hidden until contact.
    const script = readFileSync(original + '.ass', 'utf8').split(/\r?\n/);
    // The overlaid footage begins at 6.75. Only burn titles belonging to this shot.
    const titles = script.filter(
        (line) =>
            !line.startsWith('Dialogue:') ||
            ((!latch || !line.includes('480,335')) &&
                (line.includes('fs31') || line.includes('fs25')) &&
                !line.includes('0:00:00.00,') &&
                !line.includes('0:00:02.70,')),
    );
    function label(start: string, end: string, x: number, y: number, size: number, text: string) {
        titles.push(
            'Dialogue: 1,0:00:' +
                start +
                ',0:00:' +
                end +
                ',Ink,,0,0,0,,{\\pos(' +
                x +
                ',' +
                y +
                ')\\fs' +
                size +
                '\\c&H81DCFF&}' +
                text,
        );
    }
    label('06.75', '19.34', 286, 19, 22, 'Claude-1   /   Opus 5.5');
    label('06.75', '19.34', 672, 19, 22, 'GPT-1   /   GPT-6 Luna');
    label('16.75', '19.34', 480, 420, 34, 'GPT-1 eliminates Claude-1');
    label('16.75', '19.34', 480, 460, 26, 'Claude-1 was not Hitler.');
    label('06.75', '16.75', 480, 508, 21, 'PRESIDENT GPT-1    /    ONE ELIMINATION');
    label('16.75', '19.34', 480, 511, 17, 'PUBLIC EXCERPTS    /    STAGED ACTION    /    SYNTHETIC VOICES');
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const lens = closeup
        ? ",split[wide][hand];[hand]crop=300:150:192:150,scale=600:300[detail];[wide][detail]overlay=enable='between(t,9.125,10.25)'"
        : '';
    // A synthesized spring and a lower cabinet thump coincide with the first
    // frame showing the confirmation light. The game recording stays immutable.
    const click =
        ";aevalsrc='0.19*sin(2*PI*1720*t)*exp(-130*t)+0.28*sin(2*PI*175*t)*exp(-31*t)':d=0.25,adelay=16875[click];[0:a][click]amix=inputs=2:duration=first:dropout_transition=0,volume=2[sound]";
    const filters =
        '[1:v]fps=24' +
        (latch ? lens.replace('10.25', '10.625') : lens) +
        ",scale=696:348,pad=960:540:132:36:0x10182b,setpts=PTS-STARTPTS+6.75/TB[stage];[0:v][stage]overlay=enable='gte(t,6.75)':eof_action=repeat,ass=" +
        output +
        '.ass[video]' +
        (latch ? click : '');
    ff(
        '-i',
        original + '.mp4',
        '-framerate',
        String(fps),
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        filters,
        '-map',
        '[video]',
        '-map',
        latch ? '[sound]' : '0:a',
        '-t',
        '19.34',
        '-c:a',
        latch ? 'aac' : 'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.mp4',
    );
    writeFileSync(
        output + '.json',
        JSON.stringify({ ...edit, closeup, ...(latch ? { addedClick: 16.875 } : {}) }, null, 2),
    );
}

const latch = root + 'archive/red-latch';
export function openingEdit(panel: boolean) {
    const report = JSON.parse(readFileSync(root + 'cycles/red-latch/report.json', 'utf8'));
    assert.equal(hash(latch + '.mp4'), report.sha256);
    const edit = benchEdit();
    assert.deepEqual(JSON.parse(readFileSync(latch + '.json', 'utf8')), {
        ...edit,
        closeup: true,
        addedClick: 16.875,
    });
    const game = JSON.parse(readFileSync('data/games/' + edit.source + '.json', 'utf8'));
    const publicDrawClaims = game.events
        .filter(
            (event: { seq: number; type: string; visibility: { scope: string }; data: { claim?: string } }) =>
                event.seq <= 659 &&
                event.visibility.scope === 'public' &&
                event.type === 'secret-hitler.claim' &&
                event.data.claim === 'FFF→FF',
        )
        .map((event: { seq: number }) => event.seq);
    assert.deepEqual(publicDrawClaims, [99, 557, 652]);
    return { ...edit, baseline: report.sha256, addedClick: 16.875, closeup: true, panel, openingSeconds: cut };
}

export function renderOpening(output: string, panel: boolean, timed = false) {
    const edit = openingEdit(panel);
    const claim = edit.timeline[1];
    const third = claim.words.find((word: { text: string }) => word.text === 'THIRD');
    const reveal = (claim.start + third.startMs / 1000 - claim.offset).toFixed(2).padStart(5, '0');
    const folder = benchFrames(true);
    const titles = readFileSync(latch + '.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    function line(start: string, end: string, x: number, y: number, size: number, text: string, color = 'E7F3FF') {
        titles.push(
            'Dialogue: 1,0:00:' +
                start +
                ',0:00:' +
                end +
                ',Ink,,0,0,0,,{\\pos(' +
                x +
                ',' +
                y +
                ')\\fs' +
                size +
                '\\c&H' +
                color +
                '&}' +
                text,
        );
    }
    const gold = '81DCFF';
    const edge = panel ? 12 : 132;
    line('00.00', '06.75', edge + 154, 19, 22, 'Claude-1   /   Opus 5.5', gold);
    line('00.00', '06.75', edge + 540, 19, 22, 'GPT-1   /   GPT-6 Luna', gold);
    for (const cue of edit.timeline.slice(0, 2)) {
        const first = cue.seq === 653;
        const start = first ? '00.00' : '02.70';
        const end = first ? '02.70' : '06.75';
        line(start, end, 480, 407, 25, cue.playerId, first ? 'FFE393' : gold);
        line(start, end, 480, 452, 31, cue.words.map((word: { text: string }) => word.text).join(' '));
    }
    line(
        '00.00',
        panel ? '06.75' : timed ? reveal : '03.50',
        480,
        508,
        23,
        'SECRET HITLER    /    GPT-1 can eliminate one player',
        gold,
    );
    if (panel) {
        line('00.00', '06.75', 832, 83, 23, 'THREE REDS', gold);
        line('00.00', '06.75', 832, 113, 20, 'Who claimed it?');
        for (const [i, claim] of edit.claims.entries()) {
            const time = ['02.70', '03.50', '00.00'][i];
            line(
                time,
                '06.75',
                832,
                174 + i * 67,
                25,
                'R' + claim.round + '     ' + claim.playerId,
                i === 1 ? gold : 'E7F3FF',
            );
        }
    } else if (timed) {
        line(reveal, '06.75', 480, 508, 27, 'Three-red claims     /     GPT-1   × 2         GPT-3   × 1', gold);
    } else {
        line('03.50', '06.75', 480, 508, 24, 'GPT-1 claimed three reds twice. GPT-3 made the other claim.', gold);
    }
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const filters =
        '[1:v]fps=24,scale=696:348,pad=960:540:' +
        edge +
        ':36:0x10182b,ass=' +
        output +
        ".ass[opening];[0:v][opening]overlay=enable='lt(n,162)':eof_action=pass[video]";
    ff(
        '-i',
        latch + '.mp4',
        '-framerate',
        String(fps),
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        filters,
        '-map',
        '[video]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(timed ? { ...edit, correctionWord: 'THIRD' } : edit, null, 2));
}
