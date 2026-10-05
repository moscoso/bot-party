// Text-to-speech through the server's ElevenLabs proxy. Each player gets their own voice.

const VOICES = [
	"21m00Tcm4TlvDq8ikWAM", // Rachel
	"pNInz6obpgDQGcFmaJgB", // Adam
	"ErXwobaYiN019PkySvjV", // Antoni
	"MF3mGyEYCl7XYWbV9V6O", // Elli
	"TxGEqnHWrfWFTfGW9XjX", // Josh
	"EXAVITQu4vr4xnSDxMaL", // Bella
	"AZnzlk1XvdvUeBnXmlld", // Domi
];
const NARRATOR = "VR6AewLTigWG4xSOukaG"; // Arnold
const SILENT_MP3 = "data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADhAC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7v////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAA4S/5f4EAAAAAAAAAAAAAAAAAAAAAP/7UEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

export class AudioManager {
	constructor() {
		this.enabled = false;
		this.volume = 0.8;
		this.voices = new Map();
		this.cache = new Map();
		this.element = new Audio();
		this.unavailable = false;
		this.current = null;
	}

	assignVoices(playerIds) {
		this.voices.clear();
		playerIds.forEach((id, i) => this.voices.set(id, VOICES[i % VOICES.length]));
	}

	/** Must be called from a click so browsers allow later playback */
	setEnabled(enabled) {
		this.enabled = enabled;
		if (!enabled) return this.stop();
		this.element.src = SILENT_MP3;
		this.element.play().then(() => this.element.pause()).catch(() => {});
	}

	setVolume(volume) {
		this.volume = Math.max(0, Math.min(1, volume));
		this.element.volume = this.volume;
	}

	async fetchAudio(text, voiceId) {
		const key = `${voiceId}:${text}`;
		if (this.cache.has(key)) return this.cache.get(key);
		const res = await fetch("/api/tts", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text, voiceId }),
		});
		if (res.status === 503) this.unavailable = true;
		if (!res.ok) throw new Error(`TTS failed (${res.status})`);
		const blob = await res.blob();
		this.cache.set(key, blob);
		if (this.cache.size > 100) this.cache.delete(this.cache.keys().next().value);
		return blob;
	}

	/** Speak and resolve when done (or after a timeout, so playback never hangs) */
	async speak(text, playerId) {
		if (!this.enabled || this.unavailable || !text) return;
		const voice = playerId ? this.voices.get(playerId) ?? VOICES[0] : NARRATOR;
		let blob;
		try {
			blob = await this.fetchAudio(text, voice);
		} catch {
			return;
		}
		if (!this.enabled) return;
		const url = URL.createObjectURL(blob);
		await new Promise(resolve => {
			const done = () => {
				clearTimeout(timer);
				this.element.onended = this.element.onerror = null;
				URL.revokeObjectURL(url);
				this.current = null;
				resolve();
			};
			const timer = setTimeout(done, 30_000);
			this.current = done;
			this.element.onended = done;
			this.element.onerror = done;
			this.element.src = url;
			this.element.volume = this.volume;
			this.element.play().catch(done);
		});
	}

	stop() {
		this.element.pause();
		this.current?.();
	}
}
