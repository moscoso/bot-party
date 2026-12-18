import { writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const folder = 'exports/studio/orbit-table';
const source = 'exports/studio/match/orbit-name.mp4';
const fps = 12;
const start = 18.32;
const samples = ff(
    '-i',
    source,
    '-ss',
    String(start),
    '-t',
    '13.67',
    '-vn',
    '-ac',
    '1',
    '-ar',
    '12000',
    '-f',
    's16le',
    '-',
);
const poses = Array.from({ length: 164 }, (_, frame) => {
    const t = start + frame / fps;
    function ease(at: number, duration: number) {
        const u = Math.max(0, Math.min(1, (t - at) / duration));
        return u * u * (3 - 2 * u);
    }
    function beat(a: number, b: number, d = 0.35) {
        return ease(a, d) - ease(b, d);
    }
    const ask = beat(18.4, 20.4),
        choice = beat(22.75, 25.55),
        inhale = beat(25.28, 26.16, 0.27);
    const shock = beat(26.06, 26.53, 0.24),
        turn = ease(26.16, 0.44),
        recover = ease(27.65, 1.14);
    const answer = beat(25.75, 27.12),
        moving = beat(29.86, 31.25);
    let energy = 0;
    for (let i = frame * 1000; i < (frame + 1) * 1000; i++) energy += samples.readInt16LE(i * 2) ** 2;
    const voice = Math.min(1, Math.sqrt(energy / 1000) / 4200);
    const actors = [0, 1, 2].map((i) => {
        const gemini = i === 0,
            claude = i === 1;
        const speaking = claude ? t < 25.9 : !gemini && t >= 25.9;
        const yaw = gemini
            ? 0.43 + 0.28 * turn - 0.17 * recover
            : claude
              ? -0.51 + 1.12 * turn - 0.26 * recover
              : -0.45 + 0.14 * answer;
        return {
            yaw,
            look: gemini ? 0.045 + 0.041 * turn : claude ? -0.06 + 0.12 * ease(26, 0.16) : -0.05,
            shift: gemini ? 0.11 * inhale - 0.14 * shock : claude ? -0.1 * ask + 0.1 * turn : -0.1 * answer,
            lean: gemini
                ? 0.2 * inhale - 0.17 * shock
                : claude
                  ? 0.16 * ask + 0.12 * choice - 0.07 * shock
                  : 0.17 * answer + 0.13 * moving,
            pitch: 0.04 * Math.sin(t * 4 + i) + 0.11 * shock - 0.07 * inhale,
            roll:
                0.04 * Math.cos(t * 3 + i) +
                (gemini
                    ? -0.21 * shock - 0.11 * (turn - recover)
                    : claude
                      ? 0.16 * choice - 0.13 * turn
                      : 0.13 * moving),
            bob: 0.014 * Math.sin(t * 3 + i) + 0.04 * Number(speaking) * voice + 0.076 * (gemini ? inhale : 0),
            eyes: 1 - 0.91 * beat(20 + i * 1.41, 20.1 + i * 1.41, 0.08) + 0.42 * (gemini ? shock : 0),
            raise: 0.052 * (gemini ? shock : choice),
            angle: claude ? -0.32 * choice : 0.3 * shock,
            speech: speaking ? voice : gemini ? inhale * 0.45 : 0,
            smile: gemini ? 0.055 - 0.09 * turn : claude ? 0.05 * (1 - turn) : 0.025,
            lift: gemini ? inhale : claude ? 0.72 * ask + 0.9 * choice : 0.65 * answer + 0.85 * moving,
            side: gemini ? 1 : -1,
            other: claude ? 0.7 * beat(24.75, 25.62) : gemini ? 0 : 0.68 * moving,
        };
    });
    return {
        actors,
        camera: [-0.58 + 1.1 * ease(23, 6), -7.75 + 0.52 * ease(18.32, 7) - 0.46 * turn, 2.23],
        aim: [0, 0, 0.79],
    };
});
writeFileSync(folder + '/poses.json', JSON.stringify(poses));

if (process.argv.includes('--assemble')) {
    const picture = folder + '/%04d.jpg';
    const preview = 'exports/studio/match/orbit-table.mp4';
    const duration = String(poses.length / fps);
    ff(
        '-framerate',
        String(fps),
        '-i',
        picture,
        '-ss',
        String(start),
        '-i',
        source,
        '-t',
        duration,
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '15',
        '-c:a',
        'aac',
        preview,
    );
    const labels = [
        [0, 2.9, 'Gemini, describe your bedtime routine here.'],
        [2.9, 6.6, 'Do you tuck yourself in, or...'],
        [6.6, 7.58, '...strap in?'],
        [7.58, 9.05, 'I settle in,'],
        [9.05, 10.9, 'keep my stuff close,'],
        [10.9, 13.67, 'and stay ready when things start moving.'],
    ] as const;
    const filters = labels.map(
        ([from, to, line]) =>
            `drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${line}':fontsize=26:fontcolor=white:box=1:boxcolor=black@0.68:boxborderw=7:x=(w-tw)/2:y=482:enable='gte(t,${from})*lt(t,${to})'`,
    );
    filters.push(
        "drawbox=x=315:y=0:w=330:h=68:color=0x12162c:t=fill:enable='between(t,7.58,10.85)'",
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='QUESTION TARGET   /   GPT':fontsize=22:fontcolor=0xffdf9a:box=1:boxcolor=0x12162c:boxborderw=12:x=(w-tw)/2:y=24:enable='between(t,7.58,10.85)'",
    );
    ff(
        '-i',
        source,
        '-framerate',
        String(fps),
        '-i',
        picture,
        '-filter_complex',
        `[1:v]scale=960:540,format=yuv420p,fps=24,${filters.join(',')},setpts=PTS+440[insert];[0:v][insert]overlay=eof_action=pass:enable='between(n,440,767)'[show]`,
        '-map',
        '[show]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        'exports/studio/match/orbit-studio.mp4',
    );
}
