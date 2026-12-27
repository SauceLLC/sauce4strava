/* Runs the unpacked extension in a throwaway browser profile, against the mock Strava. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {startMockStrava} from './mock-strava.mjs';

export const root = path.resolve(import.meta.dirname, '../..');


/* Regular Chrome no longer accepts --load-extension, so this needs a Playwright Chromium. */
export function findChromium() {
    const own = process.env.CHROMIUM || chromium.executablePath();
    if (fs.existsSync(own)) {
        return own;
    }
    // Any installed version will do.  <cache>/chromium-<version>/<path>
    const [cache, relPath] = own.split(/[\\/]chromium-[0-9]+[\\/]/);
    const found = relPath && fs.existsSync(cache) && fs.readdirSync(cache)
        .filter(x => x.match(/^chromium-[0-9]+$/))
        .map(x => path.join(cache, x, relPath))
        .find(x => fs.existsSync(x));
    if (!found) {
        throw new Error('No Chromium found. Run: npx playwright-core install chromium');
    }
    return found;
}


export async function launch({stravaCSS, options, viewport={width: 1200, height: 900}}={}) {
    if (!fs.existsSync(path.join(root, 'build.json'))) {
        throw new Error('The extension is not built. Run: make');
    }
    const executablePath = findChromium();
    const mock = await startMockStrava({stravaCSS});
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sauce-e2e-'));
    const context = await chromium.launchPersistentContext(profile, {
        executablePath,
        headless: false,  // The old headless mode has no extensions, --headless=new does
        ignoreHTTPSErrors: true,
        viewport,
        args: [
            '--headless=new',
            `--disable-extensions-except=${root}`,
            `--load-extension=${root}`,
            '--ignore-certificate-errors',
            `--host-resolver-rules=${mock.resolverRules}`,
        ],
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    // The first start fills in the default options, pages opened before that have none.
    await worker.evaluate(async options => {
        while (!(await self.browser.storage.local.get('options')).options) {
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        await self.sauce.storage.update('options', options);
    }, options || {});
    return {
        mock,
        context,
        worker,
        page: await context.newPage(),
        close: async () => {
            await context.close();
            mock.close();
            fs.rmSync(profile, {recursive: true, force: true});
        },
    };
}
