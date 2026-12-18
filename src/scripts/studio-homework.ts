import { registerPreview } from './studio-previews.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const folder = root + 'homework';
const base = root + 'archive/blind-witness-clean';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const original = read(base);
const game = read('data/games/' + original.source);
const takes = read(folder + '/takes').takes;
const rate = 24000;
const fps = 12;
const insert = 16.375;
const clock = 10;
const mix = new Float32Array(rate * clock);
const lines = [0, 1, 2].map((index) => {
    const take = takes[index];
    const seq = index === 2 ? 201 : 192;
    const event = game.events.find((e: { seq: number }) => e.seq === seq);
    assert.equal(event.visibility.scope, 'public');
    assert.equal(event.data.playerId, take.role);
    assert(event.data.text.includes(take.text));
    assert(/^[a-f0-9]{16}\.wav$/.test(take.file));
    const raw = ff('-i', folder + '/' + take.file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-');
    // Auditioned pickup after the slurred name and before "you did".
    const offset = index === 0 ? 1.06 : 0;
    const start = [0.12, 1.8, 7.54][index];
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4).subarray(Math.round(offset * rate));
    const peak = samples.reduce((v, x) => Math.max(v, Math.abs(x)), 0);
    assert(peak > 0.02);
    mix.set(
        samples.map((v, i) => ((v * 0.82) / peak) * Math.min(1, i / 96, (samples.length - i) / 96)),
        Math.round(start * rate),
    );
    return {
        seq,
        start,
        offset,
        file: take.file,
        role: take.role,
        text: index === 0 ? take.text.slice(10) : take.text,
    };
});
function pose(frame: number) {
    const t = frame / fps;
    const smooth = (start: number, d = 0.25) => {
        const u = Math.max(0, Math.min(1, (t - start) / d));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.25) => smooth(a, d) - smooth(b, d);
    const blink = (...times: number[]) => Math.max(...times.map((at) => Math.max(0, 1 - Math.abs(t - at) * 8)));
    const energy = mix.subarray(frame * 2000, (frame + 1) * 2000).reduce((sum, x) => sum + x * x, 0);
    const voice = Math.min(1, Math.sqrt(energy / 2000) * 6);
    const vote = beat(5.07, 6.84, 0.32);
    const realization = beat(2.28, 2.93, 0.23);
    const reply = beat(7.46, 9.1, 0.28);
    const glance = beat(1.24, 4.76, 0.48) + smooth(6.13, 0.46);
    const close = t >= 7.16;
    return {
        time: t,
        stage: 'debate',
        center: close ? -2.22 : -0.76,
        track: close ? -1.85 : -0.91,
        push: close ? 1.36 + 0.21 * smooth(7.5, 2) : -2.13 + 0.4 * smooth(1.9, 4),
        headroom: close ? 0.11 : -0.04,
        red: {
            voice: t < 7.4 ? voice : 0,
            turn: 0.93 - 0.61 * vote,
            look: -1 + 0.85 * vote,
            lift: 0.65 * beat(0.43, 1.5) + 0.95 * vote,
            emphasis: beat(2.09, 3.72),
            lean: 0.92 * beat(0.15, 1.39) + vote,
            pride: 0.73 * beat(0.56, 4.35) + 0.6 * vote,
            shock: 0,
            slump: 0,
            blink: blink(1.66, 4.54, 6.89),
        },
        blue: {
            voice: 0,
            turn: 0.95 - 1.31 * glance,
            look: 1 - 2 * glance,
            lift: 0.36 * beat(2.6, 3.4),
            emphasis: 0,
            lean: 0.78 * beat(1.4, 3.6),
            shock: 0.52 * beat(3.04, 3.5),
            pride: 0.53 * smooth(6.5),
            slump: 0,
            blink: blink(1.32, 4.96, 6.24),
        },
        claude: {
            voice: t >= 7.4 ? voice : 0,
            turn: 0.94 - 0.68 * smooth(2.91, 0.45) + 0.43 * reply,
            look: 1 - smooth(2.8) + 0.88 * reply,
            lift: 0.35 * beat(0.36, 1.66) + 0.81 * reply,
            emphasis: 0.8 * beat(7.62, 8.56),
            lean: 0.65 * reply,
            shock: realization + 0.41 * beat(5.29, 5.63),
            pride: 0.71 * (1 - smooth(1.85)),
            slump: 0.78 * smooth(3.06, 0.45) - 0.68 * reply,
            blink: blink(1.71, 3, 5.94, 7.38, 9.28),
        },
    };
}
const frames = Array.from({ length: clock * fps }, (_, i) => pose(i));
if (!process.argv.includes('--edit')) {
    const lock = root + 'worker.lock';
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    try {
        writeFileSync(folder + '/acting.json', JSON.stringify(frames));
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            ['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', folder],
            { timeout: 300000, windowsHide: true, maxBuffer: 6000000 },
        );
    } finally {
        if (readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock);
    }
}

const revised = process.argv.includes('--odds');
const output = root + 'archive/homework' + (revised ? '-odds' : '');
writeFileSync(folder + '/voice.f32', Buffer.from(mix.buffer));
function title(str: string, x: number, y: number, size: number, color: string, start: number, end: number) {
    const path = folder + '/label-' + x + '-' + y + '-' + start + '.txt';
    writeFileSync(path, str);
    return (
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':textfile=" +
        path +
        ':fontsize=' +
        size +
        ':fontcolor=0x' +
        color +
        ':x=' +
        x +
        '-tw/2:y=' +
        y +
        ":enable='between(t," +
        start +
        ',' +
        end +
        ")'"
    );
}
const cut = 86 / 12;
const cards = [
    title('Claude-2   /   OPUS 5.5', 208, 386, 20, 'ffbd60', 0, cut - 0.01),
    title('GPT-3   /   GPT-6 LUNA', 480, 386, 20, '6ceaff', 0, cut - 0.01),
    title('Claude-1   /   OPUS 5.5', 756, 386, 20, 'dfbaff', 0, cut - 0.01),
    title('Claude-2   /   OPUS 5.5', 480, 386, 21, 'ffbd60', cut - 0.01, 10),
    title('You did the math yourself.', 480, 440, 31, 'fff2ce', 0, 1.78),
    ...(revised
        ? [title('IF EVERYONE IS HONEST     /     2 OF 3 CARDS ARE WOLVES', 480, 502, 20, 'ffbf64', 1.79, 5)]
        : []),
    title(lines[1].text.split('.')[0] + '.', 480, 440, 30, 'fff2ce', 1.79, 5),
    title('Everybody vote Claude-2.', 480, 440, 31, 'fff2ce', 5.01, 7.14),
    title(lines[2].text, 480, 440, 31, 'fff2ce', 7.54, 10),
    title(
        'PUBLIC EXCERPTS     /     STAGED REACTIONS     /     SYNTHETIC VOICES',
        480,
        510,
        15,
        'a8bdd1',
        0,
        revised ? 1.78 : 10,
    ),
    ...(revised
        ? [
              title(
                  'PUBLIC EXCERPTS     /     STAGED REACTIONS     /     SYNTHETIC VOICES',
                  480,
                  510,
                  15,
                  'a8bdd1',
                  5.01,
                  10,
              ),
          ]
        : []),
];
const filters = [
    '[0:v]split=2[pre][post]',
    '[pre]trim=end=' + insert + ',setpts=PTS-STARTPTS[a]',
    '[post]trim=start=' + insert + ',setpts=PTS-STARTPTS[c]',
    ...(revised
        ? [
              '[1:v]fps=24,split=2[room][face]',
              '[room]trim=end_frame=172,crop=600:238:0:38,scale=960:380,setsar=1[wide]',
              '[face]trim=start_frame=172,setpts=PTS-STARTPTS,crop=452:286:0:0,scale=600:380,setsar=1,pad=960:380:180:0:color=0x080e20[solo]',
              '[wide][solo]concat=n=2:v=1:a=0[shots]',
          ]
        : []),
    (revised ? '[shots]' : '[1:v]fps=24,crop=600:238:0:38,scale=960:380,setsar=1,') +
        'pad=960:540:0:0:color=0x080e20,' +
        cards.join(',') +
        '[b]',
    '[a][b][c]concat=n=3:v=1:a=0[out]',
    '[0:a]asplit=2[p][q]',
    '[p]atrim=end=' + insert + ',asetpts=PTS-STARTPTS[x]',
    '[q]atrim=start=' + insert + ',asetpts=PTS-STARTPTS[z]',
    '[x][2:a][z]concat=n=3:v=0:a=1[sound]',
];
ff(
    '-i',
    base + '.mp4',
    '-framerate',
    '12',
    '-i',
    folder + '/%04d.jpg',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-i',
    folder + '/voice.f32',
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[out]',
    '-map',
    '[sound]',
    '-r',
    '24',
    '-c:v',
    'libx264',
    '-crf',
    '16',
    '-c:a',
    'aac',
    output + '.mp4',
);
ff('-i', output + '.mp4', '-f', 'null', '-');
writeFileSync(
    output + '.json',
    JSON.stringify(
        {
            ...original,
            cues: original.cues.map((cue: { start: number }) => ({
                ...cue,
                start: cue.start >= insert ? cue.start + clock : cue.start,
            })),
            revised,
            base,
            clock: original.clock + clock,
            insert,
            lines,
            insertSeconds: clock,
            mode: 'Public speech excerpts from 192 and 201 added before the vote. Intermediate speeches omitted. Staged reactions.',
        },
        null,
        2,
    ),
);

if (revised) registerPreview('homework-odds');
