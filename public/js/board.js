// Visual board: a ring of players, speech bubbles, a status bar and announcements.
// Driven purely by game events, so it works for any game. Events play back with pacing
// (and voices, when enabled); `seek` jumps anywhere (`flush`/`skipTo` jump ahead).

import { estimateWords } from "./lipsync.js";
import { h, clear, providerDot } from "./util.js";

/** How long text stays up at 1x: [minimum ms, ms per word, maximum ms]. ~260ms/word is a comfortable reading pace. */
const PACE = {
	speech: [1000, 260, 12000],
	reaction: [700, 200, 4000],
	announce: [800, 220, 6000],
	thought: [800, 240, 9000],
};

/** Faces for the tone a line is delivered with (same vocabulary as MetaHuman moods; see docs/EVENTS.md) */
export const TONE_EMOJI = {
	neutral: "🙂", happy: "😊", confident: "😏", excited: "🤩", playful: "😜", sad: "😢",
	bored: "😒", fear: "😨", confused: "😕", disgust: "🤢", anger: "😠", surprise: "😲",
};

/**
 * How a line is performed: its tone, if it's one of the twelve (narration's "night" and "dramatic" aren't tones),
 * and the player's own delivery note ("mock outrage"), which voices that take direction act out
 */
const voiceOf = data => ({
	tone: Object.hasOwn(TONE_EMOJI, data?.tone ?? "") ? data.tone : undefined,
	delivery: typeof data?.delivery === "string" && data.delivery.trim() ? data.delivery.trim() : undefined,
});

/**
 * What is said out loud, by whom (null = narrator) and how. Mirrors spokenLine() in src/engine/spoken.ts,
 * so the browser and exported voice tracks use the same lines (and the same cached clips).
 */
function spokenLine(event) {
	if (event.visibility?.scope !== "public") return null;
	const d = event.data;
	const voice = voiceOf(d);
	switch (event.type) {
		case "player.spoke":
		case "player.reacted": return d.text ? { speakerId: d.playerId, text: d.text, ...voice } : null;
		case "vote.cast": return d.reason && !/^\(.*\)$/.test(d.reason) ? { speakerId: d.voterId, text: d.reason, ...voice } : null;
		case "narration": return d.tone === "night" || d.tone === "dramatic" ? { speakerId: null, text: d.text } : null;
		case "vote.tallied": return d.outcome ? { speakerId: null, text: d.outcome } : null;
		case "game.ended": return { speakerId: null, text: event.text ?? d.reason };
		default: return null;
	}
}

function readTime(text, [min, perWord, max]) {
	const words = String(text).trim().split(/\s+/).filter(Boolean).length;
	return Math.min(max, min + words * perWord);
}

const STYLE_LABELS = {
	question: "asks",
	answer: "answers",
	statement: "says",
	accusation: "accuses",
	defense: "defends",
	guess: "guesses",
	vote: "votes",
};

export class BoardView {
	/**
	 * presenters: other views of the same playback (e.g. the 2D stage) that get each event and each spoken line.
	 * onRewind: called when a seek goes back, before the table is rebuilt from the first event.
	 */
	constructor(root, { audio, onShown, onRewind, presenters = [] } = {}) {
		this.root = root;
		this.audio = audio;
		this.onShown = onShown ?? (() => {});
		this.onRewind = onRewind ?? (() => {});
		this.presenters = presenters;
		this.queue = [];
		/** Seq of the last event shown */
		this.position = 0;
		/** Bumped by every rewind, so a playback step that was under way when it happened is dropped */
		this.epoch = 0;
		/** Ends the current pacing wait early (a skip shouldn't sit out the rest of a line's reading time) */
		this.wake = null;
		this.speed = 1;
		this.paused = false;
		/**
		 * AI thoughts (each decision's private PLAN line), for all-seeing viewers: "off", "moves" (played before the
		 * player's own line, vote or night action; thoughts behind reactions and other routine decisions only go to the
		 * side feed) or "all"
		 */
		this.thoughts = "off";
		this.instantUntil = 0;
		this.running = false;
		this.build();
	}

	build() {
		this.statusBar = h("div", { class: "game-status-bar" });
		this.narrator = h("div", { class: "narrator-line" });
		this.grid = h("div", { class: "word-grid", hidden: true });
		this.ring = h("div", { class: "player-ring" });
		this.bubbles = h("div", { class: "dialog-display" });
		this.center = h("div", { class: "center-layer" });
		this.container = h("div", { class: "player-ring-container" }, this.ring, this.bubbles, this.center);
		clear(this.root, h("div", { class: "visual-board" }, this.statusBar, this.narrator, this.grid, this.container));
		this.reset();
	}

	/** Clear the table (session.started does this; the queue and any skip in progress are left alone) */
	reset() {
		this.cards = new Map();
		this.players = [];
		this.status = new Map();
		this.votes = new Map();
		clear(this.ring);
		clear(this.bubbles);
		clear(this.center);
		clear(this.narrator);
		clear(this.grid);
		this.clearThoughts();
		this.grid.hidden = true;
		this.renderStatus();
		this.container.classList.remove("night");
	}

	setSpeed(speed) { this.speed = speed; }
	setThoughts(mode) { this.thoughts = mode; }

	/** Whether a thought plays out (shown, and voiced quietly when voices are on) before the player acts */
	performs(event) {
		if (event.type !== "player.thought" || this.thoughts === "off") return false;
		// Replays from before the minor flag mark reactions by their decision kind
		return this.thoughts === "all" || !(event.data.minor || event.data.decision === "core.react");
	}

	/** What gets voiced for an event: its spoken line, or a thought that plays out (an aside) */
	lineOf(event) {
		if (this.performs(event) && this.audio?.voicesThoughts) return { speakerId: event.data.playerId, text: event.data.text, aside: true };
		return spokenLine(event);
	}

	setPaused(paused) {
		this.paused = paused;
		if (paused) this.audio?.stop();
		else this.process();
	}

	enqueue(events) {
		this.queue.push(...[].concat(events));
		this.process();
	}

	/** Show everything queued so far immediately */
	flush() {
		const last = this.queue[this.queue.length - 1];
		if (last) this.skipTo(last.seq);
	}

	/** Play instantly up to (and including) this event, then continue at normal pace */
	skipTo(seq) {
		this.instantUntil = Math.max(this.instantUntil, seq);
		this.audio?.stop();
		this.wakeUp();
		this.process();
	}

	/**
	 * Play from any event: everything before it appears at once, then playback carries on from it (or waits there
	 * while paused). Going back rebuilds the table from the first event; `events` is every event so far, in order.
	 */
	seek(seq, events) {
		if (seq > this.position) return this.skipTo(seq - 1);
		this.epoch++;
		this.audio?.stop();
		this.queue = [...events];
		this.instantUntil = seq - 1;
		this.position = 0;
		this.onRewind();
		this.wakeUp();
		this.process();
	}

	async process() {
		if (this.running) return;
		this.running = true;
		try {
			// Events being skipped over still apply while paused, so a jump shows the new spot right away
			while (this.queue.length && (!this.paused || this.queue[0].seq <= this.instantUntil)) {
				const epoch = this.epoch;
				const event = this.queue.shift();
				this.prefetchAhead(event);
				const wait = await this.apply(event, event.seq <= this.instantUntil);
				// A rewind happened meanwhile: this step belongs to the old playback
				if (epoch !== this.epoch) continue;
				this.position = event.seq;
				this.onShown(event);
				// (checked again: a skip ahead during this event means there's no reading time left to wait)
				if (event.seq > this.instantUntil && wait > 0) await this.sleep(wait / this.speed);
			}
		} finally {
			this.running = false;
		}
	}

	sleep(ms) {
		return new Promise(resolve => {
			const done = () => {
				clearTimeout(timer);
				if (this.wake === done) this.wake = null;
				resolve();
			};
			const timer = setTimeout(done, ms);
			this.wake = done;
		});
	}

	wakeUp() {
		this.wake?.();
	}

	// ---------------------------------------------------------------- rendering helpers

	renderStatus() {
		clear(this.statusBar, [...this.status.values()].map(({ label, value }) =>
			h("div", { class: "status-item" }, h("span", { class: "status-label" }, `${label}:`), h("span", { class: "status-value" }, value))));
	}

	setStatus(key, label, value) {
		this.status.set(key, { label, value });
		this.renderStatus();
	}

	renderPlayers(players) {
		this.players = players;
		clear(this.ring);
		this.cards.clear();
		this.audio?.setPlayers(players);
		players.forEach((p, i) => {
			const angle = (2 * Math.PI * i) / players.length - Math.PI / 2;
			const card = h("div", {
				class: "player-card",
				style: { left: `${50 + 40 * Math.cos(angle)}%`, top: `${50 + 40 * Math.sin(angle)}%` },
				title: p.kind === "human" ? "Human player" : `${p.provider} · ${p.model ?? ""} · ${p.mode ?? ""}`,
			},
				h("div", { class: "player-avatar" }, p.kind === "human" ? "👤" : "🤖"),
				h("div", { class: "player-name" }, p.name),
				h("div", { class: "player-sub" }, p.kind === "human" ? "human" : `${providerDot(p.provider)} ${p.model ?? p.provider}`),
				p.personality && p.personality !== "neutral" ? h("div", { class: "personality-badge" }, p.personality) : null,
				h("div", { class: "player-status" }, ""),
				h("div", { class: "thinking-dots" }, h("span", { class: "thinking-dot" }), h("span", { class: "thinking-dot" }), h("span", { class: "thinking-dot" })),
			);
			card.dataset.angle = String(angle);
			this.cards.set(p.id, card);
			this.ring.append(card);
		});
	}

	card(id) {
		return this.cards.get(id);
	}

	setCardStatus(id, text) {
		const el = this.card(id)?.querySelector(".player-status");
		if (el) el.textContent = text;
	}

	/** Speech goes in the middle of the table (newest last); the speaker's card is highlighted */
	bubble(playerId, className, label, text) {
		if (!this.card(playerId)) return null;
		const bubble = h("div", { class: `speech-bubble ${className}` },
			h("div", { class: "speech-bubble-label" }, label), h("div", { class: "speech-bubble-text" }, text));
		// Keep the table readable: only the most recent few bubbles stay
		const existing = [...this.bubbles.children];
		existing.slice(0, Math.max(0, existing.length - 2)).forEach(b => b.remove());
		existing.forEach(b => b.classList.add("old"));
		this.bubbles.append(bubble);
		return bubble;
	}

	announce(className, ...content) {
		clear(this.center, h("div", { class: `center-announcement ${className}` }, ...content));
	}

	/**
	 * Ask for the line about to play, then the next few. The current one goes first so it's never stuck behind
	 * lines for later: the local voice server makes them one at a time, in the order they're asked for.
	 */
	prefetchAhead(current) {
		if (!this.audio?.enabled) return;
		const now = current && current.seq > this.instantUntil ? this.lineOf(current) : null;
		if (now) this.audio.prefetch(now.text, now.speakerId, now);
		let found = 0;
		for (const event of this.queue) {
			if (event.seq <= this.instantUntil) continue;
			const line = this.lineOf(event);
			if (!line) continue;
			this.audio.prefetch(line.text, line.speakerId, line);
			// Only what you actually watch gets voiced: a couple of lines ahead, more when voices are free
			if (++found >= this.audio.prefetchLines) break;
		}
	}

	clearTable() {
		clear(this.bubbles);
		clear(this.center);
		this.clearThoughts();
		this.cards.forEach(card => {
			card.classList.remove("active", "target");
			// Ballots from the last vote (games with a vote every round, like Secret Hitler, start each round clean)
			card.querySelector(".vote-badge")?.remove();
		});
	}

	/**
	 * A thought plays out before the player acts: in a cloud by their seat, voiced quietly when voices are on.
	 * It stays out of the speech stack, so it never pushes a line off the table, and stays up (even while paused)
	 * until the decision it belongs to resolves, which comes right after it.
	 */
	think(playerId, text, instant) {
		const card = this.card(playerId);
		if (!card || instant) return 0;
		this.clearThoughts();
		this.container.append(h("div", { class: "thought-popup", style: { left: card.style.left, top: card.style.top } },
			h("span", { class: "thought-label" }, `💭 ${this.name(playerId)} thinks`), h("span", { class: "thought-text" }, text)));
		return this.speakOrWait(text, playerId, instant, PACE.thought, { aside: true });
	}

	clearThoughts() {
		this.container?.querySelectorAll(".thought-popup").forEach(cloud => cloud.remove());
	}

	/**
	 * Voice the line when voices are on; otherwise hold it on screen long enough to read. Presenters hear when
	 * the line starts, with word timings: the voice's own, or an estimate over the time it stays up, plus how it
	 * was performed (the clip, or why it wasn't voiced). An aside (a thought) is voiced only when that's free.
	 */
	async speakOrWait(text, playerId, instant, pace = PACE.speech, voice = {}) {
		if (instant) return 0;
		const aside = !!voice.aside;
		const started = (words, how) => this.presenters.forEach(p => p.line?.({
			playerId, text, words, startedAt: performance.now(), aside, tone: voice.tone, delivery: voice.delivery, ...how,
		}));
		let unvoiced = !this.audio?.enabled ? "off" : aside && !this.audio.voicesThoughts ? "billed-thought" : null;
		if (!unvoiced) {
			const voiced = await this.audio.speak(text, playerId, {
				...voice,
				onStart: clip => started(clip.words?.length ? clip.words : estimateWords(text, clip.durationMs), { clip }),
			});
			if (voiced) return 300;
			unvoiced = "failed";
		}
		const wait = readTime(text, pace);
		started(estimateWords(text, (wait / this.speed) * 0.9), { unvoiced });
		return wait;
	}

	// ---------------------------------------------------------------- events

	async apply(event, instant) {
		const d = event.data;
		for (const presenter of this.presenters) presenter.event?.(event, instant);
		switch (event.type) {
			case "session.started":
				this.reset();
				this.renderPlayers(d.players);
				return 0;

			case "phase.started":
				this.clearTable();
				this.setStatus("phase", "Phase", d.label);
				if (d.round && d.totalRounds) {
					this.setStatus("round", "Round", `${d.round}/${d.totalRounds}`);
				} else {
					this.status.delete("round");
					this.renderStatus();
				}
				this.container.classList.toggle("night", d.phase === "night");
				return instant ? 0 : 600;

			case "board.status":
				for (const entry of d.entries) this.setStatus(`b:${entry.key}`, entry.label, entry.value);
				return 0;

			case "narration":
				clear(this.narrator, h("span", { class: `narration ${d.tone ?? ""}` }, d.text));
				return d.tone === "night" || d.tone === "dramatic" ? this.speakOrWait(d.text, null, instant, PACE.announce) : (instant ? 0 : readTime(d.text, PACE.announce));

			case "player.briefed":
				this.setCardStatus(d.playerId, d.summary.replace(/^You were dealt the /, "").replace(/^🕵️ You are the SPY.*/, "🕵️ Spy"));
				return 0;

			case "player.status":
				this.setCardStatus(d.playerId, d.label);
				if (d.team) this.setTeam(d.playerId, d.team);
				return 0;

			case "board.grid":
				this.grid.style.setProperty("--cols", d.columns);
				clear(this.grid, d.cells.map(cell => h("div", {
					class: ["grid-cell", cell.color ? `color-${cell.color}` : "", cell.revealed ? "revealed" : cell.color ? "keyed" : ""].join(" "),
					title: cell.revealed ? `${cell.text}: ${cell.color}` : cell.color ? `${cell.text} (key: ${cell.color})` : cell.text,
				}, cell.text)));
				this.grid.hidden = false;
				return 0;

			case "decision.requested":
				this.card(d.playerId)?.classList.add("thinking");
				return 0;

			case "decision.resolved":
				this.card(d.playerId)?.classList.remove("thinking");
				this.clearThoughts();
				return 0;

			case "player.thought": {
				// Every thought goes to the side feed; the ones that play out come just before the player acts
				if (this.thoughts === "off") return 0;
				const card = this.card(d.playerId);
				if (card) {
					card.classList.add("planning");
					clearTimeout(card.planTimer);
					card.planTimer = setTimeout(() => card.classList.remove("planning"), 2500);
				}
				return this.performs(event) ? this.think(d.playerId, d.text, instant) : 0;
			}

			case "player.spoke": {
				this.clearThoughts();
				this.cards.forEach(card => card.classList.remove("active", "target"));
				this.card(d.playerId)?.classList.add("active");
				if (d.to) this.card(d.to)?.classList.add("target");
				const verb = d.label ?? STYLE_LABELS[d.style] ?? "says";
				const to = d.to ? ` → ${this.name(d.to)}` : "";
				// The player's own delivery note says more than the tone ("mock outrage" vs "anger")
				const how = d.delivery ? ` (${d.delivery})` : d.tone && d.tone !== "neutral" ? ` (${d.tone})` : "";
				this.bubble(d.playerId, d.style, `${this.name(d.playerId)} ${verb}${to}${how}`, d.text);
				this.setFace(d.playerId, d.tone);
				return this.speakOrWait(d.text, d.playerId, instant, PACE.speech, voiceOf(d));
			}

			case "player.reacted": {
				const card = this.card(d.playerId);
				if (!card) return 0;
				this.setFace(d.playerId, d.tone);
				const pop = h("div", { class: "reaction-popup", style: { left: card.style.left, top: card.style.top } },
					h("span", { class: "reaction-emoji" }, d.emoji), h("span", { class: "reaction-text" }, d.text));
				this.container.append(pop);
				const wait = await this.speakOrWait(d.text, d.playerId, instant, PACE.reaction, voiceOf(d));
				setTimeout(() => pop.remove(), instant ? 100 : Math.max(3500, wait / this.speed + 1500));
				return wait;
			}

			case "vote.cast": {
				const target = this.players.find(p => p.name === d.choice);
				if (target) {
					const key = `${d.ballot}:${target.id}`;
					this.votes.set(key, (this.votes.get(key) ?? 0) + 1);
					this.badge(target.id, `${this.votes.get(key)} 🗳️`);
				} else {
					this.badge(d.voterId, d.choice);
				}
				this.bubble(d.voterId, "vote", `${this.name(d.voterId)} votes ${d.choice}`, d.reason ?? "");
				const said = spokenLine(event);
				return said ? this.speakOrWait(said.text, said.speakerId, instant, PACE.reaction, said) : (instant ? 0 : 700);
			}

			case "vote.tallied": {
				const counts = Object.entries(d.counts).sort((a, b) => b[1] - a[1]);
				this.announce("verdict",
					h("div", { class: "announce-title" }, d.title),
					h("div", { class: "announce-counts" }, counts.map(([name, n]) => h("span", {}, `${name}: ${n}`))),
					h("div", { class: "announce-outcome" }, d.outcome));
				return this.speakOrWait(d.outcome, null, instant, PACE.announce);
			}

			case "player.revealed": {
				const card = this.card(d.playerId);
				if (card) {
					this.setTeam(d.playerId, d.team);
					this.setCardStatus(d.playerId, `${d.role}${d.detail ? ` (${d.detail})` : ""}`);
				}
				this.cards.forEach(c => c.querySelector(".vote-badge")?.remove());
				return instant ? 0 : 350;
			}

			case "game.ended": {
				this.cards.forEach((card, id) => card.classList.add(d.winners.includes(id) ? "winner" : "loser"));
				const headline = event.text?.split("!")[0] + "!";
				clear(this.narrator, h("span", { class: "narration dramatic" }, event.text ?? d.reason));
				this.announce("result",
					h("div", { class: "result-icon" }, d.winningTeams.length ? "🏆" : "🏳️"),
					h("div", { class: "result-text" }, headline.replace(/^\S+\s/, "")),
					h("div", { class: "announce-outcome" }, d.reason));
				return this.speakOrWait(event.text ?? d.reason, null, instant, PACE.announce);
			}

			case "error":
				clear(this.narrator, h("span", { class: "narration error" }, event.text ?? d.message));
				return 0;

			case "session.ended":
				if (d.status !== "finished") this.announce("result", h("div", { class: "result-icon" }, "⏹️"), h("div", { class: "result-text" }, `Game ${d.status}`), d.error ? h("div", { class: "announce-outcome" }, d.error) : null);
				return 0;

			default:
				return 0;
		}
	}

	/** Show the tone on the player's avatar until they speak again */
	setFace(playerId, tone) {
		const avatar = this.card(playerId)?.querySelector(".player-avatar");
		const player = this.players.find(p => p.id === playerId);
		if (avatar) avatar.textContent = TONE_EMOJI[tone] ?? (player?.kind === "human" ? "👤" : "🤖");
	}

	setTeam(playerId, team) {
		const card = this.card(playerId);
		if (!card) return;
		[...card.classList].filter(c => c.startsWith("team-")).forEach(c => card.classList.remove(c));
		card.classList.add(`team-${team}`);
	}

	badge(playerId, text) {
		const card = this.card(playerId);
		if (!card) return;
		let badge = card.querySelector(".vote-badge");
		if (!badge) {
			badge = h("div", { class: "vote-badge" });
			card.append(badge);
		}
		badge.textContent = text;
	}

	name(id) {
		return this.players.find(p => p.id === id)?.name ?? id;
	}
}
