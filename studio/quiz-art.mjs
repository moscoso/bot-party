export function draw(frame, { timeline, fps }) {
    const c = document.querySelector("canvas").getContext("2d");
    const t = frame / fps,
        s = timeline.findLast((b) => b.t <= t),
        u = t - s.t;
    const ink = "#171734",
        cream = "#fff6db",
        yellow = "#ffe052",
        mint = "#73edbe",
        pink = "#ff785c";
    const bg = s.team === "red" ? "#b1394e" : "#3b46ba";
    function rect(x, y, w, h, color, r = 0, outline = 0) {
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        c.fillStyle = color;
        c.fill();
        if (outline) {
            c.strokeStyle = ink;
            c.lineWidth = outline;
            c.stroke();
        }
    }
    function circle(x, y, r, fill, border = 0) {
        rect(x - r, y - r, r * 2, r * 2, fill, r, border);
    }
    function text(str, x, y, size, color = ink, max = 880, face = "Arial Black") {
        c.font = "900 " + size + 'px "' + face + '"';
        c.textAlign = "center";
        c.fillStyle = color;
        c.fillText(str, x, y, max);
    }
    function card(x, y, w, h, color) {
        rect(x + 6, y + 7, w, h, ink, 16);
        rect(x, y, w, h, color, 16, 4);
    }
    function icon(x, y, q) {
        c.save();
        c.translate(x, y + Math.sin(t * 4) * 4);
        c.rotate(0.07 * Math.sin(t * 4));
        if (q === "BEAR") {
            for (const d of [-1, 1]) {
                circle(d * 56, -47, 31, "#b86838", 5);
                circle(d * 56, -47, 16, "#ffae75");
            }
            circle(0, 0, 72, "#bc733b", 5);
            circle(0, 22, 40, "#ffce86");
            rect(-20, 2, 40, 24, ink, 12);
            rect(-3, 21, 6, 23, ink);
        } else if (q === "LOG") {
            rect(-98, -51, 182, 107, "#bc733b", 26, 6);
            for (let j = -1; j < 2; j++) rect(-40, 30 * j, 104, 6, "#804523", 4);
            circle(-64, 2, 52, "#ffd274", 6);
            circle(-64, 2, 34, "#ffd274", 3);
            circle(-64, 2, 18, "#ffd274", 3);
            c.translate(23, 0);
        } else if (q === "POND") {
            rect(-105, 16, 210, 49, "#7dd7f9", 25, 5);
            circle(0, -6, 64, mint, 5);
            for (const d of [-1, 1]) circle(d * 32, -37, 32, mint, 4);
            rect(-23, 9, 46, 7, ink, 5);
        } else {
            for (const [j, color] of [ink, pink, yellow, mint, ink, bg].entries()) {
                c.beginPath();
                c.arc(0, 32, 105 - j * 13, Math.PI, Math.PI * 2);
                c.lineWidth = 14;
                c.strokeStyle = color;
                c.stroke();
            }
            for (const d of [-1, 1]) circle(d * 80, 31, 30, cream, 4);
            c.restore();
            return;
        }
        for (const d of [-1, 1]) {
            circle(d * 30, -25, 14, cream, 3);
            circle(d * 30 + Math.sin(t * 3) * 5, -24, 7, ink);
        }
        c.restore();
    }
    rect(0, 0, 960, 540, bg);
    for (let i = -30; i < 42; i++) for (let j = 0; j < 18; j++) circle(i * 33 + ((t * 7) % 33), j * 33, 2, "#ffffff26");
    const splash = ["intro", "outro", "stakes"].includes(s.kind);
    if (splash) {
        icon(480, 125, s.kind === "intro" ? "BEAR" : s.kind === "outro" ? "RAINBOW" : "POND");
        c.save();
        c.translate(480, 300);
        c.rotate(-0.035);
        const scale = 1 + 0.19 * Math.sin(19 * u) * Math.exp(-6 * u);
        c.scale(scale, scale);
        card(-408, -75, 816, 143, yellow);
        text(s.title, 0, 26, 74, ink, 774);
        c.restore();
        text(s.subtitle || "GPT-2 has a clue. What will he guess?", 480, 435, 32, cream);
        text("BOT PARTY    /    EDITED GAMEPLAY    /    WORD ASSOCIATION", 480, 493, 16, cream, 820, "Consolas");
    } else {
        rect(38, 25, 884, 53, ink, 26);
        text(s.team.toUpperCase() + " TEAM", 147, 60, 22, cream);
        text(s.round === 4 ? "MATCH POINT" : "ROUND   0" + s.round, 480, 60, 22, yellow);
        text(s.kind === "predict" ? "YOUR TURN" : (s.speaker || "RESULT").toUpperCase(), 812, 60, 22, cream, 176);
        icon(164, 207, s.clue);
        text("CLUE", 564, 135, 21, cream);
        text(s.clue, 564, 227, 96, yellow, 564);
        if (s.hits?.length) text(s.hits.map((h) => h + "  +1").join("     "), 564, 266, 22, mint);
        if (s.kind === "predict") {
            text("WHAT DOES GPT-2 PICK?", 480, 320, 29, cream);
            for (let j = 0; j < 3; j++) {
                card(55 + 288 * j, 348, 268, 86, cream);
                text(s.choices[j], 189 + 288 * j, 404, 34);
            }
            rect(60, 472, 840 * Math.max(0, 1 - u / (s.duration / 1000)), 10, yellow, 5);
            text("Viewer options include invented decoys", 480, 519, 17, cream, 820, "Consolas");
        } else if (s.kind === "reveal") {
            c.save();
            c.translate(480, 388);
            c.rotate(s.correct ? -0.024 : 0.03);
            const pop = 1 + 0.22 * Math.sin(24 * u) * Math.exp(-5 * u);
            c.scale(pop, pop);
            card(-367, -82, 734, 164, s.correct ? mint : pink);
            text(s.answer, 0, -1, 66);
            text(s.correct ? "HIT!  +1" : s.round === 3 ? "MISS.  RED CAN WIN." : "MISS.  TURN OVER.", 0, 49, 29);
            c.restore();
        } else {
            const copy = s.kind === "clue" ? s.count + (s.count === 1 ? " word to find" : " words to find") : s.caption;
            card(50, 307, 860, 155, cream);
            if (copy.length > 42) {
                const split = copy.lastIndexOf(" ", Math.ceil(copy.length / 2) + 3);
                text(copy.slice(0, split), 480, 373, 32, ink, 804, "Segoe UI");
                text(copy.slice(split + 1), 480, 419, 32, ink, 804, "Segoe UI");
            } else text(copy, 480, 398, 34, ink, 802, "Segoe UI");
            text(
                s.kind === "heckle" ? "FROM THE OTHER TEAM" : s.kind === "clue" ? "THE CLUE" : "THE GUESS",
                480,
                512,
                19,
                cream,
            );
        }
    }
    return c.canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
}
