import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

interface RecordGame {
    turns: { asker: string; target: string; question: string; answer: string }[];
    players: { name: string; isSpy: boolean }[];
    location: string;
    winner: string;
    endReason: string;
}
interface Cue {
    index: number;
    speaker: string;
    text: string;
    t: number;
    duration: number;
    turn: number;
}
interface Film {
    source: string;
    timeline: Cue[];
    clock: number;
    fps: number;
    mode: string;
    edition: string;
}
function read(path: string) {
    return JSON.parse(readFileSync(path, 'utf8'));
}

export function validateOrbit(film: Film, game: RecordGame) {
    assert.equal(film.source, 'game-1791134786867');
    assert.deepEqual(
        game.players.filter((p) => p.isSpy).map((p) => p.name),
        ['GPT'],
    );
    assert.equal(game.location, 'Space Station');
    assert.equal(game.winner, 'civilians');
    assert.equal(game.endReason, "Spy was caught and couldn't guess the location!");
    const dialogue = film.timeline.filter((c) => c.turn).map((c) => [c.turn, c.speaker, c.text]);
    assert.deepEqual(
        dialogue,
        game.turns.flatMap((turn, i) => [
            [i + 1, turn.asker, turn.question],
            [i + 1, turn.target, turn.answer],
        ]),
    );
    assert.deepEqual(
        film.timeline.slice(-2).map((c) => c.index),
        [7, film.edition === 'orbit-reveal' ? 11 : 8],
    );
}

export function stageOrbit(edition: string) {
    const script = read('studio/orbit.json');
    const takes = read('exports/studio/orbit/takes.json').takes;
    const film: Film = {
        source: script.source,
        edition,
        timeline: [],
        clock: 0,
        fps: 24,
        mode: 'Legacy Spyfall record. All three exchanges performed again verbatim. Original host commentary and editorial acting. No ballots or final guess text recorded.',
    };
    const finalLine = edition === 'orbit-reveal' ? 11 : 8;
    const order = edition === 'orbit-hidden' ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [9, 1, 2, 3, 4, 10, 5, 6, 7, finalLine];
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
                'exports/studio/orbit/' + take.file,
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
            turn: index >= 1 && index <= 6 ? Math.ceil(index / 2) : 0,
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
    const open = film.edition !== 'orbit-hidden';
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
    const headline = ending
        ? 'SPACE STATION'
        : caught
          ? 'GPT CAUGHT   /   ONE LAST GUESS'
          : cue.index === 10
            ? 'ASKED GEMINI. GPT ANSWERED.'
            : cue.turn
              ? 'EXCHANGE  0' + cue.turn + ' / 03'
              : 'TWO LOCALS. ONE SPY.';
    label(missing ? 'GPT MISSED' : cue.index === 11 ? 'LOCATION   /   SPACE STATION' : headline, 480, 40, 34, yellow, 830);
    const cast = ['Gemini', 'Claude', 'GPT'];
    cast.forEach((name, i) => {
        const x = 168 + i * 312;
        const accent = ['#7de2c2', '#ffa469', '#a7a9ff'][i];
        const active = name === cue.speaker;
        const spy = i === 2 && (open || caught);
        const happy = ending && i !== 2;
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
        const bob = active ? Math.sin(age * 5) * 5 : Math.sin(time * 2 + i) * 2;
        ctx.translate(x, 224 + bob + (caught && i === 2 ? 12 : 0));
        ctx.rotate(tilt);
        const scale = active ? 1.08 : 0.92;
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
            const look = open && cue.index === 10 ? (2 - i) * 8 :
                open && cue.index === 2 && i === 1 ? Math.min(13, age * 4) :
                (cast.indexOf(cue.speaker) - i) * 5;
            const cx = side * 34 + (active ? 0 : look);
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
        const mouth = active ? 5 + Math.abs(Math.sin(age * 17)) * 15 : 4;
        if (caught && i === 2)
            stroke(
                [
                    [-20, 29],
                    [0, 19],
                    [20, 29],
                ],
                paper,
                5,
            );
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
    });
    // A visual callback to Claude's joke. The cookie is editorial, never a game clue.
    if (open && (cue.index === 2 || ending)) {
        const progress = Math.max(0, age - (ending ? 0 : 1.3));
        if (progress > 0) {
            ctx.save();
            ctx.translate(ending ? 1000 - progress * 148 : 547 + progress * 39,
                ending ? 123 + 29 * Math.sin(progress * 1.8) : 361 - progress * 58);
            ctx.rotate(progress * 0.7);
            const scale = Math.min(1, progress * 3) * (ending ? 1.35 : 1);
            ctx.scale(scale, scale);
            rect(-38,-38,76,76,38,ink);
            rect(-34,-34,68,68,34,'#eea24c');
            for (const [x,y] of [[-20,7],[12,20],[-8,-24],[20,-17],[-11,22]]) {
                rect(x-4,y-4,8,8,4,'#6d3527');
            }
            for (const x of [-10,10]) rect(x-3,-11,6,12,3,ink);
            stroke([[-7,7],[0,11],[7,7]],ink,3);
            ctx.restore();
        }
    }
    if (open && cue.index === 10) {
        const x = age < 1.35 ? 168 : 792;
        rect(x-102,91,204,38,15,yellow);
        label(age < 1.35 ? 'ADDRESSED' : 'ANSWERED',x,111,20,ink,180);
    }
    const credit = ending
        ? 'CLAUDE + GEMINI WIN'
        : cue.speaker === 'host'
          ? 'COMMENTARY'
          : cue.speaker.toUpperCase() + (cue.index % 2 ? '  ASKS' : '  ANSWERS');
    label(credit, 480, 407, 19, yellow, 780, 'Consolas');
    const lines = [''];
    const caption = cue.index === 11 ? (missing ? 'GPT missed.' : cue.text.slice(12)) : cue.text;
    for (const word of caption.split(' ')) {
        if ((lines.at(-1) + ' ' + word).length > 56) lines.push('');
        lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    lines.forEach((line, i) => label(line, 480, 464 + (i - (lines.length - 1) / 2) * 29, 25, paper, 900, 'Arial'));
    label('SPYFALL    /    ARCHIVE MATCH    /    REPERFORMED', 480, 523, 14, '#9caacf', 810, 'Consolas');
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
