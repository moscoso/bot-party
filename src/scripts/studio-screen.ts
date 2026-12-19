import { screeningAudioPath, screeningWave } from './studio-screening-wave.ts';
import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { screeningOrder, type ScreeningCandidate } from './studio-screening-order.ts';
import { featured } from './studio-featured.ts';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { coversMovie, independentListening, nextScreeningWindow, screeningEvidence, screeningTicket } from './studio-reviews.ts';
import assert from 'node:assert/strict';

// Only completed, checksummed public films can be sampled. Never read a private replay lane.
const sheetOnly = process.argv.includes('--sheet');
if (sheetOnly && process.argv.slice(2).some((arg) => arg.startsWith('--') && arg !== '--sheet'))
    throw Error('Use --sheet alone');
const [request, offset = '0', length = '8'] = process.argv
    .slice(2)
    .filter(
        (value) =>
            !['--sheet', '--audio', '--reveal', '--packet', '--visual', '--watch', '--listen', '--submit'].includes(
                value,
            ),
    );
const root = 'exports/studio/';
if (existsSync(root + 'STOP')) throw Error('Studio paused');

// Resolve opaque tickets locally. The viewer sees neither the hypothesis nor the edition name.
function candidates() {
    const films: (ScreeningCandidate & { id: string })[] = [];
    for (const id of readdirSync(root + 'cycles')) {
        if (!/^[a-z0-9-]+$/.test(id)) continue;
        const folder = root + 'cycles/' + id + '/';
        if (!existsSync(folder + 'report.json')) continue;
        let report;
        try {
            report = JSON.parse(readFileSync(folder + 'report.json', 'utf8'));
        } catch (error) {
            if (error instanceof SyntaxError) continue; // Publication may still be in progress.
            throw error;
        }
        if (!report || !/^[a-z]+\/[a-z0-9-]+$/.test(report.asset)) continue;
        if (!/^[a-f0-9]{64}$/.test(report.sha256) || !Number.isFinite(report.seconds) || report.seconds <= 0) continue;
        if (request === '--pending') {
            const { review, visualReview } = screeningEvidence(folder, report);
            if (review || (process.argv.includes('--visual') && visualReview)) continue;
        }
        // Separate cycle IDs can refer to identical media.
        const ticket = screeningTicket(id,report.sha256);
        films.push({
            id,
            ticket,
            seconds: report.seconds,
            featured: featured.has(report.asset) && existsSync(root + report.asset + '.mp4'),
            source: report.source || id,
            finished: Date.parse(report.finished) || 0,
            interrupted:
                !process.argv.includes('--visual') &&
                existsSync(root + 'screenings/' + ticket + '/listening-draft.json'),
        });
    }
    return films;
}
if (request === '--pending') {
    const films = screeningOrder(candidates());
    console.log(JSON.stringify(films.map(({ ticket, seconds }) => ({ ticket, seconds }))));
    process.exit(0);
}
const blind = request?.startsWith('blind-');
const id = blind ? candidates().find((film) => film.ticket === request)?.id : request;
const start = Number(offset);
const duration = Number(length);
if (
    !id ||
    !/^[a-z0-9-]+$/.test(id) ||
    !Number.isFinite(start) ||
    start < 0 ||
    !(duration > 0 && duration <= (sheetOnly ? 40 : 12))
) {
    throw Error('Usage: node src/scripts/studio-screen.ts TRIAL_ID START_SECONDS LENGTH_UP_TO_12');
}
const report = JSON.parse(readFileSync(root + 'cycles/' + id + '/report.json', 'utf8'));
if (!/^[a-z]+\/[a-z0-9-]+$/.test(report.asset) || start >= report.seconds) throw Error('Invalid public clip');
const input = root + report.asset + '.mp4';
const movie = readFileSync(input);
const hash = createHash('sha256').update(movie).digest('hex');
if (hash !== report.sha256) throw Error('Film has changed since its review checkpoint');
if (process.argv.includes('--reveal')) {
    console.log(JSON.stringify({ id, hash, productionPath: input, seconds: report.seconds }));
    process.exit(0);
}
const base = root + 'screenings/' + request;
mkdirSync(base, { recursive: true });
const draft = resolve(base, 'listening-draft.json');
if (process.argv.includes('--submit')) {
    assert(blind, 'Use the ticket from --listen');
    const notes = JSON.parse(readFileSync(draft, 'utf8').replace(/^\uFEFF/, ''));
    assert.equal(notes.ticket, request);
    assert.equal(notes.hash, hash);
    assert(coversMovie(notes.windows, report.seconds), 'Review the entire film including its ending');
    assert(independentListening(notes), 'Incomplete independent listening evidence or invalid score');
    const folder = root + 'cycles/' + id;
    assert(!screeningEvidence(folder, report).review, 'Already reviewed');
    const record = {
        ...notes,
        critic: 'independent-listening-v1',
        productionPath: input,
        reviewedAtUtc: new Date().toISOString(),
    };
    writeFileSync(folder + '/audiovisual.json', JSON.stringify(record, null, 2), { flag: 'wx' });
    assert(screeningEvidence(folder, report).review, 'Review was not recognized');
    console.log(JSON.stringify({ ticket: request, accepted: true, priorExposure: record.priorExposure }));
    process.exit(0);
}
if (process.argv.includes('--watch') || process.argv.includes('--listen')) {
    if (!blind) throw Error('Use an anonymous ticket from --pending');
    // A separate copy keeps decoder paths anonymous and protects the master from edits.
    const path = resolve(base, 'screening.mp4');
    if (!existsSync(path)) writeFileSync(path, movie, { flag: 'wx' });
    if (createHash('sha256').update(readFileSync(path)).digest('hex') !== hash)
        throw Error('Screening copy failed verification');
    if (process.argv.includes('--listen')) {
        if (!existsSync(draft))
            writeFileSync(
                draft,
                JSON.stringify(
                    {
                        ticket: request,
                        hash,
                        role: 'independent',
                        reviewer: '',
                        model: '',
                        priorExposure: null,
                        heardAudio: false,
                        sawFrames: false,
                        windows: [],
                        scores: { sound: null, performances: null, clarity: null, acting: null, sync: null },
                        strengths: [],
                        weaknesses: [],
                        recommendations: [],
                        verdict: '',
                        limitations: '',
                    },
                    null,
                    2,
                ),
                { flag: 'wx' },
            );
        const notes = JSON.parse(readFileSync(draft, 'utf8').replace(/^\uFEFF/, ''));
        assert(notes.ticket === request && notes.hash === hash, 'Draft does not match this film');
        const next = nextScreeningWindow(notes.windows, report.seconds);
        console.log(
            JSON.stringify({
                path,
                seconds: report.seconds,
                hash,
                draft,
                next,
                nextWithAudio: nextScreeningWindow(notes.windows,report.seconds,30),
                readyToSubmit: !next && independentListening(notes),
            }),
        );
    } else console.log(JSON.stringify({ path, seconds: report.seconds, hash }));
    process.exit(0);
}
if (process.argv.includes('--packet')) {
    const cache = resolve(base, hash.slice(0, 12) + '-speech-v1.json');
    let words: [number, number, string][] = [];
    let speech = 'Unavailable. Review frames only.';
    try {
        if (!existsSync(cache)) {
            const output = execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/hear-film.py', input], {
                encoding: 'utf8',
                timeout: 150000,
                windowsHide: true,
                stdio: 'pipe',
            });
            JSON.parse(output);
            writeFileSync(cache, output, { flag: 'wx' });
        }
        const transcript = JSON.parse(readFileSync(cache, 'utf8'));
        words = transcript.words;
        speech = transcript.model + ' through ' + transcript.seconds + 's. ' + transcript.limitation;
    } catch {
        if (existsSync(root + 'STOP')) throw Error('Studio paused');
    }
    const windows = [];
    for (let t = 0; t < report.seconds; t += 8) {
        if (existsSync(root + 'STOP')) throw Error('Studio paused');
        // Overlap the last window if the encoder left less than one second of tail.
        const at = Math.min(t, Math.max(0, report.seconds - 1));
        const result = execFileSync(process.execPath, [process.argv[1], request, String(at), '8'], {
            encoding: 'utf8',
            timeout: 55000,
            windowsHide: true,
            stdio: 'pipe',
        });
        const sheet = JSON.parse(result);
        const recognized = words
            .filter(([begin, end]) => (begin + end) / 2 >= at && (begin + end) / 2 < at + 8)
            .map(([, , word]) => word)
            .join(' ');
        windows.push({ start: at, seconds: sheet.duration, frames: sheet.frames, recognized });
    }
    console.log(JSON.stringify({ ticket: request, hash, speech, windows }));
    process.exit(0);
}
const stem = resolve(base, hash.slice(0, 12) + '-' + start + '-' + duration);
const wav = screeningAudioPath(stem);
const frames = stem + '.jpg';
const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
function extract(options: string[], path: string) {
    if (existsSync(path)) return;
    const data = execFileSync(
        ffmpeg,
        ['-v', 'error', '-xerror', '-ss', String(start), '-i', input, '-t', String(duration), ...options, '-'],
        { timeout: 25000, windowsHide: true, maxBuffer: 8000000 },
    );
    if (!data.length) throw Error('Empty sample');
    writeFileSync(path, path === wav ? screeningWave(data) : data, { flag: 'wx' });
}
if (!sheetOnly) extract(['-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 's16le'], wav);
extract(
    [
        '-an',
        '-vf',
        'fps=' + String(8 / Math.min(duration, report.seconds - start)) + ',scale=480:270,tile=2x4',
        '-frames:v',
        '1',
        '-c:v',
        'mjpeg',
        '-q:v',
        '3',
        '-f',
        'image2pipe',
    ],
    frames,
);
if (sheetOnly) {
    console.log(JSON.stringify({ hash, frames }));
    process.exit(0);
}
const bytes = readFileSync(wav);
if (process.argv.includes('--audio')) console.log(bytes.toString('base64'));
else
    console.log(
        JSON.stringify({
            id: request,
            hash,
            start,
            duration: Math.min(duration, report.seconds - start),
            wav,
            frames,
            frameInterval: Math.min(duration, report.seconds - start) / 8,
            note: 'Read left to right, top to bottom. The sheet is for orientation. Use actual audio and video for timing judgments.',
        }),
    );
