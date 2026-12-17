import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

type Role = 'desk' | 'seer';
interface Take {
    role: Role;
    text: string;
    gap: number;
    file: string;
    duration: number;
}

interface Cue extends Take {
    t: number;
    index: number;
    level: number[];
}

interface Performance {
    fps: number;
    timeline: Cue[];
    clock: number;
    variant: string;
    mode: string;
    source: string;
    refs: number[];
}

const directory = 'exports/studio/support/';
const rate = 44100;

/** The same performances and timing let the second ending change just the last joke. */
export function scoreCall(variant: 'appeal' | 'callback' | 'vote' | 'snap' | 'counted' | 'pause'): Performance {
    const { takes }: { takes: Take[] } = JSON.parse(readFileSync(directory + 'takes.json', 'utf8'));
    const script = JSON.parse(readFileSync('studio/support.json', 'utf8'));
    const timeline: Cue[] = [];
    let clock = 1.15;
    for (const [index, take] of takes.entries()) {
        if (index >= 14 && (variant === 'appeal' || variant === 'callback')) break;
        if (take.text !== script.lines[index][1] || !/^[a-f0-9]{16}\.wav$/.test(take.file)) {
            throw new Error('Script and cached performance disagree');
        }
        timeline.push({ ...take, index, t: clock, level: [] });
        clock += take.duration + take.gap;
    }
    const last = timeline.at(-1)!;
    const hardCut = variant === 'snap' || variant === 'counted' || variant === 'pause';
    clock = hardCut ? last.t + last.duration + (variant === 'snap' ? 0.05 : 0.85) : clock + 1.65;
    const track = new Float32Array(Math.ceil(clock * rate));
    function tone(at: number, length: number, hz: number, volume: number) {
        for (let frame = 0; frame < length * rate; frame++) {
            const seconds = frame / rate;
            const envelope = Math.min(1, seconds * 110, (length - seconds) * 80);
            track[Math.round(at * rate) + frame] += volume * envelope * Math.sin(Math.PI * 2 * hz * seconds);
        }
    }
    for (const hz of [440, 480]) tone(0.06, 0.68, hz, 0.052);
    tone(0.93, 0.08, 900, 0.065);
    for (const cue of timeline) {
        const bytes = execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe', [
            '-loglevel',
            'error',
            '-i',
            directory + cue.file,
            '-af',
            cue.role === 'desk' ? 'highpass=f=210,lowpass=f=3800' : 'highpass=f=95',
            '-ar',
            String(rate),
            '-f',
            'f32le',
            '-',
        ]);
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        // Isolate the desk's unplanned hesitation. Keep the original gain and question onset.
        if (variant === 'pause' && cue.index === 14) {
            if (cue.file !== '137410a7e2f86bb4.wav') throw Error('Recheck the hesitation against this performance');
            samples.fill(0, 0, Math.round(rate * 0.32));
        }
        const gain = Math.min(3, 0.13 / rms);
        for (let j = 0; j < samples.length; j++) {
            const position = Math.round(cue.t * rate) + j;
            track[position] += samples[j] * gain;
            const frame = Math.floor((j * 20) / rate);
            cue.level[frame] = Math.max(cue.level[frame] || 0, Math.abs(samples[j] * gain));
        }
        // A cheerful major arpeggio is the office's automated response to a complaint.
        if (cue.index === 3 || cue.index === 8) {
            for (const [step, hz] of [523, 659, 784].entries())
                tone(cue.t + cue.duration + 0.09 * step, 0.076, hz, 0.048);
        }
    }
    if (!hardCut) for (const hz of [480, 620]) tone(clock - 1.46, 0.32, hz, 0.044);
    if (variant === 'counted' || variant === 'pause') {
        // The system accepts her refusal as the first ballot.
        tone(last.t + 0.32, 0.08, 1175, 0.065);
        tone(last.t + 0.4, 0.12, 1568, 0.05);
    }
    const performance = {
        variant,
        timeline,
        clock,
        fps: 20,
        mode: script.mode,
        source: script.source,
        refs: script.refs,
    };
    writeFileSync(directory + variant + '.f32', Buffer.from(track.map((v) => Math.tanh(v)).buffer));
    writeFileSync(directory + variant + '.json', JSON.stringify(performance, null, 2));
    return performance;
}

// Executed inside the browser. Keep drawing dependencies inside the function.
export function drawCall(frame: number, show: Performance): string {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    ctx.textAlign = 'left';
    const time = frame / show.fps;
    const cue = [...show.timeline].reverse().find((c) => c.t <= time);
    const elapsed = time - (cue?.t || 0);
    const index = cue?.index ?? -1;
    const receipt = show.variant === 'counted' || show.variant === 'pause';
    const closing = show.variant !== 'snap' && !receipt && time >= show.clock - 1.6;
    const counted = receipt && index === 15 && elapsed >= 0.32;
    const ink = '#1b2642',
        sand = '#f3eedc',
        coral = '#fa694e',
        blue = '#344bb9',
        mint = '#93edc3';
    function box(x: number, y: number, width: number, height: number, fill: string) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, width, height);
    }
    function text(value: string, x: number, y: number, size: number, color = ink, font = 'Consolas', max = 860) {
        ctx.font = 'bold ' + size + 'px ' + font;
        ctx.fillStyle = color;
        ctx.fillText(value, x, y, max);
    }
    box(0, 0, 960, 540, '#c3c5bb');
    for (let y = 0; y < 540; y += 7) {
        for (let x = (y % 2) * 4; x < 960; x += 9) box(x, y, 1, 1, '#8f958e');
    }
    box(42, 31, 894, 486, ink);
    box(32, 21, 894, 486, sand);
    box(32, 21, 894, 44, blue);
    text('VILLAGE SUPPORT    /    TICKET #0213', 51, 51, 22, sand);
    text('SCRIPTED COMEDY', 703, 51, 20, sand);
    box(53, 87, 280, 275, ink);
    const caller = cue?.role === 'seer';
    const accent = caller ? coral : mint;
    text(closing ? 'DISCONNECTED' : !cue ? 'INCOMING CALL' : caller ? 'THE SEER' : 'HELP DESK', 73, 126, 26, accent);
    text('00:' + String(Math.floor(time)).padStart(2, '0'), 73, 159, 20, sand);
    const level = closing ? 0 : cue ? cue.level[Math.floor(elapsed * 20)] || 0 : 0.26;
    for (let i = 0; i < 35; i++) {
        const h = 2 + 93 * Math.min(0.84, level) * (0.65 + 0.35 * Math.sin(i * 1.8 + time * 23));
        box(73 + i * 7, 230 - h, 4, h * 2, accent);
    }
    text(index >= 11 ? 'LINE 2   •   SEER' : 'LINE 2   •   FREE', 73, 335, 19, index >= 11 ? coral : sand);

    // The clerk only notices the second status field after the caller asks.
    ctx.save();
    ctx.beginPath();
    ctx.rect(354, 86, 551, 276);
    ctx.clip();
    box(354, 86, 551, 276, '#fffaf0');
    const progress = index < 3 ? 0 : index === 3 ? Math.max(0, Math.min(1, (elapsed - 0.68) * 2)) : 1;
    ctx.translate(0, -184 * progress);
    text('DEPARTMENT OF', 383, 130, 19);
    text('HAPPY ENDINGS', 380, 176, 45, blue, 'Georgia');
    box(382, 198, 488, 2, ink);
    text('GAME RESULT', 383, 247, 20);
    text('VICTORY', 380, 316, 66, '#11775c', 'Arial Black');
    text('CUSTOMER STATUS', 383, 395, 20);
    text('DECEASED', 379, 467, 66, coral, 'Arial Black');
    text('CAUSE     /     TIED VOTE', 383, 517, 21);
    ctx.restore();
    if (index >= 8) {
        box(371, 108, 518, 240, ink);
        box(364, 100, 518, 240, '#ffdc85');
        text('APPEALS   /   FORM 2B', 385, 143, 23);
        text(index < 11 ? 'Witness needed' : 'Witness found', 382, 213, 42, ink, 'Georgia');
        text(index < 11 ? 'SEARCHING' + '.'.repeat(frame % 4) : 'NAME     THE OTHER SEER', 386, 269, 24);
        if (index >= 12) text('SPECIES  WOLF', 386, 310, 24, '#ab3022');
    }
    if (index >= 14 || closing) {
        ctx.save();
        ctx.translate(622, 241);
        ctx.rotate(-0.102);
        if (counted) {
            const scale = 1 + 0.25 * Math.exp(-20 * (elapsed - 0.32));
            ctx.scale(scale, scale);
        }
        box(-225, -62, 450, 124, coral);
        box(-218, -55, 436, 110, sand);
        ctx.textAlign = 'center';
        const stamp = counted ? 'VOTE RECORDED' : closing ? 'CASE CLOSED' : 'NEW BALLOT?';
        text(stamp, 0, 15, 50, '#bd3325', 'Arial Black', 405);
        ctx.restore();
    }
    const words = closing ? 'Thank you for winning.' : cue?.text || 'Please hold.';
    ctx.textAlign = 'center';
    if (words.length > 46) {
        const split = words.lastIndexOf(' ', Math.ceil(words.length / 2) + 5);
        text(words.slice(0, split), 480, 424, 32, ink, 'Segoe UI');
        text(words.slice(split + 1), 480, 466, 32, ink, 'Segoe UI');
    } else text(words, 480, 448, 36, ink, 'Segoe UI', 835);
    return canvas.toDataURL('image/jpeg', 0.91).split(',')[1];
}
