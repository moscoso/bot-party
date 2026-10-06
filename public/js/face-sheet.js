// Character sheet (#/faces): every default character in every tone, the mouth shapes, and a live row
// that talks, so the 2D look can be judged at a glance.

import { EXPRESSIONS, Face, VISEMES, designFor } from "./faces.js";
import { estimateWords, visemesForWords } from "./lipsync.js";
import { clear, h } from "./util.js";

const CAST = [
	{ id: "Claude", name: "Claude", kind: "ai", provider: "anthropic", personality: "neutral" },
	{ id: "GPT-1", name: "GPT-1", kind: "ai", provider: "openai", personality: "analytical" },
	{ id: "GPT-2", name: "GPT-2", kind: "ai", provider: "openai", personality: "comedic" },
	{ id: "Gemini", name: "Gemini", kind: "ai", provider: "google", personality: "social" },
	{ id: "Chris", name: "Chris", kind: "human" },
];

const LINES = [
	["happy", "I'm a simple villager. I slept. That's my whole story."],
	["confident", "Trust me, I looked at the center cards myself."],
	["anger", "That is a flat-out lie and you know it!"],
	["fear", "Wait, why is everyone looking at me?"],
	["surprise", "No way. You were the werewolf the whole time?"],
	["playful", "Ooh, spicy. Somebody's been practising."],
	["sad", "Fine. Vote me out. See if I care."],
	["confused", "Hold on, who swapped what with whom?"],
];

export function mountFaceSheet(root) {
	const faces = [];
	const portrait = (seat, tone, extra) => {
		const face = new Face(designFor(seat), { animate: false });
		face.setTone(tone);
		face.snap(extra);
		faces.push(face);
		return face.el;
	};

	// Live row: one character speaks at a time, the others look at them
	const live = CAST.map(seat => {
		const face = new Face(designFor(seat));
		faces.push(face);
		return { seat, face };
	});
	const caption = h("div", { class: "face-caption" }, "");
	let turn = 0;
	const timer = setInterval(() => next(), 3600);
	const next = () => {
		const speaker = live[turn % live.length];
		const [tone, text] = LINES[turn % LINES.length];
		turn++;
		const duration = Math.min(3200, 600 + text.split(/\s+/).length * 260);
		live.forEach(({ face }, i) => {
			if (face === speaker.face) return face.lookAhead();
			face.setTone("neutral");
			face.lookAt(Math.sign(live.indexOf(speaker) - i) * 0.9);
		});
		speaker.face.setTone(tone);
		speaker.face.speak(visemesForWords(estimateWords(text, duration)));
		clear(caption, h("b", {}, `${speaker.seat.name} `), h("span", { class: "muted" }, `(${tone}) `), text);
	};
	next();

	const tones = Object.keys(EXPRESSIONS);
	clear(root, h("div", { class: "page wide face-sheet" },
		h("h2", {}, "Characters"),
		h("p", { class: "muted" }, "Drawn in code: every feature is a parameter, so expressions blend and every look can be changed."),
		h("div", { class: "face-row live" }, live.map(({ seat, face }) => h("figure", {}, face.el, h("figcaption", {}, seat.name)))),
		caption,
		h("h3", {}, "Tones"),
		h("div", { class: "face-grid", style: { gridTemplateColumns: `90px repeat(${tones.length}, 1fr)` } },
			h("div", {}), tones.map(t => h("div", { class: "face-label" }, t)),
			CAST.slice(0, 4).map(seat => [h("div", { class: "face-label row" }, seat.name), tones.map(t => h("div", { class: "face-cell" }, portrait(seat, t)))])),
		h("h3", {}, "Mouth shapes"),
		h("div", { class: "face-grid", style: { gridTemplateColumns: `repeat(${Object.keys(VISEMES).length}, 1fr)` } },
			Object.entries(VISEMES).map(([shape, mouth]) => h("div", { class: "face-cell" }, portrait(CAST[3], "neutral", mouth), h("div", { class: "face-label" }, shape)))),
	));

	return {
		destroy() {
			clearInterval(timer);
			faces.forEach(f => f.destroy());
		},
	};
}
