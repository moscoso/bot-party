import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ff } from './studio-claims.ts';
import { verifyDiscard } from './studio-discard.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';

const root = 'exports/studio/';
const base = root + 'match/discard-verdict';

const voice = 'a44ea4023286182af0787464';
const audio = 'data/voice/' + voice + '.mp3';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const cutFrame = 832;
const cut = cutFrame / 24;
const duration = 4.5;

type Game = Parameters<typeof verifyDiscard>[1];
export function nominationEdit(game: Game, wide = false) {
    const report = read(root + 'cycles/discard-verdict/report.json');
    assert.equal(digest(base + '.mp4'), report.sha256);
    const film = read(base + '.json');
    assert.equal(report.source, film.source);
    verifyDiscard(film, game);
    const visible = game.events.filter((e) => e.visibility.scope === 'public');
    const speech = visible.find((e) => e.seq === 42 && e.type === 'player.spoke')?.data;
    const tally = visible.find((e) => e.seq === 83 && e.type === 'vote.tallied')?.data;
    assert(speech && tally);
    assert.deepEqual([speech.playerId, speech.to], ['GPT-1', 'GPT-2']);
    assert.equal(tally.outcome, 'GPT-1 and GPT-2 are elected.');
    assert.deepEqual(tally.counts, { 'Ja!': 7, Nein: 0 });
    const take = read('data/voice/' + voice + '.json');
    assert.equal(take.text, speech.text);
    const text = take.words
        .slice(0, 7)
        .map((word: { text: string }) => word.text)
        .join(' ');
    assert.equal(text, 'I’m nominating GPT-2 for a first-round government.');
    assert(take.words[6].endMs < 4000 && take.words[7].startMs > duration * 1000);
    const seat = game.seats.find((s) => s.id === speech.playerId);
    assert(seat && seat.model === 'gpt-6-luna');
    const shift = (cue: { start: number }) =>
        cue.start >= cut - 0.02 ? { ...cue, start: cue.start + duration } : cue;
    const timeline = film.timeline.map(shift);
    assert.equal(timeline[3].seq, 407);
    timeline.splice(3, 0, {
        seq: 42,
        id: voice,
        start: cut,
        duration,
        playerId: seat.id,
        model: seat.model,
        text,
        words: take.words.slice(0, 7),
    });
    return {
        ...film,
        clock: film.clock + duration,
        timeline,
        commentary: film.commentary.map(shift),
        result: film.result + duration,
        omitted: film.omitted.filter((seq: number) => ![42, 83].includes(seq)),
        references: [...film.references, 42, 83],
        shots: {
            original: film.shots,
            cutFrame,
            frames: 54,
            fps: 12,
            sourceHash: report.sha256,
            voiceHash: digest(audio),
            scriptHash: digest('studio/nomination.py'),
            wide,
        },
        mode:
            film.mode +
            ' Earlier public nomination excerpt inserted after the loyalty claim. Marker handoff and reactions staged. Election result from public tally.',
    };
}

export function renderNomination(path: string, game: Game) {
    const wide = path.endsWith('-names');
    const folder = root + (wide ? 'nomination-names/' : 'nomination/');
    const edit = nominationEdit(game, wide);
    mkdirSync(folder, { recursive: true });
    const pcm = ff('-i', audio, '-t', String(duration), '-ac', '1', '-ar', '12000', '-f', 's16le', '-');
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const levels = Array.from({ length: 54 }, (_, i) => {
        const block = samples.subarray(i * 1000, (i + 1) * 1000);
        return Math.min(255, Math.sqrt(block.reduce((sum, v) => sum + v * v, 0) / block.length) * 0.085);
    });
    assert(Math.max(...levels) > 50);
    writeFileSync(folder + 'levels.bin', Buffer.from(levels));
    execFileSync(
        'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
        [
            '-b',
            '--factory-startup',
            '-t',
            '4',
            '--python-exit-code',
            '1',
            '-P',
            'studio/nomination.py',
            '--',
            ...(wide ? ['--names'] : []),
        ],
        { windowsHide: true, timeout: 180000, env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) } },
    );
    const { events, line } = orbitSubtitles();
    line(0, 2.85, 'Title', 'EARLIER    /    ROUND ONE');
    line(2.85, duration, 'Title', 'ELECTED    /    7 YES    0 NO');
    line(0, duration, 'Title', '{\\an5\\pos(480,434)}GPT-1    /    PUBLIC EXCERPT');
    line(0, duration, 'Line', edit.timeline[3].text);
    writeFileSync(folder + 'title.ass', events.join('\n'));
    const filters = [
        '[0:v]fps=24,split[one][two]',
        '[one]trim=end_frame=' + cutFrame + ',setpts=PTS-STARTPTS,setsar=1[a]',
        '[two]trim=start_frame=' + cutFrame + ',setpts=PTS-STARTPTS,setsar=1[b]',
        '[1:v]fps=24,scale=960:400,pad=960:540:0:10:0x091b22,setsar=1,ass=' + folder + 'title.ass[insert]',
        '[a][insert][b]concat=n=3:v=1:a=0,settb=1/24,setpts=N[v]',
        '[0:a]aresample=48000,aformat=channel_layouts=mono,asplit[l][r]',
        '[l]atrim=end=' + cut + ',asetpts=PTS-STARTPTS[left]',
        '[r]atrim=start=' + cut + ',asetpts=PTS-STARTPTS[right]',
        '[2:a]atrim=duration=4.5,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=mono,afade=t=out:st=' +
            (wide ? '3.86:d=0.09' : '4.2:d=0.25') +
            '[voice]',
        '[left][voice][right]concat=n=3:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        base + '.mp4',
        '-framerate',
        '12',
        '-i',
        folder + '%04d.jpg',
        '-i',
        audio,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[v]',
        '-map',
        '[sound]',
        '-r',
        '24',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        path + '.mp4',
    );
    writeFileSync(path + '.json', JSON.stringify(edit, null, 2));
}

export function verifyNomination(path: string, game: Game) {
    assert.deepEqual(read(path + '.json'), nominationEdit(game, path.endsWith('-names')));
    const frames = (stem: string) =>
        ff('-i', stem + '.mp4', '-vf', 'scale=1:1', '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
            .length;
    assert.equal(frames(path), frames(base) + 108);
}
