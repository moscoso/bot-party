import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const archive = 'exports/studio/archive/';
const room = archive + 'seer-room';
const sound = archive + 'pact-replay';
const output = archive + 'pact-hands';
const read = (name: string) => JSON.parse(readFileSync(name + '.json', 'utf8'));
const original = read(room);
const edit = read(sound);
assert.equal(original.source, edit.source);
const replay = read('data/games/' + original.source);
for (const segment of edit.edit) {
    for (const shot of segment.shots) {
        if (shot.seq) assert(replay.events.some((e: {seq:number; visibility:{scope:string}}) =>
            e.seq === shot.seq && e.visibility.scope === 'public'));
    }
}

function title(text: string, y: number, size = 22) {
    return "drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':fontcolor=0xffdd99:fontsize=" +
        size + ":text='" + text + "':x=(w-text_w)/2:y=" + y;
}
const clearTop = 'drawbox=x=0:y=0:w=960:h=53:color=0x0c1119:t=fill,';
const opening = clearTop + title('ONE SEER     /     FIND THE WOLF', 15);
const shots = [
    { at: 0, from: 0, filter: 'drawbox=x=0:y=367:w=960:h=68:color=0x0c1119:t=fill,' + title('GPT-1', 398) },
    { at: 17, from: 224, filter: opening },
    { at: 153, from: 422, filter: 'null' },
    { at: 279, from: 602, filter: 'null' },
    { at: 659, from: 441, filter: [
        'crop=512:288:224:64', 'scale=960:540', clearTop + title('EARLIER     /     GPT-2   +   CLAUDE-2', 14),
        'drawbox=x=0:y=460:w=960:h=80:color=0x0c1119:t=fill',
        title('CLAUDE-2     We vote together. Don’t split.', 482, 28),
    ].join(',') },
];
writeFileSync(output + '.json', JSON.stringify({
    hypothesis: 'The unreturned fist bump gives the promise a physical payoff.',
    source: original.source, room, sound, fps: 18, shots, audioEdit: edit.edit,
    mode: 'Existing staged 3D acting, recut with synthetic voices. The gesture is interpretive.',
}, null, 2));
const filters = shots.map(({at, from, filter}, index) => {
    const end = from + (shots[index + 1]?.at ?? 700) - at;
    return '[0:v]trim=start_frame=' + from + ':end_frame=' + end +
        ',setpts=PTS-STARTPTS,' + filter + ',setsar=1[v' + index + ']';
});
filters.push(shots.map((_, i) => '[v' + i + ']').join('') + 'concat=n=5:v=1:a=0[out]');
ff('-i', room + '.mp4', '-i', sound + '.mp4', '-filter_complex', filters.join(';'),
    '-map', '[out]', '-map', '1:a', '-c:a', 'copy', '-threads', '3', '-preset', 'veryfast',
    '-crf', '17', '-movflags', '+faststart', output + '.mp4');
