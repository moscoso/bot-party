// A subtitle line shared by the 2D and 3D stages: speaker, an optional tag, and the text, lit up word by word
// as it's spoken (from the voice's word timings, or an estimate when voices are off).

import { clear, h } from "./util.js";

/** Whether a word is said out loud: emoji and arrows aren't (the server's speechText() drops them before voicing) */
const spoken = token => token.replace(/\p{Extended_Pictographic}/gu, "").replace(/[‍️←-⇿─-╿]/g, "").trim() !== "";

export class Subtitles {
	constructor(el) {
		this.el = el;
		this.spans = [];
		/** Index of the span for each spoken word, so word timings land on the right word */
		this.spokenAt = [];
		/** The text on screen, so a line that's already shown isn't shown again */
		this.text = null;
		this.frame = 0;
	}

	/** Put a line up: `aside` styles it as a thought rather than something said out loud */
	show(name, text, tag, aside = false) {
		cancelAnimationFrame(this.frame);
		this.text = text;
		const tokens = String(text).trim().split(/\s+/);
		this.spans = tokens.map(w => h("span", {}, w + " "));
		this.spokenAt = tokens.flatMap((token, i) => (spoken(token) ? [i] : []));
		this.el.classList.toggle("aside", aside);
		clear(this.el,
			name ? h("span", { class: "sub-name" }, name) : null,
			tag ? h("span", { class: "sub-tag" }, tag) : null,
			h("span", { class: "sub-text" }, this.spans));
	}

	/**
	 * A line starting now (the board calls this for every spoken line): caption it if it isn't on screen yet
	 * (reactions and thoughts have no caption of their own) and light it up as it's spoken
	 */
	speak(name, text, words, startedAt, { tag, aside = false } = {}) {
		if (this.text !== text) this.show(name, text, tag, aside);
		this.play(words, startedAt);
	}

	/** Highlight the shown text as `words` ([{startMs}]) are spoken from startedAt (performance.now() time) */
	play(words, startedAt) {
		const spans = this.spans;
		if (!spans.length || !words.length) return;
		cancelAnimationFrame(this.frame);
		// Word timings match the spoken words one to one; if they ever don't, keep pace proportionally
		const exact = this.spokenAt.length === words.length;
		const step = () => {
			const said = words.filter(w => w.startMs <= performance.now() - startedAt).length;
			const upTo = exact ? (said ? this.spokenAt[said - 1] + 1 : 0) : Math.round((said / words.length) * spans.length);
			spans.forEach((span, i) => span.classList.toggle("said", i < upTo));
			if (said < words.length) this.frame = requestAnimationFrame(step);
		};
		step();
	}

	clear() {
		cancelAnimationFrame(this.frame);
		this.spans = [];
		this.spokenAt = [];
		this.text = null;
		this.el.classList.remove("aside");
		clear(this.el);
	}
}
