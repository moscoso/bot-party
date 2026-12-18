import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ff } from './studio-claims.ts';

export function nearestSeat(sample: number[], first: number[], second: number[]) {
    const distance = (reference: number[]) =>
        sample.reduce((sum, value, i) => sum + Math.abs(value - reference[i]), 0);
    const one = distance(first);
    const two = distance(second);
    if (Math.abs(one - two) < 0.16 * (one + two) || one === two) return 0;
    return one < two ? 1 : 2;
}

// Calibrate on the two verified camera angles. This diagnostic compares image
// features, not OCR. It cannot identify a consistently incorrect name or model.
export function inspectSeats(stem: string) {
    const file = stem + '.mp4';
    const readFrames = (filter: string, channels: string) =>
        ff('-i', file, '-vf', filter, '-vsync', '0', '-pix_fmt', channels, '-f', 'rawvideo', '-');
    const faces = readFrames('crop=600:300:180:58,scale=12:6', 'rgb24');
    const labels = readFrames('crop=42:36:105:146', 'gray');
    const count = faces.length / (12 * 6 * 3);
    assert.equal(labels.length, count * 42 * 36);
    assert.equal(count, 1107);
    const features = (buffer: Buffer, frame: number) =>
        Array.from(buffer.subarray((frame * buffer.length) / count, ((frame + 1) * buffer.length) / count));
    function pigment(frame: number) {
        const rgb = features(faces, frame);
        // Gold vs violet on the right and blue vs teal on the left.
        const sums = [0, 0];
        for (let i = 0; i < rgb.length; i += 3) {
            const left = (i / 3) % 12 < 6;
            if (left) sums[0] += rgb[i + 1] - rgb[i + 2];
            else sums[1] += rgb[i] - rgb[i + 2];
        }
        return sums;
    }
    const name = (frame: number) => features(labels, frame);
    const anchors = [18 * 17, 18 * 25];
    const classify = (extract: (frame: number) => number[]) => {
        const [one, two] = anchors.map(extract);
        assert.notDeepEqual(one, two);
        return (frame: number) => nearestSeat(extract(frame), one, two);
    };
    const pair = classify(pigment),
        seat = classify(name);
    const uncertain: number[] = [];
    const mismatches = [];
    const cuts = [];
    let previous = 1;
    for (let frame = 224; frame < count; frame++) {
        const image = pair(frame),
            text = seat(frame);
        if (image && image !== previous) {
            cuts.push(frame);
            previous = image;
        }
        if (!image || !text) uncertain.push(frame);
        else if (image !== text) mismatches.push({ frame, time: frame / 18, image, text });
    }
    return {
        version: 'two-seers-seat-transition-v1',
        sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
        anchors,
        checked: count - 224,
        cuts,
        uncertain,
        mismatches,
    };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const stem = process.argv[2];
    assert(/^exports\/studio\/archive\/seer-[a-z-]+$/.test(stem));
    const report = inspectSeats(stem);
    writeFileSync(stem + '.seats.json', JSON.stringify(report, null, 2));
    console.log({
        cuts: report.cuts,
        uncertain: report.uncertain.length,
        mismatches: report.mismatches.slice(0, 12),
    });
}
