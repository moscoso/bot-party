import { renderBenchPoses } from './studio-bench.ts';
import { ff } from './studio-claims.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { modelSplits } from './studio-model-split.ts';

const root = 'exports/studio/';
const base = root + 'archive/chefs-partner';
export function kitchenFrames() {
    const sound = ff(
        '-ss',
        '23.5',
        '-i',
        base + '.mp4',
        '-t',
        '8.5',
        '-ar',
        '12000',
        '-ac',
        '1',
        '-f',
        's16le',
        '-',
    );
    const poses = Array.from({ length: 68 }, (_, i) => {
        const t = i / 8;
        function ease(at: number, d = 0.31) {
            const p = Math.min(1, Math.max(0, (t - at) / d));
            return p * p * (3 - 2 * p);
        }
        const beat = (a: number, b: number) => ease(a) - ease(b);
        let power = 0;
        for (let j = i * 3000; j + 1 < Math.min(sound.length, (i + 1) * 3000); j += 2)
            power += sound.readInt16LE(j) ** 2;
        const voice = t >= 4.95 ? Math.min(1, Math.sqrt(power / 1500) / 3400) : 0;
        const fall = (at: number, z: number) => {
            const dt = t - at;
            if (dt < 0) return z + 12 * dt * dt;
            const bounce = (start: number, d: number) => Math.max(0, 11 * (dt - start) * (start + d - dt));
            return z + bounce(0, 0.32) + bounce(0.32, 0.15);
        };
        const hit = beat(6.23, 6.57);
        const blue = {
            voice,
            pride: 0.83 * beat(1.1, 4.26) + 0.88 * ease(6.89),
            slump: 0.58 * beat(5.27, 6.28),
            blink: beat(3.65, 3.79),
            shock: 0.94 * beat(4.88, 5.4),
            look: 1 - 0.91 * beat(2, 4.47),
            turn: 0.92 - 0.54 * beat(2.11, 4.67),
            lean: 0.67 * beat(1.28, 3.6),
            lift: 0.82 * beat(3.12, 4.05) + 0.48 * beat(6.95, 7.81),
            emphasis: beat(1.11, 2.08),
        };
        const red = {
            voice: 0,
            pride: 0.54 * beat(0.26, 1.5),
            slump: 0.71 * beat(1.89, 2.83) + 0.79 * ease(6.85),
            blink: beat(6.12, 6.34),
            shock: 0.77 * beat(5.27, 5.89) + hit,
            look: -1 + 0.96 * ease(5.71),
            turn: 0.86 - 0.44 * ease(5.67),
            lean: 0.53 * beat(0.43, 1.46),
            lift: 0.39 * beat(2.88, 3.75) + 0.54 * beat(6.35, 6.88),
            emphasis: 0,
        };
        const hat =
            1.28 + 0.095 * red.pride - 0.16 * red.slump + 0.014 * Math.sin(3 * t + 0.76) + 0.07 * red.shock + 0.9;
        const produce = [
            [-0.23, -0.92, fall(5.25, 0.18)],
            [0.18, -0.91, fall(5.75, 0.18)],
            [0.73, -0.19, fall(6.25, hat)],
        ];
        return {
            time: t,
            kitchen: true,
            produce,
            blue,
            red,
            stage: 'debate',
            push: 0,
            track: 0,
            bench: { eye: [0.22 * ease(6.28), -6.72 + 0.94 * beat(1.61, 4.1), 1.84], aim: [0, 0, 1.08] },
        };
    });
    return renderBenchPoses(poses, 'studio/kitchen.py');
}

const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
export function kitchenEdit(foley = false) {
    const report = read(root + 'cycles/chefs-partner/report');
    const hash = (ext: string) =>
        createHash('sha256')
            .update(readFileSync(base + ext))
            .digest('hex');
    assert.equal(hash('.mp4'), report.sha256);
    assert.equal(hash('.json'), report.editHash);
    const prior = read(base);
    const game = read('data/games/' + prior.source);
    const split = modelSplits(game).find((s) => s.election === prior.lead.rejected);
    assert(split && !split.decisive && split.no === 'claude-opus-5-5');
    const vote = game.events.find((e: { seq: number }) => e.seq === prior.lead.accepted);
    assert.equal(vote.visibility.scope, 'public');
    assert.deepEqual([vote.data.president, vote.data.chancellor, vote.data.ja.length], ['Claude-2', 'GPT-2', 5]);
    const speech = game.events.find((e: { seq: number }) => e.seq === 490);
    assert.equal(speech.visibility.scope, 'public');
    assert(speech.data.text.startsWith(prior.cues[6].text));
    return {
        ...prior,
        timeline: prior.cues,
        foley,
        baseline: report.sha256,
        insert: { start: 23.5, end: 32, fps: 8 },
        mode:
            prior.mode + ' The falling tomatoes illustrate a public claim. They do not establish the hidden draw.',
    };
}

export function renderKitchen(output: string, foley = false) {
    const edit = kitchenEdit(foley);
    const folder = kitchenFrames();
    const titles = read(root + 'archive/chefs-partner').cues;
    const events = [
        '[Script Info]',
        'ScriptType: v4.00+',
        'PlayResX: 960',
        'PlayResY: 540',
        '[V4+ Styles]',
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
        'Style: Ink,Arial,32,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1',
        '[Events]',
        'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];
    function label(start: string, end: string, x: number, y: number, size: number, text: string) {
        events.push(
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
                '}' +
                text,
        );
    }
    label('00.00', '08.50', 286, 20, 23, 'Claude-2   /   OPUS 5.5');
    label('00.00', '08.50', 678, 20, 23, 'GPT-2   /   GPT-6 LUNA');
    label('00.00', '04.96', 480, 417, 23, 'ROUND 7     /     HOST');
    label('00.00', '03.04', 480, 460, 33, 'Same chancellor. New president.');
    label('03.04', '04.96', 480, 460, 33, 'Five votes to zero.');
    label('04.96', '08.50', 480, 417, 23, 'CLAUDE-2     /     RED POLICY ENACTED');
    label('04.96', '08.50', 480, 460, 33, titles[6].text.replace(/:$/, '.'));
    label('00.00', '08.50', 480, 510, 17, 'PUBLIC EXCERPTS    /    STAGED KITCHEN    /    SYNTHETIC VOICES');
    writeFileSync(output + '.ass', events.join('\n') + '\n');
    const filters =
        '[1:v]fps=24,scale=704:352,pad=960:540:128:38:0x0b292c,ass=' +
        output +
        ".ass,setpts=PTS-STARTPTS+23.5/TB[shot];[0:v][shot]overlay=enable='between(n,564,767)':eof_action=pass[v]";
    const sounds = [28750, 29250, 29750].map((delay, i) => {
        const pitch = [255, 309, 540][i];
        return (
            "aevalsrc='0.16*sin(2*PI*" +
            pitch +
            "*t*exp(-2*t))*exp(-27*t)':d=0.18,adelay=" +
            delay +
            '[hit' +
            i +
            ']'
        );
    });
    const mix = foley
        ? ';' +
          sounds.join(';') +
          ';[0:a][hit0][hit1][hit2]amix=inputs=4:duration=first:dropout_transition=0,volume=4[mix]'
        : '';
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '8',
        '-i',
        folder + '/%04d.jpg',
        '-filter_complex',
        filters + mix,
        '-map',
        '[v]',
        '-map',
        foley ? '[mix]' : '0:a',
        '-c:a',
        foley ? 'aac' : 'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
