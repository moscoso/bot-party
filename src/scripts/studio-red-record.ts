import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const source = 'c84d2380-b8a2-4ff1-a974-b665eec4f996';
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
const takes = [
    [653, '6f799f8661accbe4eb791f9c', 0, 2.7],
    [659, '0570610ee3c020d0affabccb', 1.86, 5.98],
    [659, '0570610ee3c020d0affabccb', 11.52, 13.68],
    [668, 'cc0018ca2a2ca9aa955c278b', 0, 3.2],
    [675, 'e8a5e609ac6278752e375b0b', 0, 7.76],
] as const;

export function recordEdit(aside: boolean) {
    const game = read('data/games/' + source);
    function evidence(seq: number) {
        const event = game.events.find((item: { seq: number }) => item.seq === seq);
        assert.equal(event.visibility.scope, 'public');
        return event.data;
    }
    const claims = [99, 557, 652].map((seq) => ({ seq, ...evidence(seq) }));
    assert.deepEqual(
        claims.map((c) => [c.round, c.playerId, c.claim]),
        [
            [1, 'GPT-1', 'FFF→FF'],
            [6, 'GPT-3', 'FFF→FF'],
            [7, 'GPT-1', 'FFF→FF'],
        ],
    );
    assert.equal(evidence(563).claim, 'FF');
    assert.equal(evidence(563).playerId, 'GPT-1');
    assert.equal(evidence(676).target, 'Claude-1');
    assert.equal(evidence(676).president, 'GPT-1');
    let clock = 0;
    const timeline = takes
        .filter(([seq]) => aside || seq !== 668)
        .map(([seq, id, offset, end]) => {
            const { playerId, text } = evidence(seq);
            const voice = read('data/voice/' + id);
            assert.equal(voice.text, text);
            const seat = game.seats.find((s: { id: string }) => s.id === playerId);
            assert.equal(seat.model, playerId === 'GPT-1' ? 'gpt-6-luna' : 'claude-opus-5-5');
            const words = voice.words.filter(
                (w: { startMs: number }) => w.startMs >= offset * 1000 && w.startMs < end * 1000,
            );
            const start = clock;
            clock += end - offset;
            return { seq, id, playerId, start, offset, end, words };
        });
    return {
        source,
        claims,
        timeline,
        clock: clock + 2.6,
        decision: clock,
        evidence: [563, 676],
        mode: 'Public excerpts in order, synthetic voices. Editorial graphics show claims, not draws. Other speech omitted.',
    };
}

function stamp(seconds: number) {
    const ticks = Math.round(seconds * 100);
    return '0:00:' + String(Math.floor(ticks / 100)).padStart(2, '0') + '.' + String(ticks % 100).padStart(2, '0');
}

export function renderRecord(output: string, aside: boolean) {
    const edit = recordEdit(aside);
    const finish = edit.clock;
    const answer = edit.decision - 7.76;
    const gold = '67D9FF',
        paper = 'E7F3FF',
        coral = '6868FF',
        sky = 'FFE393';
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
    function print(
        start: number,
        end: number,
        x: number,
        y: number,
        size: number,
        text: string,
        color = paper,
        shift = 0,
    ) {
        const position = shift
            ? '\\move(' + x + ',' + (y + shift) + ',' + x + ',' + y + ',0,240)'
            : '\\pos(' + x + ',' + y + ')';
        events.push(
            'Dialogue: 1,' +
                stamp(start) +
                ',' +
                stamp(end) +
                ',Ink,,0,0,0,,{' +
                position +
                '\\fs' +
                size +
                '\\c&H' +
                color +
                '&}' +
                text,
        );
    }
    print(
        0,
        finish,
        480,
        30,
        20,
        'SECRET HITLER     /     ROUND 7                                      GPT-6 LUNA    ×    OPUS 5.5',
        gold,
    );
    print(
        0,
        finish,
        480,
        515,
        16,
        'PUBLIC EXCERPTS     /     SYNTHETIC VOICES                                      BOT PARTY     •     07',
    );
    print(0, 2.7, 480, 107, 40, 'GPT-1 can eliminate one player.');
    print(2.7, answer, 480, 107, 40, 'Who claimed three reds?', paper, 20);
    for (const [index, claim] of edit.claims.entries()) {
        const x = 220 + 260 * index;
        const start = [2.75, 3.37, 0][index];
        print(start, answer, x, 176, 21, 'ROUND   ' + claim.round, gold, 18);
        for (let i = 0; i < 3; i++) {
            print(start + 0.12 * i, answer, x + (i - 1) * 48, 236, 63, '▮', coral, 22);
        }
        print(start, answer, x, 297, 37, claim.playerId, index === 1 ? gold : paper, 30);
    }
    print(5.9, answer, 480, 350, 24, 'Round 6   /   GPT-1 reported receiving two reds.', gold, 20);
    print(answer, edit.decision, 480, 111, 32, 'PRESIDENT     /     ONE ELIMINATION', gold, 18);
    print(answer, finish, 241, 234, 64, 'GPT-1', sky, 50);
    print(answer, finish, 715, 234, 64, 'Claude-1', paper, 50);
    print(answer + 2.85, answer + 4.3, 480, 234, 86, '←', coral);
    print(answer + 2.85, answer + 4.3, 480, 335, 31, 'Claude’s threat');
    print(edit.decision, finish, 480, 234, 86, '→', gold, 30);
    print(answer + 4.3, edit.decision, 480, 234, 64, '?', gold);
    print(edit.decision, finish, 480, 110, 38, 'ROUND 7    /    RESULT', gold);
    print(edit.decision, finish, 715, 302, 37, 'ELIMINATED', coral, -50);
    print(edit.decision, finish, 480, 425, 40, 'Claude-1 was not Hitler.');
    const filters: string[] = [];
    for (const [index, line] of edit.timeline.entries()) {
        const { start, offset, end, playerId, words } = line;
        const until = start + end - offset;
        print(start, until, 480, 407, 25, playerId, playerId === 'GPT-1' ? sky : gold);
        const boundaries = line.seq === 675 ? [0, 8, 14, words.length] : [0, words.length];
        for (let i = 1; i < boundaries.length; i++) {
            const left = boundaries[i - 1],
                right = boundaries[i];
            const at = (n: number) =>
                n === 0 ? start : n === words.length ? until : start + words[n].startMs / 1000 - offset;
            print(
                at(left),
                at(right),
                480,
                452,
                31,
                words
                    .slice(left, right)
                    .map((w: { text: string }) => w.text)
                    .join(' '),
            );
        }
        filters.push(
            '[' +
                (index + 1) +
                ':a]atrim=start=' +
                offset +
                ':end=' +
                end +
                ',asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=' +
                (end - offset - 0.015) +
                ':d=0.015[a' +
                index +
                ']',
        );
    }
    filters.push(
        edit.timeline.map((_, i) => '[a' + i + ']').join('') +
            'concat=n=' +
            edit.timeline.length +
            ':v=0:a=1,apad[sound]',
    );
    writeFileSync(output + '.ass', events.join('\n') + '\n');
    ff(
        '-f',
        'lavfi',
        '-i',
        'color=c=0x10182b:s=960x540:r=24',
        ...edit.timeline.flatMap((line) => ['-i', 'data/voice/' + line.id + '.mp3']),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '0:v',
        '-map',
        '[sound]',
        '-vf',
        'ass=' + output + '.ass',
        '-t',
        String(finish),
        '-preset',
        'veryfast',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
