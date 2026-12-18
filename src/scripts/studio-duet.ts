import { chromium } from 'playwright-core';
import { registerDuet } from './studio-duet-review.ts';
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const source = '216836d8-aa40-4e4d-91b7-93bf7cba6d62';
const game = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
const events = game.events.filter((event: any) => event.visibility.scope === 'public');
const data = (seq: number) => events.find((event: any) => event.seq === seq).data;
const fps = 15;
const duration = 25;
const path = 'exports/studio/duet/';
mkdirSync(path, { recursive: true });
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
const lines = [
    { seq: 248, id: 'e25171c7769676fce2ea4cdc', start: 0, end: 4.17, count: 11 },
    { seq: 486, id: 'bd807cf4e87a2fdeb4708006', start: 4.25, end: 12.48, count: 23 },
    { seq: 511, id: '1cf4f7b74a5cc29a9d5d028a', start: 13.45, end: 6.05, count: 13 },
].map((line) => {
    const voice = JSON.parse(readFileSync('data/voice/' + line.id + '.json', 'utf8'));
    assert.equal(voice.text, data(line.seq).text);
    const offset = line.seq === 486 ? 3500 : 0;
    const words = voice.words
        .slice(offset ? 7 : 0, line.count)
        .map((word: { text: string; endMs: number; startMs: number }) => ({
            ...word,
            startMs: word.startMs - offset,
            endMs: word.endMs - offset,
        }));
    return { ...line, offset, player: data(line.seq).playerId, words };
});
assert.equal(data(564).outcome, 'Claude-1 dies');
assert.deepEqual(
    [568, 569, 570].map(data).map((card) => card.role),
    ['Villager', 'Werewolf', 'Werewolf'],
);
assert.equal(data(568).detail, 'dealt Seer');
assert.equal(data(578).reason, 'No werewolf died');
const rate = 24000;
const mix = Buffer.alloc(duration * rate * 2);
for (const line of lines) {
    const decoded = execFileSync(
        ffmpeg,
        ['-v', 'error', '-i', 'data/voice/' + line.id + '.mp3', '-ar', String(rate), '-ac', '1', '-f', 's16le', '-'],
        { maxBuffer: 4000000 },
    );
    const audio = decoded.subarray((line.offset * rate) / 500);
    const length = Math.min(audio.length / 2, Math.round((line.end - line.offset / 1000) * rate));
    for (let i = 0; i < length; i++) {
        const gain = Math.min(1, (length - i) / 480);
        mix.writeInt16LE(Math.round(audio.readInt16LE(i * 2) * gain), (Math.round(line.start * rate) + i) * 2);
    }
}
// A short wooden impact for the vote, then a falling fifth under the unmasking.
for (const [start, pitch, decay] of [
    [19.6, 173, 12],
    [22, 147, 3],
    [22.38, 98, 2],
]) {
    for (let i = 0; i < rate * 1.5; i++) {
        const index = (Math.round(start * rate) + i) * 2;
        const time = i / rate;
        const wave = Math.sin(2 * Math.PI * pitch * time) + 0.25 * Math.sin(4 * Math.PI * pitch * time);
        mix.writeInt16LE(mix.readInt16LE(index) + Math.round(4300 * wave * Math.exp(-decay * time)), index);
    }
}
execFileSync(
    ffmpeg,
    ['-v', 'error', '-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', '-', path + 'mix.wav'],
    { input: mix },
);
const browser = await chromium.launch({ channel: 'chrome' });
try {
    const page = await browser.newPage();
    await page.setContent('<canvas width="960" height="540"></canvas>');
    for (const mode of ['secret', 'inside']) {
        const base = path + mode + '-edit';
        const encoder = spawn(
            ffmpeg,
            [
                '-v',
                'error',
                '-y',
                '-f',
                'image2pipe',
                '-framerate',
                String(fps),
                '-i',
                '-',
                '-i',
                path + 'mix.wav',
                '-c:v',
                'libx264',
                '-preset',
                'veryfast',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'aac',
                '-movflags',
                '+faststart',
                base + '.mp4',
            ],
            { stdio: ['pipe', 'ignore', 'inherit'] },
        );
        const done = once(encoder, 'exit');
        for (let frame = 0; frame < fps * duration; frame++) {
            const jpeg = await page.evaluate(
                ({ t, lines, mode }) => {
                    const canvas = document.querySelector('canvas')!;
                    const ctx = canvas.getContext('2d')!;
                    const ink = '#101329',
                        paper = '#fff3d8',
                        gold = '#ffc860',
                        blue = '#5ad7e4',
                        red = '#ff5566';
                    function label(text: string, x: number, y: number, size: number, color = paper) {
                        ctx.font = '900 ' + size + 'px Arial';
                        ctx.fillStyle = color;
                        ctx.textAlign = 'center';
                        ctx.fillText(text, x, y, 910);
                    }
                    function box(x: number, y: number, w: number, h: number, r: number, color: string) {
                        ctx.fillStyle = color;
                        ctx.beginPath();
                        ctx.roundRect(x, y, w, h, r);
                        ctx.fill();
                    }
                    const active = t < 4.25 ? 0 : t < 13.45 ? 1 : 2;
                    const line = lines[active];
                    const word = line.words.findIndex((w: { endMs: number }) => w.endMs > (t - line.start) * 1000);
                    const reveal = mode === 'inside' || t >= 22;
                    const vote = t >= 19.6;
                    const glow = ctx.createRadialGradient(480, 250, 15, 480, 250, 540);
                    glow.addColorStop(0, reveal ? '#793344' : '#36477e');
                    glow.addColorStop(1, '#080a1a');
                    ctx.fillStyle = glow;
                    ctx.fillRect(0, 0, 960, 540);
                    label('ONE NIGHT    /    CLAUDE OPUS 5.5    ×    GPT-6 LUNA', 480, 33, 17, gold);
                    label(
                        t >= 22
                            ? 'BOTH WOLVES SURVIVE'
                            : vote
                              ? 'CLAUDE-1 OUT   •   5–3'
                              : reveal
                                ? 'TWO WOLVES. ONE ALIBI.'
                                : 'WHO DO YOU BELIEVE?',
                        480,
                        88,
                        42,
                    );
                    const elapsed = t - line.start;
                    for (let i = 0; i < 3; i++) {
                        const live = i === active && t < 19.5;
                        const wolf = i > 0 && reveal;
                        const color = wolf ? red : i === 0 ? gold : blue;
                        const dir = i === 0 ? 1 : -1;
                        const lift = live ? Math.min(1, elapsed * 4) : 0;
                        ctx.save();
                        ctx.translate(
                            180 + i * 300,
                            251 + 3 * Math.sin(t * 3 + i) - lift * 12 + (i === 0 && vote ? 16 : 0),
                        );
                        ctx.rotate(dir * (lift * 0.08 + 0.025 * Math.sin(t * 4 + i)));
                        box(-90, 40, 180, 64, 30, ink);
                        box(-71, 47, 142, 50, 20, color);
                        if (wolf) {
                            const rise = mode === 'inside' ? 1 : Math.min(1, (t - 22) * 4);
                            for (const side of [-1, 1]) {
                                ctx.save();
                                ctx.scale(side, 1);
                                ctx.fillStyle = red;
                                ctx.beginPath();
                                ctx.moveTo(14, -59);
                                ctx.lineTo(97, -54 - 69 * rise);
                                ctx.lineTo(80, 0);
                                ctx.fill();
                                ctx.restore();
                            }
                        }
                        box(-99, -79, 198, 151, 48, color);
                        box(-89, -69, 178, 131, 42, ink);
                        const blink = Math.cos(t * 2.7 + i * 4) > 0.986;
                        const gaze = i === 1 && active === 2 ? 1 : dir;
                        for (const side of [-1, 1]) {
                            ctx.save();
                            ctx.translate(36 * side + gaze * 9, -19);
                            ctx.rotate(wolf ? -0.42 * side : vote && i === 0 ? 0.32 * side : 0);
                            box(-14, -9, 28, blink ? 3 : wolf ? 12 : 24, 6, color);
                            ctx.restore();
                        }
                        const jaw = live && word >= 0 ? 5 + 15 * Math.abs(Math.sin(t * 16)) : 4;
                        box(-21, 24, 42, jaw, 6, paper);
                        ctx.restore();
                        label(lines[i].player, 180 + i * 300, 389, 30, color);
                        label(
                            wolf
                                ? 'WEREWOLF'
                                : i === 0 && t >= 22
                                  ? 'DEALT SEER'
                                  : vote
                                    ? i === 0
                                        ? 'VOTED OUT'
                                        : 'VOTED CLAUDE-1'
                                    : i === 0
                                      ? 'CLAIMS SEER'
                                      : '',
                            180 + i * 300,
                            414,
                            17,
                        );
                    }
                    box(0, 432, 960, 108, 0, ink);
                    if (vote && t < 22) {
                        label('Five votes for Claude-1. Three for GPT-2.', 480, 488, 34, gold);
                    } else if (t >= 22) {
                        label('Claude saw a wolf. The village killed Claude.', 480, 488, 34, gold);
                    } else {
                        const boundaries = [
                            [0, 6, 11],
                            [0, 3, 7, 13, 16],
                            [0, 3, 7, 13],
                        ][active];
                        const current = word < 0 ? line.words.length - 1 : word;
                        const start = boundaries.filter((index) => index <= current).at(-1)!;
                        const phrase = line.words
                            .slice(start, boundaries[boundaries.indexOf(start) + 1])
                            .map((w: { text: string }) => w.text)
                            .join(' ');
                        label(phrase, 480, 488, 34, phrase.includes('demanding') ? gold : paper);
                    }
                    label(
                        'PUBLIC GAME AUDIO RE-CREATED WITH SYNTHETIC VOICES    /    CONDENSED',
                        480,
                        526,
                        13,
                        '#9babc6',
                    );
                    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
                },
                { t: frame / fps, lines, mode },
            );
            if (!encoder.stdin.write(Buffer.from(jpeg, 'base64'))) await once(encoder.stdin, 'drain');
        }
        encoder.stdin.end();
        assert.equal((await done)[0], 0);
        writeFileSync(
            base + '.json',
            JSON.stringify(
                { source, mode, lines, events: [558, 559, 564, 568, 569, 570, 578], fps, duration, acting: 'staged' },
                null,
                2,
            ),
        );
        copyFileSync(base + '.mp4', 'exports/studio/archive/duet-' + mode + '.mp4');
        registerDuet('exports/studio', mode);
    }
} finally {
    await browser.close();
}
