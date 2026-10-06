// Voices: lines are voiced by the server (ElevenLabs, cached on disk) and played here.
// Off by default - new lines cost ElevenLabs credits; lines voiced before replay for free.

import { api } from "./api.js";

const SILENT_MP3 = "data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADhAC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7v////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAA4S/5f4EAAAAAAAAAAAAAAAAAAAAAP/7UEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

export class AudioManager {
	constructor() {
		this.enabled = false;
		this.volume = 0.8;
		this.players = [];
		this.pool = [];
		this.narrator = null;
		/** null until /api/voices answers; false = no ElevenLabs key (only cached lines can play) */
		this.available = null;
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
			const info = await api.get("/api/voices");
			this.available = info.available;
			this.pool = info.pool.map(v => v.id);
			this.narrator = info.narrator.id;
			this.loadError = null;
		} catch (err) {
			this.available = false;
			this.loadError = err.message;
		}
	}

	/** Seats carry their voice; older replays fall back to seat order */
	setPlayers(players) {
		this.players = players;
	}

	voiceFor(playerId) {
		if (!playerId) return this.narrator;
		const index = this.players.findIndex(p => p.id === playerId);
		return this.players[index]?.voice ?? this.pool[Math.max(0, index) % Math.max(1, this.pool.length)];
	}

	/** Call from a click so the browser allows playback later */
	setEnabled(enabled) {
		this.enabled = enabled;
		if (!enabled) return this.stop();
		this.prime();
	}

	prime() {
		this.element.src = SILENT_MP3;
		this.element.play().then(() => this.element.pause()).catch(() => {});
	}

	setVolume(volume) {
		this.volume = Math.max(0, Math.min(1, volume));
		this.element.volume = this.volume;
	}

	/** The server's clip for a line (generated on first request, cached after) */
	clip(text, playerId) {
		const voice = this.voiceFor(playerId);
		if (!voice) return Promise.reject(new Error("Voices not loaded"));
		const key = `${voice}|${text}`;
		if (!this.clips.has(key)) {
			this.clips.set(key, api.post("/api/voice/line", { text, voice }).catch(err => {
				this.clips.delete(key);
				throw err;
			}));
		}
		return this.clips.get(key);
	}

	/** Start generating a line that's about to be spoken, so playback doesn't stall */
	prefetch(text, playerId) {
		if (this.enabled && text) this.clip(text, playerId).catch(() => {});
	}

	/**
	 * Speak and resolve when done (or after a timeout, so playback never hangs). Resolves true if the line was
	 * voiced; onStart(clip) fires when the audio actually starts, with the clip's word timings for lip sync.
	 */
	async speak(text, playerId, { onStart } = {}) {
		if (!this.enabled || !text) return false;
		await this.ready;
		let clip;
		try {
			clip = await this.clip(text, playerId);
		} catch (err) {
			// No key and not cached, or the provider refused: say so once, then keep playing without voices
			if (!this.warned) {
				this.warned = true;
				this.onError?.(err.message);
			}
			return false;
		}
		if (!this.enabled) return false;
		await new Promise(resolve => {
			this.element.onplaying = () => {
				this.element.onplaying = null;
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
		return true;
	}

	stop() {
		this.element.pause();
		this.current?.();
	}
}
