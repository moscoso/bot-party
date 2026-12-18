import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

interface Take {
    role: string;
    text: string;
    file: string;
    gap: number;
    duration: number;
}
interface Cue extends Take {
    seq: number;
    start: number;
}
interface Film {
    receipts?: (Take & { start: number })[];
    objection?: string;
    timeline: Cue[];
    fps: number;
    clock: number;
    source: string;
    mode: string;
    references: number[];
}
interface Replay {
    events: {
        seq: number;
        type: string;
        visibility: { scope: string };
        data: {
            playerId?: string;
            voterId?: string;
            text?: string;
            role?: string;
            ja?: string[];
            nein?: string[];
            chancellor?: string;
            president?: string;
            reason?: string;
        };
    }[];
}
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const normalize = (text: string) =>
    text
        .toLowerCase()
        .replaceAll('claude-2', 'claude two')
        .replace(/[^a-z]/g, '');

export function verifyOutfit(film: Film, game: Replay) {
    const script = read('studio/outfit.json');
    assert.equal(film.source, script.source);
    assert.deepEqual(
        film.timeline.map((c) => c.seq),
        script.events,
    );
    const visible = game.events.filter((e) => e.visibility.scope === 'public');
    function at(seq: number, type: string) {
        const event = visible.find((e) => e.seq === seq && e.type === type);
        assert(event);
        return event.data;
    }
    film.timeline.forEach((cue, i) => {
        assert.deepEqual([cue.role, cue.text], script.lines[i].slice(0, 2));
        if (i >= 5) return;
        const speech = at(cue.seq, i === 4 ? 'player.reacted' : 'player.spoke');
        assert.equal(speech.playerId, cue.role);
        assert(normalize(speech.text!).includes(normalize(cue.text)));
    });
    const result = at(644, 'secret-hitler.government');
    if (film.receipts) {
        const peek = at(509, 'player.spoke');
        const draw = at(580, 'player.spoke');
        assert.equal(peek.playerId, 'Claude-2');
        assert.equal(draw.playerId, 'GPT-2');
        assert.match(peek.text!, /^Red, red, blue\./);
        assert.match(draw.text!, /^I drew FFL,/);
        assert.equal(normalize(film.receipts[0].text), normalize(at(641, 'vote.cast').reason!));
        assert.deepEqual(
            film.receipts.map((c) => [c.role, c.text]),
            read('studio/receipts.json').lines.map((line: string[]) => line.slice(0, 2)),
        );
        assert.deepEqual(
            film.receipts.map(({ start, ...take }) => take),
            read('exports/studio/receipts/takes.json').takes,
        );
        for (const take of film.receipts) assert.match(take.file, /^[a-f0-9]{16}\.wav$/);
    }
    if (film.objection) {
        const ballot = at(641, 'vote.cast');
        assert.equal(ballot.voterId, 'GPT-2');
        assert.equal(ballot.reason, film.objection);
    }
    film.timeline.forEach((cue, index) => {
        const folder = film.objection && index !== 5 ? 'outfit-radio' : 'outfit';
        const original = read('exports/studio/' + folder + '/takes.json').takes[index];
        assert.equal(cue.file, original.file);
        assert.equal(cue.text, original.text);
    });
    assert.deepEqual(
        [result.president, result.chancellor, result.ja, result.nein],
        ['Claude-3', 'Claude-2', ['Claude-1', 'GPT-1', 'Claude-2', 'Claude-3'], ['GPT-2']],
    );
    for (const [seq, id, role] of [
        [657, 'Claude-2', 'Hitler'],
        [659, 'Claude-3', 'Fascist'],
    ] as const) {
        const reveal = at(seq, 'player.revealed');
        assert.deepEqual([reveal.playerId, reveal.role], [id, role]);
    }
    assert.equal(at(661, 'game.ended').reason, 'Hitler (Claude-2) was elected Chancellor');
}

export function stageOutfit(asset: string) {
    const script = read('studio/outfit.json');
    const takes: Take[] = read('exports/studio/outfit/takes.json').takes;
    const audio: Buffer[] = [];
    const rate = 44100;
    let samples = 0;
    function silence(seconds: number) {
        const length = Math.round(seconds * rate);
        audio.push(Buffer.alloc(length * 4));
        samples += length;
    }
    silence(0.15);
    const objection = asset.endsWith('-radio') ? 'Claude-2’s peek contradicts my next draw; too risky.' : undefined;
    const timeline = takes.map((baseline, index) => {
        const folder = objection && index !== 5 ? 'outfit-radio' : 'outfit';
        const take: Take = folder === 'outfit' ? baseline : read('exports/studio/outfit-radio/takes.json').takes[index];
        assert.match(take.file, /^[a-f0-9]{16}\.wav$/);
        const start = samples / rate;
        const raw = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                'exports/studio/' + folder + '/' + take.file,
                '-ar',
                String(rate),
                '-ac',
                '1',
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 4000000 },
        );
        const data = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
        const peak = data.reduce((high, sample) => Math.max(high, Math.abs(sample)), 0);
        assert(peak > 0.01);
        for (let j = 0; j < data.length; j++) data[j] *= 0.79 / peak;
        audio.push(raw);
        samples += data.length;
        silence(take.gap);
        if (objection && index === 4) silence(3.25);
        return { ...take, start, seq: script.events[index] };
    });
    const film = {
        objection,
        source: script.source,
        timeline,
        fps: 24,
        clock: samples / rate,
        mode: 'Selected public excerpts and reaction performed with local voices. Host commentary after the warning. Staged campaign imagery.',
        references: [...script.events, 644, 661, ...(objection ? [641] : [])],
    };
    verifyOutfit(film, read('data/games/' + script.source + '.json'));
    writeFileSync('exports/studio/' + asset + '.f32', Buffer.concat(audio));
    writeFileSync('exports/studio/' + asset + '.json', JSON.stringify(film, null, 2));
    return film;
}

export function drawOutfit(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const i = Math.max(0, film.timeline.filter((c) => c.start <= time).length - 1);
    const cue = film.timeline[i];
    const age = time - cue.start;
    const paper = '#fff1ce',
        ink = '#111727',
        red = '#ef543f',
        blue = '#488fff';
    const reveal = time - film.timeline[6].start;
    const accent = reveal >= 0 ? red : blue;
    function polygon(color: string, ...points: number[]) {
        ctx.beginPath();
        ctx.fillStyle = color;
        for (let p = 0; p < points.length; p += 2) ctx.lineTo(points[p], points[p + 1]);
        ctx.closePath();
        ctx.fill();
    }
    function label(text: string, x: number, y: number, size: number, color = paper, width = 900) {
        ctx.font = '900 ' + size + 'px Arial';
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, width);
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 960, 540);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 50, 960, 323);
    ctx.clip();
    ctx.translate(198, 202);
    ctx.rotate(time * 0.047);
    for (let ray = 0; ray < 20; ray++) {
        ctx.rotate(Math.PI / 10);
        polygon('#202944', 0, 0, 1200, 0, 1200, 155);
    }
    ctx.restore();
    // The lapels stay blue. The tie gives away the officeholder at the reveal.
    ctx.save();
    ctx.translate(194, 60 + 5 * Math.sin(time * 2));
    polygon(blue, -186, 304, -158, 74, -54, 25, 54, 25, 158, 74, 186, 304);
    polygon(paper, -63, 24, 63, 24, 0, 233);
    polygon('#234a9d', -63, 24, -120, 97, -79, 112, -103, 133, 0, 266, 103, 133, 79, 112, 120, 97, 63, 24, 0, 230);
    ctx.save();
    ctx.rotate(0.05 * Math.sin(time * 3) + 0.36 * Math.sin(Math.max(0, reveal) * 8) * Math.exp(-Math.max(0, reveal)));
    polygon(reveal >= 0 ? red : ink, -21, 42, 21, 42, 9, 74, 23, 162, 0, 195, -23, 162, -9, 74);
    ctx.restore();
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.arc(103, 164, 38, 0, Math.PI * 2);
    ctx.fill();
    label('C2', 103, 175, 32, ink);
    ctx.restore();
    label('SECRET HITLER    /    CLAUDE OPUS 5-5    ×    GPT-6 LUNA', 480, 33, 21);
    const titles = [
        'BLUE SUITS ME',
        'TRUST EARNED',
        'ONE TO GO',
        'CLAUDE-2',
        'ONE DOUBTER',
        'ELECTED',
        'HITLER',
        'BOTH IN ON IT',
    ];
    const details = [
        'Claude-2 plays a Liberal policy',
        'Claude-1 backs Claude-2',
        '4 liberal policies   /   5 to win',
        'Claude-3 nominates Claude-2',
        'GPT-2 votes against them',
        '4 YES     /     1 NO',
        'Claude-2 wins on election',
        'Claude-3 was the Fascist',
    ];
    const voting = film.objection && i === 4 && age > cue.duration + 0.1;
    if (film.objection && i === 4) {
        titles[i] = voting ? 'VOTE   /   NO' : 'A WARNING';
        details[i] = voting ? 'GPT-2 rejects the ticket' : 'GPT-2 hears a threat';
    }
    label(titles[i], 663, 157, 64 + 5 * Math.exp(-age * 6), accent, 531);
    label(details[i], 663, 212, 29, paper, 530);
    if (i >= 2 && i < 6) {
        label('3 RED POLICIES IN PLAY', 663, 284, 22, red);
        label('Elect Hitler now and the Fascists win.', 663, 324, 25, paper, 535);
    } else label(i < 2 ? 'BLUE = LIBERAL     /     RED = FASCIST' : 'FASCISTS WIN', 663, 306, 26, paper);
    ctx.fillStyle = '#080c16';
    ctx.fillRect(0, 373, 960, 167);
    if (voting && film.objection) {
        label('GPT-2   /   PUBLIC BALLOT REASON', 480, 410, 22, blue);
        label(film.objection.split(';')[0] + ';', 480, 460, 34);
        label(film.objection.split(';')[1].trim(), 480, 504, 34);
        return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
    }
    label(
        cue.role === 'Host'
            ? 'HOST   /   COMMENTARY'
            : cue.role + '   /   ' + (i === 4 ? 'PUBLIC REACTION' : 'PUBLIC EXCERPT'),
        480,
        410,
        22,
        accent,
    );
    const words = cue.text.split(' ');
    const pages = Math.ceil(words.length / 12);
    const page = Math.max(0, Math.min(pages - 1, Math.floor((age * pages) / cue.duration)));
    const count = Math.ceil(words.length / pages);
    const phrase = words.slice(page * count, (page + 1) * count);
    const split = phrase.length > 7 ? Math.ceil(phrase.length / 2) : phrase.length;
    label(phrase.slice(0, split).join(' '), 480, phrase.length > 7 ? 460 : 482, 34);
    label(phrase.slice(split).join(' '), 480, 503, 34);
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}

/** Reuse the exact soundtrack and caption strip, including the public objection. */
export function stageFloor(asset: string) {
    const delayed = asset === 'match/outfit-curtain';
    const tailored = delayed || asset === 'match/outfit-tailored';
    const lining = asset === 'match/outfit-lining' || tailored;
    const base = 'exports/studio/match/' + (lining ? 'outfit-receipts' : 'outfit-radio');
    const output = 'exports/studio/' + asset;
    const film: Film = read(base + '.json');
    verifyOutfit(film, read('data/games/' + film.source + '.json'));
    assert.equal(readFileSync('exports/studio/worker.lock', 'utf8').trim(), String(process.pid));
    mkdirSync(output, { recursive: true });
    const ffmpeg = (...args: string[]) =>
        execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', ['-v', 'error', '-xerror', '-y', ...args], {
            timeout: 90000,
            windowsHide: true,
            maxBuffer: 2000000,
        });
    const audio = ffmpeg(
        '-ss',
        lining ? '0' : '10.5',
        '-i',
        base + '.mp4',
        '-t',
        lining ? '3' : '15.5',
        '-ac',
        '1',
        '-ar',
        '12000',
        '-f',
        's16le',
        '-',
    );
    const levels = Array.from({ length: lining ? 148 : 186 }, (_, index) => {
        let energy = 0;
        for (let n = index * 1000; n < (index + 1) * 1000 && n * 2 < audio.length; n++)
            energy += audio.readInt16LE(n * 2) ** 2;
        return Math.min(1, Math.sqrt(energy / 1000) / 4200);
    });
    writeFileSync(output + '/levels.json', JSON.stringify(levels));
    if (!delayed)
        execFileSync(
            'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
            [
                '-b',
                '--factory-startup',
                '--python-exit-code',
                '1',
                '--python',
                lining ? 'studio/outfit-lining.py' : 'studio/outfit-stage.py',
                '--',
                tailored ? 'tailored' : asset.endsWith('-wide') ? 'wide' : 'floor',
            ],
            { timeout: 240000, windowsHide: true, maxBuffer: 4000000 },
        );
    const label = (text: string, x: string, when: string, color: string) =>
        "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
        text +
        "':fontsize=19:x=" +
        x +
        ':y=62:fontcolor=' +
        color +
        ":box=1:boxborderw=5:boxcolor=0x090e20@0.9:enable='" +
        when +
        "'";
    const wide = 'between(t,10.5,16.5)+between(t,22.25,25.95)';
    const filters = (
        lining
            ? [
                  '[1:v]fps=24,scale=960:400,crop=960:324:0:36,split=2[first][last];' +
                      '[first]trim=end_frame=70,setpts=PTS-STARTPTS[open];' +
                      '[last]trim=start_frame=70,setpts=PTS-STARTPTS+31.5/TB[close];' +
                      '[0:v][open]overlay=0:50:repeatlast=0:eof_action=pass[body];' +
                      '[body][close]overlay=0:50:repeatlast=0:eof_action=pass',
                  label('Claude-2   /   OPUS 5-5', '20', 'lt(t,2.91)+gte(t,31.5)', '0xffcd75'),
                  label('BLUE   /   LIBERAL POLICY', 'w-tw-20', 'lt(t,2.91)', '0x8ebeff'),
                  label('ELECTED   /   4 TO 1', 'w-tw-20', 'between(t,31.5,35.94)', '0xfff0ce'),
                  label('HITLER   /   FASCISTS WIN', 'w-tw-20', delayed ? 'gte(t,36.46)' : 'gte(t,35.95)', '0xff9686'),
                  ...(delayed
                      ? [
                            "drawbox=x=0:y=436:w=960:h=100:color=0x080c16:t=fill:enable='between(t,35.18,36.45)'",
                            "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='And he is...':fontsize=34:x=(w-tw)/2:y=455:fontcolor=0xfff1ce:enable='between(t,35.18,36.45)'",
                        ]
                      : []),
                  label('Claude-3   /   FASCIST', '20', 'gte(t,38.2)', '0xff9686').replace(':y=62', ':y=323'),
                  'setsar=1[v]',
              ]
            : [
                  '[1:v]fps=24,scale=960:400,crop=960:323:0:34,setpts=PTS+10.5/TB[insert];[0:v][insert]overlay=0:50:repeatlast=0:eof_action=pass',
                  label('Claude-3   /   NOMINATOR', '18', wide, '0xffcb78'),
                  label('GPT-2   /   VOTER', 'w-tw-18', wide, '0x82ffce'),
                  label('GPT-2   /   VOTER', '(w-tw)/2', 'between(t,16.51,22.24)', '0x82ffce'),
                  'setsar=1[v]',
              ]
    ).join(',');
    ffmpeg(
        '-i',
        base + '.mp4',
        '-framerate',
        '12',
        '-i',
        (delayed ? 'exports/studio/match/outfit-tailored' : output) + '/%04d.jpg',
        '-filter_complex',
        filters,
        '-map',
        '[v]',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        output + '.draft.mp4',
    );
    const hash = (file: string) => ffmpeg('-i', file, '-map', '0:a', '-f', 'hash', '-').toString();
    assert.equal(hash(base + '.mp4'), hash(output + '.draft.mp4'));
    ffmpeg('-ss', lining ? '1.8' : '23', '-i', output + '.draft.mp4', '-frames:v', '1', output + '.jpg');
    writeFileSync(
        output + '.json',
        JSON.stringify(
            {
                ...film,
                bookends: lining
                    ? {
                          fps: 12,
                          windows: [
                              [0, 35 / 12],
                              [31.5, film.clock],
                          ],
                          mode: 'Staged reversible jacket. Claude-2.',
                      }
                    : undefined,
                staging: {
                    start: 10.5,
                    end: 26,
                    fps: 12,
                    mode: 'Synthetic acting. Two of five seats. Red minus represents the public no ballot.',
                },
            },
            null,
            2,
        ),
    );
    renameSync(output + '.draft.mp4', output + '.mp4');
}

/** Rewind to public statements. Neither observation authenticates the hidden deck. */
export function stageReceipts() {
    const root = 'exports/studio/';
    const output = root + 'match/outfit-receipts';
    const base = root + 'match/outfit-wide';
    const film: Film = read(base + '.json');
    const manifest = root + 'receipts/takes.json';
    if (!existsSync(manifest)) {
        assert.equal(readFileSync(root + 'worker.lock', 'utf8').trim(), String(process.pid));
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', 'receipts'], {
            timeout: 180000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
            windowsHide: true,
        });
    }
    const takes: Take[] = read(manifest).takes;
    const split = 26;
    const duration = 5.5;
    const starts = [22.1, 26.05, 29.16];
    film.receipts = takes.map((take, index) => ({ ...take, start: starts[index] }));
    film.references.push(509, 580);
    for (const cue of film.timeline) if (cue.seq >= 643) cue.start += duration;
    film.clock += duration;
    film.mode += ' Ballot reason voiced at 22.1s. Host compares earlier public claims from 26s.';
    verifyOutfit(film, read('data/games/' + film.source + '.json'));
    const center = '(w-tw)/2';
    function label(text: string, x: string, y: number, size: number, start = 0, color = 'fff0cd') {
        return (
            "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
            text +
            "':x=" +
            x +
            ':y=' +
            y +
            ':fontsize=' +
            size +
            ':fontcolor=0x' +
            color +
            ":enable='gte(t," +
            start +
            ")'"
        );
    }
    const board = [
        'color=c=0x101828:s=960x540:r=24:d=' + duration,
        label('EARLIER    /    PUBLIC CLAIMS', center, 28, 24, 0, '8adbd1'),
        label('Claude-2', '65', 119, 42),
        label('PEEK', '66', 176, 22),
        label('GPT-2', '65', 279, 42, 1.55),
        label('DRAW', '66', 336, 22, 1.55),
    ];
    for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
            const start = 0.22 + 1.42 * row + 0.24 * col;
            const x = 370 + col * 175;
            const y = 88 + row * 160;
            const color = col === 2 ? '295fc2' : 'b53035';
            board.push(
                'drawbox=x=' +
                    x +
                    ':y=' +
                    y +
                    ':w=140:h=132:color=0x' +
                    color +
                    ":t=fill:enable='gte(t," +
                    start +
                    ")'",
            );
            board.push(label(col === 2 ? 'BLUE' : 'RED', String(x + 70) + '-tw/2', y + 46, 33, start));
        }
    }
    board.push(label('HOST   /   COMMENTARY', center, 414, 18, 0, '8adbd1'));
    board.push(label('Where is the contradiction?', center, 455, 38, 3.12));
    const graph = [
        board.join(',') + ',setsar=1[board]',
        '[0:v]trim=end=' + split + ',setpts=PTS-STARTPTS[before]',
        '[0:v]trim=start=' + split + ',setpts=PTS-STARTPTS[after]',
        '[before][board][after]concat=n=3:v=1:a=0[v]',
        '[0:a]atrim=end=25.97,asetpts=PTS-STARTPTS[opening]',
        'anullsrc=r=44100:cl=mono,atrim=duration=' + duration + '[pause]',
        '[0:a]atrim=start=25.97,asetpts=PTS-STARTPTS[ending]',
        '[opening][pause][ending]concat=n=3:v=0:a=1[bed]',
        ...starts.map(
            (start, i) => '[' + (i + 1) + ':a]aresample=44100,adelay=' + Math.round(start * 1000) + '[line' + i + ']',
        ),
        '[bed][line0][line1][line2]amix=inputs=4:duration=first:dropout_transition=100000,volume=4[a]',
    ].join(';');
    const run = (...args: string[]) =>
        execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', ['-v', 'error', '-y', '-xerror', ...args], {
            timeout: 90000,
            windowsHide: true,
        });
    run(
        '-i',
        base + '.mp4',
        ...takes.flatMap((t) => ['-i', root + 'receipts/' + t.file]),
        '-filter_complex',
        graph,
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'veryfast',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        output + '.draft.mp4',
    );
    run('-ss', '23', '-i', output + '.draft.mp4', '-frames:v', '1', output + '.jpg');
    writeFileSync(output + '.json', JSON.stringify(film, null, 2));
    renameSync(output + '.draft.mp4', output + '.mp4');
}
