// Content: Spyfall location packs (custom, imported, AI-drafted), AI personalities, and voices.

import { api } from "./api.js";
import { clear, h, toast } from "./util.js";

export async function mountContent(root) {
	const locationsBox = h("div", {});
	const personalitiesBox = h("div", {});
	const voicesBox = h("div", {});
	clear(root, h("div", { class: "page" },
		h("h2", {}, "🧰 Content"),
		h("p", { class: "muted" }, "Custom content is saved in data/content and used by every game from now on."),
		h("div", { class: "analytics-grid two" }, locationsBox, personalitiesBox),
		voicesBox));
	await Promise.all([renderLocations(locationsBox), renderPersonalities(personalitiesBox), renderVoices(voicesBox)]);
}

// ---------------------------------------------------------------- voices (Qwen3-TTS)

const SAMPLE_LINE = "Somebody at this table is lying, and I intend to find out who.";
const preview = new Audio();

/** "Captain Bones" -> "captain_bones" (the voice server's id rule: a letter, then letters, digits, underscores) */
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").slice(0, 32);

const fileAsBase64 = file => new Promise((resolve, reject) => {
	const reader = new FileReader();
	reader.onload = () => resolve(String(reader.result).split(",")[1]);
	reader.onerror = () => reject(reader.error);
	reader.readAsDataURL(file);
});

/** Run a slow request from a button, showing that it's busy */
async function busy(button, label, work) {
	const text = button.textContent;
	button.disabled = true;
	button.textContent = label;
	try {
		return await work();
	} catch (err) {
		toast(err.message, "error");
	} finally {
		button.disabled = false;
		button.textContent = text;
	}
}

async function renderVoices(box) {
	const info = await api.get("/api/voices").catch(() => null);
	const qwen = info?.providers?.qwen;
	if (!qwen) return clear(box);
	const rerender = () => renderVoices(box);

	const listen = voice => e => busy(e.currentTarget, "…", async () => {
		const clip = await api.post("/api/voice/line", { text: SAMPLE_LINE, voice, provider: "qwen" });
		preview.src = clip.url;
		await preview.play();
	});
	const row = v => h("div", { class: "content-item" },
		h("div", {}, h("strong", {}, v.custom ? `★ ${v.name}` : v.name), h("span", { class: "muted" }, ` (${v.id})`),
			h("div", { class: "muted small" }, v.description ?? (v.custom ? "Custom voice" : ""))),
		h("div", { class: "item-actions" },
			h("button", { class: "icon-btn", title: "Listen", onclick: listen(v.id) }, "▶"),
			v.custom ? h("button", { class: "icon-btn", title: "Delete", onclick: async () => {
				if (!confirm(`Delete the voice "${v.name}"? Seats that use it go back to an automatic voice.`)) return;
				try { await api.del(`/api/voices/custom/${v.id}`); rerender(); } catch (err) { toast(err.message, "error"); }
			} }, "🗑") : null));

	// Design: describe a voice, listen, keep the one you like (each try is a new voice)
	const description = h("textarea", { rows: 2, placeholder: "Describe a voice, e.g. a gravelly old sea captain with a booming laugh and a slight Irish lilt" });
	const designText = h("input", { placeholder: `What it says while you audition it (optional)` });
	const kept = h("div", {});
	const design = h("button", { class: "secondary-btn", onclick: e => busy(e.currentTarget, "Designing…", async () => {
		const result = await api.post("/api/voices/design", { description: description.value, text: designText.value });
		preview.src = `data:audio/mpeg;base64,${result.audio}`;
		preview.play().catch(() => {});
		const name = h("input", { placeholder: "Name, e.g. Captain" });
		const id = h("input", { placeholder: "id", style: { width: "9rem" } });
		name.oninput = () => { id.value = slug(name.value); };
		clear(kept, h("div", { class: "inline-form" },
			h("button", { class: "icon-btn", title: "Listen again", onclick: () => { preview.currentTime = 0; preview.play(); } }, "▶"),
			name, id,
			h("button", { class: "start-btn", onclick: ev => busy(ev.currentTarget, "Saving…", async () => {
				await api.post("/api/voices/custom", { id: id.value, name: name.value, draft: result.draft });
				toast(`Saved the voice "${name.value || id.value}"`);
				rerender();
			}) }, "Keep this voice")),
			h("p", { class: "muted small" }, "Not quite? Design again: every try is a new voice."));
	}) }, "🎨 Design");

	// Clone: a short recording of someone who agreed to it
	const recording = h("input", { type: "file", accept: ".wav,.flac,.ogg,.mp3,audio/*" });
	const transcript = h("textarea", { rows: 2, placeholder: "What the recording says, word for word (gives the best likeness)" });
	const cloneName = h("input", { placeholder: "Name" });
	const cloneId = h("input", { placeholder: "id", style: { width: "9rem" } });
	cloneName.oninput = () => { cloneId.value = slug(cloneName.value); };
	const consent = h("input", { type: "checkbox" });
	const clone = h("button", { class: "secondary-btn", onclick: e => {
		if (!recording.files[0]) return toast("Pick a recording first");
		if (!consent.checked) return toast("Only clone your own voice or someone who agreed to it");
		return busy(e.currentTarget, "Cloning…", async () => {
			await api.post("/api/voices/custom", { id: cloneId.value, name: cloneName.value, audio: await fileAsBase64(recording.files[0]), transcript: transcript.value });
			toast(`Saved the voice "${cloneName.value || cloneId.value}"`);
			rerender();
		});
	} }, "🎙️ Clone");

	const custom = qwen.voices.filter(v => v.custom);
	const presets = qwen.voices.filter(v => !v.custom);
	clear(box, h("div", { class: "analytics-card" },
		h("h3", {}, "🎙️ Voices (Qwen3-TTS, on your GPU)"),
		qwen.available
			? h("p", { class: "muted" }, "Free and local. Pick voices per seat on the Play screen, and choose Qwen3-TTS next to 🔊 while watching.")
			: h("p", { class: "warning-text" }, `${qwen.reason}. See tts-server/README.md.`),
		h("div", { class: "analytics-grid two" },
			h("div", {},
				h("h4", {}, `Your voices (${custom.length})`),
				custom.length ? h("div", { class: "content-list" }, custom.map(row)) : h("p", { class: "muted" }, "None yet: design one or clone a recording."),
				h("h4", {}, "🎨 Design a voice"),
				h("div", { class: "inline-form column" }, description, designText, design, kept),
				h("h4", {}, "🎙️ Clone a recording"),
				h("p", { class: "muted small" }, "5-15 seconds of clear speech, one speaker, no music (WAV, FLAC, OGG or MP3)."),
				h("div", { class: "inline-form column" }, recording, transcript,
					h("div", { class: "inline-form" }, cloneName, cloneId),
					h("label", { class: "checkbox-setting" }, consent, h("span", {}, "This is my voice, or the speaker agreed to it being cloned")),
					clone)),
			h("div", {},
				h("h4", {}, `Built-in voices (${presets.length})`),
				h("p", { class: "muted small" }, "Ryan and Aiden are native English speakers; the others speak English with an accent."),
				h("div", { class: "content-list" }, presets.map(row))))));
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
