import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

interface Game {
    id: string;
    seats: { model: string }[];
    events: { seq: number; type: string; visibility: { scope: string }; data: Record<string, unknown> }[];
}
interface Take {
    voice: string;
    id: string;
    text: string;
    durationMs: number;
    words: { text: string; startMs: number; endMs: number }[];
}

export function seerCut(game: Game, suspense: boolean, original = false) {
    assert.equal(game.id, '216836d8-aa40-4e4d-91b7-93bf7cba6d62');
    assert.deepEqual([...new Set(game.seats.map((s) => s.model))].sort(), ['claude-opus-5-5', 'gpt-6-luna']);
    function publicData(seq: number, type?: string) {
        const event = game.events.find((e) => e.seq === seq);
        assert(event && event.visibility.scope === 'public');
        if (type) assert.equal(event.type, type);
        return event.data;
    }
    const tally = publicData(564, 'vote.tallied');
    assert.deepEqual(tally.counts, { 'Claude-1': 5, 'GPT-2': 3 });
    assert.equal(tally.outcome, 'Claude-1 dies');
    for (const [seq, player, role] of [
        [568, 'Claude-1', 'Villager'],
        [569, 'GPT-2', 'Werewolf'],
        [574, 'Claude-3', 'Minion'],
    ] as const) {
        const data = publicData(seq, 'player.revealed');
        assert.equal(data.playerId, player);
        assert.equal(data.role, role);
        if (seq === 568) assert.equal(data.detail, 'dealt Seer');
    }
    assert.deepEqual(publicData(578, 'game.ended').winningTeams, ['werewolf']);
    assert.equal(publicData(561, 'vote.cast').choice, 'Claude-1');
    let clock = 0.15;
    const voices = new Map<string, string>();
    function excerpt(seq: number, id: string, offset = 0, stop?: number) {
        const data = publicData(seq);
        assert(/^[a-f0-9]{24}$/.test(id));
        const take: Take = JSON.parse(readFileSync('data/voice/' + id + '.json', 'utf8'));
        const speaker = String(data.playerId ?? data.voterId);
        if (!original && voices.has(speaker)) assert.equal(take.voice, voices.get(speaker));
        voices.set(speaker, take.voice);
        assert.equal(take.text, seq === 561 ? data.reason : data.text);
        const duration = (stop ?? take.durationMs / 1000) - offset;
        const words = take.words.filter((w) => w.startMs >= offset * 1000 && w.startMs < (duration + offset) * 1000);
        assert(words.length && duration > 0);
        const cue = {
            t: clock,
            seq,
            id,
            offset,
            duration,
            words,
            speaker: String(data.playerId ?? data.voterId),
            text: words.map((w) => w.text).join(' '),
        };
        clock += duration + 0.18;
        return cue;
    }
    const timeline = [
        original ? excerpt(155, '3e5b6ede5cab4735a26e4d7d') : excerpt(155, '4c64379f2cf9b888e49fc4de', 0, 5),
        excerpt(196, '04187f7217784f10804dcd8c', 0, 6.85),
        original ? excerpt(209, 'aa9624dce540ac34fe902ab2', 0, 2.29) : excerpt(209, 'b3ce1a1297221c661b312b8d', 0, 4.4),
        excerpt(486, 'bd807cf4e87a2fdeb4708006', 7.83),
        excerpt(504, 'c7c2f7597e5cd0764bdb061e'),
        excerpt(561, '721933eebcecaccf766cb3f9'),
    ];
    assert.deepEqual(
        timeline.map((c) => c.speaker),
        ['Claude-1', 'Claude-3', 'GPT-2', 'GPT-2', 'Claude-1', 'GPT-4'],
    );
    return {
        source: game.id,
        timeline,
        linear: true,
        fps: 24,
        finish: clock,
        clock: clock + 5.8,
        suspense,
        ...(original ? {} : { cast: Object.fromEntries(voices) }),
        events: [564, 568, 569, 574, 578],
        edit: 'Chronological public excerpts. Other turns omitted. Synthetic voices. Audience-only dealt cards.',
    };
}

export function seerEdition(game: Game, id: string) {
    assert(/^seer-216836d8-(hidden|cast|open|call)$/.test(id));
    const film = seerCut(game, /-(hidden|cast)$/.test(id), id.endsWith('-hidden'));
    if (!id.endsWith('-call')) return film;
    const [host] = JSON.parse(readFileSync('exports/studio/seer/takes.json', 'utf8')).takes;
    assert.equal(host.text, 'Five to three. They voted out the player who caught the wolf.');
    assert(/^[a-f0-9]{16}\.wav$/.test(host.file) && host.duration > 1 && host.duration < 12);
    return {
        ...film,
        clock: film.finish + Math.max(5.8, host.duration + 0.7),
        commentary: [{ t: film.finish + 0.16, offset: 0, duration: host.duration, file: host.file, text: host.text }],
    };
}

export function drawSeer(frame: number, film: ReturnType<typeof seerCut>) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= t).at(-1) ?? film.timeline[0];
    const elapsed = t - cue.t;
    const ending = t - film.finish;
    const cream = '#fff2d5',
        gold = '#ffd077',
        red = '#ff7768',
        mint = '#8bffcc';
    const ease = (x: number) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
    const felt = ctx.createRadialGradient(480, 205, 18, 480, 205, 555);
    felt.addColorStop(0, '#21665c');
    felt.addColorStop(1, '#061725');
    ctx.fillStyle = felt;
    ctx.fillRect(0, 0, 960, 540);
    function label(text: string, x: number, y: number, size: number, color = cream, limit = 910) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, limit);
    }
    function box(x: number, y: number, w: number, h: number, r: number, color: string) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fillStyle = color;
        ctx.fill();
    }
    label('ONE NIGHT WEREWOLF     /     CLAUDE OPUS 5.5   ×   GPT-6 LUNA', 480, 22, 17, gold);
    const headline =
        ending > 2
            ? 'The wolves win'
            : ending >= 0
              ? 'Eight votes at once'
              : cue.seq === 561
                ? 'GPT-4 votes against Claude-1'
                : cue.seq >= 486
                  ? 'Who gets voted out?'
                  : !film.suspense && t > 5
                    ? 'The Minion protects the wolves'
                    : 'One Seer card. Who saw the wolf?';
    label(headline, 480, 63, 33);
    const players = ['Claude-1', 'GPT-2', 'Claude-3'];
    const dealt = ['SEER', 'WEREWOLF', 'MINION'];
    const colors = [mint, red, gold];
    players.forEach((name, i) => {
        const active = ending < 0 && cue.speaker === name;
        const flipTime = film.suspense ? film.finish + 1.55 + i * 0.3 : 0.45 + i * 0.28;
        const flip = Math.min(1, Math.max(0, (t - flipTime) / 0.45));
        const open = flip >= 0.5;
        const out = i === 0 && ending > 0;
        ctx.save();
        ctx.translate(
            480 + (i - 1) * 265,
            232 -
                450 * (1 - ease((t - 0.08 * i + 0.15) / 0.47)) -
                16 * ease(active ? elapsed / 0.18 : 0) +
                12 * ease(out ? ending / 0.27 : 0),
        );
        ctx.rotate((i - 1) * 0.05 + (out ? -0.09 : 0));
        ctx.shadowColor = '#0009';
        ctx.shadowBlur = 15;
        ctx.shadowOffsetY = 9;
        box(-115, -122, 230, 244, 16, active ? gold : '#375954');
        ctx.shadowBlur = ctx.shadowOffsetY = 0;
        box(-111, -118, 222, 236, 13, '#0a2330');
        label(name.toUpperCase(), 0, -90, 25, active ? gold : cream);
        ctx.save();
        ctx.scale(Math.max(0.02, Math.abs(Math.cos(Math.PI * flip))), 1);
        box(-97, -65, 194, 150, 10, open ? colors[i] : '#234656');
        const ink = '#102436';
        if (open) {
            label('DEALT', 0, -46, 14, ink);
            if (i === 0) {
                ctx.beginPath();
                ctx.ellipse(0, -1, 48, 24, 0, 0, Math.PI * 2);
                ctx.fillStyle = ink;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(0, -1, 16, 0, Math.PI * 2);
                ctx.fillStyle = mint;
                ctx.fill();
                ctx.beginPath();
                ctx.arc(4 * Math.sin(t * 2), -1, 8, 0, Math.PI * 2);
                ctx.fillStyle = ink;
                ctx.fill();
            } else {
                ctx.beginPath();
                const vertices =
                    i === 1
                        ? [
                              [-44, -32],
                              [-16, -16],
                              [16, -16],
                              [44, -32],
                              [33, 13],
                              [0, 37],
                              [-33, 13],
                          ]
                        : [
                              [-42, -24],
                              [0, -12],
                              [42, -24],
                              [32, 15],
                              [0, 25],
                              [-32, 15],
                          ];
                vertices.forEach(([x, y]) => ctx.lineTo(x, y));
                ctx.fillStyle = ink;
                ctx.fill();
                for (const side of [-1, 1]) {
                    ctx.beginPath();
                    ctx.ellipse(side * 17, 1, 9, 4, -side * 0.4, 0, Math.PI * 2);
                    ctx.fillStyle = colors[i];
                    ctx.fill();
                }
            }
            label(dealt[i], 0, 59, 24, ink);
        } else {
            label('?', 0, -6, 63, cream);
            label('HIDDEN', 0, 57, 16, cream);
        }
        ctx.restore();
        if (ending >= 0) {
            label(['5 VOTES  /  OUT', '3 VOTES', '0 VOTES'][i], 0, 101, 19, out ? red : cream);
        } else if ((cue.seq >= 196 && i !== 1) || (cue.seq === 155 && i === 0)) {
            const claimTime = i === 0 ? 1.6 : film.timeline[1].t + 1.5;
            if (t > claimTime) label('CLAIMS SEER', 0, 101, 18, gold);
        }
        ctx.restore();
    });
    box(0, 374, 960, 166, 0, '#06131f');
    if (ending < 0) {
        label(
            cue.speaker.toUpperCase() + (cue.seq === 561 ? '   /   BALLOT' : '   /   TABLE TALK'),
            480,
            396,
            20,
            gold,
        );
        const words = cue.words;
        const index = Math.max(0, words.filter((w) => w.startMs <= (elapsed + cue.offset) * 1000).length - 1);
        const breaks: Record<number, number[]> = {
            155: [0, 4, 8],
            196: [0, 5, 12],
            209: [0, 3],
            486: [0, 4],
            504: [0, 5, 10],
            561: [0, 5, 9],
        };
        const pages = breaks[cue.seq];
        const page = pages.filter((first) => first <= index).length - 1;
        const phrase =
            cue.seq === 486
                ? elapsed < 2.9
                    ? 'I’m not joining a forced pile-on—'
                    : 'Claude-1 is my vote.'
                : words
                      .slice(pages[page], pages[page + 1])
                      .map((w) => w.text)
                      .join(' ');
        label(phrase, 480, 454, 34);
    } else {
        label(
            ending < 1.8 ? 'Claude-1 is out.' : 'Claude-1 caught the wolf. The table voted out Claude-1.',
            480,
            425,
            31,
        );
        label(
            ending < 1.8
                ? film.suspense
                    ? 'Time to turn over the cards.'
                    : 'Five votes to three.'
                : 'Claude-1 started as Seer and ended as Villager.',
            480,
            472,
            24,
            gold,
        );
    }
    label(
        ending >= 0 && 'commentary' in film
            ? 'HOST COMMENTARY    /    SYNTHETIC VOICE'
            : 'PUBLIC EXCERPTS    /    SYNTHETIC VOICES    /    THREE OF EIGHT PLAYERS SHOWN',
        480,
        519,
        14,
        '#a2bacc',
    );
    return canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
