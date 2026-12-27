/*
 * Screenshot a page of the extension.  See usage below.
 */
import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {launch, root} from './browser.mjs';

const usage = `Usage: node test/e2e/shot.mjs <path> [options]
  <path>              e.g. /sauce/friends?year=2026
  --out FILE          default: builds/shot.png
  --size WxH          default: 1200x900
  --options JSON      extension options, e.g. '{"theme": "dark"}'
  --wait SELECTOR     wait until visible     } can be repeated,
  --click SELECTOR                           } run in the order given
  --hover SELECTOR                           }`;

const {values, positionals, tokens} = parseArgs({
    allowPositionals: true,
    tokens: true,
    options: {
        out: {type: 'string', default: path.join(root, 'builds/shot.png')},
        size: {type: 'string', default: '1200x900'},
        options: {type: 'string', default: '{}'},
        wait: {type: 'string', multiple: true},
        click: {type: 'string', multiple: true},
        hover: {type: 'string', multiple: true},
    },
});
if (positionals.length !== 1) {
    console.error(usage);
    process.exit(1);
}
const [width, height] = values.size.split('x').map(Number);
const {page, close} = await launch({
    stravaCSS: true,
    options: JSON.parse(values.options),
    viewport: {width, height},
});
try {
    page.setDefaultTimeout(20000);
    page.on('pageerror', e => console.error('Page error:', e.message));
    await page.goto(`https://www.strava.com${positionals[0]}`);
    await page.waitForSelector('html.sauce-booted');
    for (const {kind, name, value} of tokens) {
        if (kind === 'option' && name === 'wait') {
            await page.waitForSelector(value);
        } else if (kind === 'option' && ['click', 'hover'].includes(name)) {
            await page[name](value);
        }
    }
    await page.waitForTimeout(500);  // Let transitions settle
    fs.mkdirSync(path.dirname(values.out), {recursive: true});
    await page.screenshot({path: values.out});
    console.log(path.resolve(values.out));
} finally {
    await close();
}
