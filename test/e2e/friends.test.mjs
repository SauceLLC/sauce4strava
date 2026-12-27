import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {launch} from './browser.mjs';

let sauce, page, mock;

before(async () => {
    sauce = await launch();
    ({page, mock} = sauce);
    page.setDefaultTimeout(20000);
    await page.goto('https://www.strava.com/sauce/friends?year=2026');
    await page.waitForSelector('.btn.scan');
});
after(() => sauce?.close());

function rows() {
    return page.$$eval('.results tbody tr', trs =>
        trs.map(tr => Array.from(tr.cells).map(x => x.innerText.trim()).join('|')));
}

async function scan() {
    mock.requests.length = 0;
    await page.click('.btn.scan');
    await page.waitForSelector('.btn.cancel');
    await page.waitForSelector('.btn.scan');
}

async function addManual(activity, name) {
    await page.fill('.manual input[name="activity"]', activity);
    await page.fill('.manual input[name="name"]', name);
    await page.click('.manual button[type="submit"]');
}


test('is linked in the menu and reads nothing until asked', async () => {
    assert.equal(await page.locator('.sauce-options-menu-group a[href="/sauce/friends"]').count(), 1);
    assert.equal(mock.requests.length, 0);
});

test('can be cancelled', async () => {
    await page.click('.btn.scan');
    await page.waitForSelector('.checking:not(.hidden)');
    await page.click('.btn.cancel');
    await page.waitForSelector('.btn.scan');
    const count = mock.requests.length;
    await page.waitForTimeout(500);
    assert.equal(mock.requests.length, count);
    assert.equal(await page.locator('.results').count(), 0);
});

test('counts the rides and runs of the year with pauses', async () => {
    await scan();
    assert.deepEqual(await rows(), ['Ada Example|2|2|4', 'Ben Sample|1|1|2', 'Cleo <i>Test</i>|1|0|1']);
    assert.match(await page.innerText('.summary'), /\b5\b.*\b7\b/);
    const {requests} = mock;
    assert.equal(requests.length, 2 + 7);  // Stops at the page with the first activity of 2025
    assert.ok(requests.slice(1).every((x, i) => x.ts - requests[i].ts >= 150));
});

test('manual entries and settings are kept and need no requests', async () => {
    mock.requests.length = 0;
    await addManual('https://www.strava.com/activities/9007/overview', 'Ben Sample');
    await page.waitForSelector('.manual li:nth-child(1)');
    await addManual('9008', 'Zoe Manual');
    await page.waitForSelector('.manual li:nth-child(2)');
    await addManual('not an activity', 'Nobody');
    await page.uncheck('input[name="following-only"]');
    await page.waitForSelector('.results tr:has-text("Stranger")');
    await page.reload();
    await page.waitForSelector('.results');
    assert.deepEqual(await rows(), [
        'Ada Example|2|2|4', 'Ben Sample|2|1|3', 'Stranger Danger|1|1|2', 'Cleo <i>Test</i>|1|0|1',
        'Zoe Manual|0|1|1',
    ]);
    assert.equal(await page.isChecked('input[name="following-only"]'), false);
    await page.click('.manual-remove[data-activity="9008"]');
    await page.waitForSelector('.manual li:nth-child(2)', {state: 'detached'});
    assert.equal(mock.requests.length, 0);
});

test('shows errors and counts another year', async () => {
    await page.fill('input[name="year"]', '2025');
    await page.press('input[name="year"]', 'Tab');
    await page.waitForSelector('.results', {state: 'detached'});
    assert.match(page.url(), /year=2025$/);
    mock.override = {status: 200, body: '<html>Log in</html>'};
    await scan();
    assert.match(await page.innerText('section.error'), /logged out/);
    mock.override = {status: 403};
    await scan();
    assert.match(await page.innerText('section.error'), /403/);
    mock.override = null;
    await scan();
    assert.deepEqual(await rows(), ['Ada Example|1|0|1', 'Ben Sample|0|1|1']);
});
