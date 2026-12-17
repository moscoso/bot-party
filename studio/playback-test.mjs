import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:4187/");
    await page.waitForSelector("#movies button");
    await page.screenshot({ path: "exports/studio/screening.jpg" });
    async function choose(time, index) {
        await page.locator("#film").evaluate((video, seconds) => {
            video.currentTime = seconds;
        }, time);
        await page.locator("#decision button").nth(index).click({ timeout: 3500 });
        await page.waitForFunction(() => !document.querySelector("#film").paused);
    }
    await choose(38, 1);
    assert.match(await page.locator("#after").innerText(), /Claude-1/);
    await page.locator("#movies button").nth(1).click();
    for (const [time, index] of [
        [7.5, 1],
        [18.2, 0],
        [36, 2],
    ])
        await choose(time, index);
    await page.locator("#film").evaluate((video) => (video.currentTime = video.duration - 0.35));
    await page.waitForFunction(() => document.querySelector("#film").ended);
    assert.match(await page.locator("#after").innerText(), /3 of 3/);
    const hearing = page.locator("#movies button").filter({ hasText: "Who Killed Blue?" });
    if (await hearing.count()) {
        await hearing.first().click();
        await page.waitForFunction(() => {
            const film = document.querySelector("#film");
            return film.currentSrc.includes("/archive/") && film.readyState >= 1;
        });
        console.log("Archive loaded", await page.locator("#versions option").count(), "edits");
    }
    await page.setViewportSize({ width: 380, height: 760 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 380);
    assert.deepEqual(errors, []);
    console.log("Vote, three predictions, score, mobile width and playback passed");
} finally {
    await browser.close();
}
