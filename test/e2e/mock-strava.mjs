/*
 * A local stand-in for www.strava.com, so the extension can run without a Strava account.
 * To support a new feature, add the endpoints it reads to `routes` and its data to `fixtures`.
 */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const stravaCDN = 'd3nn82uaxijpm6.cloudfront.net';

// Same libraries that Strava's own pages provide
const pageLibs = ['jquery/dist/jquery.js', 'underscore/underscore-umd.js', 'backbone/backbone.js']
    .map(x => fs.readFileSync(path.join(import.meta.dirname, '../../node_modules', x), 'utf8')).join('\n');

const ada = {id: 1, name: 'Ada Example', is_following: true};
const ben = {id: 2, name: 'Ben Sample', is_following: true};
const cleo = {id: 3, name: 'Cleo <i>Test</i>', is_following: true};  // Must show as text
const stranger = {id: 4, name: 'Stranger Danger', is_following: false};

function activity(id, sport_type, date, name, athletes=[]) {
    return {id, sport_type, name, athletes, start_date_local_raw: Date.parse(`${date}T09:00:00Z`) / 1000};
}

export const fixtures = {
    athleteId: 77,
    perPage: 5,
    activities: [  // Newest first, like Strava
        activity(9012, 'Ride', '2026-06-20', 'Coffee ride', [ada, ben]),
        activity(9011, 'Walk', '2026-06-18', 'Dog walk', [ada]),  // Not a ride or run
        activity(9010, 'Run', '2026-06-14', 'Sunday long run', [ada, ada]),  // Listed twice
        activity(9009, 'GravelRide', '2026-05-30', 'Gravel loop', [ada, stranger]),
        activity(9008, 'TrailRun', '2026-05-10', 'Forest trail', [stranger]),
        activity(9007, 'Ride', '2026-04-12', 'Solo spin'),
        activity(9006, 'VirtualRide', '2026-02-01', 'Trainer race', [cleo]),
        activity(9005, 'Run', '2026-01-01', 'New Year run', [ben, ada]),
        activity(9004, 'Run', '2025-12-31', 'Last run of the year', [ben]),
        activity(9003, 'Ride', '2025-08-08', 'Summer ride', [ada]),
        activity(9002, 'Ride', '2025-03-03', 'Spring ride'),
        activity(9001, 'Ride', '2024-07-07', 'Old ride', [ada]),
    ],
};

/* [path pattern, (match, URL) => JSON response] */
const routes = [
    [/^\/athlete\/training_activities$/, (m, url) => {
        const {activities, perPage} = fixtures;
        const page = Number(url.searchParams.get('page') || 1);
        const models = activities.slice((page - 1) * perPage, page * perPage)
            .map(({athletes, ...x}) => ({...x, start_time: new Date(x.start_date_local_raw * 1000)}));
        return {models, page, perPage, total: activities.length};
    }],
    [/^\/feed\/activity\/([0-9]+)\/group_athletes$/, m =>
        ({athletes: fixtures.activities.find(x => x.id === Number(m[1])).athletes})],
];


/* Strava's 404 page is where all /sauce/* pages are shown. */
function renderPage(stylesheets) {
    const link = (href, text) => `<li><a href="${href}">${text}</a></li>`;
    return `<!doctype html>
<html class="logged-in responsive feed3p0 old-login strava-orion" lang="en-US">
<head>
    <meta charset="utf-8"/>
    <title>Mock Strava</title>
    ${stylesheets.map(x => `<link rel="stylesheet" href="${x}"/>`).join('\n')}
    <script src="/mock/libs.js"></script>
</head>
<body>
    <header id="global-header"><nav class="nav-bar container collapsable-nav">
        <div class="branding"><a class="branding-content" href="/"><span class="sr-only">Strava</span></a></div>
        <div class="nav-container collapse" id="container-nav">
            <ul class="global-nav nav-group">
                <li class="nav-item drop-down-menu" data-log-category="training">
                    <a class="nav-link selection" href="/athlete/training">Training</a>
                    <ul class="options">
                        ${link('/athlete/calendar', 'Training Calendar')}
                        ${link('/athlete/training', 'My Activities')}
                        <li class="premium"><a href="/athlete/fitness">Fitness &amp; Freshness</a></li>
                    </ul>
                </li>
            </ul>
            <ul class="user-nav nav-group">
                <li class="nav-item drop-down-menu user-menu"><ul class="options"></ul></li>
            </ul>
        </div>
    </nav></header>
    <div class="error4xx error-page" id="error404"><h1>Mock 404</h1></div>
    <script>
        class Formatter { shortUnitKey() { return 'x'; } }
        self.Strava = {I18n: new Proxy({FormatterTranslations: {}, UnitSystemSource: {}}, {
            get: (target, key) => key in target ? target[key] : Formatter,
        })};
        self.currentAthlete = {
            id: ${fixtures.athleteId},
            isPremium: () => false,
            isLoggedIn: () => true,
            get: () => undefined,
        };
    </script>
</body>
</html>`;
}


/* Only public files, requested without a login.  Their names change with every Strava release. */
async function findStravaStylesheets() {
    try {
        const resp = await fetch('https://www.strava.com/404', {signal: AbortSignal.timeout(10000)});
        const links = (await resp.text()).match(/<link[^>]+rel="stylesheet"[^>]*>/g) || [];
        return links.map(x => x.match(/href="(?:https:)?(\/\/[^"]+)"/)?.[1])
            .filter(x => x?.startsWith(`//${stravaCDN}/`));
    } catch(e) {
        return [];
    }
}


function createCert() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-strava-'));
    try {
        execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
                                 '-subj', '/CN=www.strava.com', '-keyout', `${dir}/key`, '-out', `${dir}/cert`],
                     {stdio: 'ignore'});
        return {key: fs.readFileSync(`${dir}/key`), cert: fs.readFileSync(`${dir}/cert`)};
    } finally {
        fs.rmSync(dir, {recursive: true});
    }
}


export async function startMockStrava({stravaCSS=false}={}) {
    const stylesheets = stravaCSS ? await findStravaStylesheets() : [];
    if (stravaCSS && !stylesheets.length) {
        console.warn("Could not get Strava's stylesheets: showing the page without them");
    }
    const mock = {
        requests: [],  // {ts, path} of every JSON endpoint request
        override: null,  // Set to {status, body} to answer all JSON endpoints with it
    };
    const server = https.createServer(createCert(), (req, resp) => {
        const send = (status, type, body) => resp.writeHead(status, {'content-type': type}).end(body);
        const url = new URL(req.url, 'https://www.strava.com');
        if (req.headers.host !== 'www.strava.com') {
            return send(404, 'text/plain', '');
        } else if (url.pathname === '/mock/libs.js') {
            return send(200, 'text/javascript', pageLibs);
        }
        for (const [pattern, handler] of routes) {
            const match = url.pathname.match(pattern);
            if (match) {
                mock.requests.push({ts: Date.now(), path: req.url});
                return mock.override ?
                    send(mock.override.status, 'text/html', mock.override.body || '') :
                    send(200, 'application/json', JSON.stringify(handler(match, url)));
            }
        }
        send(404, 'text/html', renderPage(stylesheets));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const {port} = server.address();
    // Nothing but the stylesheets can leave this machine.
    mock.resolverRules = `MAP * 127.0.0.1:${port}` + (stylesheets.length ? `, EXCLUDE ${stravaCDN}` : '');
    mock.close = () => {
        server.close();
        server.closeAllConnections();
    };
    return mock;
}
