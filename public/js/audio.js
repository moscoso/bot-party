// Voices: lines are voiced by the server (Qwen3-TTS on your GPU, or ElevenLabs), cached on disk, and played here.
// Off by default. Qwen3-TTS is free but needs `npm run tts`; ElevenLabs bills new lines; voiced lines replay free.

import { api } from "./api.js";
import { store } from "./util.js";

const SILENT_MP3 = "data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADhAC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7v////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAA4S/5f4EAAAAAAAAAAAAAAAAAAAAAP/7UEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

/** The voice provider this browser uses (remembered; the server's default until you pick one) */
export function chosenVoiceProvider(info) {
	const picked = store.get("bp.voiceProvider", null);
	return info?.providers?.[picked] ? picked : info?.provider ?? null;
}

export function chooseVoiceProvider(provider) {
	store.set("bp.voiceProvider", provider);
}

export class AudioManager {
	constructor() {
		this.enabled = false;
		this.volume = 0.8;
		this.players = [];
		/** /api/voices: { provider (server default), providers: { qwen, elevenlabs } } */
		this.info = null;
		this.provider = null;
		/** Why /api/voices couldn't be read (e.g. a server started before voices existed), else null */
		this.loadError = null;
		this.clips = new Map();
		this.element = new Audio();
		this.current = null;
		/** Called once with the first voice error, so failures are visible instead of silent */
		this.onError = null;
		this.warned = false;
		this.ready = this.load();
	}

	async load() {
		try {
			this.info = await api.get("/api/voices");
			this.provider = chosenVoiceProvider(this.info);
			this.loadError = null;
		} catch (err) {
			this.info = null;
			this.loadError = err.message;
		}
	}

	/** The chosen provider's details: { label, available, reason, billed, pool, narrator, voices } */
	get details() {
		return this.info?.providers?.[this.provider] ?? null;
	}

	/** null until /api/voices answers; false when the provider can't make new lines (cached ones still play) */
	get available() {
		return this.info ? !!this.details?.available : this.loadError ? false : null;
	}

	/** Thoughts are voiced only when it's free: they would add as many lines again to a bill */
	get voicesThoughts() {
		return this.details?.billed !== true;
	}

	/** How many upcoming lines to voice ahead of the playhead: more when it's free */
	get prefetchLines() {
		return this.details?.billed === false ? 4 : 2;
	}

	setProvider(provider) {
		if (!this.info?.providers?.[provider]) return;
		this.provider = provider;
		this.warned = false;
		chooseVoiceProvider(provider);
	}

	/** Re-read the providers (e.g. after starting the local voice server) */
	async refresh() {
		this.ready = this.load();
		await this.ready;
	}

	/** Seats carry the voice they were given; the server maps it to this provider's voices */
	setPlayers(players) {
		this.players = players;
	}

	seatOf(playerId) {
		const seat = this.players.findIndex(p => p.id === playerId);
		return { voice: this.players[seat]?.voice, seat: Math.max(0, seat) };
	}

	/** Call from a click so the browser allows playback later */
	setEnabled(enabled) {
		this.enabled = enabled;
		if (!enabled) return this.stop();
		this.prime();
	}

	prime() {
		// Never over a line that's playing: swapping in the silent clip would cut it off
		if (this.current) return;
		this.element.src = SILENT_MP3;
		this.element.play().then(() => {
			if (this.element.src === SILENT_MP3) this.element.pause();
		}).catch(() => {});
	}

	setVolume(volume) {
		this.volume = Math.max(0, Math.min(1, volume));
		this.element.volume = this.volume;
	}

	/** How a line is asked for, and its key in this browser's clip cache. An aside is a player's thought. */
	request(text, playerId, { tone, delivery, aside } = {}) {
		const narrator = !playerId;
		const { voice, seat } = narrator ? {} : this.seatOf(playerId);
		return {
			key: `${this.provider}|${narrator ? "narrator" : `${voice}#${seat}`}|${aside ? "aside" : `${tone ?? ""}|${delivery ?? ""}`}|${text}`,
			body: { text, voice, seat, narrator, tone, delivery, aside },
		};
	}

	/** The server's clip for a line (generated on first request, cached after) */
	clip(text, playerId, options = {}) {
		const { key, body } = this.request(text, playerId, options);
		if (!this.clips.has(key)) {
			this.clips.set(key, api.post("/api/voice/line", { ...body, provider: this.provider }).then(clip => {
				this.onClip?.(key);
				return clip;
			}, err => {
				this.clips.delete(key);
				throw err;
			}));
		}
		return this.clips.get(key);
	}

	/** Which of these lines ([{ text, speakerId, tone, delivery, aside }]) the server has voiced already; makes nothing */
	status(lines) {
		return api.post("/api/voice/status", {
			provider: this.provider,
			lines: lines.map(line => this.request(line.text, line.speakerId, line).body),
		});
	}

	/** Start generating a line that's about to be spoken, so playback doesn't stall */
	prefetch(text, playerId, { tone, delivery, aside } = {}) {
		if (this.enabled && text && this.info) this.clip(text, playerId, { tone, delivery, aside }).catch(() => {});
	}

	/**
	 * Speak and resolve when done (or after a timeout, so playback never hangs). Resolves true if the line was
	 * voiced; onStart(clip) fires when the audio actually starts, with the clip's word timings for lip sync.
	 */
	async speak(text, playerId, { onStart, tone, delivery, aside } = {}) {
		if (!this.enabled || !text) return false;
		await this.ready;
		let clip;
		try {
			if (!this.info) throw new Error(this.loadError ?? "Voices not loaded");
			clip = await this.clip(text, playerId, { tone, delivery, aside });
		} catch (err) {
			// No key / voice server not running and not cached: say so once, then keep playing without voices
			if (!this.warned) {
				this.warned = true;
				this.onError?.(err.message);
			}
			return false;
		}
		if (!this.enabled) return false;
		// Only a line that actually played counts as voiced; otherwise (e.g. the browser blocked audio until a click)
		// the board shows it for its reading time instead of flashing past
		let played = false;
		await new Promise(resolve => {
			this.element.onplaying = () => {
				this.element.onplaying = null;
				played = true;
				onStart?.(clip);
			};
			const done = () => {
				clearTimeout(timer);
				this.element.onended = this.element.onerror = null;
				this.current = null;
				resolve();
			};
			const timer = setTimeout(done, Math.max(5000, clip.durationMs + 3000));
			this.current = done;
			this.element.onended = done;
			this.element.onerror = done;
			this.element.src = clip.url;
			this.element.volume = this.volume;
			this.element.play().catch(done);
		});
		return played;
	}

	stop() {
		this.element.pause();
		this.current?.();
	}
}
