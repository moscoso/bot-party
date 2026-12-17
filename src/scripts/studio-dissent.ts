import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { discoverDissent, researchDesk, type Lead } from './studio-desk.ts';

interface EventRecord {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: {
        playerId?: string;
        voterId?: string;
        text?: string;
        reason?: string;
        choice?: string;
        role?: string;
        to?: string;
    };
}

interface Task {
    id: string;
    asset: string;
    lead: Lead;
    after?: string;
}

export function referenceCheck(lead: Lead, events: EventRecord[]) {
    if (lead.format !== 'election') return;
    const visible = events.filter((event) => event.visibility.scope === 'public');
    const nomination = visible.find((event) => event.seq === lead.evidence[0]);
    const officer = nomination?.data.playerId;
    const reveal = visible.find(
        (event) =>
            event.type === 'player.revealed' &&
            event.data.playerId === officer &&
            event.seq > lead.evidence.at(-3)! &&
            event.seq < lead.evidence.at(-1)!,
    );
    if (officer && reveal?.data.role === 'Fascist') return { officer, eventId: reveal.seq };
}

const root = 'exports/studio/dissent/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

export function dissentTrials() {
    const trials = [];
    for (const lead of researchDesk([]).ranked) {
        if (
            !lead.fresh ||
            !(lead.format === 'election' ? lead.finalRole === 'Hitler' : /spread your votes/i.test(lead.line))
        )
            continue;
        const id = 'dissent-' + lead.source.slice(0, 8);
        const asset = 'dissent/' + id;
        trials.push({ id, asset, lead, impact: lead.impact, hypothesis: lead.test });
        trials.push({
            id: id + '-inside',
            asset: asset + '-inside',
            lead,
            impact: lead.impact + 1,
            after: id,
            hypothesis:
                'Show the final role before the pitch. Keep voices and ballot order fixed to test dramatic irony.',
        });
        if (lead.format === 'election' && referenceCheck(lead, read('data/games/' + lead.source + '.json').events)) {
            trials.push({
                id: id + '-reference',
                asset: asset + '-reference',
                lead,
                impact: lead.impact + 2,
                after: id + '-inside',
                hypothesis:
                    'Keep the applicant sealed. Turn the background check on the person who supplied the reference.',
            });
        }
        if (lead.format === 'defense' && /spread your votes, nobody dies/i.test(lead.line)) {
            trials.push({
                id: id + '-spread',
                asset: asset + '-spread',
                lead,
                impact: lead.impact + 2,
                after: id + '-inside',
                hypothesis:
                    'Open on the defense, keep one heckler and return the suspect’s words over the actual vote.',
            });
        }
    }
    return trials;
}

export function audition(lead: Lead, events: EventRecord[]) {
    const verified = discoverDissent(lead.source, events)[0];
    assert(verified);
    assert.deepEqual(verified.evidence, lead.evidence);
    assert.equal(verified.line, lead.line);
    assert.equal(verified.format, lead.format);
    const visible = events.filter((e) => e.visibility.scope === 'public');
    const evidence = lead.evidence.map((seq) => visible.find((e) => e.seq === seq)!);
    const votes = evidence.filter((e) => e.type === 'vote.cast');
    const reveal = evidence.find((e) => e.type === 'player.revealed')!;
    const candidate = reveal.data.playerId!;
    const election = verified.format === 'election';
    if (election) assert.equal(evidence[0].data.to, candidate);
    assert(election ? reveal.data.role === 'Hitler' : /spread your votes/i.test(lead.line));
    const roster = ['serena', 'aiden', 'ryan', 'vivian', 'eric'];
    const voices: Record<string, string[]> = {
        host: ['dylan', 'English. A dry game show host with immaculate comic timing.'],
    };
    const lines: [string, string, number, string, number, string][] = [];
    function dialogue(event: EventRecord, heading: string, direction: string, excerpt?: string) {
        const speaker = event.data.playerId ?? event.data.voterId!;
        const original = event.data.text ?? event.data.reason!;
        assert(speaker && original && (!excerpt || original.includes(excerpt)));
        if (!Object.hasOwn(voices, speaker)) {
            const voice = roster.shift();
            assert(voice);
            voices[speaker] = [voice, 'Natural conversational English. Speak clearly, as if talking to friends.'];
        }
        lines.push([speaker, excerpt ?? original, 0.24, direction, event.seq, heading]);
    }
    function host(text: string, heading: string) {
        lines.push(['host', text, 0.35, 'Keep it short and conspiratorial.', 0, heading]);
    }
    if (election) {
        host('Hiring a chancellor. One catch. Hire the hidden leader, and the fascists win.', 'THE VACANCY');
        const nomination = evidence[0];
        const pitch = nomination.data.text!;
        const from = pitch.indexOf(candidate + ':');
        dialogue(
            nomination,
            'THE REFERENCE',
            'An earnest endorsement. Lean on the last sentence.',
            from >= 0 ? pitch.slice(from) : pitch,
        );
        dialogue(evidence[1], 'THE OBJECTION', 'Suspicious, almost under your breath.');
        const self = votes.find((e) => e.data.voterId === candidate);
        if (self?.data.reason) dialogue(self, 'BALLOT COMMENT', 'Smug at first, then sheepish.');
    } else {
        host('One player wants everyone to spread their votes. Would you trust them?', 'THE DEFENSE');
        dialogue(evidence[0], 'LAST WORD', 'Speak quickly, as if the plan is obvious.');
        const heckles = visible.filter(
            (e) =>
                e.seq > evidence[0].seq &&
                e.seq < votes[0].seq &&
                e.type === 'player.reacted' &&
                e.data.to === candidate &&
                e.data.text &&
                e.data.text.length < 110,
        );
        for (const reaction of heckles.slice(0, 2)) dialogue(reaction, 'THE ROOM', 'Skeptical and amused.');
        const against = votes
            .filter((e) => e.data.choice === candidate && e.data.reason)
            .sort((a, b) => a.data.reason!.length - b.data.reason!.length);
        if (against[0]) dialogue(against[0], 'BALLOT COMMENT', 'Firm and decisive.');
    }
    assert(lines.length >= 3 && lines.every((line) => line[1].length < 400));
    return {
        source: lead.source,
        seed: parseInt(lead.source.slice(0, 6), 16),
        voices,
        lines,
        election,
        candidate,
        role: reveal.data.role!,
        votes: votes.map((e) => ({ voter: e.data.voterId!, choice: e.data.choice!, seq: e.seq })),
        evidence: lead.evidence,
        omitted: visible
            .filter((e) => !lead.evidence.includes(e.seq) && !lines.some((line) => line[4] === e.seq))
            .map((e) => e.seq),
    };
}

export function cast(task: Task) {
    assert(/^[a-f0-9-]{36}$/.test(task.lead.source));
    const project = 'dissent-' + task.lead.source.slice(0, 8);
    const folder = root + project + '/';
    const game = read('data/games/' + task.lead.source + '.json');
    assert.equal(game.id, task.lead.source);
    const script = audition(task.lead, game.events);
    mkdirSync(folder, { recursive: true });
    const path = folder + 'script.json';
    const content = JSON.stringify(script, null, 2);
    if (existsSync(path))
        assert.equal(readFileSync(path, 'utf8'), content, 'Script changed. Preserve takes with a new project ID.');
    else writeFileSync(path, content);
    if (!existsSync(folder + 'takes.json')) {
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', project], {
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
            stdio: 'inherit',
            timeout: 240000,
            windowsHide: true,
        });
    }
    return { script, folder };
}

interface Performance {
    file: string;
    duration: number;
    text: string;
    role: string;
    gap: number;
}
interface Scene extends Performance {
    t: number;
    eventId: number;
    heading: string;
}
interface Film {
    timeline: Scene[];
    clock: number;
    fps: number;
    source: string;
    mode: string;
    inside: boolean;
    script: ReturnType<typeof audition>;
    decision: number;
    tally: number;
    reveal: number;
    revision: string;
    condensed: boolean;
    reference?: ReturnType<typeof referenceCheck>;
}

export function stageDissent(task: Task): Film {
    const { folder, script } = cast(task);
    const { takes, revision }: { takes: Performance[]; revision: string } = read(folder + 'takes.json');
    assert.equal(takes.length, script.lines.length);
    let clock = 0.45;
    const condensed = task.asset.endsWith('-spread');
    const firstReaction = script.lines.findIndex((line) => line[5] === 'THE ROOM');
    const timeline = takes.flatMap((take, index) => {
        const [name, text, , , eventId, heading] = script.lines[index];
        assert(take.text === text && take.role === name && /^[a-f0-9]{16}\.wav$/.test(take.file));
        assert(take.duration > 0 && take.duration < 55);
        if (condensed && index !== 1 && index !== firstReaction) return [];
        const scene = { ...take, eventId, heading, t: clock };
        clock += take.duration + take.gap;
        return [scene];
    });
    const decision = clock;
    const tally = decision + 3;
    const reveal = tally + 3.35;
    clock = reveal + 4.2;
    const film: Film = {
        timeline,
        clock,
        fps: 18,
        source: script.source,
        condensed,
        inside: task.asset.endsWith('-inside'),
        script,
        decision,
        tally,
        reveal,
        revision,
        mode: 'Reperformed public excerpts and ballot reasons. Original host and editorial graphics. Ballots were simultaneous.',
    };
    if (task.asset.endsWith('-reference')) {
        film.reference = referenceCheck(task.lead, read('data/games/' + script.source + '.json').events);
        assert(film.reference);
    }
    const rate = 44100;
    const sound = new Float32Array(Math.ceil(rate * clock));
    for (const scene of timeline) {
        const bytes = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            ['-loglevel', 'error', '-i', folder + scene.file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-'],
            { maxBuffer: 12000000, timeout: 20000 },
        );
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const gain = Math.min(3, 0.14 / Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length));
        for (let i = 0; i < samples.length; i++) sound[Math.round(scene.t * rate) + i] = gain * samples[i];
    }
    function ping(start: number, pitch: number, volume = 0.06) {
        for (let i = 0; i < rate * 0.45; i++) {
            const t = i / rate;
            sound[Math.round(rate * start) + i] += volume * Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 11);
        }
    }
    for (const scene of timeline) ping(scene.t - 0.14, scene.eventId ? 700 : 420);
    for (let i = 0; i < 3; i++) ping(decision + i, 480);
    for (const [index, hz] of [440, 554, 659].entries()) ping(tally + index * 0.1, hz);
    for (const hz of [110, 116, 220, 233]) ping(reveal, hz, 0.11);
    const output = 'exports/studio/' + task.asset;
    writeFileSync(output + '.f32', Buffer.from(sound.map((x) => Math.tanh(x)).buffer));
    writeFileSync(output + '.json', JSON.stringify(film, null, 2));
    return film;
}

// Serialized into the capture browser. The viewer sees the application on an office terminal.
export function drawDissent(frame: number, film: Film) {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    const t = frame / film.fps;
    const { script } = film;
    const scene = film.timeline.filter((c) => c.t <= t).at(-1) ?? film.timeline[0];
    const age = Math.max(0, t - scene.t);
    const ink = '#10152d',
        paper = '#f3efdf',
        blue = '#383fa9',
        yellow = '#f8cf4d',
        salmon = '#fc755f',
        mint = '#79e3be';
    function box(x: number, y: number, w: number, h: number, color: string) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    }
    function text(value: string, x: number, y: number, size: number, color = ink, max = 850, font = 'Consolas') {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.fillText(value, x, y, max);
    }
    box(0, 0, 960, 540, blue);
    for (let x = 0; x < 960; x += 20) for (let y = 0; y < 540; y += 20) box(x, y, 2, 2, '#555bc4');
    box(48, 36, 882, 481, ink);
    box(38, 26, 882, 481, paper);
    box(45, 33, 868, 51, ink);
    text(script.election ? 'HIRE / FIRE' : 'TRUST / BUST', 169, 67, 25, mint, 207);
    text('REPERFORMED GAME', 757, 65, 20, paper);
    const ending = t >= film.reveal;
    const voting = t >= film.tally;
    const asking = t >= film.decision;
    const title = ending ? 'BACKGROUND CHECK' : voting ? 'FINAL BALLOT' : asking ? 'YOUR CALL' : scene.heading;
    text(title, 475, 66, 22, yellow, 261);
    const known = ending || film.inside;
    box(64, 103, 244, 376, ink);
    box(70, 109, 232, 364, known ? salmon : yellow);
    text(script.election ? 'APPLICANT' : 'SUSPECT', 186, 149, 22);
    // A generic folder and tag. No portrait or likeness of a historical figure.
    const lift = 5 * Math.sin(t * 3);
    box(106, 204 + lift, 160, 105, ink);
    box(106, 190 + lift, 77, 18, ink);
    box(116, 216 + lift, 140, 82, paper);
    for (let i = 0; i < 3; i++) box(131, 232 + lift + i * 17, 110 - 14 * i, 7, ink);
    text(script.candidate.toUpperCase(), 186, 377, 34, ink, 207);
    box(85, 407, 202, 45, ink);
    text(known ? script.role.toUpperCase() : 'SEALED', 186, 439, 25, paper, 192);
    if (ending) {
        text(script.election ? 'HIRED' : 'VOTED OUT', 607, 198, 69, ink, 510, 'Arial Black');
        ctx.save();
        ctx.translate(607, 293);
        ctx.rotate(-0.08);
        const zoom = 1 + 0.12 * Math.exp(-9 * (t - film.reveal));
        ctx.scale(zoom, zoom);
        box(-248, -54, 496, 108, ink);
        box(-241, -47, 482, 94, salmon);
        text(script.election ? 'FASCISTS WIN' : script.role.toUpperCase(), 0, 15, 45, ink, 457, 'Arial Black');
        ctx.restore();
        if (film.reference) {
            text('REFERENCE PROVIDED BY ' + film.reference.officer, 608, 405, 23, ink, 515);
            if (t > film.reveal + 1.1) text('ALSO A FASCIST', 608, 451, 36, blue);
        } else
            text(
                script.election ? 'References checked. Too late.' : 'That was the final card.',
                608,
                428,
                23,
                ink,
                524,
            );
    } else if (voting) {
        const count = script.votes.length;
        const votedFor = script.election ? 'Ja!' : script.candidate;
        const n = script.votes.filter((v) => v.choice === votedFor).length;
        text(n + ' TO ' + (count - n), 611, 201, 65, ink, 510, 'Arial Black');
        const width = Math.min(103, 525 / count);
        script.votes.forEach((v, i) => {
            const x = 610 + (i - count / 2) * width;
            box(x, 245, width - 4, 84, v.choice === votedFor ? mint : salmon);
            text(v.voter, x + width / 2 - 2, 277, 17, ink, width - 11);
            text(v.choice, x + width / 2 - 2, 311, 19, ink, width - 11);
        });
        text(film.condensed ? '“Spread your votes, nobody dies.”' : 'SIMULTANEOUS VOTE', 610, 415, 24, ink, 510);
    } else if (asking) {
        text(script.election ? 'HIRE THEM?' : 'TRUST THEM?', 609, 243, 59, ink, 520, 'Arial Black');
        text('YES       /       NO', 608, 318, 33);
        box(372, 397, 475, 14, ink);
        box(372, 397, (475 * (film.tally - t)) / 3, 14, salmon);
    } else {
        text(scene.eventId ? scene.role.toUpperCase() : 'HOST COMMENTARY', 608, 163, 30, blue);
        const lines: string[] = [];
        let copy = scene.text;
        if (film.condensed && scene.heading === 'LAST WORD') {
            const sentences = copy.split(/(?<=[.!?])\s+/);
            const total = sentences.join(' ').length;
            let end = 0;
            copy =
                sentences.find((sentence) => {
                    end += sentence.length + 1;
                    return end / total > age / scene.duration;
                }) ?? sentences.at(-1)!;
        }
        for (const word of copy.split(' ')) {
            if (!lines.length || lines.at(-1)!.length + word.length + 1 > 32) lines.push(word);
            else lines[lines.length - 1] += ' ' + word;
        }
        const height = Math.min(43, 230 / lines.length);
        lines.forEach((line, index) =>
            text(
                line,
                608,
                302 + (index - (lines.length - 1) / 2) * height,
                Math.min(30, height * 0.86),
                ink,
                525,
                'Segoe UI',
            ),
        );
        box(362, 445, 492, 7, '#cdcbbf');
        box(362, 445, 492 * Math.min(age / scene.duration, 1), 7, blue);
    }
    return ctx.canvas.toDataURL('image/jpeg', 0.91).split(',')[1];
}
