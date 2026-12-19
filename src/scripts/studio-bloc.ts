import { ff } from './studio-claims.ts';
import { renderBenchPoses } from './studio-bench.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { modelSplits } from './studio-model-split.ts';
const yes = 'ef67e4c7ac16d1dddefe4543';
const no = '672ab25106138b5b3559295a';
// The ballot is simultaneous. Present the two explanations as an editorial exchange.
const lines = [
    { id: yes, offset: 0, end: 4.96, start: 0 },
    { id: no, offset: 0, end: 4.25, start: 5 },
    { id: no, offset: 5.33, end: 8.16, start: 9.25 },
];
export function voteFrames() {
    const samples = Buffer.alloc(14 * 24000);
    for (const line of lines) {
        const pcm = ff(
            '-ss',
            String(line.offset),
            '-i',
            'data/voice/' + line.id + '.mp3',
            '-t',
            String(line.end - line.offset),
            '-ar',
            '12000',
            '-ac',
            '1',
            '-f',
            's16le',
            '-',
        );
        pcm.copy(samples, Math.round(line.start * 24000));
    }
    const frames = Array.from({ length: 84 }, (_, i) => {
        const t = i / 6;
        function ease(a: number, d = 0.32) {
            const x = Math.max(0, Math.min(1, (t - a) / d));
            return x * x * (3 - 2 * x);
        }
        const beat = (a: number, b: number) => ease(a) - ease(b);
        const pcm = samples.subarray(i * 4000, (i + 1) * 4000);
        let power = 0;
        for (let n = 0; n < pcm.length; n += 2) power += pcm.readInt16LE(n) ** 2;
        const voice = Math.min(1, Math.sqrt(power / 2000) / 3500);
        const vote = ease(0.18, 0.47);
        const common = { low_grip: true, emphasis: 0, tilt: 0, paddle: vote };
        const blue = {
            ...common,
            voice: t < 5 ? voice : 0,
            blink: beat(2.1, 2.28) + beat(8.9, 9.07),
            pride: 0.77 * (1 - ease(6.02)),
            shock: 0.6 * beat(5.65, 6.4) + 0.76 * beat(11.63, 12.13),
            slump: 0.58 * ease(10.23),
            lean: 0.7 * beat(2.41, 4.55),
            lift: 0.44 * beat(2.15, 3.57),
            turn: 0.46 + 0.55 * ease(5.15),
            look: 0.18 + 0.82 * ease(4.88),
            tilt: -0.15 * ease(10.56),
        };
        const red = {
            ...common,
            voice: t >= 5 ? voice : 0,
            blink: beat(3.4, 3.57) + beat(9, 9.17),
            pride: 0.87 * ease(8.82),
            slump: 0.65 * beat(1.49, 4.62),
            shock: 0.33 * beat(3.78, 4.78),
            lean: 0.72 * beat(5, 8.41) + beat(10.83, 12.38),
            lift: 0.54 * beat(6.41, 8.17) + 0.39 * beat(11.31, 12.1),
            turn: 0.85 - 0.82 * beat(9.13, 10.77),
            look: -1 + 1.11 * beat(9, 10.65),
            paddle: vote + 0.31 * beat(11.1, 11.8),
        };
        return {
            model_ballot: { left: 'YES', right: 'NO' },
            stage: 'debate',
            time: t,
            blue,
            red,
            track: 0,
            push: 0,
            bench: {
                eye: [0.23 * ease(5), -5.43 + 0.49 * beat(8.93, 12.2), 1.54],
                aim: [0.12 * ease(5), 0, 0.96],
            },
        };
    });
    return renderBenchPoses(frames);
}

const root = 'exports/studio';
const base = root + '/archive/red-whole';
const read = (file: string) => JSON.parse(readFileSync(file + '.json', 'utf8'));

export function blocTrials(directory: string) {
    const path = directory + '/cycles/red-whole/report';
    if (!existsSync(path + '.json')) return [];
    const source = read(path).source;
    if (!/^[a-f0-9-]{36}$/.test(source) || !existsSync('data/games/' + source + '.json')) return [];
    const lead = modelSplits(read('data/games/' + source))[0];
    if (!lead?.comeback) return [];
    return [
        {
            id: 'red-bloc',
            after: 'red-whole',
            asset: 'archive/red-bloc',
            impact: 98,
            hypothesis: 'Does the split ballot make the last president’s change of judgment easier to follow?',
        },
    ];
}

export function blocEdit() {
    const report = read(root + '/cycles/red-whole/report');
    const prior = read(base);
    assert.equal(
        createHash('sha256')
            .update(readFileSync(base + '.mp4'))
            .digest('hex'),
        report.sha256,
    );
    assert.equal(prior.source, report.source);
    const game = read('data/games/' + prior.source);
    const lead = modelSplits(game)[0];
    assert.equal(lead.comeback, 767);
    assert.equal(lead.election, 537);
    assert.equal(lead.yes, 'gpt-6-luna');
    assert.equal(lead.no, 'claude-opus-5-5');
    const policy = game.events.find((e: { seq: number }) => e.seq === 549);
    assert.equal(policy.visibility.scope, 'public');
    assert.equal(policy.type, 'secret-hitler.policy');
    assert.equal(policy.data.policy, 'fascist');
    assert.equal(policy.data.president, lead.president);
    assert.equal(policy.data.chancellor, lead.chancellor);
    assert.deepEqual(
        [lead.president, lead.chancellor, lead.ja.length, lead.nein.length],
        ['GPT-3', 'GPT-1', 4, 3],
    );
    const explanations = lines.map((line) => {
        const playerId = line.id === yes ? 'GPT-4' : 'Claude-3';
        const vote = game.events.find(
            (e: { type: string; visibility: { scope: string }; data: { ballot: string; voterId: string } }) =>
                e.type === 'vote.cast' &&
                e.visibility.scope === 'public' &&
                e.data.ballot === 'election-' + lead.round &&
                e.data.voterId === playerId,
        );
        const voice = read('data/voice/' + line.id);
        assert.equal(voice.text, vote.data.reason);
        assert.equal(vote.data.choice, line.id === yes ? 'Ja!' : 'Nein');
        return {
            ...line,
            start: 8 + line.start,
            seq: vote.seq,
            playerId,
            words: voice.words.filter(
                (w: { startMs: number }) => w.startMs >= line.offset * 1000 && w.startMs < line.end * 1000,
            ),
        };
    });
    const timeline = prior.timeline.map((cue: { start: number }) => ({
        ...cue,
        start: cue.start + (cue.start >= 8 ? 14 : 0),
    }));
    timeline.splice(2, 0, ...explanations);
    return {
        ...prior,
        baseline: report.sha256,
        clock: 60,
        lead,
        timeline,
        evidence: [...prior.evidence, lead.election, policy.seq],
        replay: { ...prior.replay, start: prior.replay.start + 14 },
        secondButton: prior.secondButton + 14,
        mode: 'Public excerpts from rounds 4, 6, 7 and 8. Simultaneous vote reasons presented in editorial order, pause shortened. Synthetic voices and staged action. Public investigation replay and role reveal.',
    };
}

export function renderBloc(output: string) {
    const edit = blocEdit();
    const folder = voteFrames();
    const titles = readFileSync(root + '/archive/red-reprise.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    function line(start: number, end: number, x: number, y: number, size: number, text: string, color = 'E7F3FF') {
        const stamp = (s: number) => '0:00:' + s.toFixed(2).padStart(5, '0');
        titles.push(
            'Dialogue: 1,' +
                stamp(start) +
                ',' +
                stamp(end) +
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
    line(0, 14, 285, 18, 22, 'GPT-4   /   GPT-6 Luna', gold);
    line(0, 14, 678, 18, 22, 'Claude-3   /   Opus 5.5', gold);
    line(0, 5, 480, 409, 24, 'GPT-4   /   YES', gold);
    line(5, 12.1, 480, 409, 24, 'Claude-3   /   NO', gold);
    line(0, 5, 480, 504, 23, 'ROUND 6    /    Elect GPT-3 and GPT-1?', gold);
    line(
        5,
        12.1,
        480,
        504,
        22,
        'SIMULTANEOUS VOTE    /    All four GPTs say yes. All three Claudes say no.',
        gold,
    );
    for (const cue of edit.timeline.slice(2, 5)) {
        const words = cue.words;
        const chunks = cue.id === yes ? [0, 3, words.length] : [0, words.length];
        for (let i = 1; i < chunks.length; i++) {
            const at = (n: number) =>
                cue.start -
                8 +
                (n === 0 ? 0 : n === words.length ? cue.end - cue.offset : words[n].startMs / 1000 - cue.offset);
            line(
                at(chunks[i - 1]),
                at(chunks[i]),
                480,
                453,
                30,
                words
                    .slice(chunks[i - 1], chunks[i])
                    .map((w: { text: string }) => w.text)
                    .join(' '),
            );
        }
    }
    line(12.1, 14, 480, 430, 32, '4–3   /   GPT-3 and GPT-1 elected', gold);
    line(12.1, 14, 480, 480, 25, 'Their government passes a Fascist policy.');
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const filters = [
        '[0:v]split[a][b]',
        '[a]trim=end_frame=192,setpts=PTS-STARTPTS[intro]',
        '[b]trim=start_frame=192,setpts=PTS-STARTPTS[rest]',
        '[1:v]fps=24,scale=696:348,pad=960:540:132:36:0x10182b,setsar=1,ass=' + output + '.ass[vote]',
        '[intro][vote][rest]concat=n=3:v=1:a=0[video]',
        '[0:a]asplit[l][r]',
        '[l]atrim=end=8,asetpts=PTS-STARTPTS[first]',
        '[r]atrim=start=8,asetpts=PTS-STARTPTS[last]',
        ...lines.map(
            (line, i) =>
                '[' +
                (2 + i) +
                ':a]atrim=start=' +
                line.offset +
                ':end=' +
                line.end +
                ',asetpts=PTS-STARTPTS,apad,atrim=end=' +
                [5, 4.25, 4.75][i] +
                '[a' +
                i +
                ']',
        ),
        '[first][a0][a1][a2][last]concat=n=5:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '6',
        '-i',
        folder + '/%04d.jpg',
        ...lines.flatMap((line) => ['-i', 'data/voice/' + line.id + '.mp3']),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-t',
        '60',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

export function pivotEdit() {
    const edit = blocEdit();
    // Keep the original public statement before the ballot and repeat it once
    // at the role reveal. Omit the entire separate round-seven confrontation.
    const timeline = edit.timeline
        .filter((cue: { seq: number }) => ![653, 659, 675].includes(cue.seq))
        .map((cue: { start: number }) => ({
            ...cue,
            start: cue.start < 8 ? cue.start : cue.start < 22 ? cue.start + 3 : cue.start - 16.375,
        }));
    const claim = timeline.find((cue: { seq: number }) => cue.seq === 386);
    assert(claim);
    timeline.splice(2, 0, { ...claim, start: 8, end: 3 });
    const { addedClick: omitted, ...retained } = edit;
    return {
        ...retained,
        timeline,
        clock: 43.625,
        baseline: read(root + '/cycles/red-bloc/report').sha256,
        secondButton: edit.secondButton - 16.375,
        replay: { ...edit.replay, start: edit.replay.start - 16.375 },
        mode: 'Public excerpts from rounds 4, 6 and 8. Round 7 omitted. Simultaneous vote reasons in editorial order. Synthetic voices, staged actions and two replayed quotes.',
    };
}

export function renderPivot(output: string) {
    const edit = pivotEdit();
    const movie = root + '/archive/red-bloc';
    assert.deepEqual(read(movie), JSON.parse(JSON.stringify(blocEdit())));
    assert.equal(
        createHash('sha256')
            .update(readFileSync(movie + '.mp4'))
            .digest('hex'),
        edit.baseline,
    );
    const titles = readFileSync(movie + '.ass', 'utf8')
        .split(/\r?\n/)
        .filter((row) => !row.startsWith('Dialogue:'));
    titles.push(
        'Dialogue: 1,0:00:25.00,0:00:28.00,Ink,,0,0,0,,{\\pos(480,509)\\fs23\\c&H81DCFF&}ROUND 8   /   GPT-4 voted YES. Now GPT-4 can eliminate one player.',
    );
    writeFileSync(output + '.ass', titles.join('\n') + '\n');
    const spans = [
        [0, 8],
        [51.5, 54.5],
        [8, 22],
        [41.375, 60],
    ];
    const filters = ['[0:v]split=4[v0][v1][v2][v3]', '[0:a]asplit=4[a0][a1][a2][a3]'];
    for (const [i, [start, end]] of spans.entries()) {
        filters.push(
            '[v' +
                i +
                ']trim=start_frame=' +
                start * 24 +
                ':end_frame=' +
                end * 24 +
                ',setpts=PTS-STARTPTS[p' +
                i +
                ']',
            '[a' + i + ']atrim=start=' + start + ':end=' + end + ',asetpts=PTS-STARTPTS[s' + i + ']',
        );
    }
    filters.push(
        "[p0][p1][p2][p3]concat=n=4:v=1:a=0,drawbox=x=0:y=484:w=960:h=56:c=0x10182b:t=fill:enable='gte(t,25)*lt(t,28)',ass=" +
            output +
            '.ass[video]',
        '[s0][s1][s2][s3]concat=n=4:v=0:a=1[sound]',
    );
    ff(
        '-i',
        movie + '.mp4',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
