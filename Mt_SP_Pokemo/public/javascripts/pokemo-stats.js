(function (global) {
    const storageKey = 'pokemoStatistics';
    const played = document.getElementById('statisticsPlayed');
    const won = document.getElementById('statisticsWon');
    const rate = document.getElementById('statisticsWinRate');
    const caption = document.getElementById('statisticsWinRateCaption');
    const points = document.getElementById('statisticsPoints');

    function getStats() {
        const saved = global.localStorage.getItem(storageKey);
        if (saved === null) {
            const empty = { playedRounds: 0, wonRounds: 0, earnedPoints: 0 };
            global.localStorage.setItem(storageKey, JSON.stringify(empty));
            return empty;
        }

        const stats = JSON.parse(saved);
        const { playedRounds, wonRounds, earnedPoints } = stats || {};
        if (!Number.isSafeInteger(playedRounds) || playedRounds < 0
            || !Number.isSafeInteger(wonRounds) || wonRounds < 0 || wonRounds > playedRounds
            || !Number.isFinite(earnedPoints) || earnedPoints < 0) {
            throw new Error('The saved Pokemo statistics are invalid.');
        }
        return stats;
    }

    function render() {
        const { playedRounds, wonRounds, earnedPoints } = getStats();
        if (!played) return;

        const percent = playedRounds ? (wonRounds / playedRounds) * 100 : 0;
        played.textContent = playedRounds.toLocaleString('de-DE');
        won.textContent = wonRounds.toLocaleString('de-DE');
        caption.textContent = `${won.textContent} von ${played.textContent} Runden`;
        rate.textContent = percent.toLocaleString('de-DE', {
            minimumFractionDigits: 1, maximumFractionDigits: 1
        }) + ' %';
        points.textContent = earnedPoints.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    }

    // Die Statistik zählt alle verdienten Punkte, auch wenn man sie später ausgibt.
    function completeRound(roundWon, earnedPoints) {
        if (typeof roundWon !== 'boolean') {
            throw new TypeError('The round result must be a boolean.');
        }
        if (!Number.isFinite(earnedPoints) || earnedPoints < 0) {
            throw new TypeError('Earned Pokemo points must be a non-negative number.');
        }

        const stats = getStats();
        if (stats.playedRounds === Number.MAX_SAFE_INTEGER) {
            throw new RangeError('The saved Pokemo round statistics are too large.');
        }

        stats.playedRounds++;
        if (roundWon) stats.wonRounds++;
        stats.earnedPoints = Math.round((stats.earnedPoints + earnedPoints) * 10) / 10;
        global.localStorage.setItem(storageKey, JSON.stringify(stats));
        render();
        // Nach jeder Runde prüfen wir, ob das Abzeichen „Stammspieler“ fällig ist.
        global.dispatchEvent(new CustomEvent('pokemo-stats-change'));
    }

    global.PokemoStats = Object.freeze({ completeRound, getStats });
    global.addEventListener('storage', (event) => {
        if (event.key === storageKey) render();
    });
    render();
})(window);
