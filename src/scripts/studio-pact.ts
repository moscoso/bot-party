import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const archive = 'exports/studio/archive/';
const baseline = archive + 'seer-count';
const film = JSON.parse(readFileSync(baseline + '.json', 'utf8'));
const solo = process.argv.includes("--solo");
const cuts = [
    [4.445, 12.96], // Accusation and counterclaim
    [16.33, 23.27], // The promise and GPT's announced choice
    [38.77, 59.86], // Pressure, simultaneous ballots and result
    ...(solo ? [] : [[64.33, 66.18]]), // The source marks this flashback EARLIER
    [0, 2.32], // Let Claude-2 have the last word
];
const output = archive + (solo ? 'pact-replay' : 'broken-pact');
const hypothesis = 'Hearing the promise again after the tie can make the cost register without an explanatory host.';
const edit = cuts.map(([start, end]) => ({
    start, end,
    shots: film.timeline.filter((shot: {t: number}) => shot.t >= start && shot.t < end),
}));
writeFileSync(output + '.json', JSON.stringify({
    hypothesis, baseline, source: film.source, edit, mode: 'Illustrated edit with synthesized public speech and a closing flashback',
    omissions: 'All material outside the listed intervals. No new dialogue.',
    success: 'Both claimants and the tie are legible. The last line reads as a callback.',
}, null, 2));
const filters = cuts.flatMap(([start, end], index) => [
    '[0:v]trim=' + start + ':' + end + ',setpts=PTS-STARTPTS[v' + index + ']',
    '[0:a]atrim=' + start + ':' + end + ',asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st=' +
        (end - start - 0.015) + ':d=0.015[a' + index + ']',
]);
filters.push(cuts.map((_, index) => '[v' + index + '][a' + index + ']').join('') +
    'concat=n=' + cuts.length + ':v=1:a=1[v][a]');
// Reuse the original flashback slug so the promise cannot read as a new line.
if (solo) {
    filters[filters.length - 1] = filters[filters.length - 1].replace('[v][a]', '[cut][a]');
    filters.push('[0:v]trim=65:65.2,setpts=PTS-STARTPTS,crop=iw*0.15:ih*0.09:iw*0.045:ih*0.05[slug]');
    filters.push('[cut][slug]overlay=x=W*0.045:y=H*0.05:enable=gte(t\\,36.54)[v]');
}
ff('-i', baseline + '.mp4', '-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]',
    '-threads', '3', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', output + '.mp4');
