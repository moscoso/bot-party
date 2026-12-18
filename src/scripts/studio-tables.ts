import { editionPath } from './studio-register-edits.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { saveMatches } from './studio-matched-remarks.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { ff } from './studio-claims.ts';
import type { DuelGame } from './studio-duel-search.ts';

type Recording = (
    seq: number,
    game: DuelGame,
) => { text: string; id: string; duration: number; words: { text: string; startMs: number }[] };
export function cutTables(recording: Recording, intercut: boolean) {
    const audit = saveMatches();
    const lead = audit.hits.find((h) => h.term === 'tomato' && h.score === '3/3/fascist')!;
    assert.deepEqual(
        lead.events.map((e) => e.seq),
        [558, 573, 490, 501],
    );
    const stem = editionPath(intercut ? 'tables-rally' : 'tables-rounds');
    const { events, line } = orbitSubtitles();
    let clock = 0.25;
    const audio: Buffer[] = [Buffer.alloc(12000)];
    const timeline = [];
    const order = intercut ? [0, 2, 3, 1] : [0, 1, 2, 3];
    for (const index of order) {
        const ref = lead.events[index];
        const game: DuelGame = JSON.parse(readFileSync('data/games/' + ref.source + '.json', 'utf8'));
        const voice = recording(ref.seq, game);
        const speech = game.events.find((e) => e.seq === ref.seq && e.visibility.scope === 'public')!;
        assert.equal(voice.text, speech.data.text);
        assert(/^[a-f0-9]{24}$/.test(voice.id));
        const atA = index < 2;
        assert.equal(ref.model, atA ? 'gpt-6-luna' : 'claude-opus-5-5');
        const offset = index === 0 ? 4 : 0;
        const duration = index === 2 ? 3.35 : voice.duration / 1000 - offset;
        const pcm = ff(
            '-i',
            'data/voice/' + voice.id + '.mp3',
            '-ss',
            String(offset),
            '-t',
            String(duration),
            '-ar',
            '24000',
            '-ac',
            '1',
            '-f',
            's16le',
            '-',
        );
        const samples = Math.round(24000 * duration);
        const clip = Buffer.alloc(samples * 2);
        pcm.copy(clip);
        for (let i = 0; i < samples; i++) {
            clip.writeInt16LE(Math.round(clip.readInt16LE(2 * i) * Math.min(1, i / 200, (samples - i) / 250)), 2 * i);
        }
        const pause = index === order.at(-1) ? 1 : 0.27;
        audio.push(clip, Buffer.alloc(48000 * pause));
        const end = clock + duration + pause;
        const x = atA ? 247 : 713;
        const label = atA ? 'GPT-6 LUNA' : 'CLAUDE OPUS 5.5';
        const text = voice.words
            .filter((w) => w.startMs >= offset * 1000 && w.startMs < (offset + duration) * 1000)
            .map((w) => w.text)
            .join(' ');
        assert(!/[{}\\\r\n]/.test(text));
        timeline.push({ ...ref, id: voice.id, t: clock, offset, duration, text });
        line(
            clock,
            end,
            'Title',
            '{\\an5\\pos(' + x + ',343)\\fs29\\fad(70,60)}' + (intercut ? ref.player : ref.player + '   /   ' + label),
        );
        line(clock, end, 'Line', '{\\fs32}' + text);
        const strike = clock + voice.words.find((w) => /^tomato/i.test(w.text))!.startMs / 1000 - offset;
        // The first mention on each side changes the three red policy tokens.
        // A second mention sends one more fruit bouncing across that table.
        const first = index === 0 || index === 2;
        const parade = intercut && index === 1;
        for (let j = 0; j < (first ? 3 : parade ? 5 : 1); j++) {
            const center = x + (j - 1) * 82;
            const start = strike + j * 0.085;
            const path = first
                ? [center, 114, center, 213]
                : parade
                  ? [-35 - j * 77, 281, 1000 - j * 77, 281]
                  : [x - 179, 268, x + 179, 268];
            const move = '\\move(' + path.join(',') + ',0,' + (first ? 230 : 620) + ')';
            const until = first ? 24 : start + (parade ? 1.95 : 0.65);
            const shape = '{\\an5' + (parade ? move.replace(',620)', ',1850)') : move) + '\\p1\\bord0\\shad0\\1c&H';
            line(start, until, 'Line', shape + '4250ED&}m 0 31 b 0 -6 65 -6 65 31 b 65 72 0 72 0 31');
            const leaf = path.map((n, i) => (i % 2 ? n - 25 : n));
            line(
                start,
                until,
                'Line',
                shape.replace(path.join(','), leaf.join(',')) +
                    '80CD65&}m 0 5 l 14 6 21 0 23 7 40 4 28 12 30 18 19 13 7 18 10 12',
            );
        }
        clock = end;
    }
    line(0, clock, 'Title', 'TWO SEPARATE GAMES    /    SAME SCORE    /    THREE RED, THREE BLUE');
    for (const [x, name] of [
        [247, 'TABLE A'],
        [713, 'TABLE B'],
    ] as const) {
        line(
            0,
            clock,
            'Line',
            '{\\an5\\pos(' +
                x +
                ',91)\\fs28}' +
                name +
                (intercut ? (x === 247 ? '   /   GPT-6 LUNA' : '   /   CLAUDE OPUS 5.5') : ''),
        );
    }
    const background = 'color=c=0x101729:s=960x540:r=24:d=' + clock;
    const boxes = ['drawbox=x=479:y=70:w=2:h=300:color=0x354960:t=fill'];
    for (const x of [247, 713])
        for (const dx of [-82, 0, 82])
            for (const [y, color] of [
                [142, '528FFF'],
                [214, 'CE394D'],
            ]) {
                boxes.push(
                    'drawbox=x=' + (x + dx - 29) + ':y=' + (Number(y) - 26) + ':w=58:h=52:color=0x' + color + ':t=fill',
                );
            }
    writeFileSync(stem + '.ass', events.join('\n') + '\n');
    writeFileSync(stem + '.pcm', Buffer.concat(audio));
    writeFileSync(
        stem + '.json',
        JSON.stringify(
            {
                timeline,
                clock,
                selector: audit.folder,
                mode: 'Separate public games. Recorded synthetic speech excerpts. Editorial score graphics.',
            },
            null,
            2,
        ),
    );
    ff(
        '-f',
        'lavfi',
        '-i',
        background,
        '-f',
        's16le',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-i',
        stem + '.pcm',
        '-vf',
        boxes.join(',') + ',ass=' + stem + '.ass',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        stem + '.mp4',
    );
    console.log(stem, clock);
}
