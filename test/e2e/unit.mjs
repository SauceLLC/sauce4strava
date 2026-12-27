/* Runs the browser unit tests of test/index.html. */
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {findChromium, root} from './browser.mjs';

const browser = await chromium.launch({executablePath: findChromium(), args: ['--headless=new'], headless: false});
try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.join(root, 'test/index.html')).href);
    await page.waitForSelector('h2, .log.error', {timeout: 60000});  // The runner stops at the first failure
    const failures = await page.locator('.log.error').allInnerTexts();
    console.log(failures.length ? failures.join('\n') : await page.innerText('h2'));
    process.exitCode = failures.length ? 1 : 0;
} finally {
    await browser.close();
}
