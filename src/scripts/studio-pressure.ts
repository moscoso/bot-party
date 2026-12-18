import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

interface Row {
    seq: number;
    visibility: { scope: string };
    type: string;
    data: {
        text?: string;
        playerId?: string;
        label?: string;
        choice?: string;
        voterId?: string;
        role?: string;
        counts?: Record<string, number>;
    };
}
interface Game {
    id: string;
    gameType: string;
    seats: { id: string; model: string; provider: string }[];
    events: Row[];
}
type Voice = (
    seq: number,
    game: Game,
) => { id: string; text: string; duration: number; words: { text: string; startMs: number; endMs: number }[] };

// Rank pressure before looking at the revealed role. Missing structured labels
// alone cannot establish what someone said in free-form dialogue.
export function rankPressure(game: Game) {
    if (game.gameType !== 'onuw') return [];
    const rows = game.events.filter((e) => e.visibility.scope === 'public');
    const tally = rows.find((e) => e.type === 'vote.tallied');
    if (!tally?.data.counts || !rows.some((e) => e.type === 'game.ended' && e.seq > tally.seq)) return [];
    const votes = rows.filter((e) => e.type === 'vote.cast' && e.seq < tally.seq);
    if (votes.length !== game.seats.length || !game.seats.every((s) => votes.some((v) => v.data.voterId === s.id)))
        return [];
    const speech = rows.filter(
        (e) => ['player.spoke', 'player.reacted'].includes(e.type) && e.seq < votes[0].seq && e.data.text,
    );
    return game.seats
        .flatMap((seat) => {
            const turns = speech.filter((e) => e.data.playerId === seat.id);
            const questions = speech.filter(
                (e) =>
                    e.data.playerId !== seat.id &&
                    e.data.text!.split(/[^a-z0-9-]+/i).includes(seat.id) &&
                    /\brole\b/i.test(e.data.text!) &&
                    e.data.text!.includes('?'),
            );
            const speakers = new Set(questions.map((e) => e.data.playerId));
            const ballots = votes.filter((v) => v.data.choice === seat.id).length;
            if (speakers.size < 2 || turns.length < 3 || ballots !== (tally.data.counts![seat.id] ?? 0)) return [];
            const response = turns.find((e) => e.seq > questions[0].seq && e.seq < questions.at(-1)!.seq);
            if (!response) return [];
            return [
                {
                    source: game.id,
                    seat: seat.id,
                    score: (speakers.size * turns.length) / (1 + ballots),
                    turns: turns.map((e) => e.seq),
                    questions: questions.map((e) => e.seq),
                    response: response.seq,
                    voters: votes.length,
                    ballots,
                    tally: tally.seq,
                    claims: turns.filter((e) => e.data.label?.startsWith('claims ')).length,
                },
            ];
        })
        .sort((a, b) => b.score - a.score);
}

export function pressureGames() {
    return readdirSync('data/games')
        .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
        .map((file) => {
            const game: Game = JSON.parse(readFileSync('data/games/' + file, 'utf8'));
            assert.equal(file, game.id + '.json');
            return game;
        })
        .filter((g) => g.gameType === 'onuw');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const version = createHash('sha256')
        .update(readFileSync(new URL(import.meta.url)))
        .digest('hex');
    const folder = 'exports/studio/pressure/' + version;
    mkdirSync(folder, { recursive: true });
    for (const game of pressureGames()) {
        const ranked = rankPressure(game);
        const record = { version, source: game.id, ranked, abstained: !ranked.length };
        writeFileSync(folder + '/' + game.id + '.json', JSON.stringify(record, null, 2));
        console.log(game.id.slice(0, 8), JSON.stringify(ranked));
    }
}

type Lead = ReturnType<typeof rankPressure>[number];
function revealFor(game: Game, lead: Lead) {
    return game.events.find(
        (e) =>
            e.seq > lead.tally &&
            e.visibility.scope === 'public' &&
            e.type === 'player.revealed' &&
            e.data.playerId === lead.seat,
    );
}

export function pressureTrials(voice: Voice) {
    const trials = [];
    for (const game of pressureGames()) {
        const lead = rankPressure(game)[0];
        if (!lead || !game.seats.every((s) => s.provider !== 'demo' && s.model)) continue;
        try {
            stagePressure(game, voice, false);
        } catch {
            continue;
        }
        const id = 'pressure-' + game.id.slice(0, 8);
        trials.push({
            id,
            asset: 'archive/' + id,
            story: lead,
            impact: 34,
            hypothesis: 'Can repeated public questions make a lopsided ballot surprising?',
        });
        if (
            lead.questions.length === 3 &&
            lead.turns.length === 9 &&
            lead.seat === 'GPT-3' &&
            !lead.ballots &&
            revealFor(game, lead)?.data.role === 'Werewolf'
        ) {
            try {
                stagePressure(game, voice, true);
            } catch {
                continue;
            }
            trials.push({
                id: id + '-cut',
                after: id,
                asset: 'archive/' + id + '-cut',
                story: lead,
                impact: 34,
                hypothesis: 'Tighten repeated questions and let the audience hear the ballot count before the role.',
            });
            if (voice(lead.response, game).id === '9cc2f446ccf5ca1ea8f9b183')
                trials.push({
                    id: id + '-dodge',
                    after: id + '-cut',
                    asset: 'archive/' + id + '-dodge',
                    story: lead,
                    impact: 35,
                    hypothesis:
                        'Keep the zero-claim accusation, then give the microphone straight back to the questioner.',
                });
            if (id === 'pressure-216836d8' && voice(lead.response, game).id === '9cc2f446ccf5ca1ea8f9b183')
                trials.push({
                    id: id + '-mic',
                    after: id + '-dodge',
                    asset: 'archive/' + id + '-mic',
                    story: lead,
                    impact: 36,
                    hypothesis: 'Stage GPT-3 turning the microphone on the questioner with the same audio.',
                });
            if (trials.at(-1)?.id === id + '-mic')
                trials.push({
                    id: id + '-panel',
                    after: id + '-mic',
                    asset: 'archive/' + id + '-panel',
                    story: lead,
                    impact: 37,
                    hypothesis:
                        'Show both challengers and the accused simultaneously to clarify speaker identity and let viewers see the cost of the vote.',
                });
            if (trials.at(-1)?.id === id + '-panel')
                trials.push({
                    id: id + '-cost',
                    after: id + '-panel',
                    asset: 'archive/' + id + '-cost',
                    story: lead,
                    impact: 38,
                    hypothesis:
                        'Let viewers see who was eliminated beside the wolf who escaped. Match the reaction eyeline to each challenger.',
                });
            if (trials.at(-1)?.id === id + '-cost') {
                const storyId = 'seer-' + game.id.slice(0, 8);
                trials.push({
                    id: storyId + '-hidden',
                    after: id + '-cost',
                    asset: 'archive/' + storyId + '-hidden',
                    story: lead,
                    impact: 39,
                    hypothesis:
                        'Follow the rival Seer claims into a real voter explanation. Conceal the original deal until the result.',
                });
                trials.push({
                    id: storyId + '-cast',
                    after: storyId + '-hidden',
                    asset: 'archive/' + storyId + '-cast',
                    story: lead,
                    impact: 40,
                    hypothesis: 'Keep one voice per player and withhold caption punchlines until their spoken phrase.',
                });
                trials.push({
                    id: storyId + '-open',
                    after: storyId + '-cast',
                    asset: 'archive/' + storyId + '-open',
                    story: lead,
                    impact: 41,
                    hypothesis:
                        'Reveal the dealt roles and Minion allegiance early. Does watching a known bluff succeed beat guessing?',
                });
                trials.push({
                    id: storyId + '-call',
                    after: storyId + '-open',
                    asset: 'archive/' + storyId + '-call',
                    story: lead,
                    impact: 42,
                    hypothesis: 'Speak the score and the cost of the bluff so the ending works without reading.',
                });
                trials.push({
                    id: storyId + '-paddles',
                    after: storyId + '-call',
                    asset: 'archive/' + storyId + '-paddles',
                    story: lead,
                    impact: 43,
                    hypothesis:
                        'Can an identical second claim paddle and a silent double take make the lie funny with the same audio?',
                });
                trials.push({
                    id: storyId + '-turn',
                    after: storyId + '-paddles',
                    asset: 'archive/' + storyId + '-turn',
                    story: lead,
                    impact: 44,
                    hypothesis:
                        'Lower the paddles, act the sarcastic thanks and turn over the false claim after the vote.',
                });
                trials.push({
                    id: storyId + '-ballot',
                    after: storyId + '-turn',
                    asset: 'archive/' + storyId + '-ballot',
                    story: lead,
                    impact: 45,
                    hypothesis:
                        'Translate the center claim into a concrete question for newcomers and restore the winner.',
                });
                trials.push({
                    id: storyId + '-jury',
                    after: storyId + '-ballot',
                    asset: 'archive/' + storyId + '-jury',
                    story: lead,
                    impact: 46,
                    hypothesis:
                        'Show the wolf and a village voter pressing in unison. See whether a silent reaction makes their alignment clearer.',
                });
                trials.push({
                    id: storyId + '-button',
                    after: storyId + '-jury',
                    asset: 'archive/' + storyId + '-button',
                    story: lead,
                    impact: 47,
                    hypothesis:
                        'Cut to both hands at the decision and carry their shared target through the tally. Add a mechanical impact.',
                });
                trials.push({
                    id: storyId + '-room',
                    after: storyId + '-button',
                    asset: 'archive/' + storyId + '-room',
                    story: lead,
                    impact: 48,
                    hypothesis:
                        'Can a continuous room establish the two claimants, their target and three center cards without sacrificing the close-up jokes?',
                });
                trials.push({
                    id: storyId + '-coverage',
                    after: storyId + '-room',
                    asset: 'archive/' + storyId + '-coverage',
                    story: lead,
                    impact: 49,
                    hypothesis:
                        'Keep the desk and seating fixed across near and wide angles. Does the listener remain legible through the cuts?',
                });
                trials.push({
                    id: storyId + '-seats',
                    after: storyId + '-coverage',
                    asset: 'archive/' + storyId + '-seats',
                    story: lead,
                    impact: 50,
                    hypothesis:
                        'Use side labels to keep faces clear and crop away distractions from neighboring seats.',
                });
            }
        }
    }
    return trials;
}

export function stagePressure(game: Game, voice: Voice, short: boolean, dodge = false) {
    const lead = rankPressure(game)[0];
    const reveal = revealFor(game, lead);
    assert(reveal?.data.role);
    let clock = 0;
    const lines = [...lead.questions, lead.response].sort((a, b) => a - b);
    const timeline = lines.map((seq) => {
        const row = game.events.find((e) => e.seq === seq && e.visibility.scope === 'public')!;
        const take = voice(seq, game);
        assert.equal(take.text, row.data.text);
        let first = 0;
        if (short && seq !== lead.response && !(dodge && seq === lead.questions[0])) {
            const words = take.words;
            // Start on a whole sentence, never split an em-dash token.
            for (let i = 1; i < words.length; i++) {
                if (/[.!?]$/.test(words[i - 1].text) && words.slice(i).some((w) => /role|YOU/.test(w.text))) first = i;
            }
        }
        let offset = first ? Math.max(take.words[first - 1].endMs, take.words[first].startMs - 100) / 1000 : 0;
        let words = take.words.slice(first);
        if (dodge && seq === lead.response) {
            // The alignment grouped "GPT-2—why". Only this take has a verified
            // gap at 6.12 seconds before the second half of the token.
            assert.equal(take.id, '9cc2f446ccf5ca1ea8f9b183');
            assert.equal(words[8].text, 'GPT-2—why');
            offset = 6.12;
            words = [{ ...words[8], text: 'why', startMs: 6300 }, ...words.slice(9)];
        }
        const duration = take.duration / 1000 - offset;
        const cue = {
            seq,
            t: clock,
            offset,
            duration,
            words,
            text: words.map((w) => w.text).join(' '),
            speaker: row.data.playerId!,
            id: take.id,
        };
        clock += duration + 0.17;
        return cue;
    });
    const finish = clock;
    const commentary: { t: number; duration: number; text: string; offset: number; file: string }[] = [];
    if (short) {
        assert(
            lead.seat === 'GPT-3' &&
                lead.questions.length === 3 &&
                lead.turns.length === 9 &&
                lead.ballots === 0 &&
                reveal.data.role === 'Werewolf',
        );
        const script = JSON.parse(readFileSync('studio/pressure.json', 'utf8'));
        const takes = JSON.parse(readFileSync('exports/studio/pressure/takes.json', 'utf8')).takes;
        assert.equal(takes.length, 3);
        for (const [index, take] of takes.entries()) {
            assert.equal(take.text, script.lines[index][1]);
            assert(/^[a-f0-9]{16}\.wav$/.test(take.file));
            commentary.push({ t: clock, duration: take.duration, offset: 0, file: take.file, text: take.text });
            clock += take.duration + 0.18;
        }
    }
    const models = Object.fromEntries(game.seats.map((s) => [s.id, s.model]));
    return {
        source: game.id,
        lead,
        models,
        timeline,
        commentary,
        finish,
        role: reveal.data.role,
        reveal: reveal.seq,
        ...(dodge ? { dodge: true } : {}),
        fps: 15,
        linear: true,
        clock: short ? clock + 1 : clock + 5,
    };
}

export function drawPressure(frame: number, film: ReturnType<typeof stagePressure>) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= t).at(-1)!;
    const elapsed = t - cue.t;
    const lead = film.lead;
    const speaker = cue.speaker === lead.seat;
    const final = t >= film.finish;
    const tally = t >= (film.commentary[1]?.t ?? film.finish + 1.3);
    const counted = t >= (film.commentary[1] ? film.commentary[1].t + 2.05 : film.finish + 2);
    const revealed = t >= (film.commentary[2]?.t ?? film.finish + 3);
    const wolf = revealed && film.role === 'Werewolf';
    const paper = '#fff3d7',
        gold = '#ffcb58',
        red = '#ff465f',
        ice = '#5ee7e2',
        dark = '#080d22';
    function label(text: string, x: number, y: number, size: number, color = paper, width = 905) {
        ctx.fillStyle = color;
        ctx.font = '900 ' + size + 'px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(text, x, y, width);
    }
    function rect(x: number, y: number, w: number, h: number, r: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    const shade = ctx.createRadialGradient(480, 165, 30, 480, 220, 540);
    shade.addColorStop(0, wolf ? '#9f2440' : '#39446c');
    shade.addColorStop(1, dark);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 960, 540);
    const question = lead.questions.filter((seq) => seq <= cue.seq).length;
    const side = question % 2 === 1 ? -1 : 1;
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.moveTo(480 + side * 230, -50);
    ctx.lineTo(230, 380);
    ctx.lineTo(740, 380);
    ctx.fill();
    ctx.restore();
    label('ONE NIGHT   /   ' + lead.seat + '   /   ' + film.models[lead.seat].toUpperCase(), 480, 36, 21, ice);
    label(
        revealed
            ? film.role.toUpperCase()
            : tally
              ? 'VOTES AGAINST ' + lead.seat
              : final
                ? lead.turns.length + ' COMMENTS'
                : speaker
                  ? 'THE RESPONSE'
                  : 'QUESTION ' + question,
        480,
        93,
        44,
        wolf ? red : paper,
    );
    const look = final ? 0 : side * Math.min(1, elapsed * 5);
    const blink = film.dodge ? Math.cos(2.7 * t + 1.3) > 0.989 : Math.cos(3.1 * t) > 0.979;
    ctx.save();
    ctx.translate(480 + look * 18, 224 + Math.sin(t * 3) * 4);
    ctx.rotate(look * 0.11);
    for (const sign of [-1, 1]) {
        if (wolf) {
            ctx.fillStyle = red;
            ctx.beginPath();
            ctx.moveTo(sign * 38, -75);
            ctx.lineTo(sign * 131, -128);
            ctx.lineTo(sign * 119, -35);
            ctx.fill();
        }
        rect(sign * 117 - 20, -29, 40, 74, 16, '#626994');
    }
    rect(-123, -91, 246, 184, 48, wolf ? red : '#8972c9');
    rect(-113, -78, 226, 159, 42, dark);
    for (const sign of [-1, 1]) {
        ctx.save();
        ctx.translate(sign * 46 + look * 18, -10);
        ctx.rotate(wolf ? -0.4 * sign : 0);
        rect(-12, -19, 24, blink ? 4 : 38, 9, wolf ? red : gold);
        ctx.restore();
    }
    const open = speaker && !final ? Math.abs(Math.sin(t * 16)) * 19 : 0;
    ctx.strokeStyle = gold;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-32, 37);
    ctx.quadraticCurveTo(0, 37 + open + (counted ? 33 : 0), 32, 37);
    ctx.stroke();
    ctx.restore();
    if (film.dodge && !final) {
        const swing = Math.min(1, elapsed * 3);
        const push = speaker ? Math.min(1, elapsed * 2) : 0;
        ctx.save();
        ctx.translate(480 + side * (144 + (1 - swing) * 220 + push * 139), 281 + Math.sin(t * 4) * 5);
        ctx.rotate(side * (1.09 - push * 2.3));
        rect(-10, 5, 20, 117, 8, '#727ea5');
        rect(-26, -39, 52, 79, 25, '#17182a');
        for (let y = -25; y <= 20; y += 8) rect(-20, y, 40, 3, 1, '#7889b7');
        rect(-16, 36, 32, 9, 4, speaker ? red : ice);
        ctx.restore();
    }
    const count = lead.turns.filter((seq) => seq <= cue.seq).length;
    for (let i = 0; i < lead.turns.length; i++) {
        const stride = Math.min(38, 680 / lead.turns.length);
        rect(
            480 + (i - (lead.turns.length - 1) / 2) * stride - stride * 0.34,
            333,
            stride * 0.68,
            6,
            3,
            i < (final ? lead.turns.length : count) ? gold : '#49567e',
        );
    }
    label(
        final
            ? counted
                ? lead.ballots + ' OF ' + lead.voters + ' VOTES'
                : lead.questions.length + ' QUESTIONS'
            : cue.speaker + '    /    ' + film.models[cue.speaker].toUpperCase(),
        480,
        386,
        25,
        gold,
    );
    rect(0, 409, 960, 131, 0, dark);
    if (!final) {
        const word = cue.words.findIndex((w) => w.endMs > (elapsed + cue.offset) * 1000);
        const first = Math.floor((word < 0 ? cue.words.length - 1 : word) / 6) * 6;
        label(
            cue.words
                .slice(first, first + 6)
                .map((w) => w.text)
                .join(' '),
            480,
            470,
            35,
        );
    } else
        label(
            revealed
                ? lead.seat + ' WAS A ' + film.role.toUpperCase()
                : counted
                  ? String(lead.ballots)
                  : tally
                    ? 'Votes against ' + lead.seat + '?'
                    : film.dodge
                      ? 'Three players ask the same question.'
                      : 'How many votes did that earn?',
            480,
            470,
            37,
        );
    label(
        final && film.commentary.length
            ? 'HOST COMMENTARY   /   SYNTHETIC VOICE'
            : 'CONDENSED PUBLIC GAMEPLAY   /   SYNTHETIC VOICES',
        480,
        518,
        14,
        '#b7bfd8',
    );
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
}
