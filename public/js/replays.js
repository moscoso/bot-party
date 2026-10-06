// Replay library (find good games) and the replay viewer.

import { api, qs } from "./api.js";
import { mountGameView } from "./game-view.js";
import { clear, formatCost, formatDate, formatDuration, formatTokens, h, parseViewer, providerDot, store, toast } from "./util.js";

export async function mountLibrary(root, { navigate }) {
	const games = await api.get("/api/games");
	const filters = store.get("bp.replays.filters", { game: "", provider: "", q: "", sort: "drama", favorite: false });
	const list = h("div", { class: "replay-list" });

	const save = () => store.set("bp.replays.filters", filters);
	const select = (key, options) => h("select", { onchange: e => { filters[key] = e.target.value; save(); load(); } },
		options.map(([value, label]) => h("option", { value, selected: filters[key] === value }, label)));

	let searchTimer;
	const controls = h("div", { class: "filters" },
		h("input", { type: "search", placeholder: "Search players, models, locations, highlights…", value: filters.q, oninput: e => {
			filters.q = e.target.value;
			save();
			clearTimeout(searchTimer);
			searchTimer = setTimeout(load, 250);
		} }),
		select("game", [["", "All games"], ...games.map(g => [g.id, g.name])]),
		select("provider", [["", "Any provider"], ["anthropic", "Claude"], ["openai", "GPT"], ["google", "Gemini"]]),
		select("sort", [["drama", "Most dramatic"], ["recent", "Newest"], ["rating", "Best rated"], ["duration", "Longest"]]),
		h("label", { class: "checkbox-setting" }, h("input", { type: "checkbox", checked: filters.favorite, onchange: e => { filters.favorite = e.target.checked; save(); load(); } }), "★ Favorites"));

	clear(root, h("div", { class: "page" }, h("h2", {}, "📼 Replays"), h("p", { class: "muted" }, "Every finished game is saved. Sort by drama to find the good ones."), controls, list));

	async function load() {
		const rows = await api.get(`/api/replays${qs({ ...filters, favorite: filters.favorite || undefined })}`);
		clear(list, rows.length ? rows.map(row) : h("div", { class: "empty" }, "No games match. Play one, or loosen the filters."));
	}

	function row(r) {
		const rate = async (body) => {
			try {
				Object.assign(r, await api.post(`/api/replays/${r.id}/meta`, body));
				el.replaceWith(row(r));
			} catch (err) {
				toast(err.message, "error");
			}
		};
		const cost = formatCost(r.costUsd, r.unpriced);
		const el = h("div", { class: "replay-row" },
			h("div", { class: "drama", title: "Drama score" }, h("div", { class: "drama-bar", style: { width: `${r.drama}%` } }), h("span", {}, r.drama)),
			h("div", { class: "replay-main" },
				h("div", { class: "replay-title" },
					h("a", { href: `#/replay/${r.id}` }, r.gameName),
					h("span", { class: "muted" }, ` · ${formatDate(r.startedAt)} · ${formatDuration(r.durationMs)}`),
					Object.entries(r.tags).map(([k, v]) => h("span", { class: "chip" }, `${k.replace(/([A-Z])/g, " $1").toLowerCase()}: ${v}`)),
					r.legacy ? h("span", { class: "chip" }, "legacy") : null),
				h("div", { class: "replay-players" }, r.players.map(p => h("span", { class: `replay-player${p.won ? " won" : ""}`, title: p.model ?? "" },
					`${providerDot(p.provider)} ${p.name}`, p.role ? h("small", {}, ` ${p.role}`) : null))),
				h("div", { class: "replay-result" }, r.reason),
				r.highlights.length ? h("div", { class: "chips" }, r.highlights.map(t => h("span", { class: "chip highlight" }, `⚡ ${t}`))) : null),
			h("div", { class: "replay-actions" },
				h("button", { class: `icon-btn${r.favorite ? " on" : ""}`, title: "Favorite", onclick: () => rate({ favorite: !r.favorite }) }, r.favorite ? "★" : "☆"),
				h("button", { class: `icon-btn${r.rating === 1 ? " on" : ""}`, title: "Good game", onclick: () => rate({ rating: r.rating === 1 ? 0 : 1 }) }, "👍"),
				h("button", { class: `icon-btn${r.rating === -1 ? " on" : ""}`, title: "Skip this one", onclick: () => rate({ rating: r.rating === -1 ? 0 : -1 }) }, "👎"),
				h("span", { class: "muted small" }, r.tokens ? `${formatTokens(r.tokens)} tok${cost ? ` · ${cost}` : ""}` : ""),
				h("button", { class: "secondary-btn", onclick: () => navigate(`#/replay/${r.id}`) }, "▶ Watch")));
		return el;
	}

	await load();
}

export async function mountReplay(root, { id, viewerKey, navigate }) {
	const { record, summary, cost } = await api.get(`/api/replays/${id}`);
	const viewer = parseViewer(viewerKey);
	const host = h("div", {});
	clear(root, h("div", { class: "page wide" },
		h("div", { class: "replay-header" },
			h("a", { href: "#/replays" }, "← Replays"),
			h("h2", {}, `${record.gameName} · ${formatDate(record.startedAt)}`),
			h("span", { class: "muted" }, `drama ${summary.drama}/100 · ${record.gameVersion === "legacy" ? "legacy record" : `seed ${record.seed}`}`)),
		host));

	const view = mountGameView(host, {
		mode: "replay",
		record,
		cost,
		players: record.seats,
		viewer,
		onViewerChange: key => navigate(`#/replay/${id}?viewer=${encodeURIComponent(key)}`),
	});

	// Highlights: jump straight to the good parts
	const moments = record.drama?.moments ?? [];
	view.side.append(h("div", { class: "side-card" },
		h("h3", {}, "⚡ Highlights"),
		moments.length ? moments.slice(0, 6).map(m => h("div", { class: "moment" },
			h("div", {}, h("strong", {}, m.title), h("span", { class: "muted" }, ` +${m.weight}`)),
			m.detail ? h("div", { class: "muted small" }, m.detail) : null,
			h("button", { class: "secondary-btn small", onclick: () => view.board.skipTo(m.seq) }, "Jump here"))) : h("p", { class: "muted" }, "A quiet game - no standout moments.")));

	// Recap
	const recapBox = h("div", { class: "side-card" });
	const renderRecap = recap => clear(recapBox, h("h3", {}, "🎙️ Recap"), recap
		? [h("p", {}, h("strong", {}, recap.headline)), h("p", {}, recap.summary),
			h("p", {}, "🏅 ", h("strong", {}, "MVP: "), recap.mvp), h("p", {}, "🎭 ", h("strong", {}, "Best bluff: "), recap.bestBluff),
			h("p", {}, "🤦 ", h("strong", {}, "Biggest blunder: "), recap.biggestBlunder), h("p", { class: "muted small" }, `by ${recap.model}`)]
		: [h("p", { class: "muted" }, "Have an AI commentator write up this game (one short API call)."),
			h("button", { class: "secondary-btn", onclick: async e => {
				e.currentTarget.disabled = true;
				e.currentTarget.textContent = "Writing…";
				try { renderRecap(await api.post(`/api/replays/${id}/recap`)); } catch (err) { toast(err.message, "error"); renderRecap(null); }
			} }, "✍️ Write a recap")]);
	renderRecap(record.recap);
	view.side.append(recapBox);

	// Voice track for videos / renderers: generated only when asked, from cached clips where possible
	const voiceBox = h("div", { class: "side-card" });
	const renderVoice = async () => {
		// The provider this browser plays voices with (picked next to 🔊 in the game view)
		const chosen = store.get("bp.voiceProvider", "");
		const { provider, label, billed, available, reason, manifest, estimate } = await api.get(`/api/replays/${id}/voice${chosen ? `?provider=${chosen}` : ""}`);
		const exportHint = h("p", { class: "muted small" }, "For a 3D renderer: ", h("code", {}, `npm run export -- ${id}`));
		const generate = text => h("button", { class: "secondary-btn", onclick: async e => {
			e.currentTarget.disabled = true;
			e.currentTarget.textContent = billed ? "Voicing…" : "Voicing on your GPU…";
			try { await api.post(`/api/replays/${id}/voice`, { provider }); renderVoice(); } catch (err) { toast(err.message, "error"); renderVoice(); }
		} }, text);
		const canMake = available || estimate.cached === estimate.lines;
		if (manifest) {
			const clips = Object.values(manifest.lines);
			const seconds = Math.round(clips.reduce((sum, c) => sum + c.durationMs, 0) / 1000);
			return clear(voiceBox, h("h3", {}, "🎙️ Voice track"),
				h("p", {}, `Ready: ${clips.length} clips, ${Math.floor(seconds / 60)}m ${seconds % 60}s of audio (${manifest.model}).`),
				manifest.provider !== provider && canMake ? generate(`Voice it with ${label} instead`) : null,
				exportHint);
		}
		const cost = billed
			? `${estimate.uncachedCharacters.toLocaleString()} new characters would be billed by ${label}.`
			: `${label} voices the rest free on your GPU.`;
		clear(voiceBox,
			h("h3", {}, "🎙️ Voice track"),
			h("p", { class: "muted" }, `${estimate.lines} spoken lines, ${estimate.characters.toLocaleString()} characters. ${estimate.cached} already voiced; ${cost}`),
			canMake ? generate("Generate voice track") : h("p", { class: "muted small" }, reason),
			exportHint);
	};
	view.side.append(voiceBox);
	renderVoice().catch(() => voiceBox.remove());

	// Rating, tags, export
	const tagsInput = h("input", { placeholder: "tags, comma separated", value: summary.userTags.join(", ") });
	view.side.append(h("div", { class: "side-card" },
		h("h3", {}, "🗂️ Keep it"),
		h("div", { class: "chips" },
			h("button", { class: `chip button${summary.favorite ? " on" : ""}`, onclick: async e => { summary.favorite = !summary.favorite; await api.post(`/api/replays/${id}/meta`, { favorite: summary.favorite }); e.target.classList.toggle("on", summary.favorite); } }, "★ Favorite"),
			h("button", { class: `chip button${summary.rating === 1 ? " on" : ""}`, onclick: async e => { summary.rating = summary.rating === 1 ? 0 : 1; await api.post(`/api/replays/${id}/meta`, { rating: summary.rating }); e.target.classList.toggle("on", summary.rating === 1); } }, "👍 Good game")),
		h("div", { class: "inline-form" }, tagsInput, h("button", { class: "secondary-btn small", onclick: async () => {
			await api.post(`/api/replays/${id}/meta`, { tags: tagsInput.value.split(",") });
			toast("Tags saved");
		} }, "Save")),
		h("p", {}, h("a", { href: `/api/replays/${id}/transcript?spoilers=false`, download: "" }, "⬇ Transcript (no spoilers)"), " · ",
			h("a", { href: `/api/replays/${id}/transcript?spoilers=true&plans=true`, download: "" }, "⬇ Full transcript"))));

	return view;
}
