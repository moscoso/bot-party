import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { ff } from './studio-claims.ts';
import { orbitSubtitles } from './studio-orbit-release.ts';

const root = 'exports/studio/';
const fps = 10;
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
interface Line {
    speaker: string;
    t: number;
    duration: number;
    offset: number;
    words: Word[];
    seq: number;
    text: string;
}
interface Side {
    name: string;
    role: string;
    model: string;
    reveal: number;
    votes: { voter: string; seq: number }[];
}
interface Film {
    source: string;
    clock: number;
    ballotAt: number;
    sides: Side[];
    timeline: Line[];
    result: { outcome: string; teams: string[] };
    selection: { tally: number };
}
const seconds = (cue: Line, w: Word) => cue.t + w.startMs / 1000 - cue.offset;

export function claims(film: Film) {
    return film.sides.map((side) => {
        const cue = film.timeline.find((c) => c.speaker === side.name && /\bI[’']m (?:the )?Seer\b/i.test(c.text));
        if (!cue) return null;
        const word = cue.words.find((w) => /^seer\b/i.test(w.text));
        return word ? seconds(cue, word) + 0.13 : null;
    });
}

export function courtEdit(parent: string, wide = false) {
    assert(/^cross-[a-f0-9]{8}-called$/.test(parent));
    const report = read(root + 'cycles/' + parent + '/report.json');
    assert.equal(report.asset, 'archive/' + parent);
    const path = root + report.asset;
    const film: Film = read(path + '.json');
    assert.equal(report.sha256, digest(path + '.mp4'));
    assert.equal(film.source, report.source);
    assert(film.clock <= 48 && film.sides.length === 2);
    const game = read('data/games/' + film.source + '.json');
    const event = (seq: number) =>
        game.events.find(
            (e: { visibility: { scope: string }; seq: number }) =>
                e.visibility.scope === 'public' && e.seq === seq,
        );
    for (const cue of film.timeline) {
        const speech = event(cue.seq);
        assert.equal(speech.type, 'player.spoke');
        assert.equal(speech.data.playerId, cue.speaker);
        assert(speech.data.text.includes(cue.text));
    }
    const claimTimes = claims(film);
    if (claimTimes.every((time) => time !== null)) {
        const deck = event(10).data.entries.find((entry: { key: string }) => entry.key === 'deck').value;
        assert.equal(deck, 'Werewolf ×2, Seer, Robber, Troublemaker, Villager, Insomniac');
    }
    const cast = film.sides.map((side, i) => {
        const role = event(side.reveal);
        assert.equal(role.type, 'player.revealed');
        assert.equal(role.data.playerId, side.name);
        assert.equal(role.data.role, side.role);
        assert.equal(event(film.selection.tally).data.counts[side.name], side.votes.length);
        for (const vote of side.votes) {
            const ballot = event(vote.seq);
            assert.equal(ballot.type, 'vote.cast');
            assert.equal(ballot.data.voterId, vote.voter);
            assert.equal(ballot.data.choice, side.name);
        }
        const dealt = role.data.detail?.match(/^dealt (\w+)$/)?.[1];
        return {
            name: side.name,
            role: side.role,
            dealt: dealt ?? null,
            at: claimTimes[i] ?? film.ballotAt,
            front: claimTimes[i] === null ? side.votes.length + ' VOTES' : 'SAYS SEER',
        };
    });
    return {
        ...film,
        fps,
        cast,
        baseline: parent,
        ...(wide ? { wide: true } : {}),
        baselineHash: report.sha256,
        mode: 'Recorded public excerpts with synthetic voices, editorial gestures, simultaneous ballot totals and public role reveal.',
    };
}

type Court = ReturnType<typeof courtEdit>;
export function directCourt(edit: Court, index: number, pcm: Buffer) {
    const t = index / fps;
    const ease = (start: number, length = 0.38) => {
        const u = Math.max(0, Math.min(1, (t - start) / length));
        return u * u * (3 - 2 * u);
    };
    const beat = (a: number, b: number, d = 0.32) => ease(a, d) - ease(b, d);
    const cue = edit.timeline.filter((c) => c.t <= t).at(-1) ?? edit.timeline[0];
    const age = t - cue.t;
    const ballot = edit.ballotAt;
    const reveal = ballot + 3;
    const speaker = edit.sides.findIndex((s) => s.name === cue.speaker);
    const emphases = cue.words.filter((w) =>
        /^(werewolf|seer|vote|lying|swapped|wolf|right|claim|night)\b/i.test(w.text),
    );
    const accent = Math.max(0, ...emphases.map((w) => beat(seconds(cue, w) - 0.22, seconds(cue, w) + 0.24, 0.26)));
    let energy = 0;
    for (let i = index * 800; i < Math.min(pcm.length / 2, (index + 1) * 800); i++)
        energy += pcm.readInt16LE(i * 2) ** 2;
    const voice = Math.min(1, Math.sqrt(energy / 800) / 4600);
    const actors = edit.cast.map((actor, i) => {
        const sign = i ? -1 : 1;
        const talking = speaker === i && age >= 0 && age < cue.duration;
        const attack = Number(talking) * accent;
        const hear = Number(!talking && t < ballot) * accent;
        const other = edit.cast[1 - i];
        const shock = beat(other.at + 0.12, other.at + 0.74, 0.24);
        const claim = beat(actor.at - 0.35, actor.at + 0.42);
        const down = beat(ballot - 0.1, ballot + 1.7) + beat(reveal - 0.25, reveal + 0.62);
        const eliminated = edit.result.outcome.split(/\s+/).includes(actor.name);
        const loss = eliminated ? ease(ballot + 0.49 + i * 0.18) : 0;
        const victory = edit.result.teams.includes(actor.role === 'Werewolf' ? 'werewolf' : 'village')
            ? ease(reveal + 0.5 + i * 0.22)
            : 0;
        const blink = Math.pow(Math.max(0, Math.cos(t * 2.13 + i * 1.8)), 110);
        const speak = Number(talking) * voice;
        const nod = Number(talking) * Math.sin(age * 5) * 0.046;
        return {
            yaw: sign * (0.51 + 0.13 * hear - 0.37 * down - 0.24 * loss - 0.32 * victory),
            shift: sign * (0.13 * attack - 0.13 * shock + 0.025 * Math.sin(t * 1.7)),
            look: sign * (0.058 + 0.026 * hear - 0.062 * down),
            pitch: nod + 0.19 * down + 0.11 * loss - 0.12 * victory - 0.11 * shock,
            lean: 0.16 * attack + 0.08 * Number(talking) - 0.17 * shock - 0.1 * loss,
            roll: sign * (0.04 * Math.sin(t * 2.9) + 0.14 * hear - 0.2 * shock + 0.19 * loss - 0.13 * victory),
            bob: 0.014 * Math.sin(3 * t + i) + 0.035 * speak + 0.08 * shock - 0.105 * loss + 0.13 * victory,
            eyes: (1 - 0.92 * blink) * (1 + 0.39 * shock - 0.24 * attack),
            raise: 0.048 * shock + 0.027 * hear,
            angle: -0.32 * attack + 0.28 * loss - 0.15 * hear,
            speech: speak + 0.34 * shock,
            smile: 0.014 - 0.058 * loss + 0.096 * victory - 0.04 * hear,
            inner: Math.max(
                0.89 * claim,
                0.69 * attack,
                0.77 * beat(ballot + 0.38, ballot + 1.34),
                0.86 * victory,
            ),
            outer: Math.max(0.64 * shock, 0.48 * attack, 0.71 * loss * (1 - victory), 0.68 * victory),
            board: ease(actor.at, 0.29),
            flip: ease(reveal - 0.31, 0.62),
        };
    });
    const close =
        !(edit.wide && speaker === 1) &&
        age > 2.2 &&
        age < cue.duration - 1.1 &&
        t < ballot &&
        cue.duration > 6 &&
        age < 6.15;
    const x = speaker === 0 ? -1 : 1;
    const showPlates = edit.cast.some((c) => c.dealt);
    const camera = close
        ? [-0.35 * x, -4.39 + 0.29 * ease(cue.t + 2.2, 4), 1.75]
        : [
              0.47 * Math.sin(t * 0.39),
              showPlates ? -7.36 + 0.17 * Math.sin(t * 0.47) : -6.12 + 0.43 * Math.sin(t * 0.47),
              2.06,
          ];
    const aim = close ? [0.95 * x, 0, 1.17] : [0, 0, 0.91];
    return { actors, camera, aim };
}

export function prepareCourt(parent: string, wide = false) {
    const edit = courtEdit(parent, wide);
    const pcm = ff(
        '-i',
        root + 'archive/' + parent + '.mp4',
        '-vn',
        '-ac',
        '1',
        '-ar',
        '8000',
        '-f',
        's16le',
        '-',
    );
    const frames = Array.from({ length: Math.ceil(edit.clock * fps) }, (_, i) => directCourt(edit, i, pcm));
    const direction = JSON.stringify({ cast: edit.cast, frames });
    const key = createHash('sha256')
        .update(direction)
        .update(digest('studio/night-court.py'))
        .update(digest('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'night-court/' + key;
    mkdirSync(folder, { recursive: true });
    if (wide) {
        const base = prepareCourt(parent);
        const prior = read(base.folder + '/direction.json');
        // Matching camera and actor instructions share a frame, including the
        // original render noise. Scene code is part of both cache keys.
        for (const [i, frame] of frames.entries()) {
            const suffix = '/' + String(i).padStart(4, '0') + '.jpg';
            if (
                !existsSync(folder + suffix) &&
                existsSync(base.folder + suffix) &&
                JSON.stringify(prior.frames[i]) === JSON.stringify(frame)
            )
                copyFileSync(base.folder + suffix, folder + suffix);
        }
    }
    writeFileSync(folder + '/direction.json', direction);
    return { folder, edit, frames: frames.length };
}
export function shootCourt(parent: string, wide = false) {
    const job = prepareCourt(parent, wide);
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
            'studio/night-court.py',
            '--',
            job.folder,
        ],
        { timeout: 420000, windowsHide: true, maxBuffer: 16000000 },
    );
    return job;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) shootCourt(process.argv[2]);

export function courtTrials(directory: string) {
    const stages = [];
    const cycles = directory + '/cycles/';
    // Require observed shortcomings in a reviewed edit. Limit this preview to
    // the two mechanisms we can illustrate faithfully with the existing props.
    for (const parent of ['cross-41f6cde4-called', 'cross-216836d8-called']) {
        const folder = cycles + parent + '/';
        if (!existsSync(folder + 'producer.json') || !existsSync(folder + 'report.json')) continue;
        const note = read(folder + 'producer.json');
        const report = read(folder + 'report.json');
        if (
            note.role !== 'producer' ||
            !note.hash ||
            note.hash !== report.sha256 ||
            !(note.scores?.acting <= 2) ||
            !note.recommendations?.some((s: string) => /starting role and final card/i.test(s))
        )
            continue;
        const id = parent.replace('cross-', 'court-').replace('-called', '');
        stages.push({
            id,
            asset: 'archive/' + id,
            after: parent,
            impact: 65,
            story: { source: report.source },
            hypothesis:
                'Can a physical flip distinguish claims from revealed cards? Preserve the vote and matched soundtrack.',
        });
    }
    const reviewed = cycles + 'court-41f6cde4/';
    if (existsSync(reviewed + 'producer.json') && existsSync(reviewed + 'report.json')) {
        const note = read(reviewed + 'producer.json'),
            report = read(reviewed + 'report.json');
        if (
            note.role === 'producer' &&
            note.hash &&
            note.hash === report.sha256 &&
            note.recommendations?.some((s: string) => /hold the wide/i.test(s))
        )
            stages.push({
                id: 'court-41f6cde4-wide',
                asset: 'archive/court-41f6cde4-wide',
                after: 'cross-41f6cde4-called',
                story: { source: report.source },
                impact: 67,
                hypothesis: 'Hold both Seer claims on screen and name the two outside voters.',
            });
    }
    return stages;
}

function subtitles(edit: Court) {
    const { line, events } = orbitSubtitles();
    const [left, right] = edit.sides;
    const ballot = edit.ballotAt;
    const reveal = ballot + 3;
    const count = (p: Side) => p.name + '   ' + p.votes.length;
    const names = edit.sides.map((s) => s.name + '   /   ' + s.model.toUpperCase()).join('        VS        ');
    const dual = edit.cast.every((c) => c.front === 'SAYS SEER');
    line(0, Math.min(4, ballot), 'Title', names);
    if (dual) {
        line(4, 9.3, 'Title', 'THE SEER CAN CHECK ONE PLAYER AT NIGHT');
        line(9.3, 11.35, 'Title', names);
        line(11.35, 25.1, 'Title', 'TWO CLAIMS     /     ONLY ONE SEER');
        line(25.1, ballot, 'Title', 'NIGHT ORDER      1   SEER LOOKS      2   CARDS CAN MOVE');
    } else {
        line(4, ballot, 'Title', 'A SEER CAN CHECK A CARD BEFORE IT MOVES');
    }
    line(
        ballot,
        reveal,
        'Title',
        (edit.wide ? 'TIE   /   BOTH DIE     •     ' : 'VOTES AGAINST      /      ') +
            count(left) +
            '       •       ' +
            count(right),
    );
    line(
        reveal,
        edit.clock,
        'Title',
        'FINAL CARDS     /     ' + edit.result.teams.join(' + ').toUpperCase() + ' TEAM WINS',
    );
    for (const cue of edit.timeline) {
        assert(!/[{}\\\r\n]/.test(cue.text));
        let group: Word[] = [];
        for (const [n, word] of cue.words.entries()) {
            group.push(word);
            const next = cue.words[n + 1];
            const phrase = group.map((w) => w.text).join(' ');
            if (next && phrase.length + next.text.length < 49 && !(phrase.length > 16 && /[.!?]$/.test(word.text)))
                continue;
            const start = group[0] === cue.words[0] ? cue.t : seconds(cue, group[0]) - 0.07;
            const stop = next ? seconds(cue, next) - 0.07 : cue.t + cue.duration;
            line(start, stop, 'Line', cue.speaker + '    /    ' + phrase);
            group = [];
        }
    }
    if (edit.wide) {
        const external = (p: Side) => p.votes.find((v) => v.voter !== left.name && v.voter !== right.name)!.voter;
        line(
            ballot,
            reveal,
            'Line',
            external(left) +
                ' voted for ' +
                left.name +
                '     /     ' +
                external(right) +
                ' voted for ' +
                right.name,
        );
    } else
        line(
            ballot,
            reveal,
            'Line',
            edit.result.outcome + (left.votes.length === right.votes.length ? '   /   tie for most votes' : ''),
        );
    const moved = edit.cast.find((c) => c.dealt);
    line(
        reveal,
        edit.clock,
        'Line',
        moved
            ? moved.name + ' started as ' + moved.dealt + ' and ended as ' + moved.role + '.'
            : 'The wolf and the real Seer both die.',
    );
    return events.join('\n') + '\n';
}

export function renderCourt(parent: string, output: string) {
    const wide = output.endsWith('-wide');
    const job = prepareCourt(parent, wide);
    const { folder, edit, frames } = job;
    if (
        Array.from({ length: frames }, (_, i) => i).some(
            (i) => !existsSync(folder + '/' + String(i).padStart(4, '0') + '.jpg'),
        )
    )
        shootCourt(parent, wide);
    for (let i = 0; i < frames; i++) assert(existsSync(folder + '/' + String(i).padStart(4, '0') + '.jpg'));
    const titles = folder + '/titles.ass';
    writeFileSync(titles, subtitles(edit));
    // Reserve the top and bottom for identity, the night rule, and verbatim speech.
    const crop = edit.cast.some((c) => c.dealt) ? '' : 'crop=768:328:0:0,';
    ff(
        '-framerate',
        String(fps),
        '-i',
        folder + '/%04d.jpg',
        '-i',
        root + 'archive/' + parent + '.mp4',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-vf',
        crop + 'scale=960:-2,format=yuv420p,pad=960:576:0:58:0x0f141d,ass=' + titles,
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
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

// Keep the ballot and every other performance fixed. The only new speech is a public reaction.
const replyVoice = '9494e96283ae102f76900554';
const original = 'cross-41f6cde4-called';
const spliceAt = 38.4;
const extra = 4.8;
export function replyEdit() {
    const base = courtEdit(original, true);
    const voice = read('data/voice/' + replyVoice + '.json');
    const game = read('data/games/' + base.source + '.json');
    const event = game.events.find((e: { seq: number }) => e.seq === 123);
    assert.equal(event.visibility.scope, 'public');
    assert.equal(event.type, 'player.reacted');
    assert.equal(event.data.playerId, 'Claude-1');
    assert.equal(event.data.to, 'GPT-1');
    assert.equal(event.data.text, voice.text);
    assert.equal(voice.id, replyVoice);
    assert.equal(base.timeline.at(-1)?.seq, 118);
    assert(voice.durationMs / 1000 < extra);
    const reply = {
        speaker: event.data.playerId as string,
        t: spliceAt,
        duration: voice.durationMs / 1000,
        offset: 0,
        words: voice.words as Word[],
        seq: 123,
        id: voice.id as string,
        text: voice.text as string,
    };
    const host = (base as Court & { host: { t: number }[] }).host;
    return {
        ...base,
        clock: base.clock + extra,
        ballotAt: base.ballotAt + extra,
        host: host.map((h) => ({ ...h, t: h.t + extra })),
        timeline: [...base.timeline, reply],
        pickup: { seq: 123, voiceHash: digest('data/voice/' + replyVoice + '.mp3'), at: spliceAt, extra },
    };
}

export function renderReply(output: string) {
    const edit = replyEdit();
    const prior = read(root + 'cycles/court-41f6cde4-wide/report.json');
    const movie = root + 'archive/court-41f6cde4-wide.mp4';
    assert.equal(digest(movie), prior.sha256);
    const voice = 'data/voice/' + replyVoice + '.mp3';
    const pcm = ff('-i', voice, '-ar', '8000', '-ac', '1', '-f', 's16le', '-');
    const cue = edit.timeline.at(-1)!;
    // Local clock for the new close-up. Both claim boards are already raised.
    const pickup = {
        ...edit,
        cast: edit.cast.map((actor) => ({ ...actor, at: -5 })),
        timeline: [{ ...cue, t: 0 }],
    };
    const frames = Array.from({ length: Math.round(extra * fps) }, (_, i) => {
        const frame = directCourt(pickup, i, pcm);
        const [listener, speaker] = frame.actors;
        const t = i / fps;
        const stress = Math.exp(-(((t - 3.18) / 0.42) ** 2));
        const pause = Math.exp(-(((t - 2.38) / 0.34) ** 2));
        speaker.inner = Math.max(speaker.inner, stress * 0.85);
        speaker.roll += pause * 0.21;
        speaker.raise += 0.06 * pause;
        speaker.lean += 0.15 * stress;
        listener.lean -= 0.13 * stress;
        listener.eyes *= 1 - 0.35 * stress;
        frame.camera = [-0.35, -4.95 + 0.14 * t, 1.65];
        frame.aim = [0.86, 0, 1.13];
        return frame;
    });
    const direction = JSON.stringify({ cast: edit.cast, frames });
    const key = createHash('sha256')
        .update(direction)
        .update(digest('studio/night-court.py'))
        .update(digest('studio/discard-stage.py'))
        .digest('hex')
        .slice(0, 16);
    const folder = root + 'night-court/' + key;
    mkdirSync(folder, { recursive: true });
    writeFileSync(folder + '/direction.json', direction);
    const image = (dir: string, i: number) => dir + '/' + String(i).padStart(4, '0') + '.jpg';
    if (frames.some((_, i) => !existsSync(image(folder, i)))) {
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
                'studio/night-court.py',
                '--',
                folder,
            ],
            { timeout: 420000, windowsHide: true, maxBuffer: 16000000 },
        );
    }
    const titles = folder + '/reply.ass';
    writeFileSync(titles, subtitles(edit));
    const crop = edit.cast.some((c) => c.dealt) ? '' : 'crop=768:328:0:0,';
    const split = Math.round(spliceAt * fps);
    const filters = [
        '[0:v]split=2[a][b]',
        '[a]trim=end_frame=' + split + ',setpts=PTS-STARTPTS[first]',
        '[b]trim=start_frame=' + split + ',setpts=PTS-STARTPTS[last]',
        '[1:v]setpts=PTS+' +
            spliceAt +
            '/TB,' +
            crop +
            'scale=960:-2,format=yuv420p,pad=960:576:0:58:0x0f141d,ass=' +
            titles +
            ',setsar=1,setpts=PTS-STARTPTS[insert]',
        '[first][insert][last]concat=n=3:v=1:a=0[video]',
        '[2:a]asplit=2[c][d]',
        '[c]atrim=end=' + spliceAt + ',asetpts=PTS-STARTPTS[intro]',
        '[d]atrim=start=' + spliceAt + ',asetpts=PTS-STARTPTS[ending]',
        '[3:a]apad,atrim=duration=' + extra + ',asetpts=PTS-STARTPTS[response]',
        '[intro][response][ending]concat=n=3:v=0:a=1[sound]',
    ];
    ff(
        '-i',
        movie,
        '-framerate',
        '10',
        '-i',
        folder + '/%04d.jpg',
        '-i',
        root + 'archive/' + original + '.mp4',
        '-i',
        voice,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-r',
        '10',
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
        output + '.mp4',
    );
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}

// The burned-in captions change at 14.53 and 32.62. Cut on the preceding frame boundary.
export function briskEdit() {
    const base = replyEdit();
    const report = read(root + 'cycles/court-reply/report.json');
    assert.equal(report.sha256, digest(root + 'archive/court-reply.mp4'));
    const spans = [
        [0, 14.5],
        [25.1, 32.6],
        [38.4, 51],
    ];
    const timeline = base.timeline.map((cue, index) => {
        const [start, end] = spans[Math.max(0, index - 1)];
        const removed = [0, 0, 10.6, 16.4][index];
        const words = cue.words.filter((w) => seconds(cue, w) >= start && seconds(cue, w) < end);
        const last = words.at(-1)!;
        assert(seconds(cue, last) + (last.endMs - last.startMs) / 1000 <= end);
        const text = words.map((w) => w.text).join(' ');
        assert(cue.text.startsWith(text));
        return { ...cue, words, text, t: cue.t - removed, duration: Math.min(end - cue.t, cue.duration) };
    });
    return {
        ...base,
        timeline,
        clock: base.clock - 16.4,
        ballotAt: base.ballotAt - 16.4,
        host: base.host.map((h) => ({ ...h, t: h.t - 16.4 })),
        pickup: { ...base.pickup, at: 22 },
        mode: 'Condensed public excerpts with staged action and synthetic voices. Host commentary after the vote.',
        spans,
        parentHash: report.sha256,
    };
}

export function renderBrisk(output: string) {
    const edit = briskEdit();
    const filters = edit.spans.flatMap(([start, end], i) => [
        '[0:v]trim=start=' + start + ':end=' + end + ',setpts=PTS-STARTPTS[v' + i + ']',
        '[0:a]atrim=start=' + start + ':end=' + end + ',asetpts=PTS-STARTPTS[a' + i + ']',
    ]);
    filters.push('[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[video][sound]');
    ff(
        '-i',
        root + 'archive/court-reply.mp4',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[video]',
        '-map',
        '[sound]',
        '-r',
        '10',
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
