// The 3D stage: TalkingHead avatars (three.js, loaded from a CDN the first time the view opens) standing in a
// shallow arc, performing the game. Like the 2D stage it follows the board's playback: every event, and each
// spoken line with its word timings. TalkingHead lip syncs to a silent clip of the line's length while Bot
// Party's own audio plays the real voice.

import { ballotEmoji } from "./stage2d.js";
import { Subtitles } from "./subtitles.js";
import { clear, h, providerDot } from "./util.js";

// Sample avatars from the TalkingHead repository (Ready Player Me, AvatarSDK, Avaturn and VRoid models: free for
// non-commercial use). Posture fixes are copied from TalkingHead's own site config.
// Pinned to one commit of the main branch (2026-09-25): the module and these avatars change together
const CDN = "https://cdn.jsdelivr.net/gh/met4citizen/TalkingHead@b3e277b3b46f88e557bf28a2c5612a5b04e075c3/avatars/";
const AVATARS = [
	{ url: `${CDN}brunette.glb`, body: "F" },
	{
		url: `${CDN}avatarsdk.glb`, body: "M",
		retarget: { Neck: { z: -0.01, rx: -0.15 }, Neck1: { z: -0.01, rx: -0.15 }, Neck2: { z: -0.01, rx: -0.15 }, LeftShoulder: { rz: -0.3 }, RightShoulder: { rz: 0.3 }, scaleToEyesLevel: 1.0, origin: { y: -0.1 } },
		baseline: { headRotateX: -0.04, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 },
	},
	{
		url: `${CDN}avaturn.glb`, body: "F",
		retarget: { Hips: { y: 0.03 }, Spine: { y: 0.02 }, Spine1: { y: 0.02, z: 0.01 }, Spine2: { y: 0.02, z: 0.01 }, Neck: { z: 0.02, y: 0.01 }, Head: { z: 0.02 }, LeftShoulder: { rx: -0.5 }, RightShoulder: { rx: -0.5 }, scaleToHipsLevel: 1.0 },
		baseline: { headRotateX: -0.05, eyeBlinkLeft: 0.15, eyeBlinkRight: 0.15 },
	},
	{ url: `${CDN}vroid.glb`, body: "F", baseline: { headRotateX: -0.1, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 } },
];

/** Our tones on TalkingHead: a mood for the whole line, plus an expression or hand gesture for some */
const TONE_LOOK = {
	neutral: { mood: "neutral" },
	happy: { mood: "happy" },
	confident: { mood: "happy", gesture: "index" },
	excited: { mood: "happy", gesture: "handup" },
	playful: { mood: "happy", emoji: "😜" },
	sad: { mood: "sad" },
	bored: { mood: "neutral", emoji: "😒" },
	fear: { mood: "fear" },
	confused: { mood: "neutral", gesture: "shrug" },
	disgust: { mood: "disgust" },
	anger: { mood: "angry", gesture: "index" },
	surprise: { mood: "neutral", emoji: "😳" },
};

const SPACING = 0.8;    // metres between avatars
const EMOJI = /\p{Extended_Pictographic}/u;

export class Stage3D {
	constructor(root) {
		this.root = root;
		this.players = [];
		this.heads = new Map();
		this.night = false;
		this.loading = null;
		this.build();
	}

	build() {
		this.view = h("div", { class: "stage3d-view" });
		this.status = h("div", { class: "stage3d-status" }, "Open this view to load the 3D avatars");
		this.banner = h("div", { class: "stage-banner" });
		this.phase = h("div", { class: "stage-phase" });
		this.plates = h("div", { class: "stage3d-plates" });
		this.subtitleEl = h("div", { class: "stage-subtitle" });
		this.subtitles = new Subtitles(this.subtitleEl);
		this.scene = h("div", { class: "stage-scene stage3d-scene" }, h("div", { class: "stage-backdrop" }), this.view, this.phase, this.banner, this.status);
		clear(this.root, h("div", { class: "stage" }, this.scene, this.plates, this.subtitleEl));
	}

	// ---------------------------------------------------------------- lifecycle

	/** Called when the view becomes visible (from a click, so audio may start) */
	async activate() {
		this.visible = true;
		if (!this.players.length) return;
		if (!this.loading) this.loading = this.load().catch(err => {
			this.status.hidden = false;
			this.status.textContent = `Couldn't load the 3D avatars: ${err.message}`;
			this.loading = null;
		});
		await this.loading;
		this.audioCtx?.resume();
		this.main?.start();
	}

	deactivate() {
		this.visible = false;
		this.main?.stop();
	}

	async load() {
		this.status.hidden = false;
		this.status.textContent = "Loading TalkingHead…";
		const { TalkingHead } = await import("talkinghead");
		this.audioCtx = new AudioContext();
		const extras = [];
		const base = { lipsyncModules: ["en"], lipsyncLang: "en", audioCtx: this.audioCtx, avatarMood: "neutral" };
		this.main = new TalkingHead(this.view, {
			...base,
			cameraView: "upper",
			cameraRotateEnable: false, cameraPanEnable: false, cameraZoomEnable: false,
			update: dt => extras.forEach(head => head.animate(dt)),
		});

		const players = this.players;
		for (const [i, player] of players.entries()) {
			this.status.textContent = `Loading avatars ${i + 1}/${players.length}…`;
			const avatar = { ...AVATARS[i % AVATARS.length], avatarMood: "neutral", lipsyncLang: "en" };
			let head;
			if (i === 0) {
				head = this.main;
				await head.showAvatar(avatar);
			} else {
				head = new TalkingHead(this.view, { ...base, avatarOnly: true, avatarOnlyCamera: this.main.camera });
				await head.showAvatar(avatar);
				this.main.scene.add(head.armature);
				head.start();
				extras.push(head);
			}
			// A shallow arc facing the camera, outer seats a little further back and turned in
			const x = (i - (players.length - 1) / 2) * SPACING;
			head.armature.position.set(x, 0, -Math.abs(x) * 0.3);
			head.armature.rotation.y = -x * 0.22;
			this.heads.set(player.id, head);
		}

		// Frame everyone: TalkingHead's camera is a 10° lens, so back it off until the group's width fits, then aim at
		// chest height (setView's "upper" view adds 4.5 m and lifts the aim as the camera backs off)
		const width = (players.length - 1) * SPACING + 1.9;
		const tan = Math.tan((this.main.camera.fov * Math.PI) / 360);
		const aspect = this.view.clientWidth / Math.max(1, this.view.clientHeight);
		const z = width / (2 * tan * aspect) * 1.08;
		const height = this.main.avatarHeight || 1.7;
		const cameraY = 1 - (height * 0.8 - (2 * height) / 3) / (tan * z);
		this.main.setView("upper", { cameraDistance: z - 4.5, cameraY });
		this.status.hidden = true;
		this.applyState();
	}

	destroy() {
		this.subtitles.clear();
		this.heads.forEach(head => head.dispose?.());
		this.heads.clear();
		this.audioCtx?.close();
	}

	// ---------------------------------------------------------------- helpers

	head(id) {
		return this.heads.get(id);
	}

	/** After loading (or reloading), put everyone in the current state */
	applyState() {
		this.heads.forEach((head, id) => head.setMood(this.night && id !== this.awake ? "sleep" : "neutral"));
	}

	setTone(head, tone, { gesture = true } = {}) {
		const look = TONE_LOOK[tone] ?? TONE_LOOK.neutral;
		head.setMood(look.mood);
		if (gesture && look.gesture) head.playGesture(look.gesture, 2.5, Math.random() < 0.5);
		if (look.emoji) head.playGesture(look.emoji, 2);
	}

	/** Listeners turn to the speaker; the speaker looks at whoever they're addressing (or the camera) */
	focus(speakerId, toId, ms = 4000) {
		const speaker = this.head(speakerId);
		this.heads.forEach((head, id) => {
			if (id === speakerId) {
				head.speakTo = toId ? this.head(toId) ?? null : null;
				head.lookAtCamera(ms);
			} else if (speaker && !(this.night && id !== this.awake)) {
				head.speakTo = speaker;
				head.lookAtCamera(ms);
			}
		});
	}

	setBanner(text, tone = "") {
		clear(this.banner, h("span", { class: `banner-text ${tone}` }, text));
		this.banner.classList.remove("show");
		void this.banner.offsetWidth;
		this.banner.classList.add("show");
	}

	// ---------------------------------------------------------------- from the board

	event(event) {
		const d = event.data;
		const id = d.playerId ?? d.voterId;
		const head = this.head(id);
		switch (event.type) {
			case "session.started":
				this.players = d.players;
				clear(this.plates, d.players.map(p => h("div", { class: "stage-plate", dataset: { id: p.id } },
					h("div", { class: "plate-name" }, p.name),
					h("div", { class: "plate-sub" }, p.kind === "human" ? "human" : `${providerDot(p.provider)} ${p.model ?? p.provider ?? ""}`),
					h("div", { class: "plate-role" }))));
				this.plates.style.setProperty("--seats", d.players.length);
				if (this.visible) this.activate();
				return;

			case "phase.started":
				this.night = d.phase === "night";
				this.awake = null;
				this.scene.classList.toggle("night", this.night);
				clear(this.phase, d.label, d.round && d.totalRounds ? h("span", { class: "muted" }, ` · ${d.round}/${d.totalRounds}`) : null);
				this.applyState();
				return;

			case "narration":
				return this.setBanner(d.text, d.tone ?? "");

			case "decision.requested":
				if (this.night && head) { this.awake = id; head.setMood("neutral"); }
				return;

			case "decision.resolved":
				if (this.night && head) { this.awake = null; head.setMood("sleep"); }
				return;

			case "player.spoke": {
				const name = this.players.find(p => p.id === id)?.name ?? id;
				this.subtitles.show(name, d.text, d.label);
				if (!head) return;
				this.setTone(head, d.tone ?? "neutral");
				this.focus(id, d.to);
				return;
			}

			case "player.reacted":
				if (!head) return;
				head.speakTo = this.head(d.to) ?? null;
				head.lookAtCamera(2500);
				head.playGesture(EMOJI.test(d.emoji) ? d.emoji : "🙂", 2.5);
				if (d.tone) head.setMood((TONE_LOOK[d.tone] ?? TONE_LOOK.neutral).mood);
				return;

			case "vote.cast": {
				if (!head) return;
				const target = [...this.heads.entries()].find(([pid]) => this.players.find(p => p.id === pid)?.name === d.choice)?.[1];
				head.speakTo = target ?? null;
				head.lookAtCamera(3000);
				// Thumbs up or down for a yes-or-no ballot, otherwise point at whoever they vote for
				const thumb = { "👍": "thumbup", "👎": "thumbdown" }[ballotEmoji(d.choice)];
				head.playGesture(thumb ?? "index", 3, Math.random() < 0.5);
				if (d.reason && !/^\(.*\)$/.test(d.reason)) {
					const name = this.players.find(p => p.id === id)?.name ?? id;
					this.subtitles.show(name, d.reason, `votes ${d.choice}`);
				}
				return;
			}

			case "vote.tallied":
				return this.setBanner(`${d.title} ${d.outcome}`, "dramatic");

			case "player.status":
			case "player.revealed": {
				const plate = this.plates.querySelector(`[data-id="${CSS.escape(id)}"]`);
				if (!plate || (plate.classList.contains("revealed") && event.type === "player.status")) return;
				plate.querySelector(".plate-role").textContent = event.type === "player.revealed" ? `${d.role}${d.detail ? ` (${d.detail})` : ""}` : d.label;
				if (event.type === "player.revealed") plate.classList.add("revealed");
				return;
			}

			case "game.ended":
				this.night = false;
				this.scene.classList.remove("night");
				this.heads.forEach((h3, pid) => {
					const won = d.winners.includes(pid);
					h3.setMood(won ? "happy" : "sad");
					if (won) h3.playGesture("thumbup", 3, Math.random() < 0.5);
				});
				return this.setBanner(event.text ?? d.reason, "dramatic");

			default:
				return;
		}
	}

	/**
	 * A spoken line starting now: caption it word by word (the narrator's lines are in the banner), and lip sync
	 * to a silent clip as long as the line (the board plays the real voice). An aside is a thought: no lip
	 * movement, and the thinker looks out at the audience while the others carry on.
	 */
	line({ playerId, text, words, startedAt, aside }) {
		const player = this.players.find(p => p.id === playerId);
		if (player) this.subtitles.speak(player.name, text, words, startedAt, aside ? { tag: "💭 thinks", aside: true } : {});
		else this.subtitles.clear();
		const head = this.head(playerId);
		if (!head || !this.audioCtx || !this.visible || !words.length) return;
		const durationMs = words.at(-1).endMs + 250;
		if (aside) {
			head.stopSpeaking();
			head.speakTo = null;
			head.lookAtCamera(durationMs);
			return;
		}
		const silence = this.audioCtx.createBuffer(1, Math.ceil((this.audioCtx.sampleRate * durationMs) / 1000), this.audioCtx.sampleRate);
		head.stopSpeaking();
		head.speakAudio({
			audio: silence,
			words: words.map(w => w.text),
			wtimes: words.map(w => w.startMs),
			wdurations: words.map(w => Math.max(60, w.endMs - w.startMs)),
		}, { lipsyncLang: "en" });
	}
}
