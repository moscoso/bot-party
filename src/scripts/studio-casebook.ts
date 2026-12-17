import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

interface Speech {
    text: string;
    file: string;
    duration: number;
}
interface Shot {
    t: number;
    title: string;
    caption: string;
    speaker: string;
    seq?: number;
    id?: string;
    file: string;
    duration: number;
    offset: number;
}
interface Film {
    flashForward?: boolean;
    clarifySwap?: boolean;
    ballots?: Ballot[];
    timeline: Shot[];
    fps: number;
    clock: number;
    source: string;
    mode: string;
}

const directory = 'exports/studio/casebook/';
const source = '216836d8-aa40-4e4d-91b7-93bf7cba6d62';

interface Ballot {
    voter: string;
    target: string;
    role: string;
    voteSeq: number;
    revealSeq: number;
}

interface PublicRecord {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: Record<string, string>;
}

export function publicBallots(events: PublicRecord[]): Ballot[] {
    const visible = events.filter(event => event.visibility.scope === 'public');
    const votes = visible.filter(event => event.type === 'vote.cast' && event.data.ballot === 'final');
    return votes.map(vote => {
        const voter = vote.data.voterId;
        const reveal = visible.find(event => event.type === 'player.revealed' &&
            event.seq > vote.seq && event.data.playerId === voter);
        assert(reveal?.data.role, 'Missing public role reveal for final ballot');
        return { voter, target: vote.data.choice, role: reveal.data.role, voteSeq: vote.seq, revealSeq: reveal.seq };
    });
}

export function stageCase(variant: string): Film {
    const takes: Speech[] = JSON.parse(readFileSync(directory + 'takes.json', 'utf8')).takes;
    const script = JSON.parse(readFileSync('studio/casebook.json', 'utf8'));
    const timeline: Shot[] = [];
    let clock = 0;
    function narration(index: number, title: string) {
        const take = takes[index];
        assert.equal(take.text, script.lines[index][1]);
        timeline.push({
            t: clock,
            title,
            caption: take.text,
            speaker: 'HOST',
            file: take.file,
            offset: 0,
            duration: take.duration,
        });
        clock += take.duration + script.lines[index][2];
    }
    function excerpt(
        seq: number,
        id: string,
        speaker: string,
        title: string,
        caption: string,
        duration: number,
        offset = 0,
    ) {
        timeline.push({ seq, id, t: clock, title, caption, speaker, file: id + '.mp3', duration, offset });
        clock += duration + 0.23;
    }
    const flashForward = variant === 'swing';
    const clarifySwap = variant === 'sides' || flashForward;
    const showBallots = variant === 'floor' || variant === 'taunt' || clarifySwap;
    const tight = variant === 'tight' || showBallots;
    if (variant === 'solve' || tight) narration(0, 'SPOT THE LIE');
    else {
        narration(8, 'THE IMPOSSIBLE ALIBI');
        narration(9, 'ONE CARD');
    }
    excerpt(
        155,
        '3e5b6ede5cab4735a26e4d7d',
        'CLAUDE-1',
        'THE ACCUSATION',
        'Fine. I’m the Seer. I looked at GPT-2. Werewolf!',
        4.62,
    );
    const claim = '04187f7217784f10804dcd8c';
    excerpt(196, claim, 'CLAUDE-3', 'THE COUNTERCLAIM', "Hold up. I'M the Seer.", 2.08);
    excerpt(196, claim, 'CLAUDE-3', 'CENTER CARDS', 'I checked center cards 2 and 3. Seer and Insomniac.', 4.67, 2.12);
    if (flashForward) {
        narration(1, 'THE FINAL SPLIT');
    } else {
        if (variant === 'solve' || tight) narration(1, 'DID YOU CATCH IT?');
        narration(2, 'IN HIS HAND');
        narration(3, 'ON THE TABLE');
        narration(4, 'THE JURY');
    }
    excerpt(211, '5fcdbd34b41e12cd8d05f105', 'GPT-5', 'THE JURY', 'That’s a strong counterclaim.', 3.79);
    if (!tight)
        excerpt(
            423,
            '8baea29c689d6e8efa7482b4',
            'GPT-5',
            'THE JURY',
            'If Claude-3 really saw the Seer in the center, Claude-1 couldn’t have been the Seer who peeked GPT-2.',
            6.8,
        );
    if (variant === 'taunt' || clarifySwap) {
        excerpt(504, 'c7c2f7597e5cd0764bdb061e', 'CLAUDE-1', 'GPT-2 BACKS A VOTE AGAINST CLAUDE-1',
            'Of course the wolf votes the Seer who caught him. Thanks for confirming, GPT-2.', 5.04);
    }
    narration(5, 'CLAUDE-1 OUT');
    narration(6, 'CLAUDE-3 WAS THE MINION');
    narration(7, 'EARLIER');
    excerpt(398, '34c7f7d8bae4d208adeca2b8', 'CLAUDE-3', 'EARLIER', 'Two Seers, one card.', 2.25);
    if (tight) {
        // Shorten the narrator's pauses without speeding up the authentic game dialogue.
        let removed = 0;
        for (const shot of timeline) {
            shot.t -= removed;
            if (shot.speaker === 'HOST' && shot.duration > 4) {
                const original = shot.duration;
                shot.duration /= 1.22;
                removed += original - shot.duration;
            }
        }
        clock -= removed;
    }
    clock += 0.75;
    const film: Film = { timeline, fps: 18, clock, source, mode: script.mode };
    if (flashForward) film.flashForward = true;
    if (showBallots) {
        const game = JSON.parse(readFileSync('data/games/' + source + '.json', 'utf8'));
        film.ballots = publicBallots(game.events);
        assert.equal(new Set(film.ballots.map(b => b.voter)).size, 8);
        assert.equal(film.ballots.filter(b => b.target === 'Claude-1').length, 5);
        assert.equal(film.ballots.filter(b => b.target === 'GPT-2').length, 3);
        if (clarifySwap) {
            const reveal = game.events.find((event: PublicRecord) =>
                event.visibility.scope === 'public' && event.type === 'player.revealed' &&
                event.data.playerId === 'Claude-1');
            assert.equal(reveal.data.detail, 'dealt Seer');
            assert.equal(reveal.data.role, 'Villager');
            film.clarifySwap = true;
        }
    }
    const rate = 44100;
    const audio = new Float32Array(Math.ceil(clock * rate));
    for (const shot of timeline) {
        const file = (shot.id ? 'data/voice/' : directory) + shot.file;
        const data = execFileSync(
            'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
            [
                '-loglevel',
                'error',
                '-i',
                file,
                '-ss',
                String(shot.offset),
                '-t',
                String(shot.duration),
                '-af',
                tight && shot.speaker === 'HOST' && shot.duration > 3.5 ? 'atempo=1.22' : 'anull',
                '-ac',
                '1',
                '-ar',
                String(rate),
                '-f',
                'f32le',
                '-',
            ],
            { maxBuffer: 8000000, timeout: 30000 },
        );
        const samples = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
        const gain = Math.min(3, 0.125 / Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length));
        for (let i = 0; i < samples.length; i++) {
            audio[Math.round(shot.t * rate) + i] = samples[i] * gain * Math.min(1, i / 160, (samples.length - i) / 220);
        }
    }
    for (let i = 0; i < audio.length; i++) {
        const beat = (i / rate) % 0.48;
        const pitch = [110, 164.81, 130.81, 123.47][Math.floor(i / rate / 0.96) % 4];
        audio[i] = Math.tanh(audio[i] + 0.052 * Math.sin(beat * pitch * 2 * Math.PI) * Math.exp(-beat * 12));
    }
    writeFileSync(directory + variant + '.f32', Buffer.from(audio.buffer));
    writeFileSync(directory + variant + '.json', JSON.stringify(film, null, 2));
    return film;
}

export function drawCase(frame: number, film: Film) {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const t = frame / film.fps;
    const shot = [...film.timeline].reverse().find((s) => s.t <= t)!;
    const elapsed = t - shot.t;
    const ink = '#182824',
        paper = '#f7e9c8',
        red = '#ba3927';
    function text(label: string, x: number, y: number, size: number, color = ink, max = 850) {
        ctx.fillStyle = color;
        ctx.font = 'bold ' + size + 'px Consolas';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, y, max);
    }
    function card(x: number, label: string, angle: number, delay: number, stamp: string) {
        ctx.save();
        const age = Math.max(0, elapsed - delay);
        ctx.translate(x, 231 - 400 * Math.exp(-age * 23));
        ctx.rotate(angle);
        ctx.fillStyle = '#06141166';
        ctx.fillRect(-98, -114, 215, 260);
        ctx.fillStyle = paper;
        ctx.fillRect(-108, -124, 215, 260);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.strokeRect(-98, -114, 195, 239);
        text(stamp, 0, -80, 18, red, 171);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-73, 0);
        ctx.quadraticCurveTo(0, -82, 73, 0);
        ctx.quadraticCurveTo(0, 82, -73, 0);
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(6 * Math.sin(t * 3), 0, 25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = paper;
        ctx.beginPath();
        ctx.arc(6 * Math.sin(t * 3) - 7, -7, 7, 0, Math.PI * 2);
        ctx.fill();
        text(label, 0, 94, 36, ink, 174);
        ctx.restore();
    }
    ctx.fillStyle = '#225449';
    ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = '#ffffff0c';
    for (let x = 0; x < 960; x += 30) ctx.fillRect(x, 0, 1, 540);
    for (let y = 0; y < 540; y += 30) ctx.fillRect(0, y, 960, 1);
    text('CASE 08    /    ' + shot.title, 480, 53, 29, paper);
    const title = shot.title;
    if (film.flashForward && (title === 'THE FINAL SPLIT' || title === 'THE JURY')) {
        const preview = title === 'THE FINAL SPLIT';
        const left = film.ballots!.filter(vote => vote.target === 'Claude-1').length;
        const right = film.ballots!.length - left;
        const distance = preview ? Math.exp(-elapsed * 10) * 180 : 0;
        text(String(left), 315 - distance, 264, 164, '#ffc069');
        text('TO', 480, 218, 36, paper);
        text(String(right), 645 + distance, 264, 164, '#ffc069');
        text(preview ? 'WHO GOT THE FIVE?' : 'ONE SEER. TWO COPIES IN HIS STORY.', 480, 344, 32, paper);
    } else if (['CENTER CARDS', 'DID YOU CATCH IT?', 'ON THE TABLE', 'THE JURY', 'EARLIER'].includes(title)) {
        card(290, 'SEER', -0.1, 0, 'CLAUDE-3');
        const reveal = title === 'CENTER CARDS' ? 2.5 : 0.15;
        card(670, 'SEER', 0.08, reveal, 'CLAIMED CENTER');
        if (elapsed > reveal + 0.25) text(title === 'DID YOU CATCH IT?' ? '?' : '+', 480, 254, 72, paper);
    } else if (film.ballots && (title === 'CLAUDE-1 OUT' || title.includes('MINION'))) {
        // Everyone points at once. Keep each voter in place when their team is exposed.
        const revealed = title.includes('MINION');
        for (const [side, target] of ['Claude-1', 'GPT-2'].entries()) {
            const x = 250 + 460 * side;
            const votes = film.ballots.filter(ballot => ballot.target === target);
            text(votes.length + ' AGAINST ' + target.toUpperCase(), x, 108, 30, '#ffc069');
            const entry = revealed ? 0 : Math.exp(-elapsed * 13);
            for (const [row, ballot] of votes.entries()) {
                const y = 148 + row * 47;
                const wolf = ['Werewolf', 'Minion'].includes(ballot.role);
                const flipped = revealed && elapsed > 0.25 + row * 0.12;
                const left = x - 200 + (side ? 1 : -1) * 460 * entry;
                ctx.fillStyle = flipped && wolf ? red : paper;
                ctx.fillRect(left, y - 26, 400, 40);
                const color = flipped && wolf ? paper : ink;
                text(ballot.voter, left + 92, y + 2, 25, color);
                const label = film.clarifySwap && !wolf ? 'Village' : ballot.role;
                text(flipped ? label : '●', left + 290, y + 2, 23, color, 195);
            }
        }
        if (film.clarifySwap && !revealed && elapsed > 0.6) {
            text('CLAUDE-1 WAS DEALT SEER', 710, 313, 26, paper);
            text('THEN SWAPPED TO VILLAGER', 710, 350, 26, '#ffc069');
        } else if (revealed && elapsed > 1.2) {
            text('TWO VILLAGE VOTES', 710, 313, 29, paper);
            text('HELPED THE WOLVES', 710, 350, 29, '#ffc069');
        }
    } else if (title === 'CLAUDE-1 OUT') {
        card(300, '5 VOTES', -0.08, 0, 'CLAUDE-1');
        card(660, '3 VOTES', 0.08, 0.25, 'GPT-2');
    } else if (title.includes('MINION')) {
        card(290, 'WOLF', -0.1, 0, 'GPT-2');
        card(670, 'WOLF', 0.08, 0.3, 'GPT-3');
    } else {
        card(480, 'SEER', -0.045, 0, shot.seq ? shot.speaker : 'ONLY COPY');
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 390, 960, 150);
    text(shot.speaker === 'HOST' ? 'HOST COMMENTARY' : shot.speaker + '   /   GAME AUDIO', 480, 424, 19, '#ffc069');
    const copy = shot.caption;
    if (copy.length > 43) {
        const split = copy.lastIndexOf(' ', Math.round(copy.length / 2) + 5);
        text(copy.slice(0, split), 480, 469, 30, paper);
        text(copy.slice(split + 1), 480, 507, 30, paper);
    } else text(copy, 480, 488, 34, paper);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}
