import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const source = 'c84d2380-b8a2-4ff1-a974-b665eec4f996';
interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
interface Recording {
    id: string;
    playerId: string;
    text: string;
    words: Word[];
}
interface Cue extends Recording {
    seq: number;
    start: number;
    duration: number;
    model: string;
}
interface Game {
    seats: { id: string; model: string; provider: string }[];
    events: { seq: number; type: string; visibility: { scope: string }; data: Record<string, unknown> }[];
}
interface Film {
    source: string;
    mode: string;
    clock: number;
    fps: number;
    lesson?: boolean;
    contrast?: boolean;
    seated?: boolean;
    timeline: Cue[];
    result: number;
    kinetic: boolean;
    coda: boolean;
    omitted: number[];
    references: number[];
}
function exchangeOrder(lesson = false) {
    return [361, 367, 386, lesson ? 468 : 407, 766];
}
export function verifyDiscard(film: Film, game: Game) {
    const visible = game.events.filter((event) => event.visibility.scope === 'public');
    function event(seq: number, type: string) {
        const entry = visible.find((e) => e.seq === seq);
        assert(entry && entry.type === type);
        return entry.data;
    }
    assert.equal(film.source, source);
    if (film.coda) {
        const ally = event(777, 'player.revealed');
        assert.deepEqual([ally.playerId, ally.role], ['GPT-1', 'Fascist']);
        assert(film.references.includes(777));
    }
    assert.deepEqual(
        film.timeline.map((c) => c.seq),
        exchangeOrder(film.lesson),
    );
    if (film.lesson) {
        const claim = event(467, 'secret-hitler.claim');
        assert.equal(claim.playerId, 'Claude-3');
        assert.equal(claim.claim, 'FFL\u2192FL');
        assert.equal(event(460, 'secret-hitler.policy').chancellor, 'Claude-2');
        assert(film.references.includes(467));
    }
    for (const cue of film.timeline) {
        const speech = event(cue.seq, 'player.spoke');
        assert.equal(speech.text, cue.text);
        assert.equal(speech.playerId, cue.playerId);
        const seat = game.seats.find((s) => s.id === cue.playerId);
        assert(seat);
        assert.equal(seat.model, cue.model);
        assert.equal(seat.provider, seat.id.startsWith('GPT') ? 'openai' : 'anthropic');
        assert.match(cue.id, /^[a-f0-9]{24}$/);
        const recording = JSON.parse(readFileSync('data/voice/' + cue.id + '.json', 'utf8'));
        assert.equal(recording.text, cue.text);
        assert.deepEqual(recording.words, cue.words);
    }
    for (const [seq, blue, red] of [
        [353, 2, 2],
        [460, 3, 2],
        [735, 3, 5],
    ]) {
        const policy = event(seq, 'secret-hitler.policy');
        assert.deepEqual([policy.liberal, policy.fascist], [blue, red]);
    }
    assert.deepEqual(event(767, 'secret-hitler.execution'), {
        round: 8,
        president: 'GPT-4',
        target: 'GPT-2',
        wasHitler: true,
    });
    assert.deepEqual(event(785, 'game.ended').winningTeams, ['liberal']);
}
export function stageDiscard(asset: string, line: (seq: number, game: Game) => Recording) {
    const game: Game = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
    const rate = 44100;
    const track: number[] = [];
    function pause(seconds: number) {
        for (let i = 0; i < Math.round(seconds * rate); i++) track.push(0);
    }
    pause(0.24);
    const seated = asset.endsWith('-seated');
    const contrast = seated || asset.endsWith('-contrast');
    const lesson = contrast || asset.endsWith('-lesson');
    const exchanges = exchangeOrder(lesson);
    const timeline: Cue[] = [];
    for (const seq of exchanges) {
        const { id, words, text, playerId } = line(seq, game);
        const model = game.seats.find((s) => s.id === playerId)!.model;
        assert.match(id, /^[a-f0-9]{24}$/);
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                'data/voice/' + id + '.mp3',
                '-ar',
                String(rate),
                '-ac',
                '1',
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 6000000 },
        );
        const audio = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const peak = audio.reduce((high, x) => Math.max(high, Math.abs(x)), 0.1);
        if (seq === 766) pause(1.35);
        timeline.push({
            seq,
            id,
            text,
            words,
            playerId,
            model,
            start: track.length / rate,
            duration: audio.length / rate,
        });
        audio.forEach((sample) => track.push((0.8 * sample) / peak));
    }
    const result = track.length / rate;
    const coda = lesson || asset.endsWith('-cover');
    pause(coda ? 7.6 : 4.2);
    const references = [353, 460, 735, 767, 785];
    if (coda) references.splice(4, 0, 777);
    if (lesson) references.push(467);
    const film: Film = {
        lesson,
        contrast,
        seated,
        source,
        clock: track.length / rate,
        fps: 24,
        timeline,
        result,
        references,
        kinetic: coda || asset.endsWith('-table'),
        coda,
        mode: 'Public speeches with cached synthetic voices. Editorial reconstruction of claims. Rounds omitted before the final decision.',
        omitted: game.events
            .filter((e) => e.visibility.scope === 'public' && ![...exchanges, ...references].includes(e.seq))
            .map((e) => e.seq),
    };
    verifyDiscard(film, game);
    for (const [offset, hz] of [
        [0, 148],
        [1.52, 440],
        [1.69, 554],
        [1.86, 660],
        ...(coda
            ? [
                  [4.27, 185],
                  [4.42, 123],
              ]
            : []),
    ]) {
        for (let i = 0; i < rate * 0.65; i++)
            track[Math.round((result + offset) * rate) + i] +=
                0.13 * Math.exp((-7 * i) / rate) * Math.sin((2 * Math.PI * hz * i) / rate);
    }
    const path = 'exports/studio/' + asset;
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    writeFileSync(path + '.f32', Buffer.from(new Float32Array(track).buffer));
    return film;
}

export function drawDiscard(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const cue = film.timeline.filter((c) => c.start <= time).at(-1) ?? film.timeline[0];
    const age = time - cue.start;
    const ending = time - film.result;
    const decision = cue.seq === 766;
    const lesson = cue.seq === 468;
    const fifth = lesson || cue.seq === 407;
    const red = '#d74542',
        blue = '#1977b9',
        cream = '#fff1ce',
        gold = '#ffcc62',
        ink = '#091b22';
    function box(x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function label(text: string, x: number, y: number, size: number, color = cream, max = 900) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y, max);
    }
    const felt = ctx.createRadialGradient(480, 258, 12, 480, 258, 530);
    felt.addColorStop(0, '#246354');
    felt.addColorStop(1, '#082327');
    box(0, 0, 960, 540, 0, felt);
    box(0, 0, 960, 61, 0, ink);
    label('CLAUDE   ×   GPT    /    SECRET HITLER', 215, 30, 19, gold, 390);
    label(
        decision
            ? 'ROUND 8    •    BLUE 3    RED 5'
            : cue.seq === 407
              ? 'ROUND 5    /    BLUE 2    RED 2'
              : lesson
                ? 'ROUND 5    •    BLUE 3    RED 2'
                : 'ROUND 4    •    BLUE 2    RED 2',
        742,
        30,
        20,
        cream,
        385,
    );
    const title =
        ending >= 1.5
            ? 'GPT-2 was Hitler. Liberals win.'
            : ending >= 0
              ? 'GPT-4 eliminates GPT-2'
              : decision
                ? 'Find Hitler to win. One more red loses.'
                : lesson
                  ? 'Same claimed draw. Different discard.'
                  : fifth
                    ? 'Claude-3 remembers the discard.'
                    : cue.seq === 386
                      ? 'GPT-2 says GPT-1 is Liberal.'
                      : cue.seq === 367
                        ? 'Was red really forced?'
                        : 'GPT-2’s account of the draw';
    const ease = (n: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, n)));
    const beat = (start: number, end: number) => ease((time - start) / 0.22) - ease((time - end) / 0.27);
    const toss = ease((time - 2.48) / 0.85);
    const pass = ease((time - 4.27) / 1.14);
    const objection = beat(14.05, 15.36);
    const replay = beat(16.58, 18.52);
    const transition = film.kinetic && fifth && age > cue.duration;
    const cover = film.coda && ending >= 4.25;
    label(
        cover ? 'And the player GPT-2 cleared?' : transition ? 'Three red policies later…' : title,
        480,
        101,
        31,
    );
    const left = decision ? 'GPT-4' : fifth ? 'Claude-3' : 'Claude-1';
    const right = 'GPT-2';
    function player(name: string, x: number) {
        const active = name === cue.playerId && ending < 0;
        const model = film.timeline.find((c) => c.playerId === name)!.model;
        if (film.kinetic) {
            // The counters are editorial stand-ins. Reactions follow public words only.
            const side = x < 480 ? 1 : -1;
            const listener = x > 480;
            const worry = film.coda && decision && !listener ? beat(49.5, 58.63) : 0;
            const alarm = listener
                ? beat(17.49, 18.95) + beat(40.65, 42.24) + beat(51.45, 54.75)
                : objection + worry;
            const accuse = listener
                ? beat(7.2, 9.45) + beat(26.1, 27.8)
                : beat(16.23, 17.9) + beat(22, 24.1) + beat(55.6, 58.25);
            const drop = listener ? ease((ending - 1.45) / 0.52) : 0;
            const triumph = listener ? 0 : beat(film.result + 1.48, film.result + 2.19);
            const peek = beat(2.55, 4.45) + beat(16.8, 17.86) + beat(40.08, 41.55);
            const wobble = Math.sin(time * 3 + side);
            const dx = side * (accuse * 24 - alarm * 25 + peek * 7);
            const dy = alarm * 13 - accuse * 9 + drop * 34 - triumph * 30 + wobble * 3;
            const tint = name.startsWith('Claude') ? '#ff996d' : '#60dbc0';
            ctx.save();
            ctx.translate(x + dx, 211 + dy);
            ctx.rotate(side * (accuse * 0.17 - alarm * 0.26 + drop * 0.58 + wobble * 0.025));
            function disc(y: number, r: number, fill: string) {
                ctx.fillStyle = fill;
                ctx.beginPath();
                ctx.arc(0, y, r, 0, 2 * Math.PI);
                ctx.fill();
            }
            disc(12, 79, '#03171b77');
            disc(6, 78, '#17363f');
            disc(0, 78, tint);
            for (let tick = 0; tick < 12; tick++) {
                ctx.rotate(Math.PI / 6);
                box(-7, -77, 14, 14, 2, cream);
            }
            disc(0, 61, ink);
            const blink = Math.max(0, 1 - Math.abs(((time + side * 0.62) % 3.65) - 0.2) / 0.12);
            const talking =
                active && cue.words.some((word) => word.startMs <= age * 1000 && word.endMs >= age * 1000);
            const smirk = (!listener && fifth ? beat(39.42, 42.48) + beat(45.26, 48.12) : 0) + triumph;
            for (const eye of [-1, 1]) {
                const eyeX = eye * 22 + side * (9 - 7 * peek);
                const eyeY = -10 + 13 * peek;
                const height = (21 + 10 * alarm - 11 * smirk) * (1 - blink * 0.91);
                box(eyeX - 6, eyeY - height / 2, 12, height, 6, tint);
                ctx.save();
                ctx.translate(eyeX, eyeY - 21);
                ctx.rotate(eye * (alarm - accuse - smirk) * 0.4);
                box(-12, -2, 24, 4, 2, tint);
                ctx.restore();
            }
            const jaw = talking ? 5 + 11 * Math.abs(Math.sin(time * 17)) : 0;
            for (let n = -5; n <= 5; n++)
                box(
                    n * 4 - 2,
                    20 + (smirk - drop - worry) * (5 - 0.42 * n * n),
                    4,
                    4 + jaw * (1 - (n * n) / 25),
                    1,
                    tint,
                );
            ctx.restore();
            const reach = listener ? beat(2.2, 3.24) + beat(4.21, 5.41) : beat(5.1, 6.31) + replay;
            const handX = x + side * (80 + 62 * reach + 48 * accuse);
            const handY = 270 - 39 * reach - 27 * accuse + 7 * wobble;
            box(handX - 19, handY - 15, 38, 30, 13, tint);
            if (accuse > 0) box(handX + (side === 1 ? 0 : -42 * accuse), handY - 14, 42 * accuse, 10, 5, tint);
        }
        box(x - 106, 300, 212, 78, 14, active ? gold : ink);
        label(name, x, 325, 27, active ? ink : cream);
        label(model, x, 355, 17, active ? ink : cream, 192);
    }
    player(left, 134);
    player(right, 826);
    function card(x: number, y: number, isBlue: boolean, angle: number) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        box(-53, -67, 110, 148, 10, '#04181b88');
        box(-55, -74, 110, 148, 10, cream);
        box(-49, -68, 98, 136, 6, isBlue ? blue : red);
        label(isBlue ? 'L' : 'F', 0, -9, 66);
        label(isBlue ? 'LIBERAL' : 'FASCIST', 0, 44, 15);
        ctx.restore();
    }
    const discarded = cue.seq !== 361 || age > 2.4;
    if (lesson) {
        // Show the president's public account, then the enacted policy.
        const discardRed = ease((age - 2.28) / 1.06);
        const chooseBlue = ease((age - 6.39) / 0.98);
        const gentle = ease((age - 15.7) / 1.72);
        ctx.save();
        ctx.globalAlpha = 1 - discardRed;
        card(350 - discardRed * 62, 228 + discardRed * 82, false, -0.15 - discardRed);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 1 - chooseBlue;
        card(480 - 69 * discardRed, 228, false, -0.08);
        ctx.restore();
        ctx.save();
        const compare = film.contrast ? ease((age - 9.8) / 0.72) : 0;
        if (compare > 0) {
            ctx.save();
            ctx.globalAlpha = compare;
            ctx.translate(film.seated ? 577 : 389, 154 + 74 * compare);
            ctx.rotate(-0.14);
            card(0, 0, true, 0);
            box(-67, -18, 134, 36, 5, '#932f35');
            label('DISCARDED', 0, 0, 19);
            ctx.restore();
        }
        ctx.translate(
            610 - 53 * discardRed - 77 * chooseBlue + (film.seated ? -97 : 91) * compare,
            228 - 12 * gentle,
        );
        ctx.rotate(0.12 * (1 - chooseBlue) + 0.15 * Math.sin(Math.PI * gentle));
        ctx.scale(1 + 0.1 * gentle, 1 + 0.1 * gentle);
        card(0, 0, true, 0);
        ctx.restore();
        if (compare > 0.5 && film.seated) {
            label('PASSED BLUE', 383, 348, 21, gold);
            label('BINNED BLUE', 577, 348, 21, gold);
        } else if (compare > 0.5) {
            label('GPT-2 / ROUND 4', 389, 348, 18, gold);
            label('CLAUDE-3 / ROUND 5', 571, 348, 18, gold);
        } else
            label(
                age < 3.35
                    ? 'CLAUDE-3 / CLAIMED DRAW'
                    : age < 6.93
                      ? 'CLAUDE-2 GETS A CHOICE'
                      : 'CLAUDE-2 PLAYED BLUE',
                480,
                353,
                20,
                gold,
            );
    } else if (film.kinetic && ending < 0) {
        const gather = cue.seq === 386 ? ease(age / 0.6) : fifth || decision ? 1 : 0;
        const reminder = decision ? ease((age - 1.4) / 0.47) : 0;
        const redX = 414 - 99 * pass + 74 * gather;
        if (!decision) {
            card(redX, 223, false, -0.16);
            card(redX + 109 - 58 * gather, 223, false, 0.13);
        }
        const travel = cue.seq === 386 ? ease(age / 0.46) : fifth || decision ? 1 : 0;
        const blueX = 653 - 81 * pass - 14 * replay + 89 * travel - 261 * reminder;
        const blueY = 227 + 13 * toss - 35 * Math.sin(toss * Math.PI) - 18 * replay;
        card(blueX, blueY, true, 0.04 + toss * 0.18 + Math.sin(toss * Math.PI) * 0.57 - 0.31 * replay);
        if (film.coda && time > 3.36 && time < 24.91) {
            ctx.save();
            ctx.translate(blueX, blueY + 23);
            ctx.rotate(-0.16);
            box(-64, -17, 128, 34, 4, ink);
            label('DISCARDED', 0, 0, 18);
            ctx.restore();
        }
        let note =
            time < 2.6
                ? 'F = RED     /     L = BLUE'
                : time < 4.4
                  ? 'GPT-2 BINS BLUE'
                  : time < 14
                    ? 'CLAUDE-1 GETS TWO REDS'
                    : 'WHO CHOSE RED?';
        if (cue.seq === 386 || fifth || decision) {
            note = decision ? 'ROUND 4   /   THE EVIDENCE' : 'ROUND 4   /   GPT-2’S STORY';
            if (!decision) {
                box(309, 181, 227, 89, 12, ink);
                label('GPT-2’S CLAIM', 422, 204, 16, gold);
                label('GPT-1 is Liberal', 422, 239, 23);
            } else if (reminder > 0.9) {
                box(457, 172, 218, 111, 14, ink);
                label('INVESTIGATION', 566, 202, 18, gold);
                label('Cleared GPT-1', 566, 244, 22);
            }
        }
        if (fifth && age > 6.02) {
            ctx.save();
            ctx.translate(blueX, blueY);
            ctx.rotate(-0.21);
            box(-71, -20, 142, 40, 5, '#932f35');
            label('EXPIRED', 0, 0, 24);
            ctx.restore();
        }
        label(note, 480, 353, 20, gold, 445);
    } else if (ending < 0) {
        card(362, 227, false, -0.12);
        card(486, 224, false, 0.04);
        card(607, 233, true, discarded ? 0.22 : 0.08);
        label(
            discarded ? 'TWO PASSED      /      BLUE DISCARDED' : 'RED   •   RED   •   BLUE',
            480,
            350,
            20,
            gold,
            441,
        );
    } else if (cover) {
        const turn = ease((ending - 4.93) / 0.47);
        ctx.save();
        ctx.translate(480, 235);
        ctx.scale(Math.max(0.01, Math.abs(Math.cos(turn * Math.PI))), 1);
        box(-162, -85, 324, 170, 16, turn < 0.5 ? ink : red);
        label('GPT-1', 0, -42, 29);
        label(turn < 0.5 ? 'LIBERAL ?' : 'FASCIST', 0, 22, 42);
        ctx.restore();
    } else {
        box(313, 156, 334, 158, 13, ending >= 1.5 ? blue : ink);
        label('GPT-2', 480, 200, 28);
        label(ending >= 1.5 ? 'HITLER' : 'ROLE  ?', 480, 259, 47);
    }
    box(0, 402, 960, 138, 0, ink);
    if (ending >= 0) {
        label(
            cover
                ? 'GPT-2 vouched for a teammate.'
                : ending >= 1.5
                  ? 'The discard came back four rounds later.'
                  : 'Final decision   /   Round 8',
            480,
            470,
            32,
        );
    } else {
        const lines: Word[][] = [[]];
        for (const word of cue.words) {
            if (
                lines
                    .at(-1)!
                    .map((w) => w.text)
                    .join(' ').length +
                    word.text.length >
                48
            )
                lines.push([]);
            lines.at(-1)!.push(word);
        }
        const current = lines.filter((words) => words[0].startMs <= age * 1000).at(-1) ?? lines[0];
        label(cue.playerId + '   /   PUBLIC EXCERPT', 480, 436, 17, gold);
        label(current.map((w) => w.text).join(' '), 480, 483, 32);
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
