import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';
import type { DuelGame } from './studio-duel-search.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const base = 'exports/studio/archive/high-five-rewind';
const folder = 'exports/studio/high-five/listener/';
const blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';

export function listenerTrials(root: string) {
    const dir = join(root, 'cycles', 'high-rewind');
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
            (text: unknown) => typeof text === 'string' && /cards over a live reaction shot/i.test(text),
        )
    )
        return [];
    return [
        {
            id: 'high-listener-panel',
            after: 'high-rewind',
            asset: 'archive/high-listener-panel',
            impact: 70,
            hypothesis:
                'Does seeing the listener react to the second wolf help explain the next ballot while the cards remain readable?',
            story: { source: prior.source },
            baseline: prior.sha256,
        },
    ];
}

function edition(expected: string) {
    const report = read('exports/studio/cycles/high-rewind/report.json');
    assert.equal(digest(base + '.mp4'), expected);
    assert.equal(digest(base + '.json'), report.editHash);
    const edit = read(base + '.json');
    assert.equal(edit.segments[0][2], 364 / 24);
    assert.equal(edit.segments[1][2], 7);
    return {
        ...edit,
        baseline: expected,
        listener: { role: 'Claude-1', from: 364 / 24, to: 532 / 24, fps: 12, staged: true },
    };
}

export function renderListener(path: string, expected: string) {
    const edit = edition(expected);
    execFileSync(
        blender,
        ['-b', '--factory-startup', '-t', '4', '--python-exit-code', '1', '-P', 'studio/listener.py'],
        { windowsHide: true, timeout: 240000, env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) } },
    );
    for (let i = 0; i < 84; i++) assert(existsSync(folder + String(i).padStart(4, '0') + '.jpg'));
    composeListener(path, edit);
}

export function composeListener(path: string, edit: ReturnType<typeof edition>) {
    const { events, line } = orbitSubtitles();
    line(0, 7, 'Title', '{\\an5\\pos(792,344)}CLAUDE-1');
    writeFileSync(folder + 'label.ass', events.join('\n'));
    const graph = [
        '[0:v]fps=24,split=3[start][copy][end]',
        '[start]trim=end_frame=364,setpts=PTS-STARTPTS,setsar=1[lead]',
        '[end]trim=start_frame=532,setpts=PTS-STARTPTS,setsar=1[tail]',
        '[copy]trim=start_frame=364:end_frame=532,setpts=PTS-STARTPTS,split=2[master][art]',
        '[art]crop=708:320:126:50,scale=624:282,setsar=1,pad=624:320:0:19:0x0f2637[cards]',
        '[1:v]fps=24,scale=336:320,setsar=1[face]',
        '[cards][face]hstack=shortest=1,pad=960:540:0:50,ass=' +
            folder +
            'label.ass,crop=960:320:0:50,setpts=PTS-STARTPTS[panel]',
        '[master][panel]overlay=0:50:eof_action=repeat,setsar=1[insert]',
        '[lead][insert][tail]concat=n=3:v=1:a=0,settb=1/24,setpts=N[video]',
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
        '24',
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

export function verifyListener(path: string, expected: string, game: DuelGame) {
    const edit = edition(expected);
    assert.deepEqual(read(path + '.json'), edit);
    assert.equal(game.id, edit.source);
    for (const cue of edit.timeline) {
        if (!cue.seq) {
            assert.equal(cue.role, 'Host');
            continue;
        }
        const event = game.events.find((e) => e.seq === cue.seq && e.visibility.scope === 'public');
        assert(event);
        assert.equal(event.data.playerId ?? event.data.voterId, cue.role);
        assert((event.data.text ?? event.data.reason)?.includes(cue.text));
    }
    const audio = (stem: string) => ff('-i', stem + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(path).equals(audio(base)));
    const frameCount = (stem: string) =>
        ff('-i',stem+'.mp4','-vf','scale=1:1','-vsync','0','-pix_fmt','gray','-f','rawvideo','-').length;
    assert.equal(frameCount(path), frameCount(base), 'The listener cut shifted the ending');
    const panel = (stem: string) =>
        ff(
            '-ss',
            '19',
            '-i',
            stem + '.mp4',
            '-frames:v',
            '1',
            '-vf',
            'crop=336:320:624:50,scale=32:32',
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
