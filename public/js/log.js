// Text log of a game, grouped by phase, with an inspector for AI prompts and replies.

import { h } from "./util.js";

const SKIP = new Set(["decision.requested", "decision.resolved", "board.status", "player.status", "session.ended"]);

export class LogView {
	constructor(root) {
		this.root = root;
		this.root.classList.add("game-log", "hide-plans");
		this.reset();
	}

	reset() {
		this.root.replaceChildren();
		this.body = null;
		this.names = new Map();
	}

	setShowPlans(show) {
		this.root.classList.toggle("hide-plans", !show);
	}

	section(title) {
		const details = h("details", { class: "log-section", open: true }, h("summary", {}, title));
		this.body = h("div", { class: "section-body" });
		details.append(this.body);
		this.root.append(details);
		// Collapse older sections so the latest stays in view
		const sections = this.root.querySelectorAll(".log-section");
		if (sections.length > 3) sections[sections.length - 4].open = false;
	}

	write(node) {
		if (!this.body) this.section("Setup");
		const nearBottom = this.root.scrollHeight - this.root.scrollTop - this.root.clientHeight < 80;
		this.body.append(node);
		if (nearBottom) this.root.scrollTop = this.root.scrollHeight;
	}

	add(event) {
		const d = event.data;
		if (event.type === "session.started") for (const p of d.players) this.names.set(p.id, p.name);
		if (SKIP.has(event.type)) return;

		if (event.type === "phase.started") return this.section(d.label);

		if (event.type === "ai.created") {
			return this.write(this.inspect(`🤖 ${this.names.get(d.playerId) ?? d.playerId} joins: ${d.model} (${d.mode})`, [["System prompt", d.systemPrompt]]));
		}
		if (event.type === "ai.exchange") {
			const cached = d.cachedInputTokens ? `, ${d.cachedInputTokens} cached` : "";
			const tokens = d.inputTokens !== undefined ? ` · ${d.inputTokens}→${d.outputTokens} tokens${cached}` : "";
			const retry = d.attempt > 1 ? " · retry" : "";
			return this.write(this.inspect(
				`📋 ${this.names.get(d.playerId) ?? d.playerId}: ${d.decision} (${(d.ms / 1000).toFixed(1)}s${tokens}${retry})`,
				[["Prompt", d.prompt], ["Reply", d.response]],
			));
		}
		if (!event.text) return;

		const classes = ["log-line", event.type.replace(/\./g, "-")];
		if (event.type === "player.thought") classes.push("plan");
		if (event.visibility.scope === "players") classes.push("private");
		if (event.visibility.scope === "spectators" && event.type !== "player.thought") classes.push("secret");
		this.write(h("div", { class: classes.join(" ") }, event.text.replace(/^\n/, "")));
	}

	inspect(title, blocks) {
		return h("details", { class: "inspect-inline" },
			h("summary", {}, title),
			blocks.map(([label, text]) => h("div", { class: "debug-block" }, h("div", { class: "debug-label" }, label), h("pre", {}, text))));
	}
}
