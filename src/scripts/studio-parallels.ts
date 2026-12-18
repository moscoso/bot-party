import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { discoverDissent } from './studio-desk.ts';
import { ff } from './studio-claims.ts';

interface Match {
    id: string;
    seats: { id: string; model: string; provider: string }[];
    events: Parameters<typeof discoverDissent>[1];
}
interface Remark {
    seq: number;
    seat: string;
    model: string;
    text: string;
}
interface Defense {
    source: string;
    pitch: Remark;
    replies: Remark[];
    role: string;
    votes: number;
    total: number;
    evidence: number[];
}
const root = 'exports/studio/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const models: Record<string, string> = {
    'claude-opus-5-5': 'CLAUDE OPUS 5.5',
    'gpt-6-luna': 'GPT-6 LUNA',
    'gemini-3.8-flash': 'GEMINI 3.8 FLASH',
    'claude-opus-5': 'CLAUDE OPUS 5',
};

export function closingDefense(game: Match): Defense | undefined {
    const lead = discoverDissent(game.id, game.events).find((l) => l.format === 'defense');
    if (!lead || game.seats.some((s) => s.provider === 'demo' || !models[s.model])) return;
    const events = game.events.filter((e) => e.visibility.scope === 'public');
    const pitch = events.find((e) => e.seq === lead.evidence[0]);
    if (!pitch?.data.playerId || pitch.type !== 'player.spoke') return;
    const ballots = events.filter((e) => e.type === 'vote.cast' && e.data.ballot === 'final');
    if (!ballots.length) return;
    function remark(e: Match['events'][number]) {
        const seat = game.seats.find((s) => s.id === e.data.playerId);
        assert(seat && e.data.text);
        return { seq: e.seq, seat: seat.id, model: models[seat.model], text: e.data.text };
    }
    const replies = events
        .filter(
            (e) =>
                e.seq > pitch.seq &&
                e.seq < ballots[0].seq &&
                e.type === 'player.reacted' &&
                e.data.to === pitch.data.playerId &&
                ballots.some((v) => v.data.voterId === e.data.playerId && v.data.choice === pitch.data.playerId),
        )
        .map(remark);
    if (new Set(replies.map((r) => r.seat)).size < 2) return;
    return {
        source: game.id,
        pitch: remark(pitch),
        replies,
        role: lead.finalRole,
        votes: ballots.filter((v) => v.data.choice === pitch.data.playerId).length,
        total: ballots.length,
        evidence: lead.evidence,
    };
}

function terms(text: string) {
    const ignored = new Set([
        'their',
        'there',
        'would',
        'which',
        'about',
        'claim',
        'werewolf',
        'nobody',
        'claude',
        'troublemaker',
        'other',
        'robber',
        'village',
        'center',
    ]);
    return new Set((text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((word) => !ignored.has(word)));
}

// Match two independent speakers in order, allowing the competing model families to trade lines.
export function pairedReactions(a: Defense, b: Defense) {
    if (a.source === b.source) return;
    const shared = a.replies.flatMap((left) =>
        b.replies.flatMap((right) => {
            if (left.model === right.model) return [];
            return [...terms(left.text)]
                .filter((word) => terms(right.text).has(word))
                .map((word) => ({ word, left, right }));
        }),
    );
    for (const first of shared) {
        const second = shared.find(
            (s) =>
                s.word !== first.word &&
                s.left.seq > first.left.seq &&
                s.right.seq > first.right.seq &&
                s.left.seat !== first.left.seat &&
                s.right.seat !== first.right.seat,
        );
        if (second)
            return {
                words: [first.word, second.word],
                games: [
                    { ...a, replies: [first.left, second.left] },
                    { ...b, replies: [first.right, second.right] },
                ],
            };
    }
}
type Pair = NonNullable<ReturnType<typeof pairedReactions>>;
export function scanReactions() {
    const files = readdirSync('data/games')
        .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
        .sort();
    const defenses: Defense[] = [];
    const abstained: string[] = [];
    for (const file of files) {
        const result = closingDefense(read('data/games/' + file));
        if (result) defenses.push(result);
        else abstained.push(file.slice(0, -5));
    }
    const pairs: Pair[] = [];
    for (let i = 0; i < defenses.length; i++) {
        for (const other of defenses.slice(i + 1)) {
            const pair = pairedReactions(defenses[i], other);
            if (pair) pairs.push(pair);
        }
    }
    return { version: 1, abstained, defenses, pairs };
}

function lastSentences(text: string) {
    const sentences = text.split(/(?<=[.!?])\s+/);
    let excerpt = sentences.pop()!;
    while (sentences.length) {
        const next = sentences.at(-1) + ' ' + excerpt;
        if (next.split(/\s+/).length > 20) break;
        excerpt = next;
        sentences.pop();
    }
    assert(text.endsWith(excerpt));
    return excerpt;
}

export function reactionScript(pair: Pair) {
    const voices: Record<string, string[]> = {};
    const lines = pair.games.flatMap((game, match) =>
        [game.pitch, ...game.replies].map((line, index) => {
            const role = line.seat;
            if (!voices[role])
                voices[role] = [
                    ['serena', 'ryan', 'vivian', 'aiden', 'dylan', 'eric'][Object.keys(voices).length],
                    'Natural conversational English. Clear, quick, light.',
                ];
            return [
                role,
                index === 0 ? lastSentences(line.text) : line.text,
                index === 2 ? 1.55 : 0.14,
                index === 0
                    ? 'Persuade the others. Confident, matter of fact.'
                    : index === 1
                      ? 'Dry sarcasm.'
                      : 'Incredulous. Keep it brisk.',
                line.seq,
                match,
            ];
        }),
    );
    return { seed: 33017, voices, lines };
}

export function reactionTrials() {
    return scanReactions()
        .pairs.filter((pair) =>
            pair.games.every(
                (g) =>
                    g.votes === g.total - 1 &&
                    g.pitch.model === pair.games[0].pitch.model &&
                    g.role === 'Werewolf' &&
                    g.pitch.seat === pair.games[0].pitch.seat,
            ),
        )

        .flatMap((pair) => {
            const id = 'parallel-' + createHash('sha256').update(JSON.stringify(pair)).digest('hex').slice(0, 8);
            return [
                {
                    pair,
                    id,
                    asset: 'archive/' + id,
                    impact: 51,
                    hypothesis:
                        'Do two unrelated defense speeches get the same two retorts in the same order from different models?',
                },
                {
                    pair,
                    id: id + '-cut',
                    after: id,
                    asset: 'archive/' + id + '-cut',
                    impact: 52,
                    hypothesis:
                        'Pair the punchlines back to back and keep just the voting requests when verified audio cuts exist.',
                },
            ];
        });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const scan = scanReactions();
    const key = createHash('sha256').update(JSON.stringify(scan)).digest('hex').slice(0, 16);
    mkdirSync(root + 'parallels', { recursive: true });
    writeFileSync(root + 'parallels/' + key + '.json', JSON.stringify(scan, null, 2));
    console.log(
        key,
        scan.defenses.map((g) => g.source),
        scan.pairs.map((p) => p.words),
    );
    for (const pair of scan.pairs) console.log(reactionScript(pair).lines.map((l) => l[1]));
}

function project(pair: Pair) {
    const key = createHash('sha256').update(JSON.stringify(pair)).digest('hex').slice(0, 8);
    // Preserve the first six auditioned takes.
    return key === 'a8587bae' ? 'parallels' : 'parallel-' + key;
}
interface Take {
    file: string;
    text: string;
    voice: string;
    role: string;
    duration: number;
}
export function parallelEdit(pair: Pair, intercut: boolean) {
    const folder = root + project(pair) + '/';
    const [first, second] = pair.games.map((game) => {
        assert(/^[a-f0-9-]{36}$/.test(game.source));
        const defense = closingDefense(read('data/games/' + game.source + '.json'));
        assert(defense);
        return defense;
    });
    assert.deepEqual(pairedReactions(first, second), pair);
    const script = reactionScript(pair);
    assert.deepEqual(read(folder + 'script.json'), script);
    const takes: Take[] = read(folder + 'takes.json').takes;
    assert.equal(takes.length, 6);
    let clock = 0.18;
    const order = intercut ? [0, 3, 1, 4, 2, 5] : [0, 1, 2, 3, 4, 5];
    const timeline = order.map((index, position) => {
        const take = takes[index];
        const [role, text, , , eventId, round] = script.lines[index];
        assert.equal(take.text, text);
        assert.equal(take.role, role);
        assert.equal(take.voice, script.voices[take.role][0]);
        assert(/^[a-f0-9]{16}\.wav$/.test(take.file) && take.duration > 0 && take.duration < 25);
        const game = pair.games[Number(round)];
        const kind = index % 3;
        const line = kind === 0 ? game.pitch : game.replies[kind - 1];
        assert.equal(eventId, line.seq);
        const t = clock;
        const reveal = position === 5 || (!intercut && position === 2);
        // Boundaries auditioned on these two local takes only.
        const trims: Record<string, [number, string]> = {
            'f4e016eb5f551740.wav': [4.25, 'Vote Claude-1!'],
            '08da08c632cdf909.wav': [5.35, 'Spread your votes, nobody dies.'],
        };
        const trim = intercut ? trims[take.file] : undefined;
        if (trim) assert(take.text.endsWith(trim[1]));
        const duration = take.duration - (trim?.[0] ?? 0);
        clock += duration + (reveal ? (position === 5 ? 2.8 : 1.67) : 0.16);
        return {
            ...take,
            ...(trim ? { offset: trim[0], text: trim[1], duration } : {}),
            t,
            eventId,
            round: Number(round),
            source: game.source,
            kind,
            model: line.model,
            reveal,
        };
    });
    return {
        pair,
        source: pair.games[0].source,
        sources: pair.games.map((g) => g.source),
        fps: 24,
        clock,
        linear: true,
        intercut,
        timeline,
        edit: 'Two distinct Werewolf recordings. Closing excerpts only. Final role is retrospective. Synthetic voices. Game letters are editorial.',
    };
}

export function mixParallel(pair: Pair, id: string) {
    const folder = root + project(pair) + '/';
    const script = reactionScript(pair);
    mkdirSync(folder, { recursive: true });
    if (!existsSync(folder + 'takes.json')) {
        writeFileSync(folder + 'script.json', JSON.stringify(script, null, 2));
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', project(pair)], {
            timeout: 240000,
            windowsHide: true,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        });
    }
    const film = parallelEdit(pair, id.endsWith('-cut'));
    const audio = new Float32Array(Math.ceil(44100 * film.clock));
    for (const cue of film.timeline) {
        const pcm = ff('-i', folder + cue.file, '-ar', '44100', '-ac', '1', '-f', 'f32le', '-');
        const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4).subarray(
            Math.round((cue.offset ?? 0) * 44100),
        );
        const peak = samples.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
        assert(peak > 0.001);
        const gain = Math.min(3, 0.87 / peak);
        samples.forEach(
            (sample, i) =>
                (audio[Math.round(cue.t * 44100) + i] = sample * gain * (film.intercut ? Math.min(1, i / 100) : 1)),
        );
        if (cue.reveal) {
            const start = Math.round((cue.t + cue.duration + 0.08) * 44100);
            for (let i = 0; i < 20000; i++) {
                const dt = i / 44100;
                audio[start + i] += 0.28 * Math.sin(2 * Math.PI * (123 - 59 * dt) * dt) * Math.exp(-dt * 11);
            }
        }
    }
    const path = root + 'archive/' + id;
    writeFileSync(path + '.json', JSON.stringify(film, null, 2));
    writeFileSync(path + '.f32', Buffer.from(audio.buffer));
    return film;
}

export function drawParallel(frame: number, film: ReturnType<typeof parallelEdit>) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const cue = film.timeline.filter((c) => c.t <= t).at(-1) ?? film.timeline[0];
    const age = t - cue.t;
    const score = cue.reveal && age > cue.duration;
    const colors = ['#ffb54f', '#69e1e5'];
    const paper = '#fff6de';
    const night = '#0c1225';
    function type(text: string, x: number, y: number, size: number, color: string, max = 920) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 ' + size + 'px Segoe UI';
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, max);
    }
    function rect(x: number, y: number, w: number, h: number, color: string) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    }
    rect(0, 0, 960, 540, night);
    type('ONE NIGHT WEREWOLF     /     CLAUDE OPUS 5.5    ×    GPT-6 LUNA', 480, 25, 18, '#b8c6df');
    type('Two games. Same comeback?', 480, 76, 45, paper);
    const heard: Record<string, number> = {
        'a2a5dff7a15921e8.wav': 1.34,
        'ddb4561deac1b2f9.wav': 0.37,
        'bfe175df9aa3ec30.wav': 1.06,
        '21eb6bd24f4e8d21.wav': 2.61,
    };
    for (let round = 0; round < 2; round++) {
        const game = film.pair.games[round];
        const color = colors[round];
        const y = 121 + round * 105;
        const active = cue.round === round;
        const played = film.timeline.filter((c) => c.round === round && c.t <= t);
        rect(35, y, 890, 95, active ? '#263454' : '#171f36');
        rect(35, y, 9, 95, color);
        type(round ? 'B' : 'A', 81, y + 46, 47, color);
        type(game.pitch.seat, 204, y + 32, 25, paper);
        type(
            film.intercut && game.pitch.text.endsWith(round ? 'Spread your votes, nobody dies.' : 'Vote Claude-1!')
                ? round
                    ? 'SPLIT THE VOTE'
                    : 'TARGET ONE'
                : game.total + ' PLAYERS',
            204,
            y + 65,
            17,
            color,
        );
        if (film.intercut && active && !score) {
            const progress = Math.max(0, Math.min(1, age / cue.duration));
            rect(44, y + 91, 881 * progress, 4, color);
        }
        for (let k = 1; k <= 2; k++) {
            const response = played.find((c) => c.kind === k);
            const x = k === 1 ? 418 : 628;
            const word = film.pair.words[k - 1];

            const delay = response
                ? ((film.intercut ? heard[response.file] : undefined) ??
                  (response.duration * Math.max(0, response.text.toLowerCase().indexOf(word))) / response.text.length)
                : 0;
            const stamp = t - (response?.t ?? 0) - delay;
            if (response && stamp >= 0) {
                ctx.save();
                ctx.translate(x, y + 45);
                const scale = 1 + 0.3 * Math.max(0, 1 - stamp * 6);
                ctx.scale(scale, scale);
                type(word.toUpperCase(), 0, -8, 28, color, 196);
                type(response.role, 0, 23, 17, paper);
                ctx.restore();
            } else type('· · ·', x, y + 45, 31, '#637894');
        }
        const resolved = film.timeline.some(
            (c) => c.reveal && t >= c.t + c.duration && (film.intercut || round === c.round),
        );
        if (resolved) {
            type(game.votes + ' – ' + (game.total - game.votes), 835, y + 34, 35, paper);
            type('VOTED OUT', 835, y + 70, 16, '#ff867a');
        } else type('?', 835, y + 47, 35, '#637894');
    }
    const hue = colors[cue.round];
    if (score) {
        const game = film.pair.games[cue.round];
        type('FINAL ROLE    /    ' + game.role.toUpperCase(), 480, 378, 24, '#ff867a');
        type(
            game.pitch.seat + (film.intercut || cue.round === 1 ? ' was voted out both times.' : ' was voted out.'),
            480,
            444,
            40,
            paper,
        );
    } else {
        type(
            'GAME ' + (cue.round ? 'B' : 'A') + '     /     ' + cue.role.toUpperCase() + '     /     ' + cue.model,
            480,
            364,
            21,
            hue,
        );
        const pivot = cue.kind ? cue.text.toLowerCase().indexOf(film.pair.words[cue.kind - 1]) : -1;

        const hold = film.intercut && pivot > 0 && age < heard[cue.file];
        const words = (hold ? cue.text.slice(0, pivot).trim() + ' …' : cue.text).split(' ');
        const lines: string[] = [];
        for (const word of words) {
            if (!lines.length || lines.at(-1)!.length + word.length > 43) lines.push(word);
            else lines[lines.length - 1] += ' ' + word;
        }
        lines.forEach((line, i) => type(line, 480, 437 + (i - (lines.length - 1) / 2) * 39, 32, paper, 880));
    }
    type('PUBLIC EXCERPTS     /     TWO SEPARATE MATCHES     /     SYNTHETIC VOICES', 480, 520, 14, '#acbddc');
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
}
