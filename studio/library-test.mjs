import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { rmSync } from 'node:fs';

const host = 'http://127.0.0.1:4196';
const server = spawn(process.execPath,['studio/server.mjs','--test-library'],{
    env:{...process.env,BOT_PARTY_STUDIO_PORT:'4196'},windowsHide:true,stdio:['ignore','pipe','inherit']
});
let browser;
try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Test server failed')})]);
    browser = await chromium.launch({channel:'chrome',headless:true});
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(host+'/library');
    await page.waitForSelector('video',{timeout:12000});
    console.log(await page.locator('#count').innerText());
    await page.waitForFunction(()=>document.querySelector('video')?.duration>0);
    await page.getByLabel('Edit tags').fill('smoke-test, favorite');
    await page.getByText('Save tags').click();
    await page.getByText('Saved locally').waitFor();
    await page.reload();
    await page.getByLabel('Edit tags').waitFor();
    assert.equal(await page.getByLabel('Edit tags').inputValue(),'smoke-test, favorite');
    const cues = page.locator('details').filter({has:page.locator('summary',{hasText:'Audio cues'})});
    if(await cues.count()) {
        await cues.locator('summary').click();
        await cues.locator('button').first().click();
        await page.waitForFunction(()=>document.querySelector('audio')?.duration>0);
        assert.match(await page.locator('article').innerText(),/Used in/);
        console.log('Audio',await page.locator('article code').innerText());
    }
    await page.locator('#query').fill('captain.wav');
    await page.locator('#kind').selectOption('audio');
    await page.locator('#list button').first().click();
    await page.waitForFunction(()=>document.querySelector('audio')?.src.includes('captain.wav'));
    await page.locator('#reset').click();
    await page.locator('#kind').selectOption('game');
    await page.locator('#query').fill('93535607');
    await page.locator('#list button').first().click();
    await page.getByText('Inspect recorded events',{exact:false}).click();
    await page.waitForSelector('article section p');
    assert.match(await page.locator('article section').innerText(),/player.briefed/);
    for (const path of ['.env','data/content/voices/captain.json','../package.json']) {
        assert.equal((await fetch(host+'/library/media?path='+encodeURIComponent(path))).status,400);
    }
    await page.goto(host+'/');
    await page.waitForSelector('#movies button',{state:'attached'});
    await page.locator('#wordEpisode a[href^="/library"]').first().click();
    await page.waitForSelector('article video');
    assert.match(await page.locator('article h1').innerText(),/word-large/);
    assert.deepEqual(errors,[]);
    console.log('Screening links, media playback, event inspection and file protections passed.');
} finally {
    await browser?.close();
    server.kill();
    rmSync('exports/studio/.test-tags-'+server.pid+'.json',{force:true});
}
