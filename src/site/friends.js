/* global sauce, jQuery */

sauce.ns('friendsPage', async ns => {
    'use strict';

    const L = sauce.locale;
    const H = L.human;

    await Promise.all([
        L.init(),
        sauce.propDefined('Backbone'),
        sauce.propDefined('currentAthlete'),
        sauce.proxy.connected,
    ]);
    const view = await import(sauce.getURL('/src/site/view.mjs'));
    const athleteId = Number(self.currentAthlete.id);


    async function getManual() {
        const stored = await sauce.storage.get('friends_manual');
        return (stored && stored[athleteId]) || {};
    }


    function parseActivityId(value) {
        const m = value.trim().match(/^([0-9]+)$|\/activities\/([0-9]+)/);
        return m && (m[1] || m[2]);
    }


    class PageView extends view.SauceView {
        static tpl = 'friends.html';
        static localeNS = 'friends';

        get events() {
            return {
                'change input[name="year"]': 'onYearChange',
                'change input[name="following-only"]': 'onFollowingOnlyChange',
                'click .btn.scan': 'onScanClick',
                'click .btn.cancel': 'onCancelClick',
                'click .btn.manual-remove': 'onManualRemoveClick',
                'submit .manual form': 'onManualSubmit',
            };
        }

        async init(...args) {
            await super.init(...args);
            this.maxYear = new Date().getFullYear();
            this.scanner = new sauce.friends.FriendsScanner(athleteId);
            this.scanner.addEventListener('progress', ev => this.showProgress(ev.data));
            this.manual = await getManual();
            this.followingOnly = (await sauce.storage.getPref('friends.followingOnly')) ?? true;
            const year = Number(new URLSearchParams(location.search).get('year'));
            await this.loadYear(this.isValidYear(year) ? year : this.maxYear);
        }

        isValidYear(year) {
            return Number.isInteger(year) && year >= 1970 && year <= this.maxYear;
        }

        async loadYear(year) {
            this.year = year;
            this.error = null;
            this.scan = null;
            const scan = await sauce.friends.getScan(athleteId, year);
            if (this.year === year) {
                this.scan = scan;
            }
        }

        async renderAttrs() {
            const activities = this.scan ? this.scan.activities : [];
            const {people, withFriends} = sauce.friends.countFriends(activities, {
                followingOnly: this.followingOnly,
                manual: this.manual,
                selfId: athleteId,
            });
            const activityNames = new Map(activities.map(x => [String(x.id), x.name || String(x.id)]));
            const names = new Set(activities.flatMap(x => x.athletes.map(a => a.name)));
            return {
                year: this.year,
                maxYear: this.maxYear,
                followingOnly: this.followingOnly,
                scanning: this.scanning,
                scan: this.scan,
                error: this.error,
                people,
                summary: await L.getMessage('friends_summary',
                                            [H.number(withFriends), H.number(activities.length)]),
                manualEntries: Object.entries(this.manual).flatMap(([activityId, names]) =>
                    names.map(name => ({activityId, name, activityName: activityNames.get(activityId)}))),
                names: Array.from(names).sort((a, b) => a.localeCompare(b)),
                humanNumber: H.number,
                humanDate: x => H.datetime(x),
            };
        }

        /* The scan never settles if the browser kills the background worker, so watch its heartbeat */
        async runScan() {
            this.silentChecks = 0;
            let interval;
            const lost = new Promise((_, reject) => {
                interval = setInterval(() => {
                    if (++this.silentChecks > 6) {
                        reject(new Error('Lost connection to the background worker'));
                    }
                }, 5000);
            });
            try {
                return await Promise.race([this.scanner.scan(this.year), lost]);
            } finally {
                clearInterval(interval);
            }
        }

        showProgress({done, total}) {
            this.silentChecks = 0;
            if (!this.scanning || total === undefined) {
                return;
            }
            const progress = this.el.querySelector('progress');
            if (!progress) {
                return;
            }
            progress.max = total;
            progress.value = done;
            this.el.querySelector('.listing').classList.add('hidden');
            this.el.querySelector('.checking').classList.remove('hidden');
            this.el.querySelector('.checking .count').textContent = `${H.number(done)} / ${H.number(total)}`;
        }

        async onYearChange(ev) {
            const year = Number(ev.currentTarget.value);
            if (!this.isValidYear(year)) {
                ev.currentTarget.reportValidity();
                return;
            }
            await this.loadYear(year);
            history.replaceState(null, null, `${location.pathname}?year=${this.year}`);
            await this.render();
        }

        async onFollowingOnlyChange(ev) {
            this.followingOnly = ev.currentTarget.checked;
            await sauce.storage.setPref('friends.followingOnly', this.followingOnly);
            await this.render();
        }

        async onScanClick() {
            if (this.scanning) {
                return;
            }
            this.scanning = true;
            this.error = null;
            await this.render();
            try {
                this.scan = (await this.runScan()) || this.scan;
            } catch(e) {
                console.error('Friends scan error:', e);
                this.error = e.message;
            } finally {
                this.scanning = false;
            }
            await this.render();
        }

        async onCancelClick(ev) {
            ev.currentTarget.disabled = true;
            await this.scanner.cancel();
        }

        async onManualSubmit(ev) {
            ev.preventDefault();
            const data = new FormData(ev.currentTarget);
            const activityId = parseActivityId(data.get('activity'));
            const name = data.get('name').trim();
            if (activityId && name) {
                await this.updateManual(activityId, names => [...names.filter(x => x !== name), name]);
            }
        }

        async onManualRemoveClick(ev) {
            const {activity, name} = ev.currentTarget.dataset;
            await this.updateManual(activity, names => names.filter(x => x !== name));
        }

        async updateManual(activityId, callback) {
            const manual = await getManual();
            const names = callback(manual[activityId] || []);
            if (names.length) {
                manual[activityId] = names;
            } else {
                delete manual[activityId];
            }
            await sauce.storage.update('friends_manual', {[athleteId]: manual});
            this.manual = manual;
            await this.render();
        }
    }


    async function load() {
        const $page = jQuery(document.getElementById('error404'));
        $page.empty();
        $page.removeClass();  // removes all
        $page[0].id = 'sauce-friends-view';
        document.title = `${await L.getMessage('menu_friends')} | Sauce`;
        ns.pageView = new PageView({el: $page});
        await ns.pageView.render();
    }


    if (['interactive', 'complete'].indexOf(document.readyState) === -1) {
        addEventListener('DOMContentLoaded', load);
    } else {
        load();
    }
});
