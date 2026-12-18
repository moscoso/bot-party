import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:4187/");
    await page.waitForSelector("#movies button");
    await page.waitForSelector("#summary article");
    assert.equal(await page.locator("#summary article").count(), 3);
    await page.locator("#daily details").first().evaluate(element => element.open = true);
    await page.locator("#daily").scrollIntoViewIfNeeded();
    await page.evaluate(() => document.querySelector("#daily").scrollIntoView());
    await page.screenshot({path:"exports/studio/production-desk.jpg"});
    await page.locator("#daily details").first().evaluate(element => element.open = false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForSelector("#trial option", { state: "attached" });
    if (await page.locator("#trial").inputValue() === "Comedy · last 10 seconds") {
        const paths = new Set();
        for (const side of ["A", "B"]) {
            await page.locator("#play" + side).click();
            await page.waitForFunction(() => {
                const screen = document.querySelector("#screen");
                return !screen.paused && screen.currentTime >= 29 && screen.currentTime < 31;
            }, null, {timeout: 5000});
            paths.add(await page.locator("#screen").evaluate(video => video.currentSrc));
        }
        assert.equal(paths.size, 2);
        assert.equal(await page.locator("#key").evaluate(key => key.open), false);
        await page.locator("#screen").evaluate(video => video.pause());
        await page.locator("#trial").selectOption({label: "Comedy · full episode"});
        await page.waitForFunction(() => document.querySelector("#screen").readyState >= 1);
        assert.equal(await page.locator("#screen").evaluate(video => video.currentTime), 0);
        console.log("Blind endings played at 29s, full episode resets to zero");
        await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.screenshot({ path: "exports/studio/screening.jpg" });
    async function choose(time, index) {
        await page.locator("#film").evaluate((video, seconds) => {
            video.currentTime = seconds;
        }, time);
        await page.locator("#decision button").nth(index).click({ timeout: 3500 });
        await page.waitForFunction(() => !document.querySelector("#film").paused);
    }
    if (await page.locator("#movies button").first().innerText().then(title => /Word Race/i.test(title))) {
        assert.equal(await page.locator("#pause").isChecked(), false);
        await page.waitForFunction(() => document.querySelector("#film").currentSrc.includes("/match/"));
        const editions = await page.locator("#versions option").evaluateAll(options => options.map(o => o.value));
        for (const asset of editions) {
            await page.locator("#versions").selectOption(asset);
            await page.waitForFunction(path => {
                const video = document.querySelector("#film");
                return video.currentSrc.includes(path + ".mp4") && video.readyState >= 1;
            }, asset);
            await page.locator("#film").evaluate(video => video.currentTime = 128);
            await page.waitForFunction(() => {
                const video = document.querySelector("#film");
                return !video.seeking && video.currentTime >= 128;
            });
            assert.equal(await page.locator("#decision button:visible").count(), 0);
        }
        console.log("Linear matches loaded and sought to match point", editions);
    }
    for (const title of ["Quarterly Goals", "The Pact", "The Alibi", "Last Bid", "Wish You Were Here", "Claude vs Gemini vs GPT", "Claude vs GPT · Nobody Bins Blue", "Claude vs GPT · One Seer Too Many", "Claude vs GPT · Blue Suits Me", "Claude vs Gemini vs GPT · Hop Again?"]) {
        const bids = page.locator("#movies").getByRole("button", {name:title, exact:true});
        if (await bids.count()) {
            await bids.click();
            const choices = await page.locator("#versions option").evaluateAll(options => options.map(o => o.value));
            for (const asset of choices) {
                await page.locator("#versions").selectOption(asset);
                await page.waitForFunction(path => {
                    const video = document.querySelector("#film");
                    return video.currentSrc.includes(path + ".mp4") && video.duration > 20;
                }, asset);
            }
            console.log(title, "loaded", choices);
        }
    }
    const theatre = page.locator("#movies button").filter({hasText:"The Lighting Test"});
    if (await theatre.count()) {
        await theatre.click();
        const choices = await page.locator("#versions option").evaluateAll(options => options.map(o => o.value));
        for (const asset of choices) {
            await page.locator("#versions").selectOption(asset);
            await page.waitForFunction(path => {
                const video = document.querySelector("#film");
                return video.currentSrc.includes(path + ".mp4") && video.duration > 38;
            }, asset);
        }
        console.log("Theatre versions loaded", choices);
    }
    const orbit = page.locator("#movies button").filter({hasText:"Define Drop"});
    if (await orbit.count()) {
        await orbit.click();
        await page.waitForFunction(() => {
            const video = document.querySelector("#film");
            return video.currentSrc.includes("orbit-") && video.duration > 50;
        });
        assert.equal(await page.locator("#decision button:visible").count(), 0);
        console.log("Spyfall loaded", await page.locator("#versions option").allTextContents());
    }
    await page.locator("#movies button").filter({hasText:"Don’t Split"}).click();
    await page.locator("#pause").check();
    await choose(38, 1);
    assert.match(await page.locator("#after").innerText(), /Claude-1/);
    await page.locator("#movies button").filter({hasText:"Read His Mind"}).click();
    for (const [time, index] of [
        [7.5, 1],
        [18.2, 0],
        [36, 2],
    ])
        await choose(time, index);
    await page.locator("#film").evaluate((video) => (video.currentTime = video.duration - 0.35));
    await page.waitForFunction(() => document.querySelector("#film").ended);
    assert.match(await page.locator("#after").innerText(), /3 of 3/);
    await page.locator("#movies button").filter({hasText: "The Impossible Alibi"}).click();
    for (const [edition,second] of [["casebook/sides",31.5],["casebook/swing",23.8]]) {
        if (!(await page.locator('option[value="'+edition+'"]').count())) continue;
        await page.locator("#versions").selectOption(edition);
        await page.waitForFunction(() => document.querySelector("#film").readyState >= 1);
        await choose(19.6, 1);
        await choose(second, 0);
        await page.locator("#film").evaluate(video => video.currentTime = video.duration - 0.35);
        await page.waitForFunction(() => document.querySelector("#film").ended);
        assert.match(await page.locator("#after").innerText(), /2 of 2 correct/);
        console.log(edition,"prompts and verdict scoring passed");
    }
    const pub = page.locator("#movies button").filter({ hasText: "The Last Round" });
    if (await pub.count()) {
        await pub.click();
        const options = await page.locator("#versions option").allTextContents();
        for (const label of options) {
            await page.locator("#versions").selectOption({label});
            await page.waitForFunction(() => {
                const film = document.querySelector("#film");
                const selection = document.querySelector("#versions").value;
                return film.currentSrc.endsWith(selection + ".mp4") && film.readyState >= 1;
            });
        }
        console.log("Loaded pub editions", options);
    }
    const data = await (await page.request.get("http://127.0.0.1:4187/data")).json();
    for (const [title,election] of [["Hire / Fire",true],["Trust / Bust",false]]) {
        const episodes = data.cycles.filter(c=>c.interview?.election===election);
        if (!episodes.length) continue;
        await page.locator("#movies button").filter({hasText:title}).first().click();
        for (const option of await page.locator("#versions option").all()) {
            const asset = await option.getAttribute("value");
            const record = episodes.find(c=>c.asset===asset);
            assert(record);
            await page.locator("#versions").selectOption(asset);
            await page.waitForFunction(path=>{
                const film=document.querySelector("#film");
                return film.currentSrc.endsWith(path+".mp4") && film.readyState>=1;
            },asset);
            await choose(record.interview.decision+.6,1);
            assert.match(await page.locator("#after").innerText(),election?/Reject/:/Vote them out/);
            await page.locator("#film").evaluate(video=>video.pause());
        }
        console.log(title,"loaded and answered",episodes.length,"editions");
    }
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
