// App shell: hash routes for Play, a live game, Replays, a replay, Stats and Content.

import { api } from "./api.js";
import { mountContent } from "./content.js";
import { mountFaceSheet } from "./face-sheet.js";
import { mountGameView } from "./game-view.js";
import { mountLibrary, mountReplay } from "./replays.js";
import { mountSetup } from "./setup.js";
import { mountStats } from "./stats.js";
import { clear, h, parseViewer, toast } from "./util.js";

const app = document.getElementById("app");
let current = null;

const navigate = hash => {
	if (location.hash === hash) route();
	else location.hash = hash;
};

async function route() {
	current?.destroy?.();
	current = null;
	const [path, query = ""] = location.hash.replace(/^#/, "").split("?");
	const params = new URLSearchParams(query);
	const parts = path.split("/").filter(Boolean);
	document.querySelectorAll("nav a").forEach(a => a.classList.toggle("active", a.dataset.section === (parts[0] === "replay" ? "replays" : parts[0] === "play" ? "" : parts[0] ?? "")));

	try {
		if (parts[0] === "play" && parts[1]) {
			const info = await api.get(`/api/sessions/${parts[1]}`).catch(() => {
				throw new Error("That game isn't running anymore. Live games end when the server restarts; finished games are saved in Replays.");
			});
			const view = h("div", { class: "page wide" },
				h("div", { class: "replay-header" }, h("a", { href: "#/" }, "← Play"), h("h2", {}, info.gameName), h("span", { class: "muted" }, info.seats.map(s => s.name).join(" · "))));
			const host = h("div", {});
			view.append(host);
			clear(app, view);
			current = mountGameView(host, {
				mode: "live",
				sessionId: info.id,
				players: info.seats,
				viewer: parseViewer(params.get("viewer")),
				onViewerChange: key => navigate(`#/play/${info.id}?viewer=${encodeURIComponent(key)}`),
			});
		} else if (parts[0] === "replays") {
			await mountLibrary(app, { navigate });
		} else if (parts[0] === "replay" && parts[1]) {
			current = await mountReplay(app, { id: parts[1], viewerKey: params.get("viewer"), navigate });
		} else if (parts[0] === "stats") {
			await mountStats(app);
		} else if (parts[0] === "content") {
			await mountContent(app);
		} else if (parts[0] === "faces") {
			current = mountFaceSheet(app);
		} else {
			await mountSetup(app, { navigate });
		}
	} catch (err) {
		clear(app, h("div", { class: "page" }, h("h2", {}, "Hmm."), h("p", {}, err.message), h("a", { href: "#/" }, "← Back to Play")));
	}
}

async function showProviderBanner() {
	const banner = document.getElementById("providerStatusBanner");
	try {
		const health = await api.get("/api/health");
		const missing = Object.values(health.providers).filter(p => !p.configured).map(p => p.displayName);
		if (!health.ok) {
			banner.className = "provider-status-banner warning";
			banner.textContent = "⚠️ No AI provider API keys found. Add at least one key to .env and restart the server.";
			banner.hidden = false;
		} else if (missing.length) {
			banner.className = "provider-status-banner warning";
			banner.textContent = `⚠️ No API key for: ${missing.join(", ")}. Those seats are disabled.`;
			banner.hidden = false;
		}
	} catch {
		toast("Can't reach the server", "error");
	}
}

window.addEventListener("hashchange", route);
showProviderBanner();
route();
