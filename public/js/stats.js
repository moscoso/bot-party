// Stats: overview, leaderboards with confidence ranges, and balance reports per game.

import { api, qs } from "./api.js";
import { clear, formatDuration, formatTokens, formatUsd, h, percent, store } from "./util.js";

export async function mountStats(root) {
	const games = await api.get("/api/games");
	const state = store.get("bp.stats", { game: "", by: "model" });
	const body = h("div", {});
	clear(root, h("div", { class: "page" },
		h("h2", {}, "📊 Stats"),
		h("div", { class: "filters" },
			h("select", { onchange: e => { state.game = e.target.value; store.set("bp.stats", state); load(); } },
				h("option", { value: "" }, "All games"), games.map(g => h("option", { value: g.id, selected: state.game === g.id }, g.name)))),
		body));

	async function load() {
		const [overview, board, balance] = await Promise.all([
			api.get(`/api/stats/overview${qs({ game: state.game })}`),
			api.get(`/api/stats/leaderboard${qs({ game: state.game, by: state.by })}`),
			state.game ? api.get(`/api/stats/balance${qs({ game: state.game })}`) : null,
		]);

		const tabs = [["model", "Model"], ["provider", "Provider"], ["personality", "Personality"], ["team", "Team"], ["role", "Role"]];
		clear(body,
			h("div", { class: "analytics-grid" },
				h("div", { class: "analytics-card" }, h("h3", {}, "Overview"),
					stat("Games", overview.games), stat("Tokens", formatTokens(overview.tokens)), stat("Est. cost", formatUsd(overview.costUsd))),
				Object.entries(overview.byGame).map(([, g]) => h("div", { class: "analytics-card" }, h("h3", {}, g.name),
					stat("Games", g.games), stat("Avg length", formatDuration(g.avgDurationMs)), stat("Avg drama", Math.round(g.avgDrama))))),
			h("div", { class: "analytics-card" },
				h("h3", {}, "Leaderboard"),
				h("div", { class: "chips" }, tabs.map(([key, label]) => h("button", { class: `chip button${state.by === key ? " on" : ""}`, onclick: () => { state.by = key; store.set("bp.stats", state); load(); } }, label))),
				h("p", { class: "muted small" }, "Ranked by the low end of the 95% range, so a 3-0 streak doesn't beat a solid 30-20. Each seat a player filled counts once."),
				winTable(board, "Who")),
			balance ? balanceSection(balance) : h("p", { class: "muted" }, "Pick a game to see its balance report."));
	}

	await load();
}

function stat(label, value) {
	return h("div", { class: "stat-row" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value" }, value));
}

function winTable(rows, label) {
	if (!rows.length) return h("p", { class: "muted" }, "No games yet.");
	return h("table", { class: "data-table" },
		h("thead", {}, h("tr", {}, h("th", {}, label), h("th", {}, "Games"), h("th", {}, "Wins"), h("th", {}, "Win rate"), h("th", {}, "95% range"))),
		h("tbody", {}, rows.map(r => h("tr", {},
			h("td", {}, r.key), h("td", {}, r.games), h("td", {}, r.wins),
			h("td", {}, h("div", { class: "rate" }, h("div", { class: "rate-range", style: { left: percent(r.low), width: percent(r.high - r.low) } }), h("div", { class: "rate-dot", style: { left: percent(r.winRate) } })), percent(r.winRate)),
			h("td", { class: "muted" }, `${percent(r.low)}-${percent(r.high)}`)))));
}

function balanceSection(balance) {
	return h("div", { class: "analytics-card" },
		h("h3", {}, "Balance"),
		h("p", { class: "muted small" }, `How often each side wins across ${balance.games} games. ⚠️ marks setups where one side wins far more often (5+ games).`),
		winTable(balance.teams, "Team"),
		Object.entries(balance.tags).map(([tag, rows]) => {
			const teams = [...new Set(rows.flatMap(r => Object.keys(r.wins)))];
			return h("div", {},
				h("h4", {}, `By ${tag}`),
				h("table", { class: "data-table" },
					h("thead", {}, h("tr", {}, h("th", {}, tag), h("th", {}, "Games"), teams.map(t => h("th", {}, `${t} wins`)))),
					h("tbody", {}, rows.map(r => h("tr", { class: r.flagged ? "flagged" : "" },
						h("td", {}, `${r.flagged ? "⚠️ " : ""}${r.value}`), h("td", {}, r.games),
						teams.map(t => h("td", {}, `${r.wins[t] ?? 0} (${percent((r.wins[t] ?? 0) / r.games)})`)))))));
		}));
}
