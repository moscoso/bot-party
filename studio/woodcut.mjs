export function draw(frame, { timeline, fps, cast, interactive, linear, commentary }) {
    const canvas = document.querySelector("canvas"),
        c = canvas.getContext("2d"),
        img = document.images[0];
    const t = frame / fps,
        s = timeline.findLast((x) => x.t <= t),
        u = t - s.t,
        k = s.shot;
    const paper = "#ffe7c1",
        black = "#0e1115",
        red = "#eb4925",
        gold = "#f8ac57";
    function box(x, y, w, h, color) {
        c.fillStyle = color;
        c.fillRect(x, y, w, h);
    }
    function text(str, x, y, size, color = paper, face = "Georgia", align = "center", max = 890) {
        c.font = "bold " + size + "px " + face;
        c.textAlign = align;
        c.fillStyle = color;
        c.fillText(str, x, y, max);
    }
    function label(str, x, y, color = gold) {
        text(str, x, y, 19, color, "Consolas");
    }
    function portrait(id, x, y, w, h, scale = 1, focus = 0.43) {
        const half = img.width / 2;
        const side = Math.max(w, h) * scale;
        c.save();
        c.beginPath();
        c.rect(x, y, w, h);
        c.clip();
        c.drawImage(
            img,
            (id % 2) * half + 3,
            Math.floor(id / 2) * half + 3,
            half - 6,
            half - 6,
            x + (w - side) / 2,
            y + Math.max(h - side, Math.min(0, h / 2 - side * focus)),
            side,
            side,
        );
        c.restore();
    }
    function shade() {
        const g = c.createLinearGradient(0, 280, 0, 540);
        g.addColorStop(0, "#07080a00");
        g.addColorStop(0.67, "#07080ae5");
        g.addColorStop(1, "#07080aff");
        box(0, 280, 960, 260, g);
    }
    function snow() {
        for (let i = 0; i < 100; i++) {
            const v = 1 + (i % 4);
            box(
                ((i * 87.4 + t * 17 * v) % 968) - 4,
                ((i * i * 43.7 + t * 29 * v) % 550) - 5,
                v * 0.72,
                v * 1.4,
                "#ffefda91",
            );
        }
    }
    function badge(str, x, y) {
        const w = Math.max(134, str.length * 13 + 32);
        box(x - w / 2, y - 24, w, 36, black);
        label(str, x, y, paper);
    }
    function caption() {
        shade();
        const n = s.speaker;
        if (n) label(n.toUpperCase(), 480, 430, red);
        const words = s.caption.split(" "),
            rows = [""];
        const split =
            (interactive || linear) && s.caption.length > 43 ? s.caption.lastIndexOf(" ", Math.ceil(s.caption.length / 2) + 3) : -1;
        if (split > 0) {
            text(s.caption.slice(0, split), 480, 470, 33);
            text(s.caption.slice(split + 1), 480, 509, 33);
            return;
        }
        for (const w of words) {
            if ((rows.at(-1) + w).length > 44) rows.push("");
            rows[rows.length - 1] += w + " ";
        }
        rows.forEach((v, i) => text(v.trim(), 480, rows.length > 1 ? 470 + i * 39 : 489, 33));
    }
    function duel() {
        portrait(0, 0, 0, 479, 540, 1.08 + u * 0.013);
        portrait(1, 482, 0, 478, 540, 1.08 + u * 0.013);
        box(478, 0, 5, 540, red);
        snow();
        badge("GPT-1", 150, 60);
        badge("CLAUDE-1", 806, 60);
    }
    box(0, 0, 960, 540, black);
    if (k === "title") {
        box(0, 0, 960, 540, red);
        text("BOT PARTY    /    ONE NIGHT WEREWOLF", 480, 122, 22, black, "Consolas");
        text("DON’T SPLIT", 480, 300, 121, black);
        text("One Seer. One wolf. Four votes.", 480, 370, 35, black);
        text("EDITED GAMEPLAY   •   ILLUSTRATED RECONSTRUCTION", 480, 490, 17, black, "Consolas");
    } else if (k === "price") {
        portrait(2, 0, 0, 960, 540, 1.16, 0.42);
        snow();
        shade();
        if (commentary) label("COMMENTARY", 480, 362, paper);
        const lines = commentary?.text.replace("Claude One", "Claude-1").split(". ");
        text(lines ? lines[0] + "." : linear ? "Voting with GPT-2 would kill the wolf." : "She broke the pact.", 480, 419, 36);
        text(lines ? lines[1] : linear ? "The split killed the Seer too." : "She took them both.", 480, 474, 43, gold);
    } else if ((interactive || linear) && ["ballots", "fourth", "tie"].includes(k)) {
        duel();
        const last = k === "tie" || (k === "fourth" && u > 1.35);
        box(0, 117, 960, 265, "#0d0e12ee");
        label(
            k === "ballots"
                ? linear ? "SIMULTANEOUS VOTE    /    3 OF 4 SHOWN" : "PROJECTED VOTES    /    YOU ARE CLAUDE-2"
                : k === "tie"
                  ? "FINAL COUNT    /    BOTH OUT"
                  : linear && !last ? "CLAUDE-2’S BALLOT" : "CLAUDE-2 VOTES FOR GPT-1",
            480,
            155,
        );
        text("GPT-1", 240, 220, 39);
        text("CLAUDE-1", 720, 220, 39);
        for (let i = 0; i < 4; i++) {
            if (!last && i === 3) continue;
            const x = [240, 677, 763, 283][i] - (i === 0 && last ? 43 : 0);
            if (!linear && k === "ballots" && u < i * 0.55) continue;
            box(x - 33, 241, 66, 81, i === 3 ? red : paper);
            text("×", x, 307, 75, black);
        }
        if (k === "ballots") {
            shade();
            text(linear ? "A tie kills both." : "Follow GPT-2 or force a tie?", 480, 438, 41);
            if (linear) text("GPT-2 voted for Claude-1.", 480, 495, 30, gold);
            if (!linear) text("In a tie, both suspects die.", 480, 495, 30, gold);
        } else caption();
    } else if (k === "ballots" || k === "fourth" || k === "tie") {
        duel();
        box(0, 102, 960, 270, "#08090bec");
        label(
            k === "ballots"
                ? "DECLARED INTENTIONS   /   VOTES ARE SIMULTANEOUS"
                : k === "tie"
                  ? "THE RESULT   /   BOTH OUT"
                  : "CLAUDE-2’S BALLOT",
            480,
            146,
        );
        const last = k === "tie" || (k === "fourth" && u >= 1.35);
        text(last ? "2" : "1", 240, 272, 116, last ? red : paper);
        text("2", 720, 272, 116, paper);
        text(last ? "Claude-1 + Claude-2" : "Claude-1", 240, 330, 25);
        text("GPT-1 + GPT-2", 720, 330, 25);
        if (k === "ballots") {
            shade();
            text("A tie kills both. Who gets your vote?", 480, 455, 37);
            label("GPT-1     /     CLAUDE-1", 480, 502);
        } else caption();
    } else if (k === "wolf") {
        duel();
        box(0, 0, 960, 540, "#09090b80");
        text("SEER", 240, 257, 71);
        text("WOLF", 720, 257, 71, red);
        label("ELIMINATED", 240, 303, paper);
        label("ELIMINATED", 720, 303, paper);
        caption();
    } else if (k === "two") {
        duel();
        caption();
    } else if (k === "echo") {
        portrait(1, 0, 0, 960, 540, 1.35, 0.43);
        snow();
        box(0, 0, 960, 540, "#9f220642");
        badge("EARLIER", 115, 57);
        caption();
        if (u > 1.7) box(0, 0, 960, 540, "rgba(0,0,0," + Math.min(1, (u - 1.7) * 2.2) + ")");
    } else {
        const id = cast.indexOf(s.speaker);
        const close = ["cold", "smile", "decision", "order", "reverse"].includes(k);
        if (close) portrait(id, 0, 0, 960, 540, 1.12 + u * 0.045, 0.435);
        else {
            const right = id === 1 || id === 3,
                center = right ? 188 : 772;
            portrait(id, right ? 380 : 0, 0, 580, 540, 1.03 + u * 0.025);
            box(right ? 374 : 580, 0, 6, 540, red);
            const title = {
                claim: "SEER",
                pact: "THE PACT",
                yes: "AGREED",
                vote: "CLAUDE-1",
                warning: "IF YOU’RE",
                pressure: "TOGETHER",
            }[k];
            label(
                {
                    claim: "CLAIMS",
                    pact: "CLAUDE-2",
                    yes: "CLAUDE-1",
                    vote: "VOTING FOR",
                    warning: "THE WARNING",
                    pressure: "YOU SAID",
                }[k],
                center,
                150,
            );
            text(title, center, 238, 54, paper, "Georgia", "center", 337);
            if (k === "warning") text("WRONG", center, 298, 54, red);
            else box(center - 30, 275, 60, 5, red);
        }
        snow();
        caption();
    }
    if (u < 0.07 && frame > 0) box(0, 0, 960, 540, "#ffe7c119");
    return canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
}
