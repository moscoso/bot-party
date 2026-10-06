// Small DOM and formatting helpers shared by every view

/** h("div", { class: "x", onclick }, child, "text", [more]) */
export function h(tag, attrs = {}, ...children) {
	const el = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs || {})) {
		if (value === undefined || value === null || value === false) continue;
		if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
		else if (key === "class") el.className = value;
		else if (key === "style" && typeof value === "object") Object.assign(el.style, value);
		else if (key === "dataset") Object.assign(el.dataset, value);
		else if (value === true) el.setAttribute(key, "");
		else el.setAttribute(key, value);
	}
	append(el, children);
	return el;
}

function append(el, children) {
	for (const child of children.flat(Infinity)) {
		if (child === undefined || child === null || child === false) continue;
		el.append(child instanceof Node ? child : document.createTextNode(String(child)));
	}
}

export function clear(el, ...children) {
	el.replaceChildren();
	append(el, children);
	return el;
}

export function formatDuration(ms) {
	const s = Math.round(ms / 1000);
	return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function formatTokens(n) {
	return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

export function formatUsd(usd) {
	return usd >= 1 ? `$${usd.toFixed(2)}` : usd > 0 ? `$${usd.toFixed(3)}` : "$0";
}

/** "~$0.120", plus the models that couldn't be priced so a partial total isn't mistaken for the whole bill */
export function formatCost(usd, unpriced = []) {
	const parts = usd > 0 ? [`~${formatUsd(usd)}`] : [];
	if (unpriced.length) parts.push(`${unpriced.join(", ")} not priced`);
	return parts.join(" + ");
}

export function formatDate(iso) {
	return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function percent(x) {
	return `${Math.round(x * 100)}%`;
}

/** Mirror of the server's visibility rule, for filtering replays by viewer */
export function canSee(viewer, visibility) {
	if (viewer.kind === "omniscient") return true;
	if (visibility.scope === "public") return true;
	return viewer.kind === "player" && visibility.scope === "players" && visibility.playerIds.includes(viewer.playerId);
}

export function parseViewer(value) {
	if (!value || value === "omniscient") return { kind: "omniscient" };
	if (value === "audience") return { kind: "audience" };
	if (value.startsWith("player:")) return { kind: "player", playerId: value.slice(7) };
	return { kind: "omniscient" };
}

export function viewerKey(viewer) {
	return viewer.kind === "player" ? `player:${viewer.playerId}` : viewer.kind;
}

export function toast(message, kind = "info") {
	let box = document.getElementById("toasts");
	if (!box) {
		box = h("div", { id: "toasts" });
		document.body.append(box);
	}
	const item = h("div", { class: `toast ${kind}` }, message);
	box.append(item);
	setTimeout(() => item.remove(), kind === "error" ? 7000 : 3500);
}

/** localStorage that never throws (private windows, blocked storage) */
export const store = {
	get(key, fallback) {
		try {
			const raw = localStorage.getItem(key);
			return raw === null ? fallback : JSON.parse(raw);
		} catch {
			return fallback;
		}
	},
	set(key, value) {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {
			// storage unavailable - preference just won't persist
		}
	},
};

const PROVIDER_EMOJI = { anthropic: "🟠", openai: "🟢", google: "🔵" };
export function providerDot(provider) {
	return PROVIDER_EMOJI[provider] ?? "👤";
}
