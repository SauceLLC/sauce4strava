/*
 * Open a visible browser with the extension on the real Strava, for testing by hand.
 * The profile is kept outside of the repo because it holds the Strava login.
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {findChromium, root} from './browser.mjs';

const profile = path.join(os.homedir(), '.cache/sauce4strava-browser');
fs.mkdirSync(profile, {recursive: true, mode: 0o700});
// Not started by Playwright, some logins refuse automated browsers.
spawn(findChromium(), [
    `--user-data-dir=${profile}`,
    `--disable-extensions-except=${root}`,
    `--load-extension=${root}`,
    '--no-first-run',
    '--no-default-browser-check',
    `https://www.strava.com${process.argv[2] || '/sauce/friends'}`,
], {detached: true, stdio: 'ignore'}).unref();
console.log(`Browser started, profile: ${profile}`);
