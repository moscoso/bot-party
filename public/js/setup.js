// The Play screen: pick a game from the library, seat the table, tune the rules, start.

import { api } from "./api.js";
import { chooseVoiceProvider, chosenVoiceProvider } from "./audio.js";
import { clear, formatDuration, h, providerDot, store, toast } from "./util.js";

export async function mountSetup(root, { navigate }) {
	clear(root, h("div", { class: "loading" }, "Loading games…"));
	const [games, providers, personalities, presets, sessions, voiceInfo] = await Promise.all([
		api.get("/api/games"), api.get("/api/providers"), api.get("/api/personalities"), api.get("/api/presets"), api.get("/api/sessions"),
		api.get("/api/voices").catch(() => null),
	]);
	const configured = Object.keys(providers).filter(p => providers[p].configured);
	// Who voices the game: chosen here or next to 🔊 while watching (the same setting), so seats get voices it has
	let voiceProvider = chosenVoiceProvider(voiceInfo);
	let voices = voiceInfo?.providers?.[voiceProvider] ?? null;

	let game = games.find(g => g.id === store.get("bp.game")) ?? games[0];
	let seats = [];
	let config = {};
	let advanced = { seed: "", tokenBudget: "", watchAs: "omniscient" };

	const defaultSeats = () => {
		const list = configured.length ? configured : ["anthropic", "openai", "google"];
		const count = Math.max(game.minPlayers, Math.min(4, game.maxPlayers));
		return Array.from({ length: count }, (_, i) => ({ kind: "ai", provider: list[i % list.length], mode: "stateless", personality: "neutral", name: "" }));
	};

	const loadGame = g => {
		game = g;
		store.set("bp.game", g.id);
		const saved = store.get(`bp.setup.${g.id}`, null);
		seats = saved?.seats?.length ? saved.seats : defaultSeats();
		config = Object.fromEntries(g.configFields.map(f => [f.key, saved?.config?.[f.key] ?? f.default]));
		advanced = { seed: "", tokenBudget: saved?.tokenBudget ?? "", watchAs: seats.some(s => s.kind === "human") ? "seat" : "omniscient" };
		render();
	};

	const save = () => store.set(`bp.setup.${game.id}`, { seats, config, tokenBudget: advanced.tokenBudget });

	// ---------------------------------------------------------------- pieces

	function libraryCard(g) {
		const stats = g.stats ? `${g.stats.games} played · avg drama ${Math.round(g.stats.avgDrama)}` : "not played yet";
		return h("button", { class: `game-card${g.id === game.id ? " selected" : ""}`, onclick: () => loadGame(g) },
			h("div", { class: "game-card-name" }, g.name),
			h("div", { class: "game-card-tagline" }, g.tagline),
			h("div", { class: "game-card-meta" }, `${g.minPlayers}-${g.maxPlayers} players · ${g.minutes[0]}-${g.minutes[1]} min`),
			h("div", { class: "chips" }, g.tags.map(t => h("span", { class: "chip" }, t))),
			h("div", { class: "game-card-stats" }, stats));
	}

	function seatRow(seat, index) {
		const typeSelect = h("select", {
			class: "type-select",
			onchange: e => {
				const value = e.target.value;
				if (value === "human") advanced.watchAs = "seat";
				seats[index] = value === "human"
					? { kind: "human", name: seat.name, voice: seat.voice }
					: { kind: "ai", provider: value, mode: providers[value].supportsStateful ? seat.mode ?? "stateless" : "stateless", personality: seat.personality ?? "neutral", name: seat.name, voice: seat.voice };
				save();
				render();
			},
		},
			Object.entries(providers).map(([id, p]) => h("option", { value: id, disabled: !p.configured, selected: seat.kind === "ai" && seat.provider === id },
				`${providerDot(id)} ${p.displayName}${p.configured ? "" : " (no API key)"}`)),
			h("option", { value: "human", selected: seat.kind === "human" }, "👤 Human"));

		const isAI = seat.kind === "ai";
		const modeSelect = h("select", {
			class: "mode-select", disabled: !isAI || !providers[seat.provider]?.supportsStateful,
			title: "Stateless resends the conversation each turn; stateful keeps it on the provider's side",
			onchange: e => { seat.mode = e.target.value; save(); },
		}, h("option", { value: "stateless", selected: seat.mode !== "stateful" }, "Stateless"), h("option", { value: "stateful", selected: seat.mode === "stateful" }, "Stateful"));

		const personalitySelect = h("select", {
			class: "personality-select", disabled: !isAI,
			onchange: e => { seat.personality = e.target.value; save(); },
		}, personalities.map(p => h("option", { value: p.id, title: p.description, selected: seat.personality === p.id }, p.name)));

		const nameInput = h("input", {
			class: "name-input", placeholder: seat.kind === "human" ? "your name" : "auto name", maxlength: 24, value: seat.name ?? "",
			oninput: e => { seat.name = e.target.value; save(); },
		});

		const voiceSelect = voices?.voices?.length ? h("select", {
			class: "voice-select", title: `Voice (${voices.label}). Auto gives each seat the next unused voice.`,
			onchange: e => { seat.voice = e.target.value || undefined; save(); },
		},
			h("option", { value: "" }, "🔈 Auto"),
			voices.voices.map(v => h("option", { value: v.id, title: v.description ?? "", selected: seat.voice === v.id }, `${v.custom ? "★ " : ""}${v.name}`)))
			: null;

		return h("div", { class: `player-slot${voiceSelect ? " with-voice" : ""}` },
			h("span", { class: "player-num" }, `${index + 1}.`), typeSelect, modeSelect, personalitySelect, voiceSelect, nameInput,
			h("button", {
				type: "button", class: "remove-btn", title: "Remove",
				onclick: () => {
					if (seats.length <= game.minPlayers) return toast(`${game.name} needs at least ${game.minPlayers} players`);
					seats.splice(index, 1);
					save();
					render();
				},
			}, "×"));
	}

	function voiceSection() {
		const providers = Object.entries(voiceInfo?.providers ?? {});
		if (!providers.length) return null;
		const hint = !voices ? ""
			: !voices.available ? `${voices.reason}.`
			: voices.billed ? "New lines use ElevenLabs credits; lines voiced before replay free."
			: "Free, on your GPU.";
		return h("div", { class: "config-section" },
			h("div", { class: "config-label" }, h("span", {}, "Voices"), h("span", { class: "muted" }, "turn them on with 🔊 while watching")),
			h("div", { class: "setting" }, h("select", {
				onchange: e => {
					voiceProvider = e.target.value;
					chooseVoiceProvider(voiceProvider);
					voices = voiceInfo.providers[voiceProvider];
					render();
				},
			}, providers.map(([id, p]) => h("option", { value: id, selected: id === voiceProvider },
				`${p.billed ? "☁️" : "🖥️"} ${p.label}${p.billed ? " (billed per line)" : " (free)"}${p.available ? "" : " - not available"}`)))),
			hint ? h("div", { class: voices?.available ? "help" : "help warning-text" }, hint) : null);
	}

	function configField(field) {
		const id = `cfg-${field.key}`;
		let input;
		if (field.type === "boolean") {
			input = h("input", { id, type: "checkbox", checked: !!config[field.key], onchange: e => { config[field.key] = e.target.checked; save(); } });
			return h("div", { class: "config-section" }, h("label", { class: "checkbox-setting", for: id }, input, h("span", {}, field.label)), field.help ? h("div", { class: "help" }, field.help) : null);
		}
		if (field.type === "select") {
			input = h("select", { id, onchange: e => { config[field.key] = e.target.value; save(); render(); } },
				field.options.map(o => h("option", { value: o.value, selected: String(config[field.key]) === o.value }, o.label)));
		} else if (field.type === "number") {
			input = h("input", { id, type: "number", min: field.min, max: field.max, value: config[field.key], oninput: e => { config[field.key] = e.target.value; save(); } });
		} else {
			input = h("input", { id, type: "text", placeholder: field.placeholder ?? "", value: config[field.key] ?? "", oninput: e => { config[field.key] = e.target.value; save(); } });
		}
		// The custom deck box only matters when the custom deck is chosen
		if (field.key === "customDeck" && config.deck !== "custom") return null;
		return h("div", { class: "config-section setting" }, h("label", { for: id }, field.label), input, field.help ? h("div", { class: "help" }, field.help) : null);
	}

	function applyTablePreset(preset) {
		const pool = configured.length ? configured : ["anthropic"];
		let next = 0;
		const picked = preset.seats.slice(0, game.maxPlayers).map(s => {
			const provider = s.provider === "any" || !configured.includes(s.provider) ? pool[next++ % pool.length] : s.provider;
			return { kind: "ai", provider, mode: "stateless", personality: s.personality ?? "neutral", name: "" };
		});
		while (picked.length < game.minPlayers) picked.push({ kind: "ai", provider: pool[next++ % pool.length], mode: "stateless", personality: "neutral", name: "" });
		seats = picked;
		for (const [key, value] of Object.entries(preset.config ?? {})) if (key in config) config[key] = value;
		save();
		render();
		toast(`Seated: ${preset.name}`);
	}

	async function start(button) {
		if (seats.length < game.minPlayers || seats.length > game.maxPlayers) return toast(`${game.name} needs ${game.minPlayers}-${game.maxPlayers} players`, "error");
		button.disabled = true;
		try {
			const body = {
				gameType: game.id,
				seats: seats.map(s => s.kind === "human" ? { kind: "human", name: s.name || undefined, voice: s.voice } : { ...s, name: s.name || undefined }),
				config,
				seed: advanced.seed === "" ? undefined : Number(advanced.seed),
				tokenBudget: advanced.tokenBudget === "" ? undefined : Number(advanced.tokenBudget),
				// Seats get this provider's voices, the same ones the game view will play
				voiceProvider: voiceProvider ?? undefined,
			};
			const session = await api.post("/api/sessions", body);
			const humanSeat = session.seats.find(s => s.kind === "human");
			const viewer = advanced.watchAs === "seat" && humanSeat ? `player:${humanSeat.id}` : advanced.watchAs === "seat" ? "omniscient" : advanced.watchAs;
			navigate(`#/play/${session.id}?viewer=${encodeURIComponent(viewer)}`);
		} catch (err) {
			toast(err.message, "error");
			button.disabled = false;
		}
	}

	// ---------------------------------------------------------------- render

	function render() {
		const running = sessions.filter(s => s.status === "running");
		const hasHuman = seats.some(s => s.kind === "human");
		const startBtn = h("button", { class: "start-btn", onclick: e => start(e.currentTarget) }, `Start ${game.name}`);

		clear(root,
			running.length ? h("div", { class: "running-bar" }, "🔴 Running now:", running.map(s =>
				h("a", { class: "chip link", href: `#/play/${s.id}?viewer=omniscient` }, `${s.gameName} (${s.seats.map(p => p.name).join(", ")}) · ${s.startedAt ? formatDuration(Date.now() - Date.parse(s.startedAt)) : ""}`))) : null,
			h("div", { class: "setup-layout" },
				h("section", { class: "library" }, h("h2", {}, "🎲 Game library"), h("div", { class: "game-cards" }, games.map(libraryCard)),
					h("details", { class: "rules" }, h("summary", {}, `How ${game.name} plays`), h("p", {}, game.description), h("ul", {}, game.rules.map(r => h("li", {}, r))))),
				h("section", { class: "config-card" },
					h("h2", {}, `🎮 ${game.name} setup`),
					h("div", { class: "config-section" },
						h("div", { class: "config-label" }, h("span", {}, "Quick setups")),
						h("div", { class: "chips" },
							(game.presets ?? []).map(p => h("button", { class: "chip button", title: p.description, onclick: () => { Object.assign(config, p.config); save(); render(); toast(`Rules: ${p.name}`); } }, `📜 ${p.name}`)),
							presets.map(p => h("button", { class: "chip button", title: p.description, onclick: () => applyTablePreset(p) }, `🪑 ${p.name}`)))),
					h("div", { class: "config-section" },
						h("div", { class: "config-label" }, h("span", {}, "Players"), h("span", {}, `${seats.length} (${game.minPlayers}-${game.maxPlayers})`)),
						h("div", { class: "player-list" }, seats.map(seatRow)),
						h("button", {
							type: "button", class: "add-player-btn",
							onclick: () => {
								if (seats.length >= game.maxPlayers) return toast(`${game.name} allows up to ${game.maxPlayers} players`);
								const list = configured.length ? configured : ["anthropic"];
								seats.push({ kind: "ai", provider: list[seats.filter(s => s.kind === "ai").length % list.length], mode: "stateless", personality: "neutral", name: "" });
								save();
								render();
							},
						}, "+ Add player")),
					voiceSection(),
					game.configFields.map(configField),
					h("details", { class: "config-section advanced" }, h("summary", {}, "Advanced"),
						h("div", { class: "setting" }, h("label", {}, "Watch as"), h("select", { onchange: e => { advanced.watchAs = e.target.value; } },
							hasHuman ? h("option", { value: "seat", selected: advanced.watchAs === "seat" }, "🎴 My seat (hidden info stays hidden)") : null,
							h("option", { value: "omniscient", selected: advanced.watchAs === "omniscient" }, "👁️ All-seeing (spoilers)"),
							h("option", { value: "audience", selected: advanced.watchAs === "audience" }, "🍿 Audience - guess along"))),
						h("div", { class: "setting" }, h("label", {}, "Seed (same seed = same deal)"), h("input", { type: "number", placeholder: "random", value: advanced.seed, oninput: e => { advanced.seed = e.target.value; } })),
						h("div", { class: "setting" }, h("label", {}, "Token budget (stop the game past this many tokens)"), h("input", { type: "number", min: 1000, step: 1000, placeholder: "no limit", value: advanced.tokenBudget, oninput: e => { advanced.tokenBudget = e.target.value; save(); } }))),
					startBtn)));
	}

	loadGame(game);
}
