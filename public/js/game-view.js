// A game on screen - live (from the server's event stream) or a replay (from a saved record).
// Same board, log and controls either way.

import { api } from "./api.js";
import { AudioManager } from "./audio.js";
import { BoardView } from "./board.js";
import { renderDecision } from "./decision.js";
import { LogView } from "./log.js";
import { Stage2D } from "./stage2d.js";
import { Stage3D } from "./stage3d.js";
import { canSee, clear, formatCost, formatTokens, h, store, toast, viewerKey } from "./util.js";

const audio = new AudioManager();

/**
 * @param root element to render into
 * @param opts { mode: "live"|"replay", sessionId?, record?, players, viewer, onViewerChange(key) }
 */
export function mountGameView(root, opts) {
	const { viewer } = opts;
	const timers = [];
	let source = null;
	let lastSeq = 0;
	let ended = false;

	// ---------------------------------------------------------------- layout

	const boardEl = h("div", { class: "board-host" });
	const stageEl = h("div", { class: "stage-host", hidden: true });
	const stage3dEl = h("div", { class: "stage-host", hidden: true });
	const logEl = h("div", { class: "log-host", hidden: true });
	const side = h("aside", { class: "game-side" });
	const decisionEl = h("div", { class: "decision-panel", hidden: true });
	const meter = h("span", { class: "cost-meter" }, "");

	const log = new LogView(logEl);
	// The stages follow the board's playback, so they keep up (hidden) whichever view is showing
	const stage = new Stage2D(stageEl);
	const stage3d = new Stage3D(stage3dEl);
	const board = new BoardView(boardEl, { audio, onShown: event => onShown(event), presenters: [stage, stage3d] });
	const prefs = store.get("bp.view", { view: "visual", speed: 1, volume: 0.8 });

	const setView = view => {
		prefs.view = view;
		store.set("bp.view", prefs);
		boardEl.hidden = view !== "visual";
		stageEl.hidden = view !== "stage";
		stage3dEl.hidden = view !== "stage3d";
		logEl.hidden = view !== "log";
		visualBtn.classList.toggle("active", view === "visual");
		stageBtn.classList.toggle("active", view === "stage");
		stage3dBtn.classList.toggle("active", view === "stage3d");
		logBtn.classList.toggle("active", view === "log");
		// The 3D stage loads on first use and only renders while it's showing
		if (view === "stage3d") stage3d.activate();
		else stage3d.deactivate();
	};
	const visualBtn = h("button", { class: "view-btn", onclick: () => setView("visual") }, "🎭 Visual");
	const stageBtn = h("button", { class: "view-btn", onclick: () => setView("stage") }, "🧑‍🤝‍🧑 Stage");
	const stage3dBtn = h("button", { class: "view-btn", title: "3D avatars (TalkingHead); loads about 33 MB the first time", onclick: () => setView("stage3d") }, "🧍 3D");
	const logBtn = h("button", { class: "view-btn", onclick: () => setView("log") }, "📜 Log");

	const pauseBtn = h("button", {
		class: "control-btn", title: "Pause / resume",
		onclick: () => {
			board.setPaused(!board.paused);
			pauseBtn.textContent = board.paused ? "▶️" : "⏸️";
		},
	}, "⏸️");

	const speeds = [0.5, 1, 1.5, 2, 3].map(speed => h("button", {
		class: `speed-btn${speed === prefs.speed ? " active" : ""}`,
		onclick: e => {
			board.setSpeed(speed);
			prefs.speed = speed;
			store.set("bp.view", prefs);
			speeds.forEach(b => b.classList.toggle("active", b === e.target));
		},
	}, `${speed}x`));
	board.setSpeed(prefs.speed);

	// Voices are off unless you turn them on. Qwen3-TTS is free on your GPU; ElevenLabs bills new lines; voiced lines replay free
	audio.onError = message => toast(`Voice problem: ${message}`, "error");
	const warnIfUnavailable = () => {
		if (audio.loadError) toast(`Couldn't load voices from the server (${audio.loadError}). If Bot Party was updated while the server was running, restart the server.`, "error");
		else if (audio.available === false) toast(`${audio.details?.reason ?? "Voices aren't available"}. Lines voiced before still play.`, "error");
	};
	const voiceBtn = h("button", {
		class: "control-btn",
		title: "Voices, off by default. Qwen3-TTS runs free on your GPU (start it with npm run tts); ElevenLabs bills new lines. Lines voiced before replay free.",
		onclick: async () => {
			audio.setEnabled(!audio.enabled);
			prefs.voices = audio.enabled;
			store.set("bp.view", prefs);
			voiceBtn.textContent = audio.enabled ? "🔊" : "🔇";
			voiceBtn.classList.toggle("active", audio.enabled);
			if (!audio.enabled) return;
			// Re-check, in case the local voice server was started since the page loaded
			await audio.refresh();
			renderProviders();
			if (audio.enabled) warnIfUnavailable();
		},
	}, "🔇");
	const providerSelect = h("select", {
		class: "voice-provider", title: "Who voices the lines",
		onchange: e => {
			audio.setProvider(e.target.value);
			if (audio.enabled) warnIfUnavailable();
		},
	});
	const renderProviders = () => {
		const providers = Object.entries(audio.info?.providers ?? {});
		providerSelect.hidden = providers.length < 2;
		clear(providerSelect, providers.map(([id, p]) => h("option", { value: id, selected: id === audio.provider },
			`${p.billed ? "☁️" : "🖥️"} ${p.label}${p.available ? "" : " (off)"}`)));
	};
	audio.ready.then(renderProviders);
	if (prefs.voices && !audio.enabled) {
		// Browsers only allow audio after a click, so re-enable on the first one
		audio.enabled = true;
		document.addEventListener("click", () => audio.prime(), { once: true });
	}
	if (audio.enabled) {
		voiceBtn.textContent = "🔊";
		voiceBtn.classList.add("active");
	}
	const volume = h("input", {
		type: "range", min: 0, max: 100, value: Math.round(prefs.volume * 100), class: "volume-slider", title: "Volume",
		oninput: e => { audio.setVolume(e.target.value / 100); prefs.volume = audio.volume; store.set("bp.view", prefs); },
	});
	audio.setVolume(prefs.volume);

	// AI thoughts (each AI's private plan, written before it acts) are for all-seeing viewers only
	const thoughtsSelect = viewer.kind === "omniscient" ? h("select", {
		class: "thoughts-select",
		title: "AI thoughts: each AI's private plan, played just before it acts (voiced quietly when voices are free). Every thought is listed beside the board.",
		onchange: e => {
			prefs.thoughts = e.target.value;
			store.set("bp.view", prefs);
			showThoughts(prefs.thoughts);
		},
	}, [["moves", "💭 Thoughts before moves"], ["all", "💭 Every thought"], ["off", "💭 Thoughts off"]].map(([value, label]) =>
		h("option", { value, selected: value === (prefs.thoughts ?? "moves") }, label))) : null;

	const viewerSelect = h("select", { class: "viewer-select", title: "Whose eyes to watch through", onchange: e => opts.onViewerChange(e.target.value) },
		h("option", { value: "omniscient" }, "👁️ All-seeing"),
		h("option", { value: "audience" }, "🍿 Audience (public only)"),
		opts.players.map(p => h("option", { value: `player:${p.id}` }, `🎴 ${p.name}'s seat`)));
	viewerSelect.value = viewerKey(viewer);

	const stopBtn = opts.mode === "live" ? h("button", {
		class: "control-btn danger", title: "Stop this game",
		onclick: async () => {
			if (!confirm("Stop this game? It won't be saved as a replay.")) return;
			try { await api.post(`/api/sessions/${opts.sessionId}/cancel`); } catch (err) { toast(err.message, "error"); }
		},
	}, "⏹ Stop") : null;

	const toolbar = h("div", { class: "game-view-toggle" },
		visualBtn, stageBtn, stage3dBtn, logBtn, h("div", { class: "divider" }),
		pauseBtn, h("div", { class: "speed-controls" }, h("span", { class: "speed-label" }, "Speed:"), speeds),
		h("button", { class: "control-btn", title: "Skip ahead to the latest event", onclick: () => board.flush() }, "⏭ Catch up"),
		h("div", { class: "divider" }), h("div", { class: "audio-controls" }, voiceBtn, providerSelect, volume),
		thoughtsSelect, h("div", { class: "divider" }), viewerSelect, stopBtn, meter);

	clear(root, toolbar, h("div", { class: "game-layout" }, h("div", { class: "game-main" }, boardEl, stageEl, stage3dEl, logEl), side));
	side.append(decisionEl);
	setView(prefs.view);

	// ---------------------------------------------------------------- AI thoughts (all-seeing viewers)

	const plansList = h("div", { class: "plans-list" }, h("p", { class: "muted" }, "Every AI thought (its private plan) appears here as it decides."));
	const plansFeed = h("div", { class: "side-card plans-feed" }, h("h3", {}, "💭 Thoughts"), plansList);
	side.append(plansFeed);
	function showThoughts(mode) {
		board.setThoughts(mode);
		log.setShowPlans(mode !== "off");
		plansFeed.hidden = mode === "off";
	}
	showThoughts(viewer.kind === "omniscient" ? prefs.thoughts ?? "moves" : "off");
	const names = new Map(opts.players.map(p => [p.id, p.name]));
	function addPlan(event) {
		plansList.querySelector("p.muted")?.remove();
		plansList.prepend(h("div", { class: "plan-entry" },
			h("strong", {}, names.get(event.data.playerId) ?? event.data.playerId),
			h("span", { class: "muted small" }, ` · ${event.data.decision.split(".").pop()}`),
			h("div", {}, event.data.text)));
		while (plansList.children.length > 12) plansList.lastChild.remove();
	}

	// ---------------------------------------------------------------- audience guessing game

	const revealed = new Map();
	let suspect = null;
	const guessBox = viewer.kind === "audience" ? h("div", { class: "side-card" }) : null;
	if (guessBox) {
		const renderGuess = () => clear(guessBox,
			h("h3", {}, "🍿 Play along"),
			h("p", { class: "muted" }, "Who's hiding something? Pick your suspect before the reveal."),
			h("div", { class: "choice-grid" }, opts.players.map(p => h("button", {
				class: `choice-btn${suspect === p.id ? " selected" : ""}`,
				disabled: ended,
				onclick: () => { suspect = p.id; renderGuess(); },
			}, p.name))));
		renderGuess();
		side.append(guessBox);
		guessBox.renderGuess = renderGuess;
	}

	function onShown(event) {
		log.add(event);
		if (event.type === "player.thought") addPlan(event);
		if (event.type === "player.revealed") revealed.set(event.data.playerId, event.data);
		if (event.type === "game.ended" && guessBox) {
			ended = true;
			guessBox.renderGuess();
			const name = opts.players.find(p => p.id === suspect)?.name;
			const role = revealed.get(suspect);
			guessBox.append(h("div", { class: "guess-result" }, suspect
				? `You suspected ${name} - they were the ${role?.role ?? "?"} (${role?.team ?? "?"} team).`
				: "You didn't pick a suspect this time."));
		}
	}

	// ---------------------------------------------------------------- feeding events

	function handle(event) {
		if (event.seq <= lastSeq) return;
		lastSeq = event.seq;
		board.enqueue(event);

		if (viewer.kind === "player" && event.data.playerId === viewer.playerId) {
			if (event.type === "decision.requested" && event.data.fields && opts.mode === "live") {
				board.flush();
				renderDecision(decisionEl, opts.sessionId, event.data, () => { decisionEl.hidden = true; });
			}
			if (event.type === "decision.resolved") decisionEl.hidden = true;
		}
		if (event.type === "session.ended") {
			ended = true;
			decisionEl.hidden = true;
			source?.close();
		}
	}

	if (opts.mode === "live") {
		source = new EventSource(`/api/sessions/${opts.sessionId}/stream?viewer=${encodeURIComponent(viewerKey(viewer))}`);
		source.onmessage = msg => handle(JSON.parse(msg.data));
		source.onerror = () => { if (!ended) meter.textContent = "Reconnecting…"; };

		const poll = async () => {
			try {
				const info = await api.get(`/api/sessions/${opts.sessionId}`);
				const tokens = info.usage.inputTokens + info.usage.outputTokens;
				const cost = formatCost(info.costUsd, info.unpriced);
				meter.textContent = `🪙 ${formatTokens(tokens)} tokens${cost ? ` · ${cost}` : ""}${info.status !== "running" ? ` · ${info.status}` : ""}`;
				if (info.recordId && !meter.querySelector("a")) meter.append(" ", h("a", { href: `#/replay/${info.recordId}` }, "replay"));
				if (info.status === "running" || info.status === "pending") timers.push(setTimeout(poll, 4000));
			} catch {
				// session gone (server restarted)
			}
		};
		poll();
	} else {
		for (const event of opts.record.events) if (canSee(viewer, event.visibility)) handle(event);
		const usage = opts.record.usage.total;
		const cost = formatCost(opts.cost?.usd ?? 0, opts.cost?.unpriced);
		meter.textContent = `🪙 ${formatTokens(usage.inputTokens + usage.outputTokens)} tokens${cost ? ` · ${cost}` : ""}`;
	}

	return {
		board,
		side,
		destroy() {
			source?.close();
			timers.forEach(clearTimeout);
			board.setPaused(true);
			stage.destroy();
			stage3d.destroy();
			audio.stop();
		},
	};
}
