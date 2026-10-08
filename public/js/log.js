// Text log of a game, grouped by phase, with an inspector for AI prompts and replies. It holds every event that has
// arrived (a replay's whole game at once); what playback hasn't reached yet is dimmed, the current line is marked,
// and ▶ on any line plays the game from there.

import { h } from "./util.js";

const SKIP = new Set(["decision.requested", "decision.resolved", "board.status", "player.status", "session.ended"]);

export class LogView {
	/** onJump(seq): play the game from this event */
	constructor(root, { onJump } = {}) {
		this.root = root;
		this.onJump = onJump;
		this.root.classList.add("game-log", "hide-plans");
		// Follow playback until you scroll the current line out of view; scroll back to it to follow again
		this.follow = true;
		this.scrolling = false;
		this.root.addEventListener("scroll", () => {
			if (this.scrolling) return;
			this.follow = !this.now || this.inView(this.now);
		});
		this.reset();
	}

	reset() {
		this.root.replaceChildren();
		this.body = null;
		this.names = new Map();
		/** Every entry in seq order, and how many of them playback has reached */
		this.entries = [];
		this.reached = 0;
		this.playhead = 0;
		this.now = null;
	}

	setShowPlans(show) {
		this.root.classList.toggle("hide-plans", !show);
	}

	jumpButton(seq, title = "Play from here") {
		return this.onJump ? h("button", { class: "log-jump", title, onclick: e => { e.preventDefault(); e.stopPropagation(); this.onJump(seq); } }, "▶") : null;
	}

	section(title, seq) {
		const details = h("details", { class: "log-section", open: true }, h("summary", {}, title, this.jumpButton(seq, "Play this phase")));
		this.body = h("div", { class: "section-body" });
		details.append(this.body);
		this.root.append(details);
		this.track(details.querySelector("summary"), seq);
	}

	write(node, seq) {
		if (!this.body) this.section("Setup", seq);
		this.body.append(node);
		this.track(node, seq);
	}

	/** Remember an entry; anything past the playhead starts out dimmed */
	track(el, seq) {
		el.dataset.seq = seq;
		el.classList.toggle("ahead", seq > this.playhead);
		this.entries.push({ seq, el });
		if (seq <= this.playhead) this.reached = this.entries.length;
	}

	add(event) {
		const d = event.data;
		if (event.type === "session.started") for (const p of d.players) this.names.set(p.id, p.name);
		if (SKIP.has(event.type)) return;

		if (event.type === "phase.started") return this.section(d.label, event.seq);

		if (event.type === "ai.created") {
			return this.write(this.inspect(`🤖 ${this.names.get(d.playerId) ?? d.playerId} joins: ${d.model} (${d.mode})`, [["System prompt", d.systemPrompt]]), event.seq);
		}
		if (event.type === "ai.exchange") {
			const cached = d.cachedInputTokens ? `, ${d.cachedInputTokens} cached` : "";
			const tokens = d.inputTokens !== undefined ? ` · ${d.inputTokens}→${d.outputTokens} tokens${cached}` : "";
			const retry = d.attempt > 1 ? " · retry" : "";
			return this.write(this.inspect(
				`📋 ${this.names.get(d.playerId) ?? d.playerId}: ${d.decision} (${(d.ms / 1000).toFixed(1)}s${tokens}${retry})`,
				[["Prompt", d.prompt], ["Reply", d.response]],
			), event.seq);
		}
		if (!event.text) return;

		const classes = ["log-line", event.type.replace(/\./g, "-")];
		if (event.type === "player.thought") classes.push("plan");
		if (event.visibility.scope === "players") classes.push("private");
		if (event.visibility.scope === "spectators" && event.type !== "player.thought") classes.push("secret");
		this.write(h("div", { class: classes.join(" ") }, this.jumpButton(event.seq), event.text.replace(/^\n/, "")), event.seq);
	}

	/** Playback has reached this event: undim what's been played, re-dim after a rewind, and mark the current line */
	setPlayhead(seq) {
		this.playhead = seq;
		const { entries } = this;
		while (this.reached < entries.length && entries[this.reached].seq <= seq) entries[this.reached++].el.classList.remove("ahead");
		while (this.reached > 0 && entries[this.reached - 1].seq > seq) entries[--this.reached].el.classList.add("ahead");

		const now = entries[this.reached - 1]?.el ?? null;
		if (now === this.now) return;
		const wasFollowing = this.follow;
		this.now?.classList.remove("now");
		this.now = now;
		if (!now) return;
		now.classList.add("now");
		// A collapsed phase opens when playback gets to it
		const section = now.closest("details.log-section");
		if (section && !section.open) section.open = true;
		if (wasFollowing) this.reveal(now);
	}

	/** Bring the current line into view and follow playback again (when the log is opened) */
	focusNow() {
		this.follow = true;
		if (this.now) this.reveal(this.now);
	}

	inView(el) {
		const box = this.root.getBoundingClientRect(), r = el.getBoundingClientRect();
		return r.bottom > box.top && r.top < box.bottom;
	}

	/** Scroll the log (only the log, never the page) so the line is in view, a third of the way down */
	reveal(el) {
		if (this.root.offsetParent === null) return;
		const box = this.root.getBoundingClientRect(), r = el.getBoundingClientRect();
		if (r.top >= box.top && r.bottom <= box.bottom) return;
		this.scrolling = true;
		this.root.scrollTop += r.top - box.top - box.height / 3;
		requestAnimationFrame(() => { this.scrolling = false; });
	}

	inspect(title, blocks) {
		return h("details", { class: "inspect-inline" },
			h("summary", {}, title),
			blocks.map(([label, text]) => h("div", { class: "debug-block" }, h("div", { class: "debug-label" }, label), h("pre", {}, text))));
	}
}
