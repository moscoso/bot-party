// Code-drawn 2D characters: a head-and-shoulders portrait whose expression (tone), mouth shape (visemes),
// gaze, blinks and head turn are all numbers, blended smoothly every frame. A design is plain data, so every
// feature can be customised; designFor(seat) gives each provider and personality a default look.

const NS = "http://www.w3.org/2000/svg";
let faceCount = 0;

function s(tag, attrs = {}, ...children) {
	const el = document.createElementNS(NS, tag);
	for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) el.setAttribute(key, value);
	for (const child of children.flat()) if (child) el.append(child);
	return el;
}

// ---------------------------------------------------------------- colour helpers

const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const hex = c => "#" + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** amount -1..1: darker..lighter */
export const shade = (color, amount) => hex(rgb(color).map(v => amount < 0 ? v * (1 + amount) : v + (255 - v) * amount));

function seeded(text) {
	let h = 2166136261;
	for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
	return () => {
		h = Math.imul(h ^ (h >>> 15), 2246822507);
		h = Math.imul(h ^ (h >>> 13), 3266489909);
		return ((h ^= h >>> 16) >>> 0) / 4294967296;
	};
}

// ---------------------------------------------------------------- designs

export const SKIN = ["#F8DCC8", "#EFC3A4", "#DDA47F", "#C08560", "#965F41", "#6B4130"];
export const HAIR_COLORS = ["#2A2630", "#4B3022", "#8A4B2A", "#D2A05A", "#E9E3D8", "#7F5CF0", "#E2577A"];
export const HAIR = ["swoop", "tuft", "bob", "curly", "bun", "none"];
export const HEADS = ["round", "egg", "wide", "squircle"];
export const ACCESSORIES = ["none", "glasses", "headset", "antenna", "beanie", "headband", "party-hat"];

const PROVIDER_LOOK = {
	anthropic: { outfit: "#D97757", accent: "#F4B08F", iris: "#B5652F" },
	openai: { outfit: "#12A37F", accent: "#7FE3C3", iris: "#2F7A5E" },
	google: { outfit: "#4F6BFF", accent: "#A98BFF", iris: "#3B55C8" },
	human: { outfit: "#6B7A90", accent: "#C9D3E0", iris: "#5A4632" },
};

const PERSONALITY_ACCESSORY = { analytical: "glasses", aggressive: "headband", comedic: "party-hat", paranoid: "beanie", social: "none", quiet: "none" };

/** A default look for a seat: provider colours, personality accessory, and seeded variety so twins differ */
export function designFor(seat = {}) {
	const rand = seeded(seat.id ?? seat.name ?? "player");
	const pick = list => list[Math.floor(rand() * list.length)];
	const look = PROVIDER_LOOK[seat.kind === "human" ? "human" : seat.provider] ?? PROVIDER_LOOK.human;
	return {
		species: "toon",
		head: pick(["round", "round", "egg", "wide"]),
		skin: pick(SKIN),
		hair: { style: pick(["swoop", "tuft", "bob", "curly", "bun"]), color: pick(HAIR_COLORS.slice(0, 5)) },
		eyes: { color: look.iris, size: 0.95 + rand() * 0.15, spacing: 0.95 + rand() * 0.1 },
		outfit: { color: look.outfit, accent: look.accent },
		accessory: PERSONALITY_ACCESSORY[seat.personality] ?? (seat.kind === "human" ? "none" : pick(["none", "headset", "antenna", "none"])),
		blush: seat.personality === "social" ? 0.35 : 0.15,
	};
}

// ---------------------------------------------------------------- expressions

const NEUTRAL = {
	eyeL: 1, eyeR: 1, lid: 0, pupil: 1, browL: 0, browR: 0, browInL: 0, browInR: 0, browCurve: 0.3,
	smile: 0.12, asym: 0, mouthOpen: 0, mouthWidth: 1, mouthRound: 0, teeth: 0, blush: 0,
	sweat: 0, sparkle: 0, vein: 0, tintGreen: 0, tintRed: 0, tilt: 0, headY: 0,
};

/** Each tone as offsets from neutral (same vocabulary as the server's tones and MetaHuman's moods) */
export const EXPRESSIONS = {
	neutral: {},
	happy: { smile: 0.75, eyeL: 0.85, eyeR: 0.85, lid: 0.35, browL: 0.2, browR: 0.2, blush: 0.45, mouthOpen: 0.12, teeth: 0.6 },
	confident: { smile: 0.5, asym: 0.55, eyeL: 0.78, eyeR: 0.82, lid: 0.15, browR: 0.45, browInL: 0.15, tilt: -3, headY: -2 },
	excited: { smile: 0.95, mouthOpen: 0.42, teeth: 1, eyeL: 1.12, eyeR: 1.12, pupil: 1.18, browL: 0.65, browR: 0.65, blush: 0.6, sparkle: 1, headY: -3 },
	playful: { smile: 0.65, asym: 0.35, eyeL: 0.62, eyeR: 0.98, lid: 0.3, browL: 0.45, browR: 0.1, blush: 0.4, tilt: -7 },
	sad: { smile: -0.6, mouthWidth: 0.85, eyeL: 0.82, eyeR: 0.82, pupil: 1.12, browInL: -0.75, browInR: -0.75, browL: -0.1, browR: -0.1, browCurve: -0.1, tilt: -4, headY: 4 },
	bored: { smile: -0.12, mouthWidth: 0.9, eyeL: 0.5, eyeR: 0.52, browL: -0.25, browR: -0.25, browCurve: 0, tilt: 6, headY: 3 },
	fear: { eyeL: 1.2, eyeR: 1.2, pupil: 0.72, browL: 0.7, browR: 0.7, browInL: -0.6, browInR: -0.6, smile: -0.45, mouthOpen: 0.22, mouthWidth: 0.85, teeth: 0.8, sweat: 1, headY: 2 },
	confused: { browL: 0.65, browR: -0.3, browInR: 0.2, eyeL: 1.05, eyeR: 0.86, smile: -0.15, asym: -0.45, mouthWidth: 0.85, tilt: 9, sweat: 0.4 },
	disgust: { smile: -0.4, asym: 0.45, eyeL: 0.66, eyeR: 0.72, lid: 0.3, browL: -0.35, browR: -0.35, browInL: 0.45, browInR: 0.45, tintGreen: 0.22, tilt: -5, headY: -2, teeth: 0.5, mouthOpen: 0.08 },
	anger: { browInL: 0.95, browInR: 0.95, browL: -0.25, browR: -0.25, browCurve: -0.2, eyeL: 0.82, eyeR: 0.82, lid: 0.2, pupil: 0.85, smile: -0.55, mouthWidth: 1.05, mouthOpen: 0.12, teeth: 1, vein: 1, tintRed: 0.16 },
	surprise: { eyeL: 1.3, eyeR: 1.3, pupil: 0.8, browL: 1, browR: 1, browCurve: 0.6, mouthOpen: 0.7, mouthWidth: 0.7, mouthRound: 0.8, smile: 0, headY: -3 },
};

/** Mouth shapes while talking (Rhubarb's set): open, width, roundness, teeth */
export const VISEMES = {
	X: { mouthOpen: 0, mouthWidth: 1, mouthRound: 0, teeth: 0 },
	A: { mouthOpen: 0, mouthWidth: 0.9, mouthRound: 0, teeth: 0 },
	B: { mouthOpen: 0.22, mouthWidth: 1.05, mouthRound: 0, teeth: 1 },
	C: { mouthOpen: 0.5, mouthWidth: 1, mouthRound: 0.1, teeth: 0.8 },
	D: { mouthOpen: 0.85, mouthWidth: 1.08, mouthRound: 0.15, teeth: 0.7 },
	E: { mouthOpen: 0.55, mouthWidth: 0.78, mouthRound: 0.6, teeth: 0.4 },
	F: { mouthOpen: 0.3, mouthWidth: 0.55, mouthRound: 1, teeth: 0 },
	G: { mouthOpen: 0.14, mouthWidth: 0.95, mouthRound: 0, teeth: 1 },
	H: { mouthOpen: 0.42, mouthWidth: 0.95, mouthRound: 0.1, teeth: 0.8 },
};

// ---------------------------------------------------------------- geometry (viewBox 240 x 260, head centre 120,112)

const HX = 120, HY = 112;
const ellipseD = (cx, cy, rx, ry) => `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${rx * 2},0a${rx},${ry} 0 1,0 ${-rx * 2},0Z`;
const roundRectD = (x, y, w, h, r) => `M${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}V${y + r}Q${x},${y} ${x + r},${y}Z`;

const HEAD_SHAPES = {
	round: { d: ellipseD(HX, HY, 72, 74), top: 38, half: 72 },
	egg: { d: `M${HX},${HY - 78}C${HX + 46},${HY - 78} ${HX + 66},${HY - 40} ${HX + 66},${HY + 2}C${HX + 66},${HY + 50} ${HX + 40},${HY + 78} ${HX},${HY + 78}C${HX - 40},${HY + 78} ${HX - 66},${HY + 50} ${HX - 66},${HY + 2}C${HX - 66},${HY - 40} ${HX - 46},${HY - 78} ${HX},${HY - 78}Z`, top: 34, half: 66 },
	wide: { d: ellipseD(HX, HY + 4, 80, 70), top: 46, half: 80 },
	squircle: { d: roundRectD(HX - 72, HY - 72, 144, 146, 54), top: 40, half: 72 },
};

const HAIR_SHAPES = {
	swoop: {
		front: "M50,108C44,62 84,30 128,34C170,38 196,66 191,108C182,86 165,70 140,70C118,70 100,62 88,52C82,74 66,92 50,108Z",
	},
	tuft: {
		front: "M52,100C50,60 82,40 120,40C158,40 190,60 188,100C178,80 152,68 120,68C88,68 62,80 52,100Z",
		extra: "M102,44C100,30 104,18 112,10C112,24 118,32 122,42ZM118,42C120,26 128,16 140,12C134,24 134,34 136,44ZM96,48C88,40 80,36 70,36C80,30 92,32 102,42Z",
	},
	bob: {
		back: "M44,110C40,52 86,26 120,26C154,26 200,52 196,110L198,174C190,186 172,186 168,172L168,120L72,120L72,172C68,186 50,186 42,174Z",
		front: "M52,102C54,62 86,42 120,42C154,42 186,62 188,102C172,90 150,84 120,86C90,84 68,90 52,102Z",
	},
	curly: {
		front: "M52,104C40,96 38,76 52,68C48,50 64,38 80,42C86,26 106,22 118,32C130,20 152,24 158,40C176,36 192,50 188,68C202,76 200,96 188,104C176,88 156,80 120,80C84,80 64,88 52,104Z",
	},
	bun: {
		back: ellipseD(HX, 30, 24, 22),
		front: "M52,100C50,58 84,38 120,38C156,38 190,58 188,100C174,84 150,74 120,74C90,74 66,84 52,100Z",
	},
	none: {},
};

/** Mouth outline for the current params: corners, upper and lower lip curves */
function mouthD(p, w) {
	const cx = HX, cy = 156;
	const half = 21 * w * p.mouthWidth * (1 - 0.32 * p.mouthRound);
	const lift = p.smile * 8;
	const ly = cy - lift + p.asym * 2, ry = cy - lift - p.asym * 5;
	const open = p.mouthOpen * 26;
	const upper = cy + p.smile * 5 - open * 0.18 - p.mouthRound * open * 0.2;
	const lower = cy + p.smile * 9 + open + p.mouthRound * open * 0.15;
	const pinch = p.mouthRound * 6;
	return {
		d: `M${cx - half},${ly}C${cx - half * 0.55},${upper - pinch * 0.3} ${cx + half * 0.55},${upper - pinch * 0.3} ${cx + half},${ry}C${cx + half * 0.6},${lower + pinch * 0.2} ${cx - half * 0.6},${lower + pinch * 0.2} ${cx - half},${ly}Z`,
		upper, lower, half, open,
	};
}

// ---------------------------------------------------------------- the face

const ticking = new Set();
function tick(now) {
	ticking.forEach(face => face.update(now));
	if (ticking.size) requestAnimationFrame(tick);
}

export class Face {
	constructor(design = designFor(), { animate = true } = {}) {
		this.design = design;
		this.id = `face${++faceCount}`;
		this.target = { ...NEUTRAL };
		this.current = { ...NEUTRAL };
		this.tone = "neutral";
		this.look = { x: 0, y: 0, turn: 0 };
		this.speech = null;
		this.eyesClosed = false;
		this.blinkUntil = 0;
		this.nextBlink = performance.now() + 1500 + Math.random() * 3000;
		this.nextGlance = 0;
		this.idleLook = { x: 0, y: 0 };
		this.last = performance.now();
		this.build();
		this.render(this.current);
		if (animate) this.start();
	}

	// ---------------------------------------------------------------- public controls

	setTone(tone) {
		this.tone = EXPRESSIONS[tone] ? tone : "neutral";
		this.target = { ...NEUTRAL, ...EXPRESSIONS[this.tone] };
		this.poke();
	}

	/** Draw now if the animation loop has stalled (a hidden tab), so state changes still show */
	poke() {
		const now = performance.now();
		if (now - this.last > 250) this.update(now);
	}

	/** Show a tone for a moment, then go back */
	flash(tone, ms = 2200) {
		const previous = this.tone;
		this.setTone(tone);
		clearTimeout(this.flashTimer);
		this.flashTimer = setTimeout(() => this.setTone(previous), ms);
	}

	/** Gaze: x -1 (their right) .. 1, turn = how far the head follows */
	lookAt(x, y = 0) {
		this.look = { x: Math.max(-1, Math.min(1, x)), y, turn: Math.max(-1, Math.min(1, x)) * 0.7 };
		this.poke();
	}

	lookAhead() {
		this.look = { x: 0, y: 0, turn: 0 };
		this.poke();
	}

	/** Play mouth shapes [{shape, start, end}] (ms) from startedAt (performance.now() time) */
	speak(visemes, startedAt = performance.now()) {
		this.speech = { visemes, startedAt, end: startedAt + (visemes.at(-1)?.end ?? 0) };
	}

	stopSpeaking() {
		this.speech = null;
	}

	setEyesClosed(closed) {
		this.eyesClosed = closed;
		this.poke();
	}

	start() {
		const wasIdle = ticking.size === 0;
		ticking.add(this);
		if (wasIdle) requestAnimationFrame(tick);
	}

	destroy() {
		ticking.delete(this);
		clearTimeout(this.flashTimer);
	}

	/** Jump straight to the target (for static portraits) */
	snap(extra = {}) {
		this.current = { ...this.target, ...extra };
		this.render(this.current, extra);
	}

	// ---------------------------------------------------------------- animation

	update(now) {
		// After a stall (hidden tab), jump to the current state instead of easing from a stale one
		const stalled = now - this.last > 250;
		const dt = stalled ? 10 : Math.min(0.1, (now - this.last) / 1000);
		this.last = now;
		const t = now / 1000;

		// Mouth: the viseme for this moment while speaking, else the tone's resting mouth
		const goal = { ...this.target };
		let talking = 0;
		if (this.speech) {
			const elapsed = now - this.speech.startedAt;
			if (elapsed > (this.speech.visemes.at(-1)?.end ?? 0) + 150) this.speech = null;
			else {
				const v = this.speech.visemes.find(x => elapsed >= x.start && elapsed < x.end);
				const shape = VISEMES[v?.shape ?? "X"];
				const restOpen = this.target.mouthOpen * 0.4;
				goal.mouthOpen = Math.max(shape.mouthOpen, restOpen);
				goal.mouthWidth = shape.mouthWidth * (0.85 + 0.15 * this.target.mouthWidth);
				goal.mouthRound = shape.mouthRound;
				goal.teeth = Math.max(shape.teeth, this.target.teeth * 0.5);
				talking = 1;
			}
		}

		// Blinks (and closed eyes at night)
		if (now > this.nextBlink) {
			this.blinkUntil = now + 130;
			this.nextBlink = now + 2200 + Math.random() * 4200 + (Math.random() < 0.15 ? -1900 : 0);
		}
		const blink = this.eyesClosed ? 1 : now < this.blinkUntil ? 1 : 0;

		// Idle glances when not looking at anyone in particular
		if (now > this.nextGlance) {
			this.idleLook = { x: (Math.random() - 0.5) * 0.5, y: (Math.random() - 0.5) * 0.3 };
			this.nextGlance = now + 1200 + Math.random() * 2600;
		}
		const lookX = this.look.turn ? this.look.x : this.look.x + this.idleLook.x;
		const lookY = this.look.y + (this.look.turn ? 0 : this.idleLook.y);

		const fast = 1 - Math.exp(-dt * 28), slow = 1 - Math.exp(-dt * 7), eyes = 1 - Math.exp(-dt * 40);
		const c = this.current;
		for (const key of Object.keys(goal)) {
			const rate = key.startsWith("mouth") || key === "teeth" ? fast : slow;
			c[key] += (goal[key] - c[key]) * rate;
		}
		c.blink = (c.blink ?? 0) + (blink - (c.blink ?? 0)) * eyes;
		c.lookX = (c.lookX ?? 0) + (lookX - (c.lookX ?? 0)) * slow;
		c.lookY = (c.lookY ?? 0) + (lookY - (c.lookY ?? 0)) * slow;
		c.turn = (c.turn ?? 0) + (this.look.turn - (c.turn ?? 0)) * (1 - Math.exp(-dt * 5));
		c.breath = Math.sin(t * 1.7) * 1.1;
		c.sway = Math.sin(t * 0.9 + this.id.length) * 1.2 + (talking ? Math.sin(t * 7.3) * c.mouthOpen * 2.2 : 0);
		c.antenna = Math.sin(t * 3.1) * 4 + (talking ? Math.sin(t * 11) * 6 * c.mouthOpen : 0);
		this.render(c);
	}

	// ---------------------------------------------------------------- drawing

	build() {
		const d = this.design, id = this.id;
		const skin = d.species === "bot" ? "#D7DDE6" : d.skin;
		const hairColor = d.hair?.color ?? "#2A2630";
		const head = HEAD_SHAPES[d.head] ?? HEAD_SHAPES.round;
		this.head = head;

		// The skin gradient is in head space (not each shape's own box), so eyelids drawn over the eyes blend in
		const defs = s("defs", {},
			s("radialGradient", { id: `${id}-skin`, gradientUnits: "userSpaceOnUse", cx: String(HX - 17), cy: String(HY - 30), r: "118" },
				s("stop", { offset: "0%", "stop-color": shade(skin, 0.22) }),
				s("stop", { offset: "55%", "stop-color": skin }),
				s("stop", { offset: "100%", "stop-color": shade(skin, -0.16) })),
			s("linearGradient", { id: `${id}-hair`, x1: "0", y1: "0", x2: "0.4", y2: "1" },
				s("stop", { offset: "0%", "stop-color": shade(hairColor, 0.28) }),
				s("stop", { offset: "45%", "stop-color": hairColor }),
				s("stop", { offset: "100%", "stop-color": shade(hairColor, -0.3) })),
			s("linearGradient", { id: `${id}-outfit`, x1: "0", y1: "0", x2: "0", y2: "1" },
				s("stop", { offset: "0%", "stop-color": shade(d.outfit.color, 0.18) }),
				s("stop", { offset: "100%", "stop-color": shade(d.outfit.color, -0.22) })),
			s("radialGradient", { id: `${id}-iris`, cx: "50%", cy: "40%", r: "60%" },
				s("stop", { offset: "0%", "stop-color": shade(d.eyes.color, 0.35) }),
				s("stop", { offset: "70%", "stop-color": d.eyes.color }),
				s("stop", { offset: "100%", "stop-color": shade(d.eyes.color, -0.45) })),
			s("radialGradient", { id: `${id}-glow`, cx: "50%", cy: "50%", r: "50%" },
				s("stop", { offset: "0%", "stop-color": "#ffffff", "stop-opacity": "0.9" }),
				s("stop", { offset: "100%", "stop-color": d.outfit.accent, "stop-opacity": "0" })),
			s("filter", { id: `${id}-soft`, x: "-50%", y: "-50%", width: "200%", height: "200%" }, s("feGaussianBlur", { stdDeviation: "4" })),
			s("filter", { id: `${id}-shadow`, x: "-30%", y: "-30%", width: "160%", height: "160%" },
				s("feDropShadow", { dx: "0", dy: "4", stdDeviation: "5", "flood-color": "#000", "flood-opacity": "0.28" })),
			s("clipPath", { id: `${id}-headclip` }, s("path", { d: head.d })),
			// Eyeball outlines never change shape (Chrome doesn't always repaint content whose clip changes); lids do the blinking
			[-1, 1].map(side => s("clipPath", { id: `${id}-eye${side}` }, s("ellipse", { ...this.eyeBall(side) }))),
			// The mouth does change shape, so it alternates between two clips: switching the reference forces a repaint
			this.mouthClips = ["A", "B"].map(k => s("clipPath", { id: `${id}-mouth${k}` }, s("path"))),
		);

		const outline = shade(skin, -0.42);
		const hair = HAIR_SHAPES[d.hair?.style] ?? HAIR_SHAPES.none;

		// Body
		const body = s("g", {},
			s("path", { d: "M34,262C34,214 76,196 120,196C164,196 206,214 206,262Z", fill: `url(#${id}-outfit)`, stroke: shade(d.outfit.color, -0.35), "stroke-width": "2" }),
			s("path", { d: "M92,198Q120,222 148,198", fill: "none", stroke: shade(d.outfit.color, -0.3), "stroke-width": "4", "stroke-linecap": "round" }),
			s("circle", { cx: "160", cy: "228", r: "7", fill: d.outfit.accent, stroke: shade(d.outfit.accent, -0.3), "stroke-width": "1.5" }),
			s("rect", { x: "104", y: "168", width: "32", height: "34", rx: "12", fill: shade(skin, -0.12) }),
		);

		// Head
		this.features = s("g");
		this.hairFront = s("g");
		this.fx = s("g");
		this.headGroup = s("g", { filter: `url(#${id}-shadow)` });
		const ears = d.species === "bot"
			? s("g", {}, s("rect", { x: String(HX - head.half - 12), y: "100", width: "16", height: "34", rx: "6", fill: "#9AA6B6" }), s("rect", { x: String(HX + head.half - 4), y: "100", width: "16", height: "34", rx: "6", fill: "#9AA6B6" }))
			: s("g", {},
				s("ellipse", { cx: String(HX - head.half + 2), cy: "122", rx: "12", ry: "16", fill: skin, stroke: outline, "stroke-width": "2", "stroke-opacity": "0.5" }),
				s("ellipse", { cx: String(HX + head.half - 2), cy: "122", rx: "12", ry: "16", fill: skin, stroke: outline, "stroke-width": "2", "stroke-opacity": "0.5" }));
		this.earsGroup = ears;

		this.tintGreen = s("path", { d: head.d, fill: "#7BC67B", opacity: "0", "pointer-events": "none" });
		this.tintRed = s("path", { d: head.d, fill: "#FF5A4E", opacity: "0", "pointer-events": "none" });

		this.headGroup.append(
			hair.back ? s("path", { d: hair.back, fill: `url(#${id}-hair)` }) : null,
			ears,
			s("path", { d: head.d, fill: `url(#${id}-skin)`, stroke: outline, "stroke-width": "2.5", "stroke-opacity": "0.55" }),
			d.species === "bot" ? s("path", { d: roundRectD(HX - 56, HY - 40, 112, 100, 34), fill: "#141A26", stroke: "#0B0F17", "stroke-width": "2" }) : null,
			this.features,
			s("g", { "clip-path": `url(#${id}-headclip)` }, this.tintGreen, this.tintRed),
			this.hairFront,
			this.fx,
		);

		// Features (they shift with head turn for a 2.5D feel)
		this.cheeks = [-1, 1].map(side => s("ellipse", { cx: String(HX + side * 44), cy: "146", rx: "14", ry: "8", fill: "#FF7C8E", opacity: "0", filter: `url(#${id}-soft)` }));
		this.eyes = [-1, 1].map(side => this.buildEye(side, outline));
		this.brows = [-1, 1].map(() => s("path", { fill: "none", stroke: d.species === "bot" ? d.outfit.accent : shade(hairColor, -0.1), "stroke-width": d.species === "bot" ? "5" : "6.5", "stroke-linecap": "round" }));
		this.nose = d.species === "bot" ? null : s("path", { d: `M${HX - 6},140Q${HX},146 ${HX + 6},140`, fill: "none", stroke: outline, "stroke-width": "2.5", "stroke-linecap": "round", "stroke-opacity": "0.55" });
		this.mouthBack = s("path", { fill: d.species === "bot" ? "#0A0E16" : "#5A1F2B" });
		this.teeth = s("rect", { x: "90", width: "60", rx: "3", fill: "#FFFDF8", display: d.species === "bot" ? "none" : null });
		this.tongue = s("ellipse", { cx: String(HX), rx: "13", ry: "8", fill: "#E8707D" });
		this.lips = s("path", { fill: "none", stroke: d.species === "bot" ? d.outfit.accent : shade(skin, -0.5), "stroke-width": d.species === "bot" ? "4" : "3", "stroke-linejoin": "round", "stroke-linecap": "round" });
		this.mouthInner = s("g", { "clip-path": `url(#${id}-mouthA)` }, this.teeth, this.tongue);
		const mouth = s("g", {}, this.mouthBack, this.mouthInner, this.lips);
		this.features.append(...this.eyes.map(e => e.group), ...this.cheeks, ...this.brows, this.nose, mouth);

		// Hair front and accessories
		if (hair.front) this.hairFront.append(s("path", { d: hair.front, fill: `url(#${id}-hair)`, stroke: shade(hairColor, -0.45), "stroke-width": "1.5", "stroke-opacity": "0.6" }));
		if (hair.extra) this.hairFront.append(s("path", { d: hair.extra, fill: `url(#${id}-hair)` }));
		this.accessory = this.buildAccessory(d.accessory, d, head);

		// Effects
		this.sweat = s("path", { d: "M176,84C176,84 168,96 168,101C168,106 172,109 176,109C180,109 184,106 184,101C184,96 176,84 176,84Z", fill: "#BEE6FF", stroke: "#7FB8E0", "stroke-width": "1.5", opacity: "0" });
		this.sparkles = s("g", { opacity: "0", fill: "#FFD45C" },
			s("path", { d: "M40,60L44,72L56,76L44,80L40,92L36,80L24,76L36,72Z" }),
			s("path", { d: "M200,44L203,52L211,55L203,58L200,66L197,58L189,55L197,52Z" }));
		this.veins = s("path", { d: "M164,62l8,8m-8,0l8,-8M176,58l6,6m-6,0l6,-6", stroke: "#E2303C", "stroke-width": "3.5", "stroke-linecap": "round", opacity: "0" });
		this.fx.append(this.sweat, this.veins);

		this.root = s("g", {}, body, this.headGroup, this.sparkles);
		this.el = s("svg", { viewBox: "0 0 240 262", class: "face" }, defs, this.root);
	}

	/** The eyeball's fixed outline: a bit taller than an open eye, so wide-open eyes show more white */
	eyeBall(side) {
		const size = this.design.eyes?.size ?? 1, spacing = this.design.eyes?.spacing ?? 1;
		return { cx: HX + side * 27 * spacing, cy: 116, rx: 15 * size, ry: 17.5 * size * 1.28 };
	}

	buildEye(side, outline) {
		const d = this.design, id = this.id, bot = d.species === "bot";
		const ball = this.eyeBall(side);
		const sclera = s("ellipse", { ...ball, fill: bot ? d.outfit.accent : "#FFFFFF" });
		const iris = bot ? null : s("circle", { fill: `url(#${id}-iris)` });
		const pupil = bot ? null : s("circle", { fill: "#16131A" });
		const shine = bot ? null : s("circle", { r: "3.4", fill: "#FFFFFF", opacity: "0.95" });
		const shine2 = bot ? null : s("circle", { r: "1.6", fill: "#FFFFFF", opacity: "0.8" });
		// Lids: face-coloured shapes that slide over the eyeball from above and below
		const lidFill = bot ? "#141A26" : `url(#${id}-skin)`;
		const upper = s("path", { fill: lidFill });
		const lower = s("path", { fill: lidFill });
		const lid = s("path", { fill: "none", stroke: bot ? "none" : shade(outline, -0.2), "stroke-width": "3.6", "stroke-linecap": "round" });
		const closed = s("path", { fill: "none", stroke: bot ? d.outfit.accent : shade(outline, -0.2), "stroke-width": "3.6", "stroke-linecap": "round" });
		const ballGroup = s("g", { "clip-path": `url(#${id}-eye${side})` }, sclera, iris, pupil, shine, shine2);
		const group = s("g", {}, ballGroup, lower, upper, lid, closed);
		return { side, ball, iris, pupil, shine, shine2, upper, lower, lid, closed, group };
	}

	buildAccessory(kind, d, head) {
		const accent = d.outfit.accent, dark = "#2B2F3A";
		switch (kind) {
			case "glasses": {
				const r = 18 * (d.eyes?.size ?? 1), spacing = d.eyes?.spacing ?? 1, y = 117;
				const lx = HX - 27 * spacing, rx = HX + 27 * spacing;
				this.features.append(s("g", { fill: "#FFFFFF", "fill-opacity": "0.14", stroke: dark, "stroke-width": "3.5" },
					s("circle", { cx: lx, cy: y, r }), s("circle", { cx: rx, cy: y, r }),
					s("path", { d: `M${lx + r},${y - 2}Q${HX},${y - 8} ${rx - r},${y - 2}`, fill: "none" }),
					s("path", { d: `M${lx - 8},${y - 10}l6,-5M${rx - 8},${y - 10}l6,-5`, stroke: "#FFFFFF", "stroke-width": "2.5", "stroke-opacity": "0.8", fill: "none" })));
				return null;
			}
			case "headset":
				this.headGroup.append(
					s("path", { d: `M${HX - head.half - 4},118C${HX - head.half - 8},40 ${HX + head.half + 8},40 ${HX + head.half + 4},118`, fill: "none", stroke: dark, "stroke-width": "7", "stroke-linecap": "round" }),
					s("rect", { x: String(HX + head.half - 8), y: "104", width: "20", height: "34", rx: "8", fill: dark }),
					s("rect", { x: String(HX + head.half - 4), y: "110", width: "8", height: "22", rx: "4", fill: accent }),
					s("path", { d: `M${HX + head.half + 2},134Q${HX + 52},170 ${HX + 24},166`, fill: "none", stroke: dark, "stroke-width": "3.5", "stroke-linecap": "round" }),
					s("circle", { cx: String(HX + 22), cy: "166", r: "5", fill: dark }));
				return null;
			case "antenna": {
				const top = head.top;
				this.antenna = s("g", {},
					s("line", { x1: String(HX), y1: String(top + 4), x2: String(HX), y2: String(top - 22), stroke: dark, "stroke-width": "3.5", "stroke-linecap": "round" }),
					s("circle", { cx: String(HX), cy: String(top - 26), r: "9", fill: `url(#${this.id}-glow)` }),
					s("circle", { cx: String(HX), cy: String(top - 26), r: "5.5", fill: accent }));
				this.headGroup.append(this.antenna);
				return this.antenna;
			}
			case "beanie":
				this.hairFront.append(
					s("path", { d: "M48,96C46,46 84,22 120,22C156,22 194,46 192,96Z", fill: accent, stroke: shade(accent, -0.35), "stroke-width": "2" }),
					s("rect", { x: "44", y: "86", width: "152", height: "20", rx: "10", fill: shade(accent, -0.15) }),
					s("circle", { cx: "120", cy: "20", r: "11", fill: shade(accent, 0.3) }));
				return null;
			case "headband":
				this.hairFront.append(s("path", { d: "M50,84Q120,58 190,84", fill: "none", stroke: accent, "stroke-width": "11", "stroke-linecap": "round" }));
				return null;
			case "party-hat":
				this.hairFront.append(s("g", { transform: `rotate(14 ${HX + 20} 40)` },
					s("path", { d: `M${HX - 2},46L${HX + 22},-10L${HX + 46},46Z`, fill: accent, stroke: shade(accent, -0.35), "stroke-width": "2" }),
					s("path", { d: `M${HX + 6},28L${HX + 38},28M${HX + 13},12L${HX + 31},12`, stroke: "#FFFFFF", "stroke-width": "4", "stroke-opacity": "0.7" }),
					s("circle", { cx: String(HX + 22), cy: "-12", r: "7", fill: "#FFD45C" })));
				return null;
			default:
				return null;
		}
	}

	render(p) {
		const d = this.design;
		const size = d.eyes?.size ?? 1, spacing = d.eyes?.spacing ?? 1;
		const turn = p.turn ?? 0;
		const shift = turn * 11;

		this.root.setAttribute("transform", `translate(0 ${(p.breath ?? 0) * 0.6})`);
		this.headGroup.setAttribute("transform", `translate(${turn * 3} ${p.headY + (p.breath ?? 0)}) rotate(${p.tilt + (p.sway ?? 0)} ${HX} 176)`);
		this.features.setAttribute("transform", `translate(${shift} 0)`);
		this.hairFront.setAttribute("transform", `translate(${shift * 0.45} 0)`);
		this.earsGroup.setAttribute("transform", `translate(${-shift * 0.35} 0)`);
		if (this.antenna) this.antenna.setAttribute("transform", `translate(${shift * 0.4} 0) rotate(${p.antenna ?? 0} ${HX} ${this.head.top + 4})`);

		// Eyes: lids slide over a fixed eyeball to open, close and squint; a raised lower lid makes the smile squint
		for (const eye of this.eyes) {
			const { cx, cy, rx } = eye.ball;
			const ry = 17.5 * size;
			const open = Math.max(0, (eye.side < 0 ? p.eyeL : p.eyeR) * (1 - (p.blink ?? 0)));
			const lidRaise = p.lid * 0.42;
			const openRy = Math.max(0.01, ry * Math.min(1.25, open) * (1 - lidRaise * 0.6));
			const openCy = cy + (1 - Math.min(1, open)) * 4 - ry * lidRaise * 0.5;
			const left = cx - rx - 4, right = cx + rx + 4, above = cy - ry * 1.45 - 8, below = cy + ry * 1.45 + 8;
			if (openRy > 1.4) {
				eye.upper.setAttribute("d", `M${left},${openCy}A${rx + 4},${openRy} 0 0 1 ${right},${openCy}L${right},${above}L${left},${above}Z`);
				eye.lower.setAttribute("d", `M${left},${openCy}A${rx + 4},${openRy} 0 0 0 ${right},${openCy}L${right},${below}L${left},${below}Z`);
			} else {
				eye.upper.setAttribute("d", `M${left},${above}H${right}V${below}H${left}Z`);
				eye.lower.setAttribute("d", "");
			}
			const ix = cx + (p.lookX ?? 0) * 5.5, iy = cy + 1.5 + (p.lookY ?? 0) * 4;
			if (eye.iris) {
				eye.iris.setAttribute("cx", ix); eye.iris.setAttribute("cy", iy); eye.iris.setAttribute("r", 10 * size);
				eye.pupil.setAttribute("cx", ix); eye.pupil.setAttribute("cy", iy); eye.pupil.setAttribute("r", 4.8 * size * p.pupil);
				eye.shine.setAttribute("cx", ix - 3.5); eye.shine.setAttribute("cy", iy - 4);
				eye.shine2.setAttribute("cx", ix + 3.2); eye.shine2.setAttribute("cy", iy + 3);
			}
			const visible = openRy > 1.4;
			const top = openCy - openRy;
			eye.lid.setAttribute("d", visible ? `M${cx - rx - 2},${openCy - openRy * 0.15}Q${cx},${top - 3} ${cx + rx + 2},${openCy - openRy * 0.15}${eye.side < 0 ? `M${cx - rx - 2},${openCy - openRy * 0.2}l-4,-3` : `M${cx + rx + 2},${openCy - openRy * 0.2}l4,-3`}` : "");
			eye.lid.setAttribute("opacity", visible ? "1" : "0");
			const happyClosed = p.smile > 0.4;
			eye.closed.setAttribute("d", visible ? "" : happyClosed
				? `M${cx - rx},${cy + 2}Q${cx},${cy - 9} ${cx + rx},${cy + 2}`
				: `M${cx - rx},${cy + 1}Q${cx},${cy + 7} ${cx + rx},${cy + 1}`);
		}

		// Brows: height, inner-end tilt (anger down, worry up) and arch
		this.brows.forEach((brow, i) => {
			const side = i === 0 ? -1 : 1;
			const h = side < 0 ? p.browL : p.browR, inner = side < 0 ? p.browInL : p.browInR;
			const base = 86 - h * 9 - (1 - Math.min(1, side < 0 ? p.eyeL : p.eyeR)) * 2;
			const ix = HX + side * 13 * spacing, ox = HX + side * 41 * spacing;
			const iy = base + inner * 9, oy = base - inner * 2.5;
			const mx = (ix + ox) / 2, my = Math.min(iy, oy) - 5 - p.browCurve * 6;
			brow.setAttribute("d", `M${ix},${iy}Q${mx},${my} ${ox},${oy}`);
		});

		// Mouth: dark interior, teeth and tongue clipped inside, lip line on top
		const m = mouthD(p, 1);
		this.mouthBack.setAttribute("d", m.d);
		const clip = this.mouthClips[this.mouthFrame = (this.mouthFrame ?? 0) ^ 1];
		clip.firstChild.setAttribute("d", m.d);
		this.mouthInner.setAttribute("clip-path", `url(#${clip.id})`);
		this.lips.setAttribute("d", m.d);
		const openPx = m.lower - m.upper;
		this.mouthBack.setAttribute("opacity", openPx > 2.5 ? "1" : "0");
		this.teeth.setAttribute("y", m.upper - 2);
		this.teeth.setAttribute("height", Math.max(0, Math.min(9, openPx * 0.42)) * Math.min(1, p.teeth * 1.4));
		this.tongue.setAttribute("cy", m.lower - 2);
		this.tongue.setAttribute("opacity", openPx > 16 ? "1" : "0");

		this.cheeks.forEach(c => c.setAttribute("opacity", Math.min(0.75, (p.blush + (this.design.blush ?? 0)) * 0.7)));
		this.tintGreen.setAttribute("opacity", p.tintGreen);
		this.tintRed.setAttribute("opacity", p.tintRed);
		this.sweat.setAttribute("opacity", p.sweat);
		this.sparkles.setAttribute("opacity", p.sparkle);
		this.veins.setAttribute("opacity", p.vein);
	}
}
