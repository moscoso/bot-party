// Form for a human player's decision, built from the decision's field spec.

import { api } from "./api.js";
import { h, clear } from "./util.js";

export function renderDecision(container, sessionId, data, onDone) {
	const values = {};
	const error = h("div", { class: "form-error" });
	const submit = h("button", { class: "start-btn", type: "submit" }, "Send");

	const fields = data.fields.map(field => {
		if (field.type === "choice") {
			const buttons = field.options.map(option => h("button", {
				type: "button",
				class: "choice-btn",
				onclick: () => {
					values[field.name] = option.value;
					buttons.forEach(b => b.classList.toggle("selected", b === buttonFor(option)));
					error.textContent = "";
				},
			}, option.label ?? option.value));
			const buttonFor = option => buttons[field.options.indexOf(option)];
			return h("div", { class: "decision-field" }, h("label", {}, field.label), h("div", { class: "choice-grid" }, buttons));
		}
		const words = field.maxWords ? ` (max ${field.maxWords} words)` : "";
		const input = h("textarea", {
			rows: field.maxWords && field.maxWords > 30 ? 4 : 2,
			placeholder: (field.hint ?? field.label) + words,
			oninput: e => { values[field.name] = e.target.value; error.textContent = ""; },
		});
		return h("div", { class: "decision-field" }, h("label", {}, field.label), input);
	});

	const form = h("form", {
		class: "decision-form",
		onsubmit: async e => {
			e.preventDefault();
			const missing = data.fields.find(f => !f.optional && !(values[f.name] ?? "").trim());
			if (missing) {
				error.textContent = `Fill in "${missing.label}" first`;
				return;
			}
			submit.disabled = true;
			try {
				await api.post(`/api/sessions/${sessionId}/decisions/${data.decisionId}`, { values });
				onDone();
			} catch (err) {
				error.textContent = err.message;
				submit.disabled = false;
			}
		},
	},
		h("div", { class: "decision-title" }, `👉 ${data.title}`),
		h("div", { class: "decision-prompt" }, data.prompt),
		fields,
		error,
		submit,
	);
	clear(container, form);
	container.hidden = false;
	form.querySelector("textarea, .choice-btn")?.focus();
}
