// Mouth shapes for speech, from words and their timings: ElevenLabs' word timings when a line is voiced,
// or an estimate spread over the time the line stays on screen. Shapes are Rhubarb Lip Sync's set:
// A closed (M B P), B slightly open (most consonants, EE), C open (EH), D wide (AA), E round (AO, ER),
// F puckered (OO, W, SH), G F/V, H L, X rest.

const RULES = [
	[/^(igh)/, "D"], [/^(oo|ou|ow|oa|ew)/, "F"], [/^(ee|ea|ie|ey)/, "B"], [/^(ai|ay|ei)/, "C"],
	[/^(er|ur|ir)/, "E"], [/^(ar)/, "D"], [/^(or|aw|au)/, "E"],
	[/^(th)/, "H"], [/^(sh|ch|wh|qu)/, "F"], [/^(ph)/, "G"], [/^(ng|ck)/, "B"],
	[/^[mbp]/, "A"], [/^[fv]/, "G"], [/^[wq]/, "F"], [/^l/, "H"], [/^r/, "E"],
	[/^a/, "D"], [/^[ei]/, "C"], [/^o/, "E"], [/^u/, "C"], [/^y/, "B"],
	[/^[a-z]/, "B"],
];
const VOWELISH = new Set(["C", "D", "E", "F"]);

/** Mouth shapes for one word, each with a relative length */
function shapesFor(word) {
	const letters = word.toLowerCase().replace(/[^a-z]/g, "");
	const shapes = [];
	for (let i = 0; i < letters.length;) {
		const rest = letters.slice(i);
		const [rule, shape] = RULES.find(([re]) => re.test(rest));
		const length = rest.match(rule)[0].length;
		// Merge repeats ("ll", "ss") into one longer shape
		if (shapes.at(-1)?.shape === shape) shapes.at(-1).weight += 0.5;
		else shapes.push({ shape, weight: VOWELISH.has(shape) ? 2 : 1 });
		i += length;
	}
	return shapes.length ? shapes : [{ shape: "C", weight: 1 }];
}

/** [{text, startMs, endMs}] -> [{shape, start, end}] (ms), resting between words that have a pause */
export function visemesForWords(words) {
	const out = [];
	for (const [i, word] of words.entries()) {
		const shapes = shapesFor(word.text);
		const total = shapes.reduce((sum, x) => sum + x.weight, 0);
		const span = Math.max(40, word.endMs - word.startMs);
		let t = word.startMs;
		for (const { shape, weight } of shapes) {
			const length = (span * weight) / total;
			out.push({ shape, start: Math.round(t), end: Math.round(t + length) });
			t += length;
		}
		const next = words[i + 1];
		if (next && next.startMs - word.endMs > 110) out.push({ shape: "X", start: Math.round(word.endMs), end: Math.round(next.startMs) });
	}
	return out;
}

/** Spread a line's words over durationMs (when there's no voice), pausing a little at punctuation */
export function estimateWords(text, durationMs) {
	const tokens = String(text).trim().split(/\s+/).filter(Boolean);
	const weights = tokens.map(t => t.replace(/[^\p{L}\p{N}]/gu, "").length + 2 + (/[.,!?;:]$/.test(t) ? 3 : 0));
	const total = weights.reduce((a, b) => a + b, 0) || 1;
	let t = 0;
	return tokens.map((text, i) => {
		const span = (durationMs * weights[i]) / total;
		const word = { text, startMs: Math.round(t), endMs: Math.round(t + span * (/[.,!?;:]$/.test(text) ? 0.7 : 0.92)) };
		t += span;
		return word;
	});
}
