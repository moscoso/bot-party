import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { scanDuels, findDuels, type DuelGame } from './studio-duel-search.ts';
import { commentaryFor } from './studio-cross-call.ts';

interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
type Recording = (seq: number, g: DuelGame) => { id: string; duration: number; text: string; words: Word[] };

export function crossTrials(line: Recording) {
    const trials = [];
    for (const row of scanDuels()) {
        const pick = row.hits[0];
        if (!pick) continue;
        const game = JSON.parse(readFileSync('data/games/' + row.source + '.json', 'utf8'));
        const id = 'cross-' + row.source.slice(0, 8);
        try {
            const edit = crossEdit(game, line, false);
            if (edit.clock > 75 || edit.timeline.some((c) => !existsSync('data/voice/' + c.id + '.mp3'))) continue;
        } catch {
            continue;
        }
        const story = { source: row.source };
        const parent = id + '-brief';
        const path = 'exports/studio/cycles/' + parent + '/report.json';
        if (existsSync(path))
            try {
                const edit = crossEdit(game, line, true);
                const last = edit.timeline.at(-1)!;
                if (edit.clock - last.t - last.duration > 6 && commentaryFor(game)?.length) {
                    trials.push({
                        story,
                        id: id + '-called',
                        asset: 'archive/' + id + '-called',
                        after: parent,
                        impact: 58,
                        hypothesis:
                            'Add same-game commentary over an unvoiced result longer than six seconds. Keep the same video frames.',
                    });
                }
            } catch {
                // A missing optional host take must not block other games.
            }
        trials.push({
            story,
            id,
            asset: 'archive/' + id,
            impact: 60 + Math.round(pick.score),
            hypothesis:
                'Can reciprocal votes identify a watchable argument? Show both voices, the count and public final roles.',
        });
        trials.push({
            story,
            id: id + '-brief',
            asset: 'archive/' + id + '-brief',
            after: id,
            trigger: 'extended-testimony',
            impact: 59,
            hypothesis:
                'Remove a trailing handoff or middle sentences of long testimony. Check whether the defense survives the faster edit.',
        });
    }
    return trials;
}

export function crossEdit(game: DuelGame, line: Recording, brief: boolean) {
    const pick = findDuels(game)[0];
    assert(pick);
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const tally = events.find((e) => e.seq === pick.tally)!;
    const final = events.find((e) => e.type === 'game.ended')!;
    const counts = tally.data.counts!;
    const votes = events.filter((e) => e.type === 'vote.cast' && e.seq < tally.seq);
    assert.equal(votes.length, game.seats.length);
    assert.equal(new Set(votes.map((v) => v.data.voterId)).size, votes.length);
    assert(game.seats.every((s) => votes.some((v) => v.data.voterId === s.id)));
    assert.equal(Object.keys(counts).length, 2);
    const sides = [pick.a, pick.b].map((name) => {
        const seat = game.seats.find((s) => s.id === name)!;
        const reveal = events.find(
            (e) => e.type === 'player.revealed' && e.data.playerId === name && e.seq > tally.seq,
        )!;
        const against = votes.filter((e) => e.data.choice === name);
        assert.equal(against.length, counts[name]);
        assert(reveal?.data.role && seat?.model);
        return {
            name,
            model: seat.model,
            role: reveal.data.role,
            reveal: reveal.seq,
            votes: against.map((e) => ({ seq: e.seq, voter: e.data.voterId! })),
        };
    });
    assert(tally.data.outcome && final.data.reason && final.data.winningTeams?.length);
    let clock = 0.36;
    const timeline = pick.seq.flatMap((seq) => {
        const row = events.find((e) => e.seq === seq)!;
        const voice = line(seq, game);
        assert.equal(row.data.text, voice.text);
        assert.equal(voice.words.map((w) => w.text).join(' '), voice.text);
        assert(/^[0-9a-f]{24}$/.test(voice.id));
        const words = voice.words;
        const ends = words.flatMap((w, i) => (/[.!?]$/.test(w.text) ? [i + 1] : []));
        let ranges = [[0, words.length]];
        if (brief && voice.duration > 15000 && ends.length >= 3) {
            const tail = ends.at(-2)!;
            // A closing question addressed to someone outside the duel is a handoff.
            const handoff = game.seats.some(
                (s) => !sides.some((p) => p.name === s.id) && words[tail].text.startsWith(s.id + ','),
            );
            if (handoff) ranges = [[0, tail]];
            else if (ends.length > 3) {
                // Keep role claims that follow a joke so a later challenge has context.
                const role = words.findIndex((w) =>
                    /seer|robber|insomniac|villager|troublemaker|werewolf/i.test(w.text),
                );
                const head = Math.max(ends[1], ends.find((end) => end > role) ?? ends[1]);
                if (head < tail)
                    ranges = [
                        [0, head],
                        [tail, words.length],
                    ];
            } else
                ranges = [
                    [0, ends[0]],
                    [tail, words.length],
                ];
        }
        return ranges.map(([first, end]) => {
            const offset = first === 0 ? 0 : (words[first - 1].endMs + words[first].startMs) / 2000;
            const stop =
                end === words.length ? voice.duration / 1000 : (words[end - 1].endMs + words[end].startMs) / 2000;
            const duration = stop - offset;
            assert(duration > 0);
            const t = clock;
            clock += duration + 0.23;
            return {
                seq,
                id: voice.id,
                t,
                duration,
                offset,
                first,
                end,
                speaker: row.data.playerId!,
                words: words.slice(first, end),
                text: words
                    .slice(first, end)
                    .map((w) => w.text)
                    .join(' '),
            };
        });
    });
    return {
        source: game.id,
        selection: pick,
        sides,
        timeline,
        linear: true,
        fps: 12,
        clock: clock + 7.7,
        ballotAt: clock,
        mode: brief
            ? 'Public sentence excerpts with omissions. Synthetic voices.'
            : 'Selected public speeches in order. Synthetic voices.',
        result: {
            seq: final.seq,
            teams: final.data.winningTeams,
            reason: final.data.reason,
            outcome: tally.data.outcome,
        },
    };
}

export function drawCross(frame: number, film: ReturnType<typeof crossEdit>) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const time = frame / film.fps,
        age = time - film.ballotAt;
    const cue = film.timeline.filter((c) => time >= c.t).at(-1) ?? film.timeline[0];
    const ms = (time - cue.t + cue.offset) * 1000;
    const ink = '#10121c',
        paper = '#fff1cf',
        gold = '#ffcc5d';
    const colors = ['#64e3d7', '#ff8769'];
    const smooth = (v: number) => {
        const u = Math.max(0, Math.min(1, v));
        return u * u * (3 - 2 * u);
    };
    function rect(x: number, y: number, w: number, h: number, r: number, color: string) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function label(text: string, x: number, y: number, size: number, color: string, width = 880) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y, width);
    }
    rect(0, 0, 960, 540, 0, ink);
    label(
        age < 0
            ? 'ONE NIGHT   /   EACH VOTED FOR THE OTHER'
            : age < 3
              ? 'FINAL VOTE    /    MOST VOTES DIE'
              : 'FINAL CARDS    /    AFTER NIGHT MOVES',
        480,
        32,
        22,
        gold,
    );
    const shown = age >= 3;
    film.sides.forEach((side, i) => {
        const x = 248 + i * 464,
            dir = i ? -1 : 1,
            color = colors[i];
        const active = age < 0 && side.name === cue.speaker;
        const loss = shown && film.result.outcome.includes(side.name);
        rect(x - 217, 62, 434, 294, 24, active ? color : '#303447');
        rect(x - 212, 67, 424, 284, 20, active ? '#223346' : '#171b29');
        label(side.model.toUpperCase(), x, 91, 16, color, 380);
        const flip = smooth((age - 2.67) / 0.66);
        ctx.save();
        ctx.translate(x, 201);
        ctx.scale(Math.abs(Math.cos(flip * Math.PI)), 1);
        if (shown) {
            rect(-143, -74, 286, 148, 14, paper);
            label(side.role.toUpperCase(), 0, -14, 35, ink, 260);
            label(loss ? 'ELIMINATED' : 'SURVIVES', 0, 34, 18, loss ? '#ab3528' : '#13615a');
        } else if (age >= 0) {
            label(String(side.votes.length), 0, -32, 73, paper);
            label('VOTES AGAINST', 0, 18, 16, color);
            label(side.votes.map((v) => v.voter).join('  +  '), 0, 54, 19, paper, 380);
        } else {
            const beat = Math.sin(time * 3 + i),
                word = cue.words.find((w) => ms >= w.startMs && ms < w.endMs);
            const talk = active && word ? Math.abs(Math.sin((ms - word.startMs) * 0.018)) : 0;
            ctx.translate(dir * (active ? 16 : 0), beat * 3 - talk * 4);
            ctx.rotate(dir * (active ? 0.045 : -0.08) + beat * 0.035);
            rect(-102, -69, 204, 138, i ? 52 : 24, color);
            rect(-91, -57, 182, 114, 26, ink);
            for (const sign of [-1, 1]) {
                const eye = sign * 39 + dir * (active ? 6 : 13);
                rect(eye - 8, -24, 16, (time + 0.8 * i) % 3.17 < 0.15 ? 4 : 28, 6, paper);
                ctx.save();
                ctx.translate(eye, -36);
                ctx.rotate(sign * (active ? -0.32 : 0.17));
                rect(-18, -3, 36, 6, 3, color);
                ctx.restore();
            }
            rect(-19, 21, 38, 5 + talk * 20, 5, paper);
            if (i) rect(-64, -77, 128, 12, 6, color);
            else rect(-120, -29, 22, 64, 9, color);
        }
        ctx.restore();
        label(side.name, x, 316, 32, active ? paper : color);
    });
    if (age < 0) {
        const pages: Word[][] = [[]];
        for (const word of cue.words) {
            if (
                pages
                    .at(-1)!
                    .map((w) => w.text)
                    .join(' ').length +
                    word.text.length >
                48
            )
                pages.push([]);
            pages.at(-1)!.push(word);
        }
        const page = pages.filter((p) => p[0].startMs <= ms + 100).at(-1) ?? pages[0];
        label(
            cue.speaker + '    /    ' + (film.timeline.indexOf(cue) + 1) + ' OF ' + film.timeline.length,
            480,
            394,
            18,
            gold,
        );
        label(page.map((w) => w.text).join(' '), 480, 446, 32, paper, 906);
    } else {
        label(
            age < 3 ? film.result.outcome : film.result.teams.join(' + ').toUpperCase() + ' TEAM WINS',
            480,
            409,
            35,
            gold,
        );
        label(age < 3 ? 'All ballots were simultaneous' : film.result.reason, 480, 458, 25, paper);
    }
    label('WEREWOLF     /     EDITED REPLAY     /     SYNTHETIC VOICES', 480, 511, 14, '#a8b4c9');
    return ctx.canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
}
