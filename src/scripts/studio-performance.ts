import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

interface SourceCue {
    seq: number;
    id: string;
    start: number;
    duration: number;
}
interface EditCue {
    seq: number;
    id: string;
    t: number;
    offset: number;
    duration: number;
    kind: string;
    speaker: string;
}
interface Performance {
    source: string;
    timeline: SourceCue[];
    shots: { events: number[]; rate: number };
}
interface Edit {
    source: string;
    timeline: EditCue[];
    commentary: { t: number }[];
}

export function matchPerformances(edit: Edit, performance: Performance, all: boolean) {
    assert.equal(edit.source, performance.source);
    return edit.timeline.flatMap((cue, index) => {
        if (cue.kind === 'chorus' || cue.kind === 'bin' || (!all && cue.kind !== 'decision')) return [];
        const matches = performance.timeline.filter((take) => take.id === cue.id && take.seq === cue.seq);
        assert.equal(matches.length, 1, 'Expected one performance matching the public event and recording');
        const take = matches[0];
        assert(performance.shots.events.includes(cue.seq));
        assert(cue.offset >= 0 && cue.duration > 0 && cue.offset + cue.duration <= take.duration + 0.001);
        assert(/^(GPT|Claude)-[0-9]+$/.test(cue.speaker));
        const until = edit.timeline[index + 1]?.t ?? edit.commentary[0].t;
        assert(until >= cue.t + cue.duration - 0.001);
        return [
            {
                seq: cue.seq,
                id: cue.id,
                speaker: cue.speaker,
                start: cue.t,
                until,
                sourceStart: take.start + cue.offset,
                sourceEnd: take.start + Math.min(take.duration, cue.offset + until - cue.t),
            },
        ];
    });
}

const root = 'exports/studio/';
const read = (file: string) => JSON.parse(readFileSync(root + file + '.json', 'utf8'));
const hash = (file: string) =>
    createHash('sha256')
        .update(readFileSync(root + file + '.mp4'))
        .digest('hex');
function checkedFilm(id: string) {
    const report = read('cycles/' + id + '/report');
    assert(/^(match|archive)\/[a-z0-9-]+$/.test(report.asset));
    assert.equal(report.sha256, hash(report.asset));
    return { asset: report.asset, sha256: report.sha256, film: read(report.asset) };
}

function media(...args: string[]) {
    return execFileSync(
        'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',
        ['-v', 'error', '-nostdin', '-y', '-xerror', ...args],
        { timeout: 90000, windowsHide: true },
    );
}

export function editionShots(id: string, edit: Edit, performance: Performance) {
    const shots = matchPerformances(edit, performance, !id.endsWith('-reaction'));
    if (id.endsWith('-evidence')) {
        const claim = edit.timeline.find((c) => c.kind === 'check');
        assert(claim);
        const shot = shots.find((s) => s.seq === claim.seq);
        assert(shot);
        // Return to the explicit investigation graphic before the seat number is heard.
        shot.until = shot.start + 1.42;
        shot.sourceEnd = shot.sourceStart + 1.42;
    }
    return shots;
}

export function performRefrain(id: string) {
    assert(/^refrain-[a-f0-9]{8}-(reaction|stage|evidence)$/.test(id));
    const base = checkedFilm(id.replace(/-(reaction|stage|evidence)$/, '-pause'));
    const stage = checkedFilm('discard-feature');
    const shots = editionShots(id, base.film, stage.film);
    assert(shots.length > 0);
    const fps = stage.film.shots.rate;
    assert.equal(fps, 24);
    const filters = ['[0:v]fps=24[base0]'];
    // Keep the short edit's captions and soundtrack. Hold the last picture over
    // an editorial pause rather than revealing the next line of the long take.
    for (const [i, shot] of shots.entries()) {
        filters.push(
            '[1:v]trim=start=' +
                shot.sourceStart +
                ':end=' +
                shot.sourceEnd +
                ',setpts=PTS-STARTPTS+' +
                Math.ceil(shot.start * fps) +
                '/(24*TB),crop=960:400:0:0,pad=960:422:0:0:color=0x101b23,' +
                "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
                shot.speaker +
                "':x=(w-tw)/2:y=400:fontsize=19:fontcolor=0xffcc57[shot" +
                i +
                ']',
        );
        filters.push(
            '[base' +
                i +
                '][shot' +
                i +
                "]overlay=repeatlast=1:enable='gte(t," +
                shot.start +
                ')*lt(t,' +
                shot.until +
                ")'[base" +
                (i + 1) +
                ']',
        );
    }
    const output = root + 'archive/' + id;
    const draft = output + '.draft.mp4';
    media(
        '-i',
        root + base.asset + '.mp4',
        '-i',
        root + stage.asset + '.mp4',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[base' + shots.length + ']',
        '-map',
        '0:a',
        '-c:a',
        'copy',
        '-c:v',
        'libx264',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        draft,
    );
    const sound = (path: string) => media('-i', path, '-map', '0:a', '-f', 'hash', '-').toString().trim();
    assert.equal(sound(draft), sound(root + base.asset + '.mp4'));
    const reuse = {
        shots,
        baseline: base.sha256,
        performance: stage.sha256,
        acting: 'Staged reenactment of public claims',
        fps,
    };
    writeFileSync(output + '.json', JSON.stringify({ ...base.film, reuse }, null, 2));
    renameSync(draft, output + '.mp4');
}

export function verifyPerformance(
    id: string,
    film: { reuse: { baseline: string; performance: string; shots: unknown } } & Edit,
) {
    const base = checkedFilm(id.replace(/-(reaction|stage|evidence)$/, '-pause'));
    const stage = checkedFilm('discard-feature');
    assert.equal(film.reuse.baseline, base.sha256);
    assert.equal(film.reuse.performance, stage.sha256);
    assert.deepEqual(film.reuse.shots, editionShots(id, film, stage.film));
}
