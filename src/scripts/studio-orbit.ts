import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

interface RecordGame {
    turns: { asker: string; target: string; question: string; answer: string }[];
    players: { name: string; isSpy: boolean }[];
    location: string;
    winner: string;
    endReason: string;
    votes: { voter: string; votedFor: string; voteCount: number }[];
}
interface Cue {
    index: number;
    speaker: string;
    text: string;
    t: number;
    duration: number;
    turn: number;
    speechLevel?: number[];
}
interface Film {
    source: string;
    timeline: Cue[];
    clock: number;
    fps: number;
    mode: string;
    edition: string;
    omittedTurns?: number[];
}
function read(path: string) {
    return JSON.parse(readFileSync(path, 'utf8'));
}

export function validateOrbit(film: Film, game: RecordGame) {
    const theatre = film.edition.startsWith('orbit-theatre');
    assert.equal(film.source, theatre ? 'game-1771823966391' : 'game-1791134786867');
    assert.deepEqual(
        game.players.filter((p) => p.isSpy).map((p) => p.name),
        ['GPT'],
    );
    if (theatre) {
        assert.equal(game.location, 'Theatre');
        assert.equal(game.winner, 'spy');
        assert.equal(game.endReason, 'Wrong person accused');
        assert.deepEqual(game.votes, [
            { voter: 'collective', votedFor: 'Claude', voteCount: 2 },
            { voter: 'collective', votedFor: 'GPT', voteCount: 1 },
        ]);
        const omissions = film.edition.startsWith('orbit-theatre-dimmer')
            ? [1, 2, 3, 7]
            : film.edition === 'orbit-theatre'
              ? []
              : film.edition === 'orbit-theatre-cards'
                ? [2, 3, 4, 6]
                : [2, 4, 6];
        assert.deepEqual(film.omittedTurns, omissions);
    } else {
        assert.equal(game.location, 'Space Station');
        assert.equal(game.winner, 'civilians');
        assert.equal(game.endReason, "Spy was caught and couldn't guess the location!");
    }
    if (film.edition === 'orbit-name') {
        assert.equal(game.turns[1].asker, 'Claude');
        assert.equal(game.turns[1].target, 'GPT');
        assert.match(game.turns[1].question, /^Gemini,/);
    }
    const dialogue = film.timeline.filter((c) => c.turn).map((c) => [c.turn, c.speaker, c.text]);
    assert.deepEqual(
        dialogue,
        game.turns.flatMap((turn, i) =>
            film.omittedTurns?.includes(i + 1)
                ? []
                : [
                      [i + 1, turn.asker, turn.question.replaceAll('*', '')],
                      [i + 1, turn.target, turn.answer.replaceAll('*', '')],
                  ],
        ),
    );
    assert.deepEqual(
        film.timeline.slice(-2).map((c) => c.index),
        theatre ? [15, 16] : [7, film.edition.replace(/-sync$/, '') === 'orbit-reveal' ? 11 : 8],
    );
}

export function stageOrbit(edition: string) {
    const theatre = edition.startsWith('orbit-theatre');
    const project = theatre ? 'theatre' : 'orbit';
    const script = read('studio/' + project + '.json');
    const takes = read('exports/studio/' + project + '/takes.json').takes;
    const film: Film = {
        source: script.source,
        edition,
        timeline: [],
        clock: 0,
        fps: 24,
        mode: 'Legacy Spyfall record. All three exchanges performed again verbatim. Original host commentary and editorial acting. No ballots or final guess text recorded.',
    };
    const finalLine = theatre ? 16 : edition.replace(/-sync$/, '') === 'orbit-reveal' ? 11 : 8;
    let order = ['orbit-hidden', 'orbit-trap', 'orbit-interrupt', 'orbit-name'].includes(edition)
        ? [0, 1, 2, 3, 4, 5, 6, 7, 8]
        : [9, 1, 2, 3, 4, 10, 5, 6, 7, finalLine];
    if (theatre) {
        const full = edition === 'orbit-theatre';
        film.omittedTurns = full ? [] : [2, 4, 6];
        film.mode =
            'Legacy Spyfall. Reperformed dialogue with emphasis markers removed. Editorial host and acting. Aggregate totals only.';
        order = full ? Array.from({ length: 17 }, (_, i) => i) : [18, 1, 2, 5, 6, 9, 10, 17, 13, 14, 15, 16];
        if (edition.startsWith('orbit-theatre-dimmer')) {
            film.omittedTurns = [1, 2, 3, 7];
            order = [18, 7, 8, 9, 10, 11, 12, 15, 16];
            film.fps = 12;
        }
        if (edition === 'orbit-theatre-cards') {
            film.omittedTurns = [2, 3, 4, 6];
            order = [18, 1, 2, 9, 10, 13, 14, 15, 16];
        }
    }
    const rate = 44100;
    const voices: Float32Array[] = [];
    for (const index of order) {
        const [speaker, text, gap] = script.lines[index];
        const take = takes[index];
        assert.equal(take.text, text);
        assert.equal(take.role, speaker);
        const pcm = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-v',
                'error',
                '-i',
                'exports/studio/' + project + '/' + take.file,
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 6000000, timeout: 12000 },
        );
        const voice = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
        const duration = voice.length / rate + gap + (index === finalLine ? 1.2 : 0);
        film.timeline.push({
            index,
            speaker,
            text,
            turn: index >= 1 && index <= (theatre ? 14 : 6) ? Math.ceil(index / 2) : 0,
            t: film.clock,
            duration,
        });
        voices.push(voice);
        film.clock += duration;
    }
    validateOrbit(film, read('data/games/' + film.source + '.json'));
    const mix = new Float32Array(Math.ceil(film.clock * rate));
    film.timeline.forEach((cue, i) => {
        const start = Math.round(cue.t * rate);
        const voice = voices[i];
        const peak = voice.reduce((max, v) => Math.max(max, Math.abs(v)), 0.01);
        if ((edition === 'orbit-theatre-cards' || edition.endsWith('-sync')) && cue.turn) {
            // Follow the local voice envelope so a held pause actually closes the mouth.
            const stride = rate / film.fps;
            cue.speechLevel = Array.from({ length: Math.ceil(voice.length / stride) }, (_, frame) => {
                const samples = voice.subarray(Math.floor(frame * stride), Math.floor((frame + 1) * stride));
                const energy = samples.reduce((sum, value) => sum + value * value, 0);
                return Math.round(100 * Math.min(1, (5 * Math.sqrt(energy / samples.length)) / peak));
            });
        }
        for (let j = 0; j < voice.length; j++) mix[start + j] = (voice[j] * 0.84) / peak;
        for (let j = 0; j < rate * 0.28; j++) {
            const s = j / rate;
            const pitch = cue.index === finalLine ? 660 : cue.index === 7 ? 130 : cue.turn ? 430 + cue.turn * 55 : 330;
            mix[start + j] += 0.06 * Math.sin(2 * Math.PI * pitch * s) * Math.exp(-19 * s);
        }
    });
    const path = 'exports/studio/match/' + edition;
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    writeFileSync(path + '.f32', Buffer.from(mix.buffer));
    return film;
}

// Executed in the isolated capture page. Only public dialogue and the scripted reveal enter this page.
export function drawOrbit(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= time).at(-1)!;
    const age = time - cue.t;
    const theatre = film.edition.startsWith('orbit-theatre');
    const nameMixup = film.edition === 'orbit-name';
    const interrupt = film.edition === 'orbit-interrupt' || nameMixup;
    const trap = film.edition === 'orbit-trap' || interrupt;
    const open = !theatre && film.edition !== 'orbit-hidden' && !trap;
    // Measured speech resumes at 25.08 and 48.67 in the hidden-location mix.
    // Leave the setup in place so reading the payoff never requires a rewind.
    const holdQuestion = trap && cue.index === 3 && time < 24.92;
    const holdLocation = trap && cue.index === 8 && time < 48.55;
    const cards = film.edition === 'orbit-theatre-cards';
    const spotlight =
        film.edition.replace(/-sync$/, '') === 'orbit-theatre-short' ||
        cards ||
        film.edition === 'orbit-theatre-dimmer-panel';
    const ending = cue.index === 8 || cue.index === 11;
    const caught = cue.index === 7 || ending;
    const missing = cue.index === 11 && age < 1.3;
    const ink = '#101521',
        paper = '#fff2cd',
        yellow = '#ffce4e';
    function rect(x: number, y: number, w: number, h: number, r: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function label(
        copy: string,
        x: number,
        y: number,
        size: number,
        color: string,
        width: number,
        font = 'Arial Black',
    ) {
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(copy, x, y, width);
    }
    function stroke(points: number[][], color: string, width: number) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
    }
    rect(0, 0, 960, 540, 0, ink);
    const headline =
        nameMixup && cue.index === 4
            ? 'CLAUDE SAID “GEMINI”'
            : ending
              ? 'SPACE STATION'
              : caught
                ? 'GPT CAUGHT   /   ONE LAST GUESS'
                : cue.index === 10
                  ? 'ASKED GEMINI. GPT ANSWERED.'
                  : cue.turn
                    ? 'EXCHANGE  0' + cue.turn + ' / 03'
                    : 'TWO LOCALS. ONE SPY.';
    const vote = theatre && cue.index >= 15 && cue.index <= 16;
    const stageTitle = vote
        ? cue.index === 16
            ? 'WRONG PLAYER   /   SPY WINS'
            : 'FINAL VOTE'
        : cue.index === 17
          ? 'LIGHTING   /   “THE VIBE”'
          : 'THEATRE   /   ' + (cue.turn ? 'ROUND ' + (cue.turn <= 3 ? 1 : cue.turn <= 6 ? 2 : 3) : 'FIND THE SPY');
    label(
        spotlight && cue.index === 18
            ? 'THEATRE   /   CAN GPT BLUFF?'
            : theatre
              ? stageTitle
              : missing || holdLocation
                ? 'GPT MISSED'
                : cue.index === 11
                  ? 'LOCATION   /   SPACE STATION'
                  : headline,
        480,
        40,
        34,
        yellow,
        830,
    );
    // Staged silent reactions. The recorded answer really does come from GPT.
    function ease(start: number, end: number) {
        const u = Math.max(0, Math.min(1, (time - start) / (end - start)));
        return u * u * (3 - 2 * u);
    }
    const prepare = interrupt ? ease(25.32, 25.86) - ease(26.12, 26.52) : 0;
    const recoil = interrupt ? ease(26.08, 26.43) - ease(26.52, 27.34) : 0;
    const stare = interrupt ? ease(26.16, 26.55) - ease(29.35, 30.32) : 0;
    const cast = ['Gemini', 'Claude', 'GPT'];
    cast.forEach((name, i) => {
        const x = 168 + i * 312;
        const accent = ['#7de2c2', '#ffa469', '#a7a9ff'][i];
        const active = name === cue.speaker;
        const spy = i === 2 && (theatre || open || caught);
        const happy = theatre ? cue.index === 16 && spy : ending && i !== 2;
        const tilt = active ? Math.sin(age * 5) * 0.055 : 0.04 * (1 - i);
        rect(x - 149, 79, 298, 305, 18, active ? accent : '#29334a');
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x - 149, 79, 298, 305, 18);
        ctx.clip();
        for (let k = 0; k < 15; k++)
            stroke(
                [
                    [x - 330 + k * 44, 328],
                    [x - 142 + k * 44, 80],
                ],
                '#ffffff0c',
                16,
            );
        // Let the spy accidentally demonstrate the lighting under discussion.
        if (spotlight && (cue.index === 10 || cue.index === 17)) {
            const mood = cue.index === 17 || age > 4.6;
            rect(x - 149, 79, 298, 305, 18, mood ? '#321646' : '#151729');
            const light = ctx.createRadialGradient(x, 207, 8, x, 207, 195);
            light.addColorStop(0, mood ? '#ff4e98' : '#ffca58');
            light.addColorStop(1, '#15092100');
            ctx.fillStyle = light;
            ctx.fillRect(x - 149, 79, 298, 305);
            for (const sign of [-1, 1]) {
                ctx.beginPath();
                ctx.moveTo(x + sign * 127, 78);
                ctx.lineTo(x + sign * 90 + Math.sin(time * 3) * 54, 378);
                ctx.lineTo(x - sign * 129, 378);
                ctx.fillStyle = mood ? '#e691ff54' : '#fff3a354';
                ctx.fill();
            }
        }
        const bob = active ? Math.sin(age * 5) * 5 : Math.sin(time * 2 + i) * 2;
        ctx.translate(x, 224 + bob + (!theatre && caught && i === 2 ? 12 : 0));
        if (i === 0) {
            ctx.translate(19 * prepare - 28 * recoil, -14 * prepare + 15 * recoil);
            ctx.rotate(0.14 * prepare - 0.26 * recoil - 0.12 * stare);
        }
        if (i === 1) {
            ctx.translate(26 * stare, -6 * recoil);
            ctx.rotate(0.19 * stare);
        }
        ctx.rotate(tilt);
        const scale = spotlight && cue.index === 10 && spy ? 1.08 + 0.28 * Math.min(age / 5, 1) : active ? 1.08 : 0.92;
        ctx.scale(scale, scale);
        rect(-92, 55, 184, 116, 42, ink);
        rect(-76, 60, 152, 104, 35, i === 1 ? paper : accent);
        stroke(
            [
                [-45, 61],
                [0, 120],
                [45, 61],
            ],
            ink,
            12,
        );
        rect(-12, 72, 24, 55, 6, ink);
        if (i === 1)
            stroke(
                [
                    [-30, -58],
                    [-54, -97],
                ],
                ink,
                6,
            );
        const radius = [52, 20, 9][i];
        rect(-103, -76, 206, 146, radius, ink);
        rect(-96, -69, 192, 130, radius, accent);
        rect(-87, -61, 174, 113, radius, ink);
        for (const side of [-1, 1]) {
            const look =
                open && cue.index === 10
                    ? (2 - i) * 8
                    : open && cue.index === 2 && i === 1
                      ? Math.min(13, age * 4)
                      : (cast.indexOf(cue.speaker) - i) * 5;
            const cx = side * 34 + (active ? 0 : look) + (i === 2 ? 0 : 9 * stare);
            const blink = (time + i * 1.17) % 3.7 < 0.13;
            if (happy)
                stroke(
                    [
                        [cx - 12, -11],
                        [cx, -23],
                        [cx + 12, -11],
                    ],
                    paper,
                    7,
                );
            else rect(cx - 8, -27, 16, blink ? 4 : 26, 8, paper);
            if (i === 1 || spy)
                stroke(
                    [
                        [cx - 14, -39 + side * 6],
                        [cx + 14, -39 - side * 6],
                    ],
                    accent,
                    5,
                );
        }
        const level = cue.speechLevel?.[Math.floor(age * film.fps)] ?? 0;
        const mouth = cue.speechLevel ? 3 + 0.2 * level : active ? 5 + Math.abs(Math.sin(age * 17)) * 15 : 4;
        if (theatre ? cue.index === 16 && !spy : caught && i === 2)
            stroke(
                [
                    [-20, 29],
                    [0, 19],
                    [20, 29],
                ],
                paper,
                5,
            );
        else if (i === 0 && prepare + recoil + stare > 0.02) rect(-13, 16, 26, 5 + prepare * 12 + recoil * 8, 6, paper);
        else if (active) rect(-18, 15, 36, mouth, 7, paper);
        else
            stroke(
                [
                    [-17, 19],
                    [0, 25],
                    [17, 19],
                ],
                paper,
                5,
            );
        ctx.restore();
        rect(x - 135, 329, 270, 43, 12, ink);
        label(name + (spy ? '  /  SPY' : ''), x, 351, 25, spy ? yellow : paper, 245);
        if (cards && (cue.index === 18 || cue.index === 1)) {
            const progress = Math.min(1, Math.max(0, (time - i * 0.16) * 4));
            ctx.save();
            ctx.translate(x, 113);
            ctx.scale(progress, 1);
            rect(-123, -22, 246, 44, 10, spy ? yellow : paper);
            label(spy ? 'LOCATION UNKNOWN' : 'THEATRE', 0, 0, 21, ink, 223);
            ctx.restore();
        }
    });
    // A visual callback to Claude's joke. The cookie is editorial, never a game clue.
    if (open && (cue.index === 2 || ending)) {
        const progress = Math.max(0, age - (ending ? 0 : 1.3));
        if (progress > 0) {
            ctx.save();
            ctx.translate(
                ending ? 1000 - progress * 148 : 547 + progress * 39,
                ending ? 123 + 29 * Math.sin(progress * 1.8) : 361 - progress * 58,
            );
            ctx.rotate(progress * 0.7);
            const scale = Math.min(1, progress * 3) * (ending ? 1.35 : 1);
            ctx.scale(scale, scale);
            rect(-38, -38, 76, 76, 38, ink);
            rect(-34, -34, 68, 68, 34, '#eea24c');
            for (const [x, y] of [
                [-20, 7],
                [12, 20],
                [-8, -24],
                [20, -17],
                [-11, 22],
            ]) {
                rect(x - 4, y - 4, 8, 8, 4, '#6d3527');
            }
            for (const x of [-10, 10]) rect(x - 3, -11, 6, 12, 3, ink);
            stroke(
                [
                    [-7, 7],
                    [0, 11],
                    [7, 7],
                ],
                ink,
                3,
            );
            ctx.restore();
        }
    }
    if (open && cue.index === 10) {
        const x = age < 1.35 ? 168 : 792;
        rect(x - 102, 91, 204, 38, 15, yellow);
        label(age < 1.35 ? 'ADDRESSED' : 'ANSWERED', x, 111, 20, ink, 180);
    }
    if (vote) {
        for (const [x, amount, delay] of [
            [792, 1, 1],
            [480, 2, 2.3],
            [168, 0, 2.3],
        ]) {
            if (cue.index === 15 && age < delay) continue;
            rect(x - 91, 87, 182, 44, 16, yellow);
            label(amount + (amount === 1 ? ' VOTE' : ' VOTES'), x, 110, 24, ink, 150);
        }
    }
    const credit =
        nameMixup && cue.index === 4
            ? 'ACTUAL TARGET   /   GPT'
            : interrupt && cue.index === 4
              ? 'ASKED GEMINI    /    GPT ANSWERS'
              : theatre && vote
                ? 'VOTES AGAINST EACH PLAYER'
                : !theatre && ending
                  ? 'CLAUDE + GEMINI WIN'
                  : cue.speaker === 'host'
                    ? 'COMMENTARY'
                    : cue.speaker.toUpperCase() + (cue.index % 2 ? '  ASKS' : '  ANSWERS');
    label(credit, 480, 407, 19, yellow, 780, 'Consolas');
    const lines = [''];
    const caption = holdQuestion
        ? cue.text.split(' strap in?')[0]
        : holdLocation
          ? 'Wrong guess.'
          : spotlight && cue.index === 15
            ? age < 1
                ? 'Three votes.'
                : age < 2.3
                  ? 'One for GPT.'
                  : 'Two for Claude.'
            : !theatre && cue.index === 11
              ? missing
                  ? 'GPT missed.'
                  : cue.text.slice(12)
              : cue.text;
    for (const word of caption.split(' ')) {
        if ((lines.at(-1) + ' ' + word).length > 56) lines.push('');
        lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    lines.forEach((line, i) => label(line, 480, 464 + (i - (lines.length - 1) / 2) * 29, 25, paper, 900, 'Arial'));
    label('SPYFALL    /    ARCHIVE MATCH    /    REPERFORMED', 480, 523, 14, '#9caacf', 810, 'Consolas');
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
