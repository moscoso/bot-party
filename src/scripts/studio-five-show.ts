import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { cards, settle, type Round } from './studio-five.ts';
import { seriesPlan } from './studio-five-producer.ts';

interface Beat {
    t: number;
    duration: number;
    round: number;
    reveal: boolean;
    take: number;
    caption: string;
}
export interface Match {
    toySet?: boolean;
    stakes?: boolean;
    encore?: boolean;
    series?: number;
    analysis?: boolean;
    close?: boolean;
    finish?: boolean;
    callback?: boolean;
    replay?: boolean;
    split?: boolean;
    compact?: boolean;
    strategy?: boolean;
    quickDeal?: boolean;
    decisive?: { seat: number; card: number; opposing: number } | null;
    unusedCard?: boolean;
    preview?: boolean;
    stack?: boolean;
    source: string;
    mode: string;
    fps: number;
    clock: number;
    deck: number[];
    history: Round[];
    timeline: Beat[];
}
const folder = 'exports/studio/five/';
function read(file: string) {
    return JSON.parse(readFileSync(file, 'utf8'));
}
export function checkFive(film: Match) {
    if (film.source === 'series-1-0') {
        const game = read(folder + 'series-1-0.json');
        assert.equal(game.model, 'Qwen2.5-1.5B-Instruct');
        assert.deepEqual(film.deck, [1, 2, 3, 4, 5, 6]);
        assert.deepEqual(film.history, game.history);
        assert.deepEqual(
            film.history.map((r) => [r.prize, ...r.moves]),
            [
                [2, 4, 4],
                [4, 6, 3],
                [1, 5, 6],
                [5, 3, 5],
                [3, 2, 1],
            ],
        );
        for (const [i, r] of film.history.entries())
            assert.deepEqual(r, settle(r.prize, r.moves, film.history.slice(0, i), film.deck));
        assert.deepEqual(
            film.timeline.map((b) => b.caption),
            read('studio/toys.json').lines.map((row: string[]) => row[1]),
        );
        return;
    }
    if (film.series) {
        const plan = seriesPlan(film.series);
        if (film.strategy) assert(plan.story);
        assert.equal(film.source, plan.source);
        assert.deepEqual(film.history, plan.games[0].history);
        assert.deepEqual(film.deck, [1, 2, 3, 4, 5, 6]);
        assert.equal(film.timeline.length, 10);
        film.timeline.forEach((cue, i) => {
            assert.equal(cue.round, Math.floor(i / 2));
            assert.equal(cue.reveal, i % 2 === 1);
            if (film.quickDeal && i < 2) {
                assert(film.strategy && film.series === 4);
                assert.equal(cue.take, i === 0 ? plan.strategy[0] : -1);
                assert.equal(
                    film.timeline[0].caption + ' ' + film.timeline[1].caption,
                    plan.script.lines[plan.strategy[0]][1],
                );
                return;
            }
            assert.equal(
                cue.take,
                film.strategy
                    ? plan.strategy[i]
                    : film.callback
                      ? plan.callback[i]
                      : film.finish
                        ? plan.finish[i]
                        : film.close
                          ? plan.close[i]
                          : film.analysis
                            ? plan.alternate[i]
                            : i,
            );
            assert.equal(cue.caption, plan.script.lines[cue.take][1]);
        });
        return;
    }
    assert(['game-0', 'spare-0', 'equal-1'].includes(film.source));
    const equal = film.source === 'equal-1';
    const record = read(folder + film.source + '.json');
    assert.equal(record.model, 'Qwen2.5-1.5B-Instruct');
    assert.deepEqual(film.deck, record.deck ?? cards);
    assert.deepEqual(film.history, record.history);
    assert.deepEqual(
        film.history.map((r) => r.prize),
        equal ? [1, 1, 1, 1, 1] : [2, 4, 1, 5, 3],
    );
    // Commentary is authored for these two actual results. A new game needs its own call.
    assert.deepEqual(
        film.history.map((r) => r.moves),
        equal
            ? [
                  [3, 3],
                  [4, 4],
                  [5, 5],
                  [6, 6],
                  [2, 1],
              ]
            : film.source === 'game-0'
              ? [
                    [3, 4],
                    [5, 5],
                    [4, 3],
                    [2, 2],
                    [1, 1],
                ]
              : [
                    [3, 4],
                    [5, 5],
                    [6, 6],
                    [4, 3],
                    [2, 1],
                ],
    );
    for (const [i, r] of film.history.entries()) {
        assert.deepEqual(r, settle(r.prize, r.moves, film.history.slice(0, i), film.deck, equal));
    }
    assert.deepEqual(
        film.timeline.filter((c) => c.reveal).map((c) => c.round),
        [0, 1, 2, 3, 4],
    );
}
export function stageFive(edition: string) {
    const comeback = ['five-comeback', 'five-toys', 'five-encore'].includes(edition);
    const series = edition.match(
        /^five-series-([1-9]\d{0,2})-(call|analysis|close|finish|callback|replay|split|compact|rivals|stakes|strategy|quick)$/,
    );
    const plan = series ? seriesPlan(Number(series[1])) : null;
    const spare = edition !== 'five-classic';
    const equal = ['five-mirror', 'five-unused', 'five-preview', 'five-stack'].includes(edition);
    const source = comeback ? 'series-1-0' : (plan?.source ?? (equal ? 'equal-1' : spare ? 'spare-0' : 'game-0'));
    const record = read(folder + source + '.json');
    const voiceFolder = comeback ? 'exports/studio/toys/' : plan ? folder + plan.batch + '/' : folder;
    const script = comeback ? read('studio/toys.json') : (plan?.script ?? read('studio/five.json'));
    const takes = read(voiceFolder + 'takes.json').takes;
    const film: Match = {
        source,
        deck: record.deck ?? cards,
        history: record.history,
        timeline: [],
        clock: 0,
        fps: 24,
        mode: 'Two local Qwen2.5 1.5B seats. Fixed prize order. Sampled legal moves. Scripted sports commentary.',
    };
    if (edition === 'five-stack') film.stack = true;
    if (edition === 'five-preview' || film.stack) film.preview = true;
    if (edition === 'five-unused' || film.preview) film.unusedCard = true;
    if (series) {
        film.series = Number(series[1]);
        film.analysis = series[2] === 'analysis';
        if (series[2] === 'stakes') film.stakes = true;
        if (series[2] === 'rivals' || film.stakes) film.toySet = true;
        if (
            [
                'close',
                'finish',
                'callback',
                'replay',
                'split',
                'compact',
                'rivals',
                'stakes',
                'strategy',
                'quick',
            ].includes(series[2])
        ) {
            film.quickDeal = series[2] === 'quick';
            film.strategy = series[2] === 'strategy' || film.quickDeal;
            film.replay = series[2] === 'replay';
            film.compact = series[2] === 'compact';
            film.split = series[2] === 'split' || film.compact;
            film.callback = series[2] === 'callback' || film.replay || film.split;
            film.finish = series[2] === 'finish' || film.callback || film.strategy;
            film.close = true;
            film.decisive = plan?.last;
        }
    }
    if (edition === 'five-encore') film.encore = true;
    if (edition === 'five-toys' || film.encore) film.toySet = true;
    const order = comeback
        ? Array.from({ length: 10 }, (_, i) => i)
        : plan
          ? film.strategy
              ? plan.strategy
              : film.callback
                ? plan.callback
                : film.finish
                  ? plan.finish
                  : film.close
                    ? plan.close
                    : film.analysis
                      ? plan.alternate
                      : Array.from({ length: 10 }, (_, i) => i)
          : equal
            ? [18, 19, 20, 21, 22, 23, 24, 25, 26, 27]
            : spare
              ? [17, 16, -1, 2, 10, 11, 12, 13, 14, 15]
              : [0, 1, -1, 2, 3, 4, 5, 6, 7, 8];
    const rate = 44100;
    const voices: Float32Array[] = [];
    for (const [index, take] of order.entries()) {
        const reveal = index % 2 === 1;
        const caption = take < 0 ? '' : script.lines[take][1];
        let samples = new Float32Array(0);
        if (take >= 0) {
            assert.equal(takes[take].text, caption);
            const pcm = execFileSync(
                'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
                [
                    '-v',
                    'error',
                    '-i',
                    voiceFolder + takes[take].file,
                    '-ar',
                    String(rate),
                    '-ac',
                    '1',
                    '-f',
                    'f32le',
                    '-',
                ],
                { timeout: 15000, maxBuffer: 5000000 },
            );
            samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
        }
        const duration = take < 0 ? 1.55 : samples.length / rate + (reveal ? 0.74 : 0.36) + (index === 9 ? 1 : 0);
        film.timeline.push({ round: Math.floor(index / 2), take, caption, reveal, t: film.clock, duration });
        voices.push(samples);
        film.clock += duration;
    }
    if (film.quickDeal) {
        // Keep the introduction playing across the simultaneous flip. The board now
        // supplies the first result, so remove the redundant announcement entirely.
        const [intro, result] = film.timeline;
        const flipAt = 3.05;
        const removed = result.duration;
        const split = intro.caption.indexOf('Gold saves');
        assert(split > 0 && intro.duration > flipAt);
        result.caption = intro.caption.slice(split);
        intro.caption = intro.caption.slice(0, split).trim();
        result.t = flipAt;
        result.duration = intro.duration - flipAt;
        intro.duration = flipAt;
        result.take = -1;
        voices[1] = new Float32Array(0);
        for (const beat of film.timeline.slice(2)) beat.t -= removed;
        film.clock -= removed;
        film.mode += ' Opening speech bridges first flip. Omit first result call.';
    }
    checkFive(film);
    const mix = new Float32Array(Math.ceil(rate * film.clock));
    function ping(at: number, hz: number, gain: number) {
        for (let i = 0; i < rate * 0.45; i++) {
            const s = i / rate;
            const offset = Math.floor(at * rate) + i;
            if (offset < mix.length) mix[offset] += gain * Math.sin(2 * Math.PI * s * hz) * Math.exp(-12 * s);
        }
    }
    film.timeline.forEach((beat, i) => {
        const voice = voices[i];
        const start = Math.round((beat.t + (beat.reveal ? 0.52 : 0.04)) * rate);
        const peak = voice.reduce((n, v) => Math.max(n, Math.abs(v)), 0.01);
        for (let j = 0; j < voice.length; j++) mix[start + j] += (voice[j] * 0.78) / peak;
        if (beat.reveal) {
            const [a, b] = film.history[beat.round].moves;
            ping(beat.t + 0.2, 330, 0.1);
            ping(beat.t + 0.38, a === b ? (equal ? 247 * 2 ** (beat.round / 12) : 247) : 660, 0.09);
            if (a !== b) ping(beat.t + 0.54, 880, 0.065);
        } else {
            ping(beat.t, 196, 0.08);
            ping(beat.t + beat.duration - 0.26, 147, 0.09);
        }
    });
    const base = 'exports/studio/match/' + edition;
    writeFileSync(base + '.f32', Buffer.from(mix.buffer));
    writeFileSync(base + '.json', JSON.stringify(film, null, 2));
    return film;
}

// Browser renderer. All back faces are identical until the two bids are revealed together.
export function drawFive(frame: number, film: Match) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const beat = film.timeline.filter((b) => b.t <= t).at(-1)!;
    const age = t - beat.t;
    const r = film.history[beat.round];
    const previous = film.history[beat.round - 1];
    const shown = beat.reveal && age >= 0.2;
    const scored = shown && age > 0.58;
    const end = scored && beat.round === 4;
    const rematch = film.deck.length === 6;
    const mirror = film.source === 'equal-1';
    const tie = r.moves[0] === r.moves[1];
    const scores = scored ? r.scores : (previous?.scores ?? [0, 0]);
    const colors = ['#61d5ff', '#ffbf48'];
    const names = ['BLUE', 'GOLD'];
    const ink = '#0e1527',
        cream = '#fff3d6';
    const ease = (v: number) => 1 - (1 - Math.max(0, Math.min(1, v))) ** 3;
    function rect(x: number, y: number, w: number, h: number, radius: number, color: string | CanvasGradient) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.fill();
    }
    function text(
        copy: string,
        x: number,
        y: number,
        size: number,
        color: string,
        width: number,
        font = 'Arial Black',
    ) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(copy, x, y, width);
    }
    const felt = ctx.createRadialGradient(480, 216, 15, 480, 240, 580);
    felt.addColorStop(0, '#236454');
    felt.addColorStop(1, '#092628');
    rect(0, 0, 960, 540, 0, felt);
    for (let i = 0; i < 90; i++) rect((i * 177) % 960, (i * 73) % 440, 2, 2, 1, '#ffffff16');
    rect(0, 0, 960, 64, 0, ink);
    text('LAST BID', 107, 32, 29, cream, 176);
    text(
        mirror && beat.round === 4 ? 'ALL OR NOTHING' : 'ROUND   ' + (beat.round + 1) + ' / 5',
        480,
        32,
        23,
        cream,
        240,
        'Consolas',
    );
    text('QWEN 1.5B   ×   2', 824, 32, 18, '#a7c5c0', 228, 'Consolas');
    const carry = r.pot - r.prize;
    const prizeLabel = rematch && carry && !shown ? carry + ' + ' + r.prize + ' NEW' : 'PRIZE';
    text(end ? 'FINAL' : tie && scored ? 'ROLLS OVER' : prizeLabel, 480, 117, 20, cream, 175, 'Consolas');
    const winner = r.moves[0] > r.moves[1] ? 0 : 1;
    const change = scored && !tie ? ease((age - 0.58) / 0.52) : 0;
    const discarded = film.finish && end && tie ? ease((age - 1.2) / 0.8) : 0;
    for (let i = 0; i < r.pot; i++) {
        if (discarded > i / r.pot) continue;
        if (rematch && change > i / r.pot) continue;
        const x = 480 + (i % 2 ? 12 : -12);
        const y = 231 - i * 6;
        rect(x - 39, y, 78, 21, 10, '#a56824');
        rect(x - 39, y - 5, 78, 19, 10, '#ffda75');
        rect(x - 28, y - 2, 56, 11, 6, '#edaa3e');
    }
    if (discarded === 1) text('NO PAYOUT', 480, 291, 22, cream, 150);
    else
        text(rematch && change === 1 ? 'PAID' : String(r.pot), 480, 291, rematch && change === 1 ? 29 : 60, cream, 128);
    const verdict = end
        ? scores[0] === scores[1]
            ? 'DRAW'
            : names[scores[0] > scores[1] ? 0 : 1] + ' WINS'
        : scored
          ? tie
              ? mirror
                  ? 'TIE  ×  ' + (beat.round + 1)
                  : 'TIE'
              : names[winner] + ' +' + r.pot
          : 'LOCKED IN';
    rect(388, 329, 184, 37, 18, ink);
    text(verdict, 480, 348, 20, cream, 164);
    for (let i = 0; i < 2; i++) {
        const x = i ? 838 : 122;
        const cx = i ? 670 : 290;
        const color = colors[i];
        const wins = scored && !tie && winner === i;
        text(names[i], x, 129, 30, color, 149);
        text(String(scores[i]), x, 211, 82 + (wins ? 12 * Math.sin(change * Math.PI) : 0), cream, 162);
        text('POINTS', x, 270, 16, color, 146, 'Consolas');
        if (mirror) text(i ? 'PATIENT' : 'AGGRESSIVE', x, 310, 16, cream, 144, 'Consolas');
        if (film.strategy) {
            rect(x - 77, 297, 154, 36, 18, color);
            text(i ? 'SAVE BIG' : 'RUSH', x, 315, 21, ink, 140);
        }
        const initial = beat.round === 0 ? 0 : 1;
        const arrival = beat.reveal ? 1 : ease((age - initial * 0.06) * 2.6);
        const flip = beat.reveal ? Math.min(1, age / 0.4) : 0;
        ctx.save();
        ctx.translate(cx, 220 + (1 - arrival) * 240 - (wins ? 10 : 0));
        ctx.rotate((i ? 1 : -1) * (0.055 + (1 - arrival) * 0.32));
        ctx.scale(Math.max(0.008, Math.abs(Math.cos(flip * Math.PI))), 1);
        rect(-78, -108, 156, 229, 16, '#02132188');
        rect(-78, -114, 156, 228, 16, shown ? cream : color);
        rect(-70, -106, 140, 212, 11, ink);
        if (shown) {
            rect(-66, -102, 132, 204, 9, cream);
            text(String(r.moves[i]), 0, 0, 129, ink, 120);
            rect(-52, -89, 104, 9, 4, color);
            rect(-52, 80, 104, 9, 4, color);
        } else {
            for (let j = 0; j < 5; j++) {
                ctx.save();
                ctx.rotate(Math.PI / 4);
                const a = 20 + j * 14;
                ctx.strokeStyle = color;
                ctx.lineWidth = 2;
                ctx.strokeRect(-a / 2, -a / 2, a, a);
                ctx.restore();
            }
        }
        ctx.restore();
        const start = i ? 601 : 43;
        for (const [j, value] of film.deck.entries()) {
            const spent = film.history.slice(0, beat.round).some((row) => row.moves[i] === value);
            const played = shown && r.moves[i] === value;
            const hx = start + j * 54;
            const focus =
                film.decisive && beat.round === 4 && !shown
                    ? value === (i === film.decisive.seat ? film.decisive.card : film.decisive.opposing)
                    : mirror
                      ? beat.round === 4 && !shown && value <= 2
                      : !film.series && rematch && value === 4 && ((beat.round === 0 && scored) || beat.round === 3);
            if (focus) rect(hx - 3, 373, 52, 59, 9, cream);
            if (focus && film.close) text('MAX', hx + 23, 354, 16, cream, 45, 'Consolas');
            rect(hx, 376, 46, 53, 7, spent ? '#0a2829' : played ? cream : color);
            text(String(value), hx + 23, 402, 27, spent ? (focus ? cream : '#65837a') : ink, 40);
            if (spent || played) rect(hx + 3, 401, 40, 3, 1, spent ? '#65837a' : ink);
        }
    }
    if (change > 0 && change < 1) {
        const x = 480 + (winner ? 358 : -358) * change;
        rect(x - 32, 195 - 80 * Math.sin(change * Math.PI), 64, 40, 20, cream);
        text('+' + r.pot, x, 215 - 80 * Math.sin(change * Math.PI), 20, ink, 60);
    }
    if (mirror) {
        for (let j = 0; j < 4; j++) {
            const live = beat.round > j || (beat.round === j && scored);
            rect(390 + j * 46, 383, 40, 38, 8, live ? cream : ink);
            text(live ? film.history[j].moves.join(':') : '·', 410 + j * 46, 402, 16, live ? ink : cream, 36);
        }
    }
    if (film.unusedCard && beat.round === 4 && !beat.reveal && age > 1.8) {
        // Both players have the same legal choices. Show the dilemma before either play.
        const highlight = age < 4.6 ? 1 : 2;
        for (const left of [43, 601]) {
            const x = left + (highlight - 1) * 54;
            const y = 375 - 15 * ease((age - (highlight === 1 ? 1.8 : 4.6)) * 5);
            rect(x, y, 46, 53, 7, cream);
            text(String(highlight), x + 23, y + 26, 27, ink, 42);
        }
    }
    if (film.unusedCard && end && age > 2.1) {
        const lift = ease((age - 2.1) / 0.65);
        const x = 678 + 155 * lift;
        const y = 402 - 159 * lift;
        rect(759, 90, 164, 252, 10, '#0b302c');
        text('GOLD   0', 839, 122, 25, colors[1], 150);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.13 * lift);
        ctx.scale(0.36 + 0.64 * lift, 0.36 + 0.64 * lift);
        rect(-65, -86, 130, 172, 14, ink);
        rect(-60, -81, 120, 162, 11, colors[1]);
        text('2', 0, -6, 102, ink, 105);
        text('UNUSED', 0, 58, 19, ink, 105);
        ctx.restore();
        if (age > 3.2) {
            rect(713, 362, 213, 70, 14, ink);
            text('ROUND 6', 819, 382, 22, cream, 194);
            text('DOES NOT EXIST', 819, 412, 20, colors[1], 198);
        }
    }
    if (film.split && scored && previous && beat.caption.includes('spent a six')) {
        // Keep the score and both hands visible. Compare winning bids only after the flip.
        const firstWinner = previous.moves.indexOf(6);
        const opacity = ease((age - 0.9) / 0.18);
        ctx.save();
        ctx.globalAlpha = opacity;
        if (film.compact) {
            ctx.translate(480, 220);
            ctx.scale(0.88, 0.96);
            ctx.translate(-480, -220);
        }
        rect(160, 68, 640, 307, 24, ink);
        text('WINNING BIDS', 480, 100, 25, cream, 400);
        for (const seat of [0, 1]) {
            const earlier = seat === firstWinner;
            const round = earlier ? previous : r;
            const x = seat === 0 ? 325 : 635;
            const color = colors[seat];
            text(earlier ? 'LAST ROUND' : 'THIS ROUND', x, 144, 23, color, 260);
            rect(x - 98, 181, 88, 125, 12, color);
            text(String(round.moves[seat]), x - 54, 241, 72, ink, 77);
            text('+' + round.pot, x + 65, 223, 64, color, 126);
            text(round.pot === 1 ? 'POINT' : 'POINTS', x + 65, 279, 22, cream, 115);
            text(names[seat], x, 341, 24, color, 240);
        }
        ctx.restore();
    }
    if (film.replay && scored && previous && beat.caption.includes('spent a six')) {
        const seat = previous.moves.indexOf(6);
        const elapsed = age - 0.61;
        const progress = ease(elapsed / 0.23) * ease((2.43 - age) / 0.2);
        if (progress > 0) {
            ctx.save();
            ctx.translate(480, 220);
            ctx.scale(progress, progress);
            rect(-309, -158, 618, 316, 25, colors[seat]);
            rect(-303, -152, 606, 304, 21, ink);
            text('REPLAY    /    ROUND ' + beat.round, 0, -112, 26, cream, 520);
            for (const i of [0, 1]) {
                const x = i ? 166 : -166;
                rect(x - 58, -75, 116, 158, 13, colors[i]);
                text(String(previous.moves[i]), x, 5, 88, ink, 104);
                text(names[i], x, 115, 23, colors[i], 140);
            }
            text('+1', 0, -7, 67, colors[seat], 170);
            text('POINT', 0, 51, 23, cream, 150);
            ctx.restore();
        }
    }
    if (film.preview && t < 2.45) {
        // Show a possible pot, never a forecast of actual bids.
        rect(0, 0, 960, 445, 0, felt);
        text('QWEN    /    AGGRESSIVE', 210, 55, 23, colors[0], 380);
        text('QWEN    /    PATIENT', 750, 55, 23, colors[1], 380);
        text('One hand could win all five.', 480, 135, 51, cream, 885);
        for (let i = 0; i < 5; i++) {
            const drop = ease((t - i * 0.24) / 0.44);
            const y = 312 - i * 24 - (1 - drop) * (film.stack ? 28 : 700);
            ctx.save();
            if (film.stack) ctx.translate((i % 2 ? 610 : -610) * (1 - drop), 0);
            rect(373, y, 214, 32, 15, '#a56824');
            rect(373, y - 6, 214, 29, 15, '#ffda75');
            rect(396, y, 168, 16, 8, '#edaa3e');
            ctx.restore();
        }
        text('Ties grow the pot', 480, 393, 30, cream, 750);
    }
    rect(0, 445, 960, 95, 0, ink);
    const caption = beat.reveal && age < 0.48 && beat.take >= 0 ? '' : beat.caption;
    const lines = [''];
    for (const word of caption.split(' ')) {
        if ((lines.at(-1) + ' ' + word).length > 58) lines.push('');
        lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    lines.forEach((line, i) => text(line, 480, 491 + (i - (lines.length - 1) / 2) * 30, 25, cream, 894, 'Arial'));
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
