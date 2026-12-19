import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { renderSharedRoom, stagePact } from './studio-pact-room.ts';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const votes = process.argv.includes('--votes');
const output = root + (votes ? 'archive/pact-choices' : 'archive/pact-contact');
const lock = root + 'worker.lock';
const poses = JSON.parse(readFileSync(root + 'pact-room/3949a28c2c39/acting.json', 'utf8'));
const frames = Array.from({length: 44}, (_, index) => {
    const frame = index + 21;
    const pose = stagePact(frame, poses[frame].voters.red.voice);
    const ease = (start: number, length: number) => {
        const progress = Math.min(1, Math.max(0, (frame - start) / length));
        return progress * progress * (3 - 2 * progress);
    };
    // Answer the offer on "together", separate before the wolf interjects.
    pose.voters.blue = Object.assign(pose.voters.blue, {
        look: 1, turn: 0.85, slump: 0, emphasis: 0,
        lean: 0.68 * (ease(29, 9) - ease(47, 12)),
        pride: 0.73 * (ease(31, 7) - ease(48, 10)),
        reach: ease(31, 9) - ease(46, 10),
    });
    return pose;
});
if (existsSync(root + 'STOP')) throw Error('Studio stopped');
writeFileSync(lock, String(process.pid), {flag:'wx'});
try {
    writeFileSync(output + '.json', JSON.stringify({
        hypothesis: 'A returned fist bump makes the split more surprising.',
        baseline: 'pact-hands', frames: [21,64], source: '41f6cde4-acc9-4134-ab14-4b1ad542711f',
        limitation: 'Staged physical contact only. GPT-2 did not verbally agree to a pact.',
    }, null, 2));
    const cache = root + 'pact-room/4bb08110cada';
    const ready = frames.every((_, i) => existsSync(cache + '/' + String(i).padStart(4,'0') + '.jpg'));
    const folder = ready && readFileSync(cache + '/acting.json','utf8') === JSON.stringify(frames)
        ? cache : renderSharedRoom(frames);
    composite(folder);
} finally {
    unlinkSync(lock);
}

function composite(folder: string) {
    // The wide starts at source frame 422. The replay starts 19 frames later in that same shot.
    const heading = votes ? 'GPT-2 voted Claude-1       /       Claude-2 voted GPT-1' : 'EARLIER     /     STAGED GESTURE';
    const graph = [
        '[1:v]setsar=1,split[wide][hands]',
        '[wide]crop=960:280:0:0,setpts=PTS-STARTPTS+174/18/TB[w]',
        '[hands]crop=512:288:224:18,scale=960:540,crop=960:400:0:56,setpts=PTS-STARTPTS+661/18/TB[h]',
        '[0:v][w]overlay=0:46:eof_action=pass:enable=between(n\\,174\\,217)[scene]',
        '[scene][h]overlay=0:56:eof_action=pass:enable=gte(n\\,661),' +
            "drawbox=x=0:y=0:w=960:h=54:color=0x0c1119:t=fill:enable=gte(n\\,659)," +
            "drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='" + heading + "':fontsize=22:fontcolor=0xffdd99:x=(w-text_w)/2:y=14:enable=gte(n\\,659)[out]",
    ];
    if (votes) {
        const font = "drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':fontcolor=white:fontsize=18:x=16:y=15:";
        graph[graph.length - 1] = graph[graph.length - 1].replace('[out]', '[marked]');
        graph.push("[marked]" + font + "text='STAGED':enable=between(n\\,153\\,278)," +
            font + "text='REPLAY':enable=gte(n\\,659)[out]");
    }
    ff('-i', root + 'archive/pact-hands.mp4', '-framerate', '18', '-i', folder + '/%04d.jpg',
        '-filter_complex', graph.join(';'), '-map', '[out]', '-map', '0:a', '-c:a', 'copy',
        '-threads', '3', '-preset', 'veryfast', '-crf', '17', '-movflags', '+faststart', output + '.mp4');
}


