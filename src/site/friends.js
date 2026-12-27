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


    class PageView extends view.SauceView {
        static tpl = 'friends.html';
        static localeNS = 'friends';

        get events() {
            return {
                'change input[name="year"]': 'onYearChange',
                'change input[name="following-only"]': 'onFollowingOnlyChange',
                'click .btn.scan': 'onScanClick',
                'click .btn.cancel': 'onCancelClick',
            };
        }

        async init(...args) {
            await super.init(...args);
            this.maxYear = new Date().getFullYear();
            this.scanner = new sauce.friends.FriendsScanner(athleteId);
            this.scanner.addEventListener('progress', ev => this.showProgress(ev.data));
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
                selfId: athleteId,
            });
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
