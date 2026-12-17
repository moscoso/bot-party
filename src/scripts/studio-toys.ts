import type { Match } from './studio-five-show';

// Sent to the browser as a standalone canvas renderer. Each reaction is a distinct illustration.
export function drawToys(frame: number, film: Match) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps;
    const beat = film.timeline.filter((b) => b.t <= time).at(-1)!;
    const age = time - beat.t;
    const round = film.history[beat.round];
    const previous = film.history[beat.round - 1];
    const shown = beat.reveal && age >= 0.2;
    const scored = beat.reveal && age >= 0.58;
    const tie = round.moves[0] === round.moves[1];
    const winner = round.moves[0] > round.moves[1] ? 0 : 1;
    const scores = scored ? round.scores : (previous?.scores ?? [0, 0]);
    const final = beat.round === 4 && scored;
    const comeback = (beat.round === 3 && scored) || beat.round === 4;
    const ink = '#061e23',
        cream = '#fff3d2',
        brass = '#ecb553',
        colors = ['#70dfff', '#ffbd41'];
    const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
    function box(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fillStyle = fill;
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
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.fillText(copy, x, y, width);
    }
    function plaque(x: number, y: number, w: number, h: number) {
        box(x - w / 2 - 1, y - h / 2 + 4, w + 2, h, 13, '#050e16aa');
        box(x - w / 2, y - h / 2, w, h, 12, brass);
        box(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4, 10, ink);
    }
    const blueAhead = scores[0] > scores[1];
    const goldAhead = scores[1] > scores[0];
    // React to the public score only after chips are awarded. Keep the original pilot's direction.
    const reaction = film.series ? (goldAhead ? 1 : final && blueAhead ? 2 : 0) : final ? 2 : comeback ? 1 : 0;
    ctx.drawImage(document.images[reaction], 0, 0, 960, 540);
    text('LAST BID', 480, 35, 37, cream, 260);
    text('QWEN 1.5B   ×   2', 480, 72, 18, '#9cd5c9', 250, 'Consolas');
    for (const seat of [0, 1]) {
        const x = seat ? 833 : 127;
        plaque(x, 52, 199, 69);
        text(seat ? 'GOLD' : 'BLUE', x - 35, 53, 23, colors[seat], 100);
        text(String(scores[seat]), x + 54, 53, 43, cream, 75);
        const played = film.history.slice(0, beat.round + Number(shown)).map((r) => r.moves[seat]);
        const highest = Math.max(...film.deck.filter((card) => !played.includes(card)));
        for (const card of film.deck) {
            const cx = (seat ? 618 : 42) + (card - 1) * 60;
            const used = played.includes(card);
            const last = shown && round.moves[seat] === card;
            const fill = used ? '#092a30' : colors[seat];
            box(cx - 23, 386, 46, 49, 8, fill);
            text(String(card), cx, 411, 27, used ? '#849490' : ink, 41);
            if (used) box(cx - 18, 410, 36, 3, 1, last ? colors[seat] : '#788987');
            if (film.series && beat.round === 4 && !shown && card === highest) {
                box(cx - 25, 360, 50, 24, 5, ink);
                text('MAX', cx, 372, 16, cream, 44);
                ctx.strokeStyle = cream;
                ctx.lineWidth = 3;
                ctx.strokeRect(cx - 25, 384, 50, 53);
            }
        }
    }
    const drop = beat.reveal ? 1 : ease(age / 0.38);
    const flip = beat.reveal ? Math.min(1, age / 0.4) : 0;
    const outcome = final
        ? blueAhead ? 'BLUE WINS' : goldAhead ? 'GOLD WINS' : 'DRAW'
        : scored
          ? tie
              ? 'CARRIES OVER'
              : (winner ? 'GOLD' : 'BLUE') + ' +' + round.pot
          : 'ROUND ' + (beat.round + 1) + ' / 5';
    plaque(480, 410, 217, 47);
    text(outcome, 480, 410, 22, cream, 192);
    for (const seat of [0, 1]) {
        const sign = seat ? 1 : -1;
        ctx.save();
        ctx.translate(480 + sign * 143, 232 + (1 - drop) * (film.series ? 28 : 225));
        ctx.rotate(sign * (0.06 + 0.15 * (1 - drop)));
        ctx.scale(Math.max(0.01, Math.abs(Math.cos(Math.PI * flip))), 1);
        box(-61, -83, 126, 185, 13, '#010d12aa');
        const surface = ctx.createLinearGradient(-60, -91, 60, 91);
        surface.addColorStop(0, '#fffadc');
        surface.addColorStop(1, '#e3c597');
        box(-61, -91, 122, 182, 12, surface);
        box(-54, -84, 108, 168, 9, shown ? colors[seat] : ink);
        box(-49, -79, 98, 158, 6, shown ? surface : colors[seat]);
        if (shown) {
            text(String(round.moves[seat]), 0, 2, 94, ink, 96);
            text(seat ? 'GOLD' : 'BLUE', 0, -61, 16, ink, 90);
        } else {
            ctx.rotate(Math.PI / 4);
            for (let j = 0; j < 4; j++) {
                const side = 14 + 16 * j;
                ctx.strokeStyle = ink;
                ctx.lineWidth = 3;
                ctx.strokeRect(-side / 2, -side / 2, side, side);
            }
        }
        ctx.restore();
    }
    const carry = round.pot - round.prize;
    text(
        !scored && carry ? carry + ' + ' + round.prize : scored && !tie ? 'PAID' : 'POT',
        480,
        166,
        22,
        cream,
        110,
        'Consolas',
    );
    text(String(round.pot), 480, 218, 56, cream, 90);
    for (let i = 0; i < round.pot; i++) {
        const travel = scored && !tie ? ease((age - 0.58 - i * 0.045) / 0.52) : 0;
        if (travel >= 1) continue;
        const x = 480 + (winner ? 1 : -1) * 300 * travel;
        const y = 305 - i * 9 - 235 * travel - 105 * 4 * travel * (1 - travel);
        box(x - 31, y, 62, 15, 7, '#a26116');
        box(x - 31, y - 4, 62, 13, 6, '#ffdd80');
        box(x - 22, y - 2, 44, 7, 4, '#f1ad2f');
    }
    // Give the winning bid two seconds on screen before cutting to the losing hand.
    if (film.encore && final && time >= 31) {
        const unused = film.deck.find((card) => !film.history.some((turn) => turn.moves[1] === card));
        ctx.drawImage(document.images[2], -960, -262, 1920, 1080);
        plaque(223, 60, 364, 70);
        text('BLUE WINS   ' + scores.join(' – '), 223, 61, 32, cream, 330);
        ctx.save();
        ctx.translate(225, 269 + 190 * (1 - ease((time - 31) / 0.33)));
        ctx.rotate(-0.1);
        box(-98, -140, 196, 280, 18, cream);
        box(-89, -131, 178, 262, 12, brass);
        text('GOLD', 0, -94, 29, ink, 150);
        text(String(unused), 0, -2, 158, ink, 155);
        if (time >= 32.6) {
            ctx.rotate(-0.14);
            box(-132, 64, 264, 68, 8, '#922327');
            text('UNUSED', 0, 99, 46, cream, 235);
        }
        ctx.restore();
    }
    // Audience-only flashforward. The final bids and result are never used to compose this shot.
    if (film.stakes && time < 3.3) {
        const before = film.history.at(-2)!.scores;
        const prize = film.history.at(-1)!.pot;
        ctx.drawImage(document.images[before[1] > before[0] ? 1 : 0], 0, 0, 960, 540);
        plaque(480, 60, 470, 66);
        text('PREVIEW   /   LAST HAND', 480, 60, 30, brass, 439);
        for (const seat of [0, 1]) {
            const x = seat ? 600 : 360;
            text(seat ? 'GOLD' : 'BLUE', x, 144, 32, colors[seat], 174);
            text(String(before[seat]), x, 228, 114, cream, 180);
        }
        text('vs', 480, 226, 29, brass, 60);
        const y = 352 + 75 * (1 - ease((time - 0.28) / 0.45));
        plaque(480, y, 432, 85);
        text(prize + ' POINTS LEFT', 480, y, 39, cream, 398);
    }
    box(0, 450, 960, 90, 0, '#04181cee');
    const caption = beat.reveal && age < 0.49 ? '' : beat.caption;
    const lines = [''];
    for (const word of caption.split(' ')) {
        if (lines.at(-1)!.length + word.length > 49) lines.push('');
        lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    lines.forEach((line, i) => text(line, 480, 496 + 33 * (i - (lines.length - 1) / 2), 28, cream, 906, 'Arial'));
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
