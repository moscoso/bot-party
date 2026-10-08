// The 2D stage: code-drawn characters behind a desk, performing the game as it plays. It follows the board's
// playback (BoardView hands it every event and each spoken line), so pacing, voices and speed match exactly.

import { Face, designFor } from "./faces.js";
import { visemesForWords } from "./lipsync.js";
import { Subtitles } from "./subtitles.js";
import { clear, h, providerDot } from "./util.js";

const TEAM_COLORS = {
	village: "#4ade80", civilians: "#4ade80", blue: "#60a5fa", liberal: "#60a5fa",
	werewolf: "#f87171", spy: "#f87171", red: "#f87171", fascist: "#f87171", tanner: "#c084fc",
};

/** 👍 or 👎 for yes-or-no ballots (Ja!/Nein, YES/NO), a ballot box for votes for a player */
export const ballotEmoji = choice => (/^(ja|yes)\b/i.test(choice) ? "👍" : /^(nein|no)\b/i.test(choice) ? "👎" : "🗳️");

/** Where one seat should look to see another: -1 (far left) .. 1 (far right) */
const gaze = (from, to) => (from < 0 || to < 0 || from === to ? 0 : Math.sign(to - from) * Math.min(1, 0.45 + 0.25 * Math.abs(to - from)));

export class Stage2D {
	constructor(root) {
		this.root = root;
		this.seats = new Map();
		this.order = [];
		this.night = false;
		this.build();
	}

	build() {
		this.spot = h("div", { class: "stage-spot" });
		this.cast = h("div", { class: "stage-cast" });
		this.desk = h("div", { class: "stage-desk" });
		this.banner = h("div", { class: "stage-banner" });
		this.phase = h("div", { class: "stage-phase" });
		this.subtitle = h("div", { class: "stage-subtitle" });
		this.scene = h("div", { class: "stage-scene" }, h("div", { class: "stage-backdrop" }), this.spot, this.phase, this.banner, this.cast, this.desk);
		this.subtitles = new Subtitles(this.subtitle);
		clear(this.root, h("div", { class: "stage" }, this.scene, this.subtitle));
	}

	reset(players) {
		this.destroyFaces();
		clear(this.cast);
		clear(this.desk);
		this.subtitles.clear();
		clear(this.banner);
		this.order = players.map(p => p.id);
		this.setNight(false);
		this.scene.style.setProperty("--seats", players.length);
		for (const player of players) {
			const face = new Face(designFor(player));
			const bubble = h("div", { class: "stage-bubble", hidden: true });
			const thinking = h("div", { class: "stage-thinking", hidden: true }, h("i"), h("i"), h("i"));
			const cloud = h("div", { class: "stage-cloud", hidden: true });
			const el = h("figure", { class: "stage-seat" }, bubble, thinking, cloud, face.el);
			const role = h("div", { class: "plate-role" });
			const plate = h("div", { class: "stage-plate" },
				h("div", { class: "plate-name" }, player.name),
				h("div", { class: "plate-sub" }, player.kind === "human" ? "human" : `${providerDot(player.provider)} ${player.model ?? player.provider ?? ""}`),
				role);
			this.cast.append(el);
			this.desk.append(plate);
			this.seats.set(player.id, { player, face, el, plate, role, bubble, thinking, cloud });
		}
	}

	seat(id) {
		return this.seats.get(id);
	}

	index(id) {
		return this.order.indexOf(id);
	}

	byName(name) {
		return [...this.seats.values()].find(s => s.player.name === name);
	}

	/** The speaker gets the spotlight; everyone turns to them, and they look at whoever they're addressing */
	focus(speakerId, toId) {
		const i = this.index(speakerId);
		this.seats.forEach((s, id) => {
			s.el.classList.toggle("speaking", id === speakerId);
			if (id === speakerId) {
				const j = this.index(toId);
				if (j >= 0) s.face.lookAt(gaze(i, j));
				else s.face.lookAhead();
			} else if (i >= 0) {
				s.face.lookAt(gaze(this.index(id), i));
			} else {
				s.face.lookAhead();
			}
		});
		const el = this.seat(speakerId)?.el;
		this.spot.classList.toggle("on", !!el);
		if (el) this.spot.style.setProperty("--x", `${this.cast.offsetLeft + el.offsetLeft + el.offsetWidth / 2}px`);
	}

	setNight(night) {
		this.night = night;
		this.scene.classList.toggle("night", night);
		this.seats.forEach(s => {
			s.face.setEyesClosed(night);
			s.el.classList.remove("awake");
		});
	}

	/** A short bubble over someone's head (reactions, votes) */
	pop(s, text, ms = 3200) {
		clear(s.bubble, text);
		s.bubble.hidden = false;
		s.bubble.classList.remove("pop");
		void s.bubble.offsetWidth;
		s.bubble.classList.add("pop");
		clearTimeout(s.bubbleTimer);
		s.bubbleTimer = setTimeout(() => { s.bubble.hidden = true; }, ms);
	}

	// ---------------------------------------------------------------- from the board

	event(event) {
		const d = event.data;
		const s = this.seat(d.playerId ?? d.voterId);
		switch (event.type) {
			case "session.started":
				return this.reset(d.players);

			case "phase.started":
				this.hideClouds();
				this.setNight(d.phase === "night");
				clear(this.phase, d.label, d.round && d.totalRounds ? h("span", { class: "muted" }, ` · ${d.round}/${d.totalRounds}`) : null);
				this.focus(null);
				return;

			case "narration":
				clear(this.banner, h("span", { class: `banner-text ${d.tone ?? ""}` }, d.text));
				this.banner.classList.remove("show");
				void this.banner.offsetWidth;
				this.banner.classList.add("show");
				return;

			case "decision.requested":
				if (!s) return;
				s.thinking.hidden = false;
				// At night only whoever is acting opens their eyes (and only viewers allowed to see it get this event)
				if (this.night) { s.face.setEyesClosed(false); s.el.classList.add("awake"); }
				return;

			case "decision.resolved":
				if (!s) return;
				s.thinking.hidden = true;
				s.cloud.hidden = true;
				if (this.night) { s.face.setEyesClosed(true); s.el.classList.remove("awake"); }
				return;

			case "player.spoke":
				if (!s) return;
				this.hideClouds();
				s.face.setTone(d.tone ?? "neutral");
				this.focus(d.playerId, d.to);
				this.subtitles.show(s.player.name, d.text, d.label);
				return;

			case "player.reacted":
				if (!s) return;
				s.face.flash(d.tone ?? "surprise", 2800);
				s.face.lookAt(gaze(this.index(d.playerId), this.index(d.to)));
				this.pop(s, `${d.emoji} ${d.text}`);
				return;

			case "vote.cast": {
				if (!s) return;
				this.hideClouds();
				const target = this.byName(d.choice);
				if (d.tone) s.face.setTone(d.tone);
				this.focus(d.voterId);
				if (target) s.face.lookAt(gaze(this.index(d.voterId), this.index(target.player.id)));
				this.pop(s, `${ballotEmoji(d.choice)} ${d.choice}`, 6000);
				if (d.reason && !/^\(.*\)$/.test(d.reason)) this.subtitles.show(s.player.name, d.reason, `votes ${d.choice}`);
				return;
			}

			case "vote.tallied":
				clear(this.banner, h("span", { class: "banner-text dramatic" }, `${d.title} ${d.outcome}`));
				this.banner.classList.add("show");
				this.focus(null);
				return;

			case "player.status":
				if (s && !s.revealed) s.role.textContent = d.label;
				return;

			case "player.revealed":
				if (!s) return;
				s.revealed = true;
				s.role.textContent = d.role + (d.detail ? ` (${d.detail})` : "");
				s.plate.style.setProperty("--team", TEAM_COLORS[d.team] ?? "#a78bfa");
				s.plate.classList.add("revealed");
				return;

			case "game.ended":
				this.setNight(false);
				this.focus(null);
				this.seats.forEach((x, id) => {
					const won = d.winners.includes(id);
					x.face.setTone(won ? "excited" : "sad");
					x.el.classList.toggle("winner", won);
				});
				clear(this.banner, h("span", { class: "banner-text dramatic" }, event.text ?? d.reason));
				this.banner.classList.add("show");
				return;

			default:
				return;
		}
	}

	/**
	 * A spoken line starting now: lip sync the speaker and caption it word by word (the narrator's lines are in
	 * the banner). An aside is a thought: see think().
	 */
	line({ playerId, text, words, startedAt, aside }) {
		const s = this.seat(playerId);
		this.hideClouds();
		if (aside) return this.think(s, text, words, startedAt);
		s?.face.speak(visemesForWords(words), startedAt);
		if (s) this.subtitles.speak(s.player.name, text, words, startedAt);
		else this.subtitles.clear();
	}

	/**
	 * A thought, just before the player acts: a cloud over their head and an italic caption. Nobody else hears it,
	 * so their lips stay still, nobody turns to look, and they gaze off, thinking.
	 */
	think(s, text, words, startedAt) {
		if (!s) return;
		s.thinking.hidden = true;
		s.face.stopSpeaking();
		// Seats either side of centre gaze (and grow their cloud) toward the middle, so the cloud stays on stage
		const middle = (this.order.length - 1) / 2, i = this.index(s.player.id);
		s.face.lookAt(i < middle ? 0.45 : i > middle ? -0.45 : 0, -0.7);
		s.cloud.dataset.side = i < middle ? "left" : i > middle ? "right" : "middle";
		clear(s.cloud, h("span", { class: "cloud-text" }, text));
		s.cloud.hidden = false;
		s.cloud.classList.remove("pop");
		void s.cloud.offsetWidth;
		s.cloud.classList.add("pop");
		// It stays up (even while paused) until the decision it belongs to resolves, which comes right after it
		this.subtitles.speak(s.player.name, text, words, startedAt, { tag: "💭 thinks", aside: true });
	}

	hideClouds() {
		this.seats.forEach(s => { s.cloud.hidden = true; });
	}

	destroyFaces() {
		this.seats.forEach(s => {
			s.face.destroy();
			clearTimeout(s.bubbleTimer);
		});
		this.seats.clear();
	}

	destroy() {
		this.subtitles.clear();
		this.destroyFaces();
	}
}
