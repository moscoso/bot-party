import { ff } from './studio-claims.ts';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The room background ends in neutral grey. Probe just inside the moving
// image rather than measuring the intentional navy name panels.
export function inspectRoomEdges(video: string, inset: number) {
    const ranges = [
        [90, 198],
        [296, 472],
        [546, 774],
        [840, 942],
    ];
    const scores = [inset + 8, 960 - inset - 12].map((x) => {
        const rgb = ff(
            '-i',
            video,
            '-vf',
            'crop=4:272:' + x + ':48,scale=2:68',
            '-pix_fmt',
            'rgb24',
            '-f',
            'rawvideo',
            '-',
        );
        const stride = 2 * 68 * 3;
        if (rgb.length !== 942 * stride) throw new Error('Expected the full 942-frame room edit');
        return Array.from({ length: 942 }, (_, frame) => {
            let neutral = 0;
            for (let offset = frame * stride; offset < (frame + 1) * stride; offset += 6) {
                const r = rgb[offset],
                    g = rgb[offset + 1],
                    b = rgb[offset + 2];
                if (r > 24 && r < 86 && Math.max(r, g, b) - Math.min(r, g, b) < 13) neutral++;
            }
            return neutral;
        });
    });
    const flagged: number[] = [];
    for (const [from, to] of ranges) {
        for (let frame = from; frame < to; frame++) {
            if (Math.max(scores[0][frame], scores[1][frame]) > 48) flagged.push(frame);
        }
    }
    return { video, inset, framesChecked: ranges.reduce((n, [from, to]) => n + to - from, 0), flagged };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const root = 'exports/studio/archive/seer-216836d8-';
    const report = [inspectRoomEdges(root + 'coverage.mp4', 0), inspectRoomEdges(root + 'seats.mp4', 130)];
    writeFileSync('exports/studio/room-edges.json', JSON.stringify(report, null, 2));
    for (const row of report) console.log(row.video, row.framesChecked, row.flagged.length, row.flagged.slice(0, 4));
}
