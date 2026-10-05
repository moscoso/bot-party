// Content: Spyfall location packs (custom, imported, AI-drafted) and AI personalities.

import { api } from "./api.js";
import { clear, h, toast } from "./util.js";

export async function mountContent(root) {
	const locationsBox = h("div", {});
	const personalitiesBox = h("div", {});
	clear(root, h("div", { class: "page" },
		h("h2", {}, "🧰 Content"),
		h("p", { class: "muted" }, "Custom content is saved in data/content and used by every game from now on."),
		h("div", { class: "analytics-grid two" }, locationsBox, personalitiesBox)));
	await Promise.all([renderLocations(locationsBox), renderPersonalities(personalitiesBox)]);
}

async function renderLocations(box) {
	const data = await api.get("/api/content/spyfall/locations");
	const name = h("input", { placeholder: "Location name, e.g. Moon Base" });
	const roles = h("textarea", { rows: 2, placeholder: "Roles, comma separated (at least 3, ideally 7)" });
	const theme = h("input", { placeholder: "Theme, e.g. medieval fantasy" });
	const count = h("input", { type: "number", min: 1, max: 12, value: 5, style: { width: "4rem" } });
	const drafts = h("div", { class: "drafts" });
	const file = h("input", { type: "file", accept: ".json", hidden: true, onchange: async e => {
		const f = e.target.files[0];
		if (!f) return;
		try {
			await api.post("/api/content/spyfall/locations", JSON.parse(await f.text()));
			toast("Locations imported");
			renderLocations(box);
		} catch (err) {
			toast(`Import failed: ${err.message}`, "error");
		}
	} });

	const save = async packs => {
		try {
			await api.post("/api/content/spyfall/locations", packs);
			toast(`Saved ${packs.length} location${packs.length === 1 ? "" : "s"}`);
			renderLocations(box);
		} catch (err) {
			toast(err.message, "error");
		}
	};

	clear(box, h("div", { class: "analytics-card" },
		h("h3", {}, `📍 Spyfall locations (${data.builtIn.length} built-in, ${data.custom.length} custom)`),
		data.custom.length ? h("div", { class: "content-list" }, data.custom.map(p => h("div", { class: "content-item" },
			h("div", {}, h("strong", {}, p.location), h("div", { class: "muted small" }, p.roles.join(", "))),
			h("button", { class: "icon-btn", title: "Delete", onclick: async () => {
				if (!confirm(`Delete "${p.location}"?`)) return;
				await api.del(`/api/content/spyfall/locations/${encodeURIComponent(p.location)}`);
				renderLocations(box);
			} }, "🗑")))) : h("p", { class: "muted" }, "No custom locations yet."),
		h("h4", {}, "Add one"),
		h("div", { class: "inline-form column" }, name, roles, h("button", { class: "secondary-btn", onclick: () => save([{ location: name.value, roles: roles.value.split(",").map(r => r.trim()).filter(Boolean) }]) }, "Add location")),
		h("h4", {}, "✨ Draft a themed pack with AI"),
		h("div", { class: "inline-form" }, theme, count, h("button", { class: "secondary-btn", onclick: async e => {
			const btn = e.currentTarget;
			btn.disabled = true;
			btn.textContent = "Drafting…";
			try {
				const packs = await api.post("/api/content/spyfall/locations/draft", { theme: theme.value, count: Number(count.value) });
				const checks = packs.map(() => h("input", { type: "checkbox", checked: true }));
				clear(drafts, packs.length ? [
					packs.map((p, i) => h("label", { class: "content-item" }, checks[i], h("div", {}, h("strong", {}, p.location), h("div", { class: "muted small" }, p.roles.join(", "))))),
					h("button", { class: "start-btn", onclick: () => save(packs.filter((_, i) => checks[i].checked)) }, "Save selected"),
				] : h("p", { class: "muted" }, "No usable drafts came back - try another theme."));
			} catch (err) {
				toast(err.message, "error");
			} finally {
				btn.disabled = false;
				btn.textContent = "Draft";
			}
		} }, "Draft")),
		drafts,
		h("div", { class: "location-controls" },
			h("button", { class: "secondary-btn", onclick: () => file.click() }, "Import JSON"), file,
			h("a", { class: "secondary-btn", href: "/api/content/spyfall/locations/export", download: "" }, "Export custom")),
		h("details", {}, h("summary", {}, "Built-in locations"), h("div", { class: "muted small" }, data.builtIn.map(p => p.location).join(" · ")))));
}

async function renderPersonalities(box) {
	const list = await api.get("/api/personalities");
	const fields = {
		id: h("input", { placeholder: "id (e.g. pirate)" }),
		name: h("input", { placeholder: "Display name" }),
		description: h("input", { placeholder: "Short description" }),
		style: h("input", { placeholder: "Style: how they talk" }),
		questioning: h("input", { placeholder: "When asking / probing" }),
		answering: h("input", { placeholder: "When answering / claiming" }),
		suspicion: h("input", { placeholder: "How suspicious they are" }),
		decisions: h("input", { placeholder: "How they make decisions" }),
	};
	clear(box, h("div", { class: "analytics-card" },
		h("h3", {}, "🎭 Personalities"),
		h("div", { class: "content-list" }, list.map(p => h("div", { class: "content-item" },
			h("div", {}, h("strong", {}, p.name), h("span", { class: "muted" }, ` (${p.id})`), h("div", { class: "muted small" }, p.description)),
			p.builtIn ? h("span", { class: "chip" }, "built-in") : h("button", { class: "icon-btn", title: "Delete", onclick: async () => {
				await api.del(`/api/personalities/${p.id}`);
				renderPersonalities(box);
			} }, "🗑")))),
		h("h4", {}, "Create one"),
		h("div", { class: "inline-form column" }, Object.values(fields), h("button", { class: "secondary-btn", onclick: async () => {
			try {
				await api.post("/api/personalities", {
					id: fields.id.value.trim().toLowerCase(),
					name: fields.name.value,
					description: fields.description.value,
					traits: { style: fields.style.value, questioning: fields.questioning.value, answering: fields.answering.value, suspicion: fields.suspicion.value, decisions: fields.decisions.value },
				});
				toast("Personality saved");
				renderPersonalities(box);
			} catch (err) {
				toast(err.message, "error");
			}
		} }, "Save personality"))));
}
