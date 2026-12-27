/* global sauce */
/*
 * Note that all async work happens with callbacks AFTER the DOM is updated.
 * In some cases like analysis the menu nav actually gets moved around, so we
 * need to be immediate and need closures on the elements at the time of creation.
 */

(function () {
    'use strict';

    const perfMenu = [{
        localeKey: 'fitness',
        tmpText: 'Fitness Tracking',
        href: '/sauce/performance/fitness',
        icon: 'analytics-duotone',
    }, {
        localeKey: 'peaks',
        tmpText: 'Peak Performances',
        href: '/sauce/performance/peaks',
        icon: 'medal-duotone',
    }/*, {
        localeKey: 'compare',
        tmpText: 'Compare Activities',
        href: '/sauce/performance/compare',
        icon: 'balance-scale-right-duotone',
    }*/];
    const friendsMenu = [{
        localeKey: '/menu_friends',
        tmpText: 'Activities with Friends',
        href: '/sauce/friends',
        icon: 'biking-duotone',
    }];
    const localesPromise = sauce.locale.getMessagesObject(
        ['/performance', '/options', ...[...perfMenu, ...friendsMenu].map(x => x.localeKey)],
        'menu_performance');


    function load() {
        _loadSauceGroup();
        _loadOptions();
        _removeBadCSS();
    }


    function _loadOptions() {
        let menuEl = document.querySelector('#global-header .user-nav .user-menu .options');
        if (!menuEl) {
            // React page
            menuEl = document.querySelector('#global-header ul[aria-labelledby="athlete-menu"]');
            if (!menuEl) {
                console.warn("Unable to add Sauce Options to global header menu");
                return;
            }
        }
        if (menuEl.querySelector('.sauce-options-menu-item')) {
            return;
        }
        const a = document.createElement('a');
        const span = document.createElement('span');
        span.textContent = `Sauce Options`;
        a.appendChild(span);
        localesPromise.then(locales => span.textContent = `Sauce ${locales.options}`);
        const logo = document.createElement('img');
        logo.src = sauce.getURL('images/logo_horiz_128x48.png');
        a.appendChild(logo);
        a.href = 'javascript:void(0);';
        a.addEventListener('click', () => sauce.menu.openOptionsPage());
        const item = document.createElement('li');
        item.classList.add('sauce-options-menu-item');
        item.appendChild(a);
        menuEl.appendChild(item);
    }


    function _loadSauceGroup() {
        // Only permit legacy safari from seeing performance since we already let them.
        const showPerf = !sauce.hideBonusFeatures && (sauce.patronLegacy || !sauce.isSafari());
        if (document.querySelector('#global-header .sauce-options-menu-group')) {
            return;
        }
        const group = document.createElement('li');
        group.classList.add('sauce-options-menu-group');
        const callout = document.createElement('div');
        callout.classList.add('sauce-callout');
        const calloutSpan = document.createElement('span');
        calloutSpan.textContent = showPerf ? `Sauce Performance` : `Sauce`;
        callout.appendChild(calloutSpan);
        if (showPerf) {
            localesPromise.then(locales => calloutSpan.textContent = `Sauce ${locales.performance}`);
        }
        const calloutLogo = document.createElement('img');
        calloutLogo.src = sauce.getURL('images/logo_horiz_128x48.png');
        callout.appendChild(calloutLogo);
        group.appendChild(callout);
        const list = document.createElement('ul');
        group.appendChild(list);
        for (const x of [...(showPerf ? perfMenu : []), ...friendsMenu]) {
            const item = document.createElement('li');
            const a = document.createElement('a');
            const span = document.createElement('span');
            a.appendChild(span);
            a.href = x.href;
            if (x.tmpText) {
                span.textContent = x.tmpText;
            }
            if (x.localeKey) {
                localesPromise.then(locales => span.textContent = locales[x.localeKey.replace(/^\//, '')]);
            }
            if (x.icon) {
                sauce.fetch(sauce.getURL(`images/fa/${x.icon}.svg`)).then(resp =>
                    resp.text().then(svg => sauce.adjacentNodeContents(a, 'afterbegin', svg)));
            }
            if (location.pathname.startsWith(x.href)) {
                item.classList.add('selected');
            }
            item.appendChild(a);
            list.appendChild(item);
        }

        const options = document.querySelector(
            '#global-header .global-nav [data-log-category="training"] .options');
        if (options) {
            const refEl = options.querySelector('li.premium');
            if (refEl) {
                refEl.insertAdjacentElement('beforebegin', group);
            }
        } else {
            // React page with obfuscated HTML.
            const prev = document.querySelector(
                '#global-header ul[aria-labelledby="training-menu"] li > a[href="/athlete/training"]');
            if (prev) {
                prev.parentElement.insertAdjacentElement('afterend', group);
            } else {
                console.warn("Unable to add Sauce Performance to global header menu");
            }
        }
    }


    function _removeBadCSS() {
        const inviteCss = document.querySelector('#global-header #container-nav > link[rel="stylesheet"]');
        if (inviteCss) {
            inviteCss.remove();
        }
    }

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        load();
    } else {
        addEventListener('DOMContentLoaded', load);
    }
    addEventListener('load', load); // handle react pages like dashboard that wipe us out
    setTimeout(load, 1000);  // extra paranoia and lazy XXX replace with mutation observer and limit count
})();
