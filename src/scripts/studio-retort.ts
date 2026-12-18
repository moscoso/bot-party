import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import type { DuelGame } from './studio-duel-search.ts';

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const base = 'exports/studio/duel/verdict';
type Voice = (
    seq: number,
    game: DuelGame,
) => { id: string; text: string; words: { text: string; startMs: number; endMs: number }[] };

// A taunt can exaggerate. Return examples, never assert an exact count.
export function seerRetort(game: DuelGame) {
    const publicLines = game.events.filter(
        (e) => e.visibility.scope === 'public' && ['player.spoke', 'player.reacted'].includes(e.type),
    );
    for (const event of publicLines) {
        const target = event.data.text?.match(/([\w-]+)'s .*said three times/i)?.[1];
        if (!target || target === event.data.playerId) continue;
        const examples = publicLines.filter(
            (e) =>
                e.seq < event.seq &&
                e.data.playerId === target &&
                /\bI(?:['’]m (?:the )?| was dealt )Seer\b/i.test(e.data.text ?? ''),
        );
        if (examples.length >= 3)
            return { target, speaker: event.data.playerId, seq: event.seq, examples: examples.map((e) => e.seq) };
    }
}

export function retortTrials(root: string) {
    const report = join(root, 'cycles', 'wolf-first', 'report.json');
    if (!existsSync(report)) return [];
    const prior = read(report);
    const story = seerRetort(read('data/games/' + prior.source + '.json'));
    if (!story || story.seq !== 164) return [];
    const folder = join(root, 'cycles', 'seer-three');
    const notes = join(folder, 'producer.json');
    const parent = join(folder, 'report.json');
    const timed =
        existsSync(notes) &&
        existsSync(parent) &&
        read(notes).hash === read(parent).sha256 &&
        read(notes).recommendations.some((s: string) => s.includes('delay the punchline'));
    const follow = timed
        ? [
              {
                  id: 'seer-count',
                  asset: 'archive/seer-count',
                  after: 'seer-three',
                  impact: 74,
                  baseline: prior.sha256,
                  story: { ...story, source: prior.source },
                  hypothesis: 'Do counted replays and incremental subtitles preserve the surprise in the retort?',
              },
          ]
        : [];
    return [
        ...follow,
        {
            id: 'seer-three',
            asset: 'archive/seer-three',
            after: 'wolf-first',
            impact: 73,
            baseline: prior.sha256,
            story: { ...story, source: prior.source },
            hypothesis:
                'Does hearing three examples before the wolf mocks the proof make the argument funny and fair?',
        },
    ];
}
const cut = 419 / 18;
export function retortEdit(voice: Voice, expected: string, counted = false) {
    assert.equal(
        createHash('sha256')
            .update(readFileSync(base + '.mp4'))
            .digest('hex'),
        expected,
    );
    const original = read(base + '.json');
    const game: DuelGame = read('data/games/' + original.source + '.json');
    const story = seerRetort(game)!;
    assert.deepEqual(story.examples.slice(0, 3), [73, 94, 118]);
    assert.equal(story.target, 'GPT-1');
    assert.equal(story.speaker, 'Claude-1');
    assert(original.linear && !original.interactive);
    const selections = [
        [73, 0, 2, 0],
        [94, 7, 10, 1.17],
        [118, 8, 22, 2.25],
        [164, 2, 15, 6.83],
    ];
    const span = (112 * 2) / 18;
    const excerpts = selections.map(([seq, first, end, at], index) => {
        const event = game.events.find((e) => e.seq === seq && e.visibility.scope === 'public')!;
        const speaker = index === 3 ? story.speaker : story.target;
        assert.equal(event.data.playerId, speaker);
        const { id, text, words } = voice(seq, game);
        assert.equal(event.data.text, text);
        assert.equal(words.map((w) => w.text).join(' '), text);
        assert(/^[a-f0-9]{24}$/.test(id));
        const start = first ? Math.round((words[first - 1].endMs + words[first].startMs) / 2) : 0;
        const stop = Math.round((words[end - 1].endMs + words[end].startMs) / 2);
        assert(at + (stop - start) / 1000 <= (selections[index + 1]?.[3] ?? span));
        return {
            seq,
            id,
            speaker,
            t: cut + at,
            at,
            start,
            end: stop,
            caption: words
                .slice(first, end)
                .map((w) => w.text)
                .join(' '),
            shot: 'replay',
        };
    });
    const timeline = [
        ...original.timeline.map((cue: { t: number }) => ({ ...cue, t: cue.t >= cut ? cue.t + span : cue.t })),
        ...excerpts,
    ].sort((a, b) => a.t - b.t);
    return {
        ...original,
        baseline: expected,
        clock: original.clock + span,
        timeline,
        excerpts,
        counted,
        span,
        cut,
        mode: 'Public excerpts, three earlier claims replayed before a rebuttal. Synthetic voices. Illustrated portraits.',
        omissions: original.omissions?.filter((seq: number) => !excerpts.some((e) => e.seq === seq)),
    };
}

export function renderRetort(path: string, voice: Voice, expected: string) {
    const edit = retortEdit(voice, expected, path.endsWith('seer-count'));
    const { line, events } = orbitSubtitles();
    const graph = [
        '[0:v]fps=18,split=4[before][after][left][right]',
        '[before]trim=end_frame=419,setpts=PTS-STARTPTS,setsar=1[head]',
        '[after]trim=start_frame=419,setpts=PTS-STARTPTS,setsar=1[tail]',
        '[left]trim=start_frame=108:end_frame=109,loop=loop=122:size=1:start=0,setpts=N/18/TB[gpt]',
        '[right]trim=start_frame=162:end_frame=163,loop=loop=100:size=1:start=0,setpts=N/18/TB[claude]',
        '[gpt][claude]concat=n=2:v=1:a=0,drawbox=x=0:y=390:w=960:h=150:color=0x0a111a:t=fill,' +
            (edit.counted
                ? 'drawbox=x=590:y=0:w=370:h=390:color=0x10141a:t=fill:enable=lt(t\\,6.83),drawbox=x=0:y=0:w=366:h=390:color=0x10141a:t=fill:enable=gte(t\\,6.83),'
                : '') +
            'ass=' +
            path +
            '.ass,setsar=1[insert]',
        '[head][insert][tail]concat=n=3:v=1:a=0,settb=1/18,setpts=N[video]',
        '[0:a]aresample=44100,asplit[pre][post]',
        '[pre]atrim=end=' + cut + ',asetpts=PTS-STARTPTS[a]',
        '[post]atrim=start=' + cut + ',asetpts=PTS-STARTPTS[b]',
    ];
    const inputs = ['-i', base + '.mp4'];
    for (const [i, cue] of edit.excerpts.entries()) {
        const until = edit.excerpts[i + 1]?.at ?? edit.span;
        const title = i === 3 ? 'CLAUDE-1   /   REBUTTAL' : 'GPT-1   /   EARLIER   ' + (i + 1);
        line(cue.at, until, 'Title', '{\\an5\\pos(480,413)\\fs22}' + title);
        const caption = cue.caption.replace(' couldn’t', '\\Ncouldn’t').replace(' "trust', '\\N"trust');
        if (edit.counted && i < 3) {
            line(cue.at, until, 'Title', '{\\an5\\pos(775,95)\\fs31}REPLAY');
            line(
                cue.at,
                until,
                'Line',
                '{\\an5\\pos(775,213)\\fs142\\fscx150\\fscy150\\t(0,160,\\fscx100\\fscy100)}0' + (i + 1),
            );
        }
        if (edit.counted && i === 3) {
            const quote = cue.at + 2.64;
            const payoff = cue.at + 4.18;
            const chunks = [cue.caption.split(' "trust')[0], '"trust me, I\'m Seer"', 'said three times.'];
            assert.equal(chunks.join(' '), cue.caption);
            line(cue.at, until, 'Title', '{\\an5\\pos(183,87)\\fs26}CLAUDE-1');
            line(quote, payoff, 'Line', '{\\an5\\pos(183,210)\\fs54}TRUST ME');
            line(payoff, until, 'Title', '{\\an5\\pos(183,210)\\fs65\\frz8}3 TIMES');
            for (const [j, start] of [cue.at, quote, payoff].entries()) {
                line(start, [quote, payoff, until][j], 'Line', '{\\an5\\pos(480,478)\\fs39}' + chunks[j]);
            }
        } else line(cue.at, until, 'Line', '{\\an5\\pos(480,480)\\fs32}' + caption);
        inputs.push('-i', 'data/voice/' + cue.id + '.mp3');
        const duration = (cue.end - cue.start) / 1000;
        graph.push(
            '[' +
                (i + 1) +
                ':a]aresample=44100,atrim=start=' +
                cue.start / 1000 +
                ':end=' +
                cue.end / 1000 +
                ',asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st=' +
                (duration - 0.015) +
                ':d=0.015,apad,atrim=duration=' +
                (until - cue.at) +
                '[v' +
                i +
                ']',
        );
    }
    writeFileSync(path + '.ass', events.join('\n'));
    graph.push('[a][v0][v1][v2][v3][b]concat=n=6:v=0:a=1[audio]');
    ff(
        ...inputs,
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[video]',
        '-map',
        '[audio]',
        '-r',
        '18',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        path + '.mp4',
    );
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}
