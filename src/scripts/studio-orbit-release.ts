import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { validateOrbit } from './studio-orbit.ts';

const root = 'exports/studio/';
const folder = root + 'orbit-full/';
const base = root + 'match/orbit-name';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

export function tableTrials(directory: string) {
    if (
        !existsSync(join(directory, 'orbit-full', '0631.jpg')) ||
        !existsSync(join(directory, 'cycles', 'orbit-name', 'report.json'))
    )
        return [];
    const available = new Set(readdirSync(join(directory, 'orbit-full')));
    for (let i = 0; i < 632; i++) if (!available.has(String(i).padStart(4, '0') + '.jpg')) return [];
    const review = join(directory, 'cycles', 'orbit-full', 'producer.json');
    const report = join(directory, 'cycles', 'orbit-full', 'report.json');
    const follow = [];
    if (existsSync(review) && existsSync(report)) {
        const note = read(review);
        if (
            note.role === 'producer' &&
            note.hash &&
            note.hash === read(report).sha256 &&
            note.recommendations?.some((s: string) => /reveal the spy up front/i.test(s))
        ) {
            follow.push({
                id: 'orbit-inside',
                asset: 'match/orbit-inside',
                after: 'orbit-full',
                impact: 57,
                hypothesis:
                    'Follow the known spy collecting clues instead of guessing who was caught. Preserve the location mystery and actual dialogue.',
            });
        }
    }
    return [
        ...follow,
        {
            id: 'orbit-full',
            asset: 'match/orbit-full',
            after: 'orbit-name',
            impact: 56,
            hypothesis:
                'Can three continuous seats, selective closeups and a wandering snack make the location feel earned? Check label readability and the mystery before the reveal.',
        },
    ];
}

function stamp(time: number) {
    return '0:00:' + time.toFixed(2).padStart(5, '0');
}

export function tableEdit(edition = 'orbit-full') {
    assert(['orbit-full', 'orbit-inside'].includes(edition));
    const original = read(base + '.json');
    validateOrbit(original, read('data/games/game-1791134786867.json'));
    assert.equal(original.edition, 'orbit-name');
    const baselineHash = createHash('sha256')
        .update(readFileSync(base + '.mp4'))
        .digest('hex');
    assert.equal(baselineHash, read(root + 'cycles/orbit-name/report.json').sha256);
    // Cut only between words. The source is the performed public dialogue, including host lines.
    const breaks: number[][][] = [
        [
            [1.48, 4],
            [3.65, 9],
        ],
        [
            [7.42, 3],
            [10.32, 10],
        ],
        [
            [14.13, 2],
            [16.14, 9],
        ],
        [
            [21.22, 6],
            [24.92, 12],
        ],
        [
            [27.37, 3],
            [29.22, 7],
        ],
        [],
        [[37.96, 5]],
        [
            [42.9, 3],
            [45.24, 10],
        ],
        [
            [48.58, 2],
            [49.71, 4],
        ],
    ];
    const captions = original.timeline.flatMap((cue: { t: number; text: string; speaker: string }, index: number) => {
        const words = cue.text.split(' ');
        let from = cue.t,
            offset = 0;
        return [...breaks[index], [original.timeline[index + 1]?.t ?? original.clock, words.length]].map(
            ([until, end]) => {
                assert(end > offset && end <= words.length && until > from);
                const text = words.slice(offset, end).join(' ');
                assert(!/[{}\\\r\n]/.test(text));
                const result = { from, until, text, speaker: cue.speaker };
                from = until;
                offset = end;
                return result;
            },
        );
    });
    return {
        ...original,
        edition,
        ...(edition === 'orbit-inside'
            ? { audience: 'Spy revealed at 1.5 seconds. Editorial clue tracking, not player reasoning.' }
            : {}),
        fps: 12,
        baselineHash,
        captions,
        mode:
            original.mode +
            ' Development render. Staged reactions, camera direction and floating snack are editorial. No guess text was logged.',
    };
}

export function renderTable(edition = 'orbit-full') {
    const edit = tableEdit(edition);
    const inside = edition === 'orbit-inside';
    const output = root + 'match/' + edition;
    assert(tableTrials(root).some((task) => task.id === edition));
    const { events, line } = orbitSubtitles();
    for (const cue of edit.captions) {
        const speaker = cue.speaker === 'host' ? '' : cue.speaker + '   /   ';
        line(cue.from, cue.until, 'Line', speaker + cue.text);
    }
    if (inside) {
        line(0, 1.5, 'Title', 'SPYFALL    /    REPERFORMED MATCH');
        line(1.5, 5.99, 'Title', 'GPT IS THE SPY    /    THE LOCATION IS SECRET');
        line(5.99, 12.53, 'Title', 'GPT LISTENS    /    GEMINI ASKS CLAUDE');
        line(12.53, 16.3, 'Title', 'WHAT CAN GPT LEARN?');
        line(16.3, 18.32, 'Title', 'CLUE  1    /    NO FALLING SNACKS');
        line(18.32, 25.9, 'Title', 'CLAUDE SAYS GEMINI    /    TARGETS GPT');
        line(25.9, 32.01, 'Title', 'GPT BLUFFS    /    DOES THAT FIT?');
        line(32.01, 35.51, 'Title', 'GPT ASKS GEMINI');
        line(35.51, 37.96, 'Title', 'ONE MORE CLUE FOR GPT');
        line(37.96, 41.7, 'Title', 'CLUE  2    /    STRAP IN TO SLEEP');
    } else {
        line(0, 5.99, 'Title', 'SPYFALL    /    REPERFORMED MATCH');
        line(25.9, 29.22, 'Title', 'QUESTION TARGET    /    GPT');
    }
    line(41.7, 46.75, 'Title', 'GPT    /    SPY CAUGHT');
    line(46.75, 48.58, 'Title', 'WRONG GUESS');
    line(48.58, 52.6, 'Title', 'SPACE STATION');
    const titles = folder + edition + '.ass';
    writeFileSync(titles, events.join('\n') + '\n');
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
    ff(
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        '-i',
        base + '.mp4',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-vf',
        'scale=960:540,format=yuv420p,' +
            (inside
                ? 'drawbox=x=0:y=0:w=960:h=76:color=0x0f141d:t=fill'
                : "drawbox=x=0:y=0:w=960:h=60:color=0x0f141d:t=fill:enable='lt(t,5.99)+between(t,25.9,29.22)+gte(t,41.7)'") +
            ',ass=' +
            titles,
        '-c:a',
        'copy',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        output + '.mp4',
    );
}

export function orbitSubtitles() {
    const events = [
        '[Script Info]',
        'ScriptType: v4.00+',
        'PlayResX: 960',
        'PlayResY: 540',
        '[V4+ Styles]',
        'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
        'Style: Line,Segoe UI,29,&H00FFFFFF,&H00FFFFFF,&H001D140F,&H001D140F,-1,0,0,0,100,100,0,0,3,4,0,2,10,10,17,1',
        'Style: Title,Segoe UI,23,&H009CDFFF,&H00FFFFFF,&H001D140F,&H001D140F,-1,0,0,0,100,100,0,0,3,5,0,8,10,10,12,1',
        '[Events]',
        'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ];
    function line(from: number, to: number, style: string, text: string) {
        events.push('Dialogue: 0,' + stamp(from) + ',' + stamp(to) + ',' + style + ',,0,0,0,,' + text);
    }
    return { events, line };
}
