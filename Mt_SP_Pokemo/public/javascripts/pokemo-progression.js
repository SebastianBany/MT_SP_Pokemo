(function (global) {
    const storageKey = 'pokemoProgression';
    const pointsToEvolve = 100;
    const maxLevel = 3;
    // Die drei Werte stehen für Level 1, 2 und 3.
    const xpPerWin = [5, 2, 1];
    const xpPerLoss = [2, 1, 2];
    const levelElement = document.getElementById('profileLevel');
    const xpBar = document.querySelector('.xp-bar');
    const xpProgress = document.querySelector('.xp-progress');
    const xpLabel = document.querySelector('.xp-label');

    function getProgress() {
        const saved = global.localStorage.getItem(storageKey);
        if (saved === null) return { level: 1, xp: 0 };

        const progress = JSON.parse(saved);
        const { level, xp } = progress || {};
        if (!Number.isSafeInteger(level) || level < 1 || level > maxLevel
            || !Number.isSafeInteger(xp) || xp < 0
            || (level < maxLevel && xp >= pointsToEvolve)) {
            throw new Error('The saved Pokemo progression is invalid.');
        }
        return progress;
    }

    function render() {
        const { level, xp } = getProgress();
        // Auf Level 3 können die XP weiter steigen, auch wenn der Balken voll ist.
        const percent = Math.min(xp, pointsToEvolve);
        if (levelElement) levelElement.textContent = `Level ${level}`;
        if (xpProgress) xpProgress.style.width = `${percent}%`;
        xpBar?.setAttribute('aria-valuenow', String(percent));
        if (!xpLabel) return;

        xpLabel.textContent = level < maxLevel ? `${xp} / ${pointsToEvolve} XP` : `${xp} XP`;
        xpLabel.title = level < maxLevel
            ? `${pointsToEvolve - xp} XP bis zur nächsten Entwicklung`
            : 'Maximale Entwicklung erreicht; XP werden weiter gesammelt.';
    }

    function notify(progress, previousLevel) {
        render();
        global.dispatchEvent(new CustomEvent('pokemo-progression-change', {
            detail: { ...progress, formChanged: progress.level !== previousLevel }
        }));
        return progress;
    }

    function reset() {
        const previousLevel = getProgress().level;
        global.localStorage.removeItem(storageKey);
        return notify(getProgress(), previousLevel);
    }

    function getActivePokemonId(starterPokemonId) {
        if (![1, 4, 7].includes(starterPokemonId)) {
            throw new RangeError('Choose one of the three starter Pokémon.');
        }
        // Die drei Entwicklungsreihen haben fortlaufende IDs: 1–3, 4–6 und 7–9.
        return starterPokemonId + getProgress().level - 1;
    }

    function completeGame(wasLoss) {
        if (typeof wasLoss !== 'boolean') {
            throw new TypeError('The game result must indicate whether it was a loss.');
        }

        const progress = getProgress();
        const level = progress.level;
        const change = wasLoss ? -xpPerLoss[level - 1] : xpPerWin[level - 1];
        progress.xp += change;
        if (!Number.isSafeInteger(progress.xp)) {
            throw new RangeError('The saved Pokemo XP is too large.');
        }

        // Beim Levelwechsel starten die XP wieder bei 0.
        if (progress.xp < 0) {
            progress.level = Math.max(1, level - 1);
            progress.xp = 0;
        } else if (level < maxLevel && progress.xp >= pointsToEvolve) {
            progress.level++;
            progress.xp = 0;
        }

        global.localStorage.setItem(storageKey, JSON.stringify(progress));
        return notify(progress, level);
    }

    global.PokemoProgression = Object.freeze({ completeGame, getActivePokemonId, getProgress, reset });
    global.addEventListener('storage', (event) => {
        if (event.key === storageKey) render();
    });
    render();
})(window);
