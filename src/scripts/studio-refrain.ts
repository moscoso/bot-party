import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

interface PublicRow {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        playerId?: string;
        text?: string;
        role?: string;
        to?: string;
        president?: string;
        target?: string;
        wasHitler?: boolean;
        office?: string;
        claim?: string;
        round?: number;
        winningTeams?: string[];
    };
}
interface Game {
    id: string;
    gameType: string;
    seats: { model: string }[];
    events: PublicRow[];
}
interface Word {
    text: string;
    startMs: number;
    endMs: number;
}
type Voice = (seq: number, game: Game) => { id: string; words: Word[]; duration: number; text: string };

// Work backwards from a public execution. A reported discard is a claim, not a verified draw.
export function discardCallback(game: Game) {
    if (game.gameType !== 'secret-hitler') return;
    const rows = game.events.filter((row) => row.visibility.scope === 'public');
    const end = rows.find((row) => row.type === 'game.ended' && row.data.winningTeams?.includes('liberal'));
    const outcome = rows.find((row) => row.type === 'secret-hitler.execution' && row.data.wasHitler);
    if (!outcome || !end || end.seq <= outcome.seq) return;
    const { president, target } = outcome.data;
    if (!target || !president) return;
    const speech = rows.filter((row) => row.type === 'player.spoke' && row.data.text && row.seq < outcome.seq);
    const decision = speech.at(-1);
    if (
        decision?.data.playerId !== president ||
        !decision.data.text?.includes(target + ',') ||
        !/discarded Liberal/i.test(decision.data.text)
    )
        return;
    const claim = rows.find(
        (row) =>
            row.seq < decision.seq &&
            row.type === 'secret-hitler.claim' &&
            row.data.office === 'president' &&
            row.data.playerId === target &&
            row.data.claim === 'FFL→FF',
    );
    if (!claim) return;
    const admission = speech.find(
        (row) => row.seq > claim.seq && row.data.playerId === target && /discarded the Liberal/i.test(row.data.text!),
    );
    if (!admission) return;
    const protest = speech[speech.indexOf(admission) + 1];
    if (!protest || !protest.data.text?.includes(target) || !/threw it away/i.test(protest.data.text)) return;
    const speakers = new Set<string>();
    const chorus = speech
        .filter((row) => {
            const player = row.data.playerId;
            if (!player || speakers.has(player) || !/\bno choice\b/i.test(row.data.text!)) return false;
            speakers.add(player);
            return true;
        })
        .map((row) => row.seq);
    if (chorus.length < 3) return;
    return {
        source: game.id,
        target,
        president,
        claim: claim.seq,
        round: claim.data.round,
        admission: admission.seq,
        protest: protest.seq,
        decision: decision.seq,
        chorus,
        outcome: outcome.seq,
        end: end.seq,
    };
}
type Story = NonNullable<ReturnType<typeof discardCallback>>;

export function refrainTrials(voice: Voice) {
    const trials = [];
    for (const file of readdirSync('data/games').filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))) {
        const game: Game = JSON.parse(readFileSync('data/games/' + file, 'utf8'));
        if (file !== game.id + '.json' || !game.seats.every((s) => ['gpt-6-luna', 'claude-opus-5-5'].includes(s.model)))
            continue;
        const story = discardCallback(game);
        if (!story) continue;
        try {
            stageRefrain(game, voice, true);
        } catch {
            continue;
        }
        const id = 'refrain-' + game.id.slice(0, 8);
        if (investigation(game, story.target, story.decision) && existsSync('exports/studio/discard/takes.json')) {
            try {
                const original = refrainEdition(game, voice, id + '-double');
                trials.push({
                    id: id + '-double',
                    asset: 'archive/' + id + '-double',
                    after: id + '-bin',
                    impact: 32,
                    story,
                    hypothesis:
                        'Play the public investigation claim before the decision. Reveal both roles with local commentary.',
                });
                const version = id + '-pause';
                if (
                    existsSync('exports/studio/cycles/' + version + '/report.json') &&
                    existsSync('exports/studio/cycles/discard-feature/report.json')
                ) {
                    trials.push({
                        id: id + '-evidence',
                        asset: 'archive/' + id + '-evidence',
                        after: id + '-stage',
                        impact: 34,
                        story,
                        hypothesis:
                            'Cut from the speaker back to a public claim graphic as the checked player is named.',
                    });
                    trials.push(
                        {
                            id: id + '-reaction',
                            asset: 'archive/' + id + '-reaction',
                            impact: 33,
                            story,
                            hypothesis:
                                'Replace the static decision with the exact recorded performance and a cut to the accused.',
                        },
                        {
                            id: id + '-stage',
                            asset: 'archive/' + id + '-stage',
                            after: id + '-reaction',
                            impact: 33,
                            story,
                            hypothesis:
                                'Use matched 3D footage for the dispute and investigation while keeping the comic title beat.',
                        },
                    );
                }
                const check = original.timeline.find((c) => c.kind === 'check')!;
                if (
                    existsSync('exports/studio/cycles/' + id + '-double/report.json') &&
                    !existsSync('exports/studio/cycles/' + version + '/report.json')
                ) {
                    const repair = refrainEdition(game, voice, version).timeline.find((c) => c.kind === 'check')!;
                    if (repair.duration - check.duration > 0.12) {
                        trials.push({
                            id: version,
                            asset: 'archive/' + version,
                            after: id + '-double',
                            impact: 33,
                            story,
                            hypothesis:
                                'Activity continues after the last aligned word. Let the name finish before the next speaker enters.',
                        });
                    }
                }
            } catch {
                // Cached commentary is specific to one result. Other matches remain eligible for the original cuts.
            }
        }
        if (
            game.events.some(
                (row) =>
                    row.seq === story.protest &&
                    row.visibility.scope === 'public' &&
                    /nobody bins blue/i.test(row.data.text ?? ''),
            )
        ) {
            trials.push({
                id: id + '-bin',
                after: id + '-chorus',
                asset: 'archive/' + id + '-bin',
                story,
                impact: 31,
                hypothesis:
                    'Cut the explanation down to the discard and the retort. Show the handoff and isolate the final decision.',
            });
        }
        trials.push(
            {
                id,
                asset: 'archive/' + id,
                story,
                impact: 30,
                hypothesis: 'Follow the discarded policy from public admission to final judgment.',
            },
            {
                id: id + '-chorus',
                after: id,
                asset: 'archive/' + id + '-chorus',
                story,
                impact: 30,
                hypothesis: 'Use the repeated phrase as a comic refrain before showing who had a choice.',
            },
        );
    }
    return trials;
}

export function investigation(game: Game, target: string, before: number) {
    const rows = game.events.filter((row) => row.visibility.scope === 'public');
    const claim = rows.find(
        (row) =>
            row.type === 'player.spoke' &&
            row.seq < before &&
            row.data.playerId === target &&
            row.data.to &&
            row.data.text?.startsWith('I saw Liberal on ' + row.data.to + '.'),
    );
    if (!claim) return;
    const subject = claim.data.to!;
    const check = rows.find(
        (row) =>
            row.seq < claim.seq &&
            row.type === 'narration' &&
            row.data.text?.includes(target + ' investigates ' + subject + "'s loyalty."),
    );
    const reveal = rows.find(
        (row) =>
            row.seq > before &&
            row.type === 'player.revealed' &&
            row.data.playerId === subject &&
            row.data.role === 'Fascist',
    );
    if (check && reveal) return { subject, claim: claim.seq, check: check.seq, reveal: reveal.seq };
}

export function refrainEdition(game: Game, voice: Voice, id: string) {
    const hosted = /-(double|pause)$/.test(id);
    return stageRefrain(
        game,
        voice,
        hosted || /-(chorus|bin)$/.test(id),
        hosted || id.endsWith('-bin'),
        hosted,
        id.endsWith('-pause'),
    );
}

// Look only inside the gap before the next aligned word. A quiet frame within a
// multi-syllable name should not be mistaken for the end of the sentence.
export function pauseBoundary(pcm: Int16Array, original: number, next: number) {
    let quiet = 0;
    const stop = Math.min(pcm.length, Math.floor((next - 0.04) * 8000));
    for (let i = Math.round(original * 8000); i + 160 <= stop; i += 160) {
        let level = 0;
        for (let j = i; j < i + 160; j++) level += Math.abs(pcm[j]);
        quiet = level / 160 < 75 ? quiet + 1 : 0;
        if (quiet >= 7) return (i + 160) / 8000;
    }
    return original;
}

export function stageRefrain(game: Game, voice: Voice, montage: boolean, fast = false, hosted = false, repair = false) {
    const story = discardCallback(game)!;
    let clock = 0;
    function cut(seq: number, kind: string, first?: string, last?: string) {
        const row = game.events.find((e) => e.seq === seq && e.visibility.scope === 'public')!;
        const recording = voice(seq, game);
        assert.equal(recording.text, row.data.text);
        const words = recording.words;
        const clean = (w: Word) => w.text.toLowerCase().replace(/[^a-z]/g, '');
        const from = first ? words.findIndex((w) => clean(w) === first) : 0;
        const to = last ? words.findIndex((w, i) => i >= from && clean(w) === last) : words.length - 1;
        assert(from >= 0 && to >= from);
        const offset = from ? Math.max(words[from - 1].endMs, words[from].startMs - 65) / 1000 : 0;
        let stop =
            fast && kind === 'chorus'
                ? (words[to].endMs - 40) / 1000
                : to === words.length - 1
                  ? recording.duration / 1000
                  : Math.min(words[to].endMs + 95, words[to + 1].startMs) / 1000;
        if (repair && kind === 'check' && words[to + 1]) {
            assert(/^[0-9a-f]{24}$/.test(recording.id));
            const bytes = execFileSync(
                'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
                [
                    '-v',
                    'error',
                    '-i',
                    'data/voice/' + recording.id + '.mp3',
                    '-ac',
                    '1',
                    '-ar',
                    '8000',
                    '-f',
                    's16le',
                    '-',
                ],
                { timeout: 15000, windowsHide: true, maxBuffer: 4000000 },
            );
            stop = pauseBoundary(
                new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2),
                stop,
                words[to + 1].startMs / 1000,
            );
        }
        const duration = stop - offset;
        const excerpt = words.slice(from, to + 1);
        const cue = {
            seq,
            kind,
            t: clock,
            duration,
            offset,
            id: recording.id,
            speaker: row.data.playerId!,
            text: excerpt.map((w) => w.text).join(' '),
            words: excerpt,
        };
        clock += duration + (kind === 'chorus' ? 0.085 : 0.22);
        return cue;
    }
    const timeline = montage ? story.chorus.map((seq) => cut(seq, 'chorus', 'no', 'choice')) : [];
    if (montage) clock += 0.36;
    if (fast) {
        timeline.push(
            cut(story.admission, 'admission', undefined, 'liberal'),
            cut(story.protest, 'protest', 'you', 'away'),
            cut(story.protest, 'bin', 'nobody', 'blue'),
        );
    } else timeline.push(cut(story.admission, 'admission'), cut(story.protest, 'protest', 'but', 'away'));
    const evidence = hosted ? investigation(game, story.target, story.decision) : undefined;
    if (hosted) {
        assert(evidence && evidence.subject === 'GPT-1' && story.target === 'GPT-2');
        timeline.push(cut(evidence.claim, 'check', undefined, 'gpt'));
    }
    clock += 0.45;
    timeline.push(cut(story.decision, 'decision'));
    const commentary: { file: string; text: string; duration: number; t: number; offset: number }[] = [];
    if (hosted) {
        const script = JSON.parse(readFileSync('studio/discard.json', 'utf8'));
        const { takes } = JSON.parse(readFileSync('exports/studio/discard/takes.json', 'utf8'));
        assert.equal(script.source, game.id);
        for (const [i, take] of takes.entries()) {
            assert.equal(take.text, script.lines[i][1]);
            assert(/^[a-f0-9]{16}\.wav$/.test(take.file) && existsSync('exports/studio/discard/' + take.file));
            commentary.push({ file: take.file, text: take.text, duration: take.duration, t: clock, offset: 0 });
            clock += take.duration + 0.13;
        }
        assert.equal(commentary.length, 2);
    }
    return {
        source: game.id,
        story,
        timeline,
        clock: clock + (hosted ? 0.28 : 3),
        fps: 15,
        linear: true,
        montage,
        ...(hosted ? { commentary, evidence } : {}),
    };
}

export function drawRefrain(frame: number, film: ReturnType<typeof stageRefrain>) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= t).at(-1)!;
    const local = t - cue.t;
    const { target, president, round } = film.story;
    const reveal = cue.kind === 'decision' && local >= cue.duration + 0.15;
    const chorus = cue.kind === 'chorus';
    const red = '#ff5d50',
        blue = '#54c9ff',
        paper = '#fff0cf',
        ink = '#111623',
        gold = '#ffcc57';
    const glow = ctx.createRadialGradient(480, 205, 10, 480, 220, 610);
    glow.addColorStop(0, '#284d4b');
    glow.addColorStop(1, '#091621');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 960, 540);
    function title(text: string, x: number, y: number, size: number, color = paper, max = 900) {
        ctx.font = '900 ' + size + 'px Arial';
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.fillText(text, x, y, max);
    }
    title('SECRET HITLER     /     GPT-6 LUNA    ×    CLAUDE OPUS 5.5', 480, 32, 17, gold);
    const fast = film.timeline.some((c) => c.kind === 'bin');
    const host = film.commentary;
    const recap = host && t >= host[0].t;
    const second = host && t >= host[1].t;
    const flip = host ? Math.min(1, Math.max(0, (t - host[1].t - 1.5) / 0.42)) : 0;
    title(
        recap
            ? second
                ? 'THE INVESTIGATION'
                : 'FINAL RESULT'
            : cue.kind === 'check'
              ? target + ' INVESTIGATES ' + film.evidence!.subject
              : host && cue.kind === 'decision'
                ? president + ' MUST ELIMINATE A PLAYER'
                : reveal
                  ? 'LIBERALS WIN'
                  : chorus
                    ? 'THE TABLE  /  MONTAGE'
                    : fast && cue.kind === 'decision'
                      ? 'WHO WILL ' + president + ' ELIMINATE?'
                      : cue.kind === 'decision'
                        ? 'FINAL DECISION   /   ' + president
                        : fast && cue.kind === 'protest'
                          ? cue.speaker + ' RECEIVED TWO REDS'
                          : 'ROUND ' + round + '   /   ' + target + '’S ACCOUNT',
        480,
        82,
        31,
    );
    const index = film.timeline.indexOf(cue);
    if (chorus) {
        ctx.save();
        ctx.translate(480, 255);
        ctx.rotate(index % 2 ? 0.055 : -0.055);
        ctx.scale(1 + Math.max(0, 0.18 - local), 1 + Math.max(0, 0.18 - local));
        title('NO CHOICE', 0, 24, 116, index % 2 ? gold : paper, 825);
        title(cue.speaker, 0, 95, 36, blue);
        ctx.restore();
    } else if (recap) {
        if (second) {
            title('GPT-2 CALLED GPT-1 A LIBERAL', 480, 154, 30, blue);
            ctx.save();
            ctx.translate(480, 273);
            ctx.scale(Math.max(0.01, Math.abs(Math.cos(flip * Math.PI))), 1);
            ctx.fillStyle = flip < 0.5 ? blue : red;
            ctx.beginPath();
            ctx.roundRect(-244, -73, 488, 146, 16);
            ctx.fill();
            title(flip < 0.5 ? 'LIBERAL?' : 'FASCIST', 0, 23, 66, ink);
            ctx.restore();
            title(flip < 0.5 ? 'And GPT-1?' : 'A fellow Fascist.', 480, 451, 41);
        } else {
            title(president + ' eliminated ' + target + '.', 480, 183, 40);
            if (t > host[0].t + 0.89) title(target + ' WAS HITLER', 480, 295, 73, red);
            if (t > host[0].t + 1.7) title('LIBERALS WIN', 480, 449, 49, gold);
        }
    } else if (cue.kind === 'check') {
        title('GPT-1', 480, 212, 76);
        title('LIBERAL?', 480, 309, 70, blue);
        title(target + '   /   PUBLIC CLAIM', 480, 405, 25, gold);
        title(cue.text, 480, 461, 36);
    } else if (reveal && !host) {
        title(target + ' WAS HITLER', 480, 225, 73, red);
        title(president + ' eliminated ' + target + '.', 480, 303, 37);
        title('The discard came back to haunt them.', 480, 454, 32, gold);
    } else if (fast && cue.kind === 'bin') {
        ctx.save();
        ctx.translate(480, 257);
        ctx.rotate(-0.07);
        title('NOBODY BINS', 0, -10, 82);
        title('BLUE.', 0, 98, 127, blue);
        ctx.restore();
        title(cue.speaker, 480, 446, 27, gold);
    } else {
        const thrown = Math.min(1, Math.max(0, (cue.kind === 'admission' ? local - 2.3 : 1) * 1.7));
        if (fast && cue.kind === 'decision') {
            const focus = Math.min(1, local / 1.45);
            title(target, 480, 247, 80 + 38 * focus, red);
            title(local < 3 ? 'DISCARDED A LIBERAL' : 'DISCARD  +  INVESTIGATION', 480, 329, 31, gold);
        } else
            for (let i = 0; i < 3; i++) {
                const liberal = i === 2;
                const pass = fast && cue.kind === 'protest' ? Math.min(1, local * 2.75) : 0;
                const x = 230 + i * 220 + (liberal ? thrown * 50 + pass * 360 : pass * 140);
                ctx.save();
                ctx.translate(x, 233 + (liberal ? thrown * 32 : 0));
                ctx.rotate(liberal ? 0.33 * thrown : (i - 1) * 0.065);
                ctx.fillStyle = liberal ? blue : red;
                ctx.beginPath();
                ctx.roundRect(-83, -108, 166, 216, 11);
                ctx.fill();
                ctx.strokeStyle = ink;
                ctx.lineWidth = 3;
                ctx.strokeRect(-73, -98, 146, 196);
                title(liberal ? 'L' : 'F', 0, 16, 90, ink);
                title(liberal ? 'LIBERAL' : 'FASCIST', 0, 70, 23, ink);
                if (liberal && thrown > 0.8) {
                    ctx.rotate(-0.48);
                    ctx.fillStyle = ink;
                    ctx.fillRect(-105, -18, 210, 40);
                    title('DISCARDED', 0, 11, 26, gold);
                }
                ctx.restore();
            }
        title(cue.speaker, 480, 405, 26, gold);
        const word = cue.words.findIndex((w) => w.endMs > (local + cue.offset) * 1000);
        const first = Math.floor((word < 0 ? cue.words.length - 1 : word) / 6) * 6;
        title(
            cue.words
                .slice(first, first + 6)
                .map((w) => w.text)
                .join(' '),
            480,
            463,
            36,
        );
    }
    title(
        recap ? 'HOST COMMENTARY   /   SYNTHETIC VOICE' : 'CONDENSED PUBLIC GAMEPLAY   /   SYNTHETIC VOICES',
        480,
        522,
        14,
        '#b0c9c4',
    );
    return canvas.toDataURL('image/jpeg', 0.91).split(',')[1];
}
