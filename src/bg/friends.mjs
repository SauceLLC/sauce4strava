/* global sauce */

import * as locks from '/src/common/jscoop/locks.mjs';
import * as net from './net.mjs';

const namespace = 'friends';
const requestPause = 200; // be gentle with Strava's servers
const heartbeatInterval = 10000;
const scanCache = new sauce.cache.TTLCache('friends-scan', 90 * 86400 * 1000);


function scanKey(athleteId, year) {
    return `${athleteId}-${year}`;
}


async function getScan(athleteId, year) {
    return await scanCache.get(scanKey(athleteId, year));
}
sauce.proxy.export(getScan, {namespace});


/*
 * Finds who was on each ride and run of a year.  The raw findings are saved, not the counts, so
 * that changing the count settings or manual entries does not require more Strava requests.
 */
class FriendsScanner extends sauce.proxy.Eventing {
    constructor(athleteId) {
        super();
        this.athleteId = athleteId;
        this._cancelEvent = new locks.Event();
    }

    delete() {
        // The page is gone..
        this._cancelEvent.set();
    }

    cancel() {
        this._cancelEvent.set();
    }

    /* Resolves to undefined if cancelled */
    async scan(year) {
        this._cancelEvent.clear();
        this._progress = {};
        // Throttle backoffs are long enough for the browser to suspend an otherwise idle worker.
        const heartbeat = setInterval(() => this._emitProgress(), heartbeatInterval);
        try {
            const activities = await this._getActivities(year);
            for (const [i, x] of activities.entries()) {
                this._emitProgress({done: i, total: activities.length});
                x.athletes = await this._getGroupAthletes(x.id);
            }
            const scan = {ts: Date.now(), activities};
            await scanCache.set(scanKey(this.athleteId, year), scan);
            return scan;
        } catch(e) {
            if (!this._cancelEvent.isSet()) {
                throw e;
            }
        } finally {
            clearInterval(heartbeat);
        }
    }

    _emitProgress(progress) {
        if (progress) {
            this._progress = progress;
        }
        if (!this._cancelEvent.isSet()) {
            const ev = new Event('progress');
            ev.data = this._progress;
            this.dispatchEvent(ev);
        }
    }

    async _fetchJSON(urn) {
        if (this._hasFetched) {
            await Promise.race([sauce.sleep(requestPause), this._cancelEvent.wait()]);
        }
        this._hasFetched = true;
        if (this._cancelEvent.isSet()) {
            throw new net.CancelledError();
        }
        const resp = await net.retryFetch(urn, {
            cancelEvent: this._cancelEvent,
            headers: {accept: 'application/json'},
        });
        try {
            return await resp.json();
        } catch(e) {
            // Strava returns HTML when the session is not valid.
            throw new Error(`Unexpected response from Strava (logged out?): ${urn}`);
        }
    }

    async _getActivities(year) {
        const activities = new Map(); // An upload during the scan can shift entries to the next page
        for (let page = 1;; page++) {
            const q = new URLSearchParams({new_activity_only: 'false', page});
            const data = await this._fetchJSON(`/athlete/training_activities?${q}`);
            let reachedOlderYear = false;
            for (const x of data.models) {
                // start_date_local_raw is the local start time stored as if it were UTC
                const activityYear = new Date(x.start_date_local_raw * 1000).getUTCFullYear();
                if (Number.isNaN(activityYear)) {
                    throw new Error(`Unexpected activity date from Strava: ${x.id}`);
                }
                if (activityYear < year) {
                    reachedOlderYear = true;
                }
                const group = sauce.friends.getSportGroup(x.sport_type);
                if (activityYear === year && group) {
                    activities.set(x.id, {id: x.id, name: x.name, group});
                }
            }
            // Activities are listed newest first
            if (reachedOlderYear || !data.models.length || page * data.perPage >= data.total) {
                return Array.from(activities.values());
            }
        }
    }

    async _getGroupAthletes(activityId) {
        const data = await this._fetchJSON(`/feed/activity/${activityId}/group_athletes`);
        return (data.athletes || []).map(x => ({
            id: Number(x.id),
            name: x.name,
            following: !!x.is_following,
        }));
    }
}
sauce.proxy.export(FriendsScanner, {namespace});
