// A subtitle line shared by the 2D and 3D stages: speaker, an optional tag, and the text, lit up word by word
// as it's spoken (from the voice's word timings, or an estimate when voices are off).

import { clear, h } from "./util.js";

export class Subtitles {
	constructor(el) {
		this.el = el;
		this.words = [];
		this.frame = 0;
	}

	show(name, text, tag) {
		cancelAnimationFrame(this.frame);
		this.words = String(text).trim().split(/\s+/).map(w => h("span", {}, w + " "));
		clear(this.el,
			name ? h("span", { class: "sub-name" }, name) : null,
			tag ? h("span", { class: "sub-tag" }, tag) : null,
			h("span", { class: "sub-text" }, this.words));
	}

	/** Highlight the shown text as `words` ([{startMs}]) are spoken from startedAt (performance.now() time) */
	play(words, startedAt) {
		const spans = this.words;
		if (!spans.length || !words.length) return;
		cancelAnimationFrame(this.frame);
		const step = () => {
			const said = words.filter(w => w.startMs <= performance.now() - startedAt).length;
			const upTo = Math.round((said / words.length) * spans.length);
			spans.forEach((span, i) => span.classList.toggle("said", i < upTo));
			if (said < words.length) this.frame = requestAnimationFrame(step);
		};
		step();
	}

	clear() {
		cancelAnimationFrame(this.frame);
		this.words = [];
		clear(this.el);
	}
}
