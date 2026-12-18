import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { validateOrbit } from './studio-orbit.ts';

const root = 'exports/studio/';
const id = 'orbit-theatre-dimmer';
const panel = id + '-panel';
const source = root + 'match/' + panel;
const mystery = id + '-mystery';
export function isDimmer(edition: string) {
    return edition === id || edition === mystery;
}
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

export function dimmerTrials(directory: string) {
    const folder = join(directory, 'dimmer');
    if (!existsSync(join(folder, '0524.jpg')) || !existsSync(join(directory, 'cycles', panel, 'report.json')))
        return [];
    const files = new Set(readdirSync(folder));
    for (let frame = 0; frame < 525; frame++) if (!files.has(String(frame).padStart(4, '0') + '.jpg')) return [];
    const follow = [];
    const report = join(directory, 'cycles', id, 'report.json');
    const review = join(directory, 'cycles', id, 'producer.json');
    if (existsSync(report) && existsSync(review)) {
        const note = read(review);
        if (
            note.role === 'producer' &&
            note.hash &&
            note.hash === read(report).sha256 &&
            Array.isArray(note.recommendations) &&
            note.recommendations.some((s: unknown) => typeof s === 'string' && /save the location/i.test(s))
        ) {
            follow.push({
                id: mystery,
                asset: 'match/' + mystery,
                after: id,
                impact: 59,
                hypothesis:
                    'Keep the location unknown until the closing word. Protect heads and hands with dedicated space for text.',
            });
        }
    }
    return [
        ...follow,
        {
            id,
            asset: 'match/' + id,
            after: panel,
            impact: 58,
            hypothesis:
                'Does making GPT physically change the lighting sell the evasion? Check whether Claude’s answer and the two votes against him still register.',
        },
    ];
}

interface Line {
    index: number;
    t: number;
    duration: number;
    text: string;
    speaker: string;
}
export function dimmerCaptions(cues: Line[]) {
    // Absolute boundaries aligned to the saved takes. Split only on the exact source phrase.
    const breaks: Record<number, [number, string][]> = {
        7: [[5.85, 'Is it as bad']],
        8: [[10.18, "we're the ones"]],
        9: [[14.78, 'or motivated']],
        10: [
            [18.55, 'sometimes you'],
            [21.52, 'sometimes craft'],
        ],
        11: [
            [26.95, 'do you fix'],
            [29.06, 'or something'],
        ],
        12: [[33.02, 'not the people']],
        15: [
            [35.33, 'One for'],
            [36.51, 'Two for'],
        ],
        16: [
            [39.29, 'GPT wins'],
            [40.27, 'The location'],
        ],
    };
    return cues.flatMap((cue) => {
        let from = cue.t,
            remaining = cue.text;
        const chunks = [];
        assert(!/[{}\\\r\n]/.test(remaining));
        for (const [until, phrase] of breaks[cue.index] ?? []) {
            const pos = remaining.indexOf(phrase);
            assert(pos > 0 && until > from && until < cue.t + cue.duration);
            chunks.push({ from, until, text: remaining.slice(0, pos).trim(), speaker: cue.speaker });
            from = until;
            remaining = remaining.slice(pos);
        }
        chunks.push({ from, until: cue.t + cue.duration, text: remaining, speaker: cue.speaker });
        return chunks;
    });
}

export function dimmerEdit(edition = id) {
    assert(isDimmer(edition));
    const original = read(source + '.json');
    const game = read('data/games/game-1771823966391.json');
    validateOrbit(original, game);
    assert.equal(original.edition, panel);
    assert.deepEqual(
        original.timeline.map((c: Line) => c.index),
        [18, 7, 8, 9, 10, 11, 12, 15, 16],
    );
    assert.equal(Math.ceil(original.clock * 12), 525);
    const hash = createHash('sha256')
        .update(readFileSync(source + '.mp4'))
        .digest('hex');
    assert.equal(hash, read(root + 'cycles/' + panel + '/report.json').sha256);
    return {
        ...original,
        edition,
        ...(edition === mystery ? { audience: 'Known spy, secret location through the final line.' } : {}),
        baselineHash: hash,
        captions: dimmerCaptions(original.timeline),
        mode:
            original.mode +
            ' The fader and reactions are staged. Vote indicators are a presentation of final counts, not a voting sequence.',
    };
}

export function renderDimmer(edition = id) {
    const edit = dimmerEdit(edition);
    const output = root + 'match/' + edition;
    const hidden = edition === mystery;
    const { events, line } = orbitSubtitles();
    for (const cue of edit.captions) {
        // Leave the bottom third clear when GPT reaches down to pull the fader.
        const fader = !hidden && cue.from >= 16.9 && cue.from < 23.97;
        if (hidden && cue.text === 'The location was a theatre.') {
            line(cue.from, 41.31, 'Line', 'The location was');
            line(41.31, cue.until, 'Line', 'a theatre.');
            continue;
        }
        line(
            cue.from,
            cue.until,
            fader ? 'Title' : 'Line',
            (cue.speaker === 'host' ? '' : cue.speaker + '   /   ') + cue.text,
        );
    }
    line(0, 2.66, 'Title', 'SPYFALL    /    REPERFORMED EXCERPT');
    line(2.66, 12.24, 'Title', hidden ? 'GPT IS THE SPY    /    WHERE ARE THEY?' : 'THEATRE     •     GPT IS THE SPY');
    if (hidden) line(16.9, 23.98, 'Title', 'GPT    /    SPY');
    line(12.24, 16.9, 'Title', 'GEMINI TESTS GPT    /    LIGHTING');
    line(23.98, 30.72, 'Title', 'GPT TURNS TO CLAUDE');
    line(30.72, 34.36, 'Title', 'CLAUDE    /    KNOWS THE LOCATION');
    line(34.36, 37.66, 'Title', 'VOTES AGAINST EACH PLAYER');
    line(37.66, 43.73, 'Title', 'CLAUDE   2      /      GPT   1      /      GEMINI   0');
    const folder = root + 'dimmer/';
    const titles = folder + edition + '.ass';
    writeFileSync(titles, events.join('\n') + '\n');
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
    ff(
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        '-i',
        source + '.mp4',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-vf',
        'scale=960:540,format=yuv420p,' +
            (hidden ? 'pad=960:672:0:66:0x0f141d' : 'drawbox=x=0:y=0:w=960:h=70:color=0x0f141d:t=fill') +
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
