import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const reverse = process.argv.includes('--reverse');
const folder = root + (reverse ? 'witness-grin' : 'witness-turn');
const source = root + 'archive/homework-odds.mp4';
const frames = JSON.parse(readFileSync(root + 'homework/acting.json', 'utf8'));
mkdirSync(folder, { recursive: true });

for (const frame of frames) {
	const t = frame.time;
	function rise(start: number, duration = 0.3) {
		const x = Math.min(1, Math.max(0, (t - start) / duration));
		return x * x * (3 - 2 * x);
	}
	const glance = rise(0.54, 0.13) - rise(5.85);
	const pivot = rise(0.69, 0.42) - rise(6.05);
	const surprise = rise(0.91) - rise(1.64, 0.49);
	Object.assign(frame.blue, {
		look: 1 - 2 * glance,
		turn: 0.85 - 1.45 * pivot,
		shock: surprise,
		slump: 0.74 * (1 - rise(0.62)) + 0.54 * rise(1.65),
		lean: 0.55 * pivot,
		lift: 0,
	});
	frame.theory = {
		lit: [t >= 1.59 && t < 4.32, t >= 1.79 && t < 4.32],
		eye: [-0.76, -6.24 + 0.16 * rise(2, 4), 1.48],
		aim: [-0.76, 0, 0.91],
	};
}
if (reverse) {
	// Cut across the desk after the vote demand. GPT turns back on "my own".
	frames.splice(0, 86);
	for (const frame of frames) {
		const t = frame.time - 86 / 12;
		const follow = (delay: number) => (1 + Math.tanh((t - delay) * 8)) / 2;
		frame.theory.eye = [-0.68, -3.54, 1.52];
		frame.theory.aim = [-1.53, -0.22, 1.23];
		frame.blue.look = -0.98 + 0.86 * (follow(0.34) - follow(0.75));
		frame.blue.turn = -0.38 + 0.28 * (follow(0.42) - follow(0.91));
		frame.blue.slump = 0.35 * (1 - follow(1.24));
		frame.blue.shock = 0.74 * (follow(0.72) - follow(1.25));
		frame.blue.pride = 0.53 * (1 - follow(0.44)) + 0.83 * follow(1.57);
		frame.blue.blink = Math.max(0, 1 - 10 * Math.abs(t - 0.42));
		frame.blue.lean = 0.8 * follow(0.82);
	}
}
writeFileSync(folder + '/acting.json', JSON.stringify(frames));
if (!process.argv.includes('--edit')) {
	execFileSync(
		'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe',
		['-b', '--factory-startup', '--python-exit-code', '1', '--python', 'studio/echo-stage.py', '--', folder],
		{ timeout: 300000, windowsHide: true, stdio: 'inherit' },
	);
}
if (reverse) {
	ff(
		'-i',
		root + 'archive/homework-table-faces.mp4',
		'-framerate',
		'12',
		'-i',
		folder + '/%04d.jpg',
		'-filter_complex',
		'[1:v]crop=600:238:0:20,scale=960:380,setsar=1,fps=24,setpts=PTS-STARTPTS+565[duo];[0:v][duo]overlay=eof_action=pass:enable=between(t\\,23.54\\,26.34)[out]',
		'-map',
		'[out]',
		'-map',
		'0:a',
		'-c:a',
		'copy',
		'-c:v',
		'libx264',
		folder + '/duo.mp4',
	);
} else {
	// Preserve the baseline labels and audio. Replace only the debate camera.
	ff(
		'-i',
		source,
		'-ss',
		'17',
		'-i',
		source,
		'-framerate',
		'12',
		'-i',
		folder + '/%04d.jpg',
		'-filter_complex',
		'[1:v]trim=end_frame=1,crop=960:38:0:380,setpts=PTS-STARTPTS[labels];[2:v]crop=600:276:0:24,scale=826:380,pad=960:380:66:0:color=0x080e20,setsar=1,fps=24,setpts=PTS-STARTPTS+16.375/TB[stage];[0:v][stage]overlay=0:0:eof_action=pass:enable=between(t\\,16.375\\,26.34)[full];[full][labels]overlay=0:380:enable=between(t\\,23.54\\,26.34)[out]',
		'-map',
		'[out]',
		'-map',
		'0:a',
		'-c:a',
		'copy',
		'-c:v',
		'libx264',
		'-pix_fmt',
		'yuv420p',
		folder + '/turn.mp4',
	);
}

const baseline = reverse ? root + 'archive/homework-table-faces.mp4' : source;
const candidate = folder + (reverse ? '/duo.mp4' : '/turn.mp4');
const audio = (path: string) => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
if (!audio(candidate).equals(audio(baseline))) throw new Error('Audio changed');
ff('-i', candidate, '-f', 'null', '-');
ff(
	'-ss',
	'16',
	'-i',
	baseline,
	'-ss',
	'16',
	'-i',
	candidate,
	'-filter_complex',
	'[0:v]crop=960:380:0:0[a];[1:v]crop=960:380:0:0[b];[a][b]vstack[out]',
	'-map',
	'[out]',
	'-map',
	'0:a',
	'-t',
	'11',
	folder + '/comparison.mp4',
);
