(function (global) {
    const storageKey = 'pokemoAchievements';
    const achievements = [
        {
            id: 'glutox-master', icon: '🔥', name: 'Glutox-Meister',
            description: 'Schaffe erstmals alle 8 Reihen bei Glutox.',
            condition: 'Schaffe in einer Runde alle 8 Reihen bei Glutox. Frühes Auszahlen zählt nicht.'
        },
        {
            id: 'unstoppable', icon: '🏆', name: 'Unaufhaltsam',
            description: 'Schaffe Glutox insgesamt 10-mal vollständig.',
            condition: 'Schaffe insgesamt 10 Glutox-Runden vollständig. Frühes Auszahlen zählt nicht.'
        },
        {
            id: 'first-jump', icon: '👣', name: 'Erster Sprung',
            description: 'Überlebe erstmals einen Sprung bei Pokecross.',
            condition: 'Überlebe mindestens einen Sprung bei Pokecross.'
        },
        {
            id: 'pokecross-legend', icon: '🌟', name: 'Pokecross-Legende',
            description: 'Erreiche alle 22 Sprünge bei Pokecross.',
            condition: 'Überlebe alle 22 Sprünge und erreiche das Ziel bei Pokecross.'
        },
        {
            id: 'regular-player', icon: '🎮', name: 'Stammspieler',
            description: 'Spiele insgesamt 50 Runden.',
            condition: 'Schließe insgesamt 50 Runden in Pokemo ab.'
        },
        {
            id: 'pokemo-veteran', icon: '🐣', name: 'Frisch geschlüpft',
            description: 'Öffne dein erstes Ei.',
            condition: 'Öffne dein erstes Ei in Pokemo.'
        }
    ];

    const byId = new Map(achievements.map((item) => [item.id, item]));
    const element = (id) => document.getElementById(id);
    const grid = element('achievementGrid');
    const dialog = element('achievementDialog');
    const toast = element('achievementToast');
    const toastQueue = [];

    function readData() {
        const saved = global.localStorage.getItem(storageKey);
        if (saved === null) {
            const empty = { unlocked: {}, completedGlutoxRuns: 0 };
            global.localStorage.setItem(storageKey, JSON.stringify(empty));
            return empty;
        }

        const data = JSON.parse(saved);
        const { unlocked, completedGlutoxRuns } = data || {};
        if (!unlocked || typeof unlocked !== 'object' || Array.isArray(unlocked)
            || !Number.isSafeInteger(completedGlutoxRuns) || completedGlutoxRuns < 0) {
            throw new Error('The saved Pokemo achievements are invalid.');
        }
        for (const date of Object.values(unlocked)) {
            if (typeof date !== 'string' || !Number.isFinite(Date.parse(date))) {
                throw new Error('A saved Pokemo achievement date is invalid.');
            }
        }
        return data;
    }

    function span(className, text) {
        const node = document.createElement('span');
        node.className = className;
        node.textContent = text;
        return node;
    }

    function render() {
        if (!grid) return;
        const { unlocked } = readData();
        let count = 0;
        grid.replaceChildren();
        for (const item of achievements) {
            const earned = Object.hasOwn(unlocked, item.id);
            if (earned) count++;
            const card = document.createElement('button');
            card.type = 'button';
            card.className = earned ? 'achievement-card is-unlocked' : 'achievement-card is-locked';
            card.dataset.achievementId = item.id;

            const icon = span('achievement-icon-wrap', item.icon);
            icon.setAttribute('aria-hidden', 'true');
            if (!earned) icon.appendChild(span('achievement-lock', '🔒'));
            card.append(icon, span('achievement-card-title', item.name),
                span('achievement-card-description', item.description));
            grid.appendChild(card);
        }
        element('achievementsCount').textContent = `${count} von ${achievements.length} freigeschaltet`;
    }

    // Bei mehreren neuen Abzeichen zeigen wir die Hinweise nacheinander an.
    function showNextToast() {
        if (!toast?.hidden || !toastQueue.length) return;
        const item = toastQueue.shift();
        element('achievementToastIcon').textContent = item.icon;
        element('achievementToastName').textContent = item.name;
        toast.hidden = false;
        global.setTimeout(() => {
            toast.hidden = true;
            showNextToast();
        }, 4000);
    }

    // Pro Abzeichen nur die erste Freischaltung speichern und anzeigen.
    function unlock(data, ids, counterChanged = false) {
        const earned = ids.filter((id) => !Object.hasOwn(data.unlocked, id));
        // Den Glutox-Zähler speichern wir auch ohne neues Abzeichen.
        if (!earned.length && !counterChanged) return;
        for (const id of earned) data.unlocked[id] = new Date().toISOString();
        global.localStorage.setItem(storageKey, JSON.stringify(data));
        render();
        for (const id of earned) toastQueue.push(byId.get(id));
        showNextToast();
    }

    function checkRoundAchievements() {
        if (global.PokemoStats.getStats().playedRounds >= 50) {
            unlock(readData(), ['regular-player']);
        }
    }

    function recordPokecrossProgress(position) {
        if (!Number.isSafeInteger(position) || position < 1 || position > 22) {
            throw new RangeError('Pokecross progress must be between 1 and 22 jumps.');
        }
        const ids = ['first-jump'];
        if (position === 22) ids.push('pokecross-legend');
        unlock(readData(), ids);
    }

    function recordGlutoxVictory() {
        const data = readData();
        if (data.completedGlutoxRuns === Number.MAX_SAFE_INTEGER) {
            throw new RangeError('The saved Glutox completion count is too large.');
        }
        data.completedGlutoxRuns++;
        const ids = ['glutox-master'];
        if (data.completedGlutoxRuns >= 10) ids.push('unstoppable');
        unlock(data, ids, true);
    }

    function recordEggHatch() {
        unlock(readData(), ['pokemo-veteran']);
    }

    grid?.addEventListener('click', (event) => {
        const card = event.target.closest('[data-achievement-id]');
        if (!card || !dialog) return;
        const item = byId.get(card.dataset.achievementId);
        const date = readData().unlocked[item.id];
        element('achievementDetailsIcon').textContent = item.icon;
        element('achievementDetailsTitle').textContent = item.name;
        element('achievementDetailsCondition').textContent = item.condition;
        const label = element('achievementDetailsDate');
        label.hidden = !date;
        if (date) label.textContent = 'Freigeschaltet am ' + new Date(date).toLocaleDateString('de-DE');
        dialog.showModal();
    });

    element('achievementDetailsClose')?.addEventListener('click', () => dialog.close());
    dialog?.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });

    global.PokemoAchievements = Object.freeze({ recordPokecrossProgress, recordGlutoxVictory, recordEggHatch });
    global.addEventListener('pokemo-stats-change', checkRoundAchievements);
    global.addEventListener('storage', (event) => {
        if (event.key === storageKey) render();
        if (event.key === 'pokemoStatistics') checkRoundAchievements();
    });
    render();
    checkRoundAchievements();
})(window);
