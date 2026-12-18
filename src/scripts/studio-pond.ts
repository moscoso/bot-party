import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import { streakEdit } from './studio-streak.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const base = 'exports/studio/archive/word-flip';
const folder = 'exports/studio/pond/';
const blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';

export function pondTrials(root: string) {
    const dir = join(root, 'cycles', 'word-flip');
    const notes = join(dir, 'producer.json');
    const report = join(dir, 'report.json');
    if (!existsSync(report) || !existsSync(notes) || !existsSync(blender)) return [];
    const review = read(notes);
    const prior = read(report);
    if (
        review.role !== 'producer' ||
        !prior.sha256 ||
        review.hash !== prior.sha256 ||
        !Array.isArray(review.recommendations) ||
        !review.recommendations.some(
            (text: unknown) => typeof text === 'string' && /Claude watching GPT-2/i.test(text),
        )
    )
        return [];
    const close = join(root, 'cycles', 'word-pond-close');
    const notesPath = join(close, 'producer.json');
    const reportPath = join(close, 'report.json');
    const feedback =
        existsSync(notesPath) &&
        existsSync(reportPath) &&
        read(notesPath).hash === read(reportPath).sha256 &&
        read(notesPath).recommendations?.some((line: string) => line.includes('large ROUND miss'));
    const followup = feedback
        ? [
              {
                  id: 'word-pond-call',
                  after: 'word-pond-close',
                  asset: 'archive/word-pond-call',
                  impact: 71,
                  hypothesis: 'Can a large miss callout hold attention on the guess during the reaction?',
                  story: { source: prior.source },
                  baseline: prior.sha256,
              },
          ]
        : [];
    return [
        ...followup,
        {
            id: 'word-pond-close',
            after: 'word-flip',
            asset: 'archive/word-pond-close',
            impact: 70,
            hypothesis: 'Does a staged reaction build tension without costing viewers the crucial word?',
            story: { source: prior.source },
            baseline: prior.sha256,
        },
    ];
}

function edition(expected: string, callout: boolean) {
    assert.equal(digest(base + '.mp4'), expected);
    const edit = read(base + '.json');
    assert.deepEqual(edit, streakEdit(true, true));
    return {
        ...edit,
        baseline: expected,
        ...(callout ? { missHeadlineAt: 33.4 } : {}),
        reaction: { role: 'Claude', from: 28, to: callout ? 34.85 : 36, fps: 12, staged: true },
    };
}

export function renderPond(path: string, expected: string) {
    const edit = edition(expected, path.endsWith('word-pond-call'));
    execFileSync(
        blender,
        ['-b', '--factory-startup', '-t', '4', '--python-exit-code', '1', '-P', 'studio/pond.py'],
        { windowsHide: true, timeout: 240000, env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) } },
    );
    for (let i = 0; i < 96; i++) assert(existsSync(folder + String(i).padStart(4, '0') + '.jpg'));
    composePond(path, edit);
}

export function composePond(path: string, edit: ReturnType<typeof edition>) {
    const { events, line } = orbitSubtitles();
    line(0, 8, 'Title', '{\\an5\\pos(805,420)}CLAUDE');
    const endFrame = Math.round(edit.reaction.to * 20);
    if (edit.missHeadlineAt) {
        line(0, 5.4, 'Title', '{\\an5\\pos(325,113)\\fs32}BLUE CAN WIN');
        line(5.4, 6.85, 'Title', '{\\an5\\pos(325,113)\\fs40}ROUND   /   MISS');
    }
    writeFileSync(folder + 'label.ass', events.join('\n'));
    const graph = [
        '[0:v]fps=20,split=3[start][copy][end]',
        '[start]trim=end_frame=560,setpts=PTS-STARTPTS,setsar=1[lead]',
        '[end]trim=start_frame=' + endFrame + ',setpts=PTS-STARTPTS,setsar=1[tail]',
        '[copy]trim=start_frame=560:end_frame=' + endFrame + ',setpts=PTS-STARTPTS,split=2[master][art]',
        '[art]crop=960:366:0:84,scale=650:248,setsar=1,pad=650:366:0:58:0x0f2637[cards]',
        '[1:v]fps=20,scale=310:366,setsar=1[face]',
        '[cards][face]hstack=shortest=1,pad=960:540:0:84,ass=' +
            folder +
            'label.ass,crop=960:366:0:84,setpts=PTS-STARTPTS[panel]',
        '[master][panel]overlay=0:84:eof_action=repeat,setsar=1[insert]',
        '[lead][insert][tail]concat=n=3:v=1:a=0,settb=1/20,setpts=N[video]',
    ];
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        '-filter_complex',
        graph.join(';'),
        '-map',
        '[video]',
        '-map',
        '0:a',
        '-r',
        '20',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        path + '.mp4',
    );
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}

export function verifyPond(path: string, expected: string) {
    const edit = edition(expected, path.endsWith('word-pond-call'));
    assert.deepEqual(read(path + '.json'), edit);
    const audio = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(path).equals(audio(base)));
    const frameCount = (stem: string) =>
        ff('-i', stem + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length;
    assert.equal(frameCount(path), frameCount(base), 'The pond cut shifted the ending');
    const panel = (stem: string) =>
        ff(
            '-ss',
            '33',
            '-i',
            stem + '.mp4',
            '-frames:v',
            '1',
            '-vf',
            'crop=310:366:650:84,scale=32:32',
            '-pix_fmt',
            'gray',
            '-f',
            'rawvideo',
            '-',
        );
    const before = panel(base),
        after = panel(path);
    assert.equal(after.length, 1024);
    assert(after.reduce((sum, v, i) => sum + Math.abs(v - before[i]), 0) > 1024 * 10);
}
