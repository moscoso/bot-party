// "Now playing" for voices: who is speaking, with which voice and model, in which tone, the player's own delivery
// note and the exact direction the voice model was given, plus the last few lines, to look back at one that just
// went by. It's a presenter: the board hands it every line as it starts, with the clip when the line was voiced.

import { TONE_EMOJI } from "./board.js";
import { clear, h } from "./util.js";

const WHY_SILENT = {
	off: "Not voiced: voices are off (🔇).",
	"billed-thought": "Not voiced: thoughts are only voiced when it's free, and ElevenLabs would bill them.",
	failed: "Not voiced: the clip couldn't be made or played. Check the voice warning, or click the page once so the browser allows audio.",
};

export class AudioInspector {
	constructor(root, audio) {
		this.root = root;
		this.audio = audio;
		this.players = [];
		/** The latest lines, newest first */
		this.recent = [];
		/** A line picked from the list stays up until you go back to following playback */
		this.pinned = null;
		this.player = null;
		this.render();
	}

	/** From the board: the cast, to name speakers */
	event(event) {
		if (event.type === "session.started") this.players = event.data.players;
	}

	/** From the board: a line starting now */
	line(info) {
		this.recent = [info, ...this.recent].slice(0, 8);
		if (!this.root.hidden) this.render();
	}

	show(visible) {
		this.root.hidden = !visible;
		if (visible) this.render();
	}

	speaker(info) {
		if (!info.playerId) return "Narrator";
		return this.players.find(p => p.id === info.playerId)?.name ?? info.playerId;
	}

	/** The provider that made a clip (clips from before there was a choice are ElevenLabs) and its entry for the voice */
	voiceOf(clip) {
		const provider = this.audio.info?.providers?.[clip.provider ?? "elevenlabs"];
		const voices = [...(provider?.voices ?? []), ...(provider?.narrator ? [provider.narrator] : [])];
		return { provider, voice: voices.find(v => v.id === clip.voice) };
	}

	play(clip) {
		this.player?.pause();
		this.player = new Audio(clip.url);
		this.player.volume = this.audio.volume;
		this.player.play().catch(() => {});
	}

	render() {
		const title = h("h3", {}, "🎛️ Now playing");
		const info = this.pinned ?? this.recent[0];
		if (!info) {
			return clear(this.root, title, h("p", { class: "muted" }, "Each line shows up here as it plays: the voice, its tone, the player's delivery note and the exact direction the voice model got."));
		}

		const { clip } = info;
		const tone = clip?.tone ?? info.tone;
		const delivery = clip?.delivery ?? info.delivery;
		const kind = !info.playerId ? "narrator" : info.aside ? "💭 thought" : "line";
		const rows = [];
		const row = (label, ...value) => rows.push(h("dt", {}, label), h("dd", {}, ...value));

		if (clip) {
			const { provider, voice } = this.voiceOf(clip);
			row("Voice", h("strong", {}, voice?.name ?? clip.voice), voice?.description ? h("span", { class: "muted" }, ` · ${voice.description}`) : null, " ", h("code", {}, clip.voice));
			row("Model", `${provider?.label ?? clip.provider ?? "ElevenLabs"} `, h("code", {}, clip.model));
		}
		if (info.playerId) {
			row("Tone", tone ? `${TONE_EMOJI[tone] ?? ""} ${tone}` : h("span", { class: "muted" }, "none"));
			row("Delivery", delivery ? `“${delivery}”` : h("span", { class: "muted" }, "none"));
		}
		if (clip) {
			row("Direction", clip.direction
				? h("span", { class: "direction" }, clip.direction)
				: h("span", { class: "muted" }, clip.provider === "qwen" ? "none (a plain, neutral read)" : "none: ElevenLabs doesn't take direction"));
			row("Clip", `${(clip.durationMs / 1000).toFixed(1)} s · ${clip.words?.length ?? 0} words · ${clip.cached ? "from the cache" : "made just now"} `,
				h("a", { href: clip.url, target: "_blank", rel: "noopener" }, "mp3"), " · ",
				h("a", { href: clip.url.replace(".mp3", ".json"), target: "_blank", rel: "noopener" }, "json"));
		}

		const pinned = this.pinned ? h("button", { class: "link-btn", onclick: () => { this.pinned = null; this.render(); } }, "📌 Pinned: follow playback again") : null;
		clear(this.root,
			title,
			pinned,
			h("div", { class: "now-speaker" }, h("strong", {}, this.speaker(info)), h("span", { class: "muted" }, ` · ${kind}`),
				clip ? h("button", { class: "secondary-btn small", title: "Hear this clip again", onclick: () => this.play(clip) }, "▶ Again") : null),
			h("div", { class: "now-text" }, `“${clip?.text ?? info.text}”`),
			clip ? null : h("p", { class: "muted small" }, WHY_SILENT[info.unvoiced] ?? WHY_SILENT.failed),
			h("dl", { class: "now-details" }, rows),
			clip?.words?.length ? h("details", { class: "word-timings" },
				h("summary", {}, "Word timings"),
				h("div", { class: "timings" }, clip.words.map(w => h("span", { title: `${w.startMs}-${w.endMs} ms` }, w.text, h("small", {}, ` ${(w.startMs / 1000).toFixed(2)}s`))))) : null,
			this.recent.length > 1 ? h("div", { class: "recent-lines" },
				h("div", { class: "muted small" }, "Recent lines"),
				this.recent.map(r => h("button", {
					class: `recent-line${r === info ? " on" : ""}`,
					onclick: () => { this.pinned = r === this.recent[0] ? null : r; this.render(); },
				}, h("strong", {}, this.speaker(r)), ` ${r.aside ? "💭 " : ""}${r.text.length > 48 ? `${r.text.slice(0, 46)}…` : r.text}`))) : null);
	}
}
