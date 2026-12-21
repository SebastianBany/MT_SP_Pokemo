(function (global) {
    const storageKey = 'pokemoPoints';
    const initialBalance = 500;
    const balanceElement = document.getElementById('pokemonPoints');
    const saved = localStorage.getItem(storageKey);

    // Neue Spieler und Spielstände mit dem alten Startwert von 100 bekommen 500 Punkte.
    if (saved === null || saved === '100') {
        localStorage.setItem(storageKey, String(initialBalance));
    }

    function getBalance() {
        const balance = Number(localStorage.getItem(storageKey));
        const rounded = Math.ceil(balance);
        if (balance < 0 || !Number.isSafeInteger(rounded)) {
            throw new Error('The saved Pokemo points balance is invalid.');
        }
        if (rounded !== balance) localStorage.setItem(storageKey, String(rounded));
        return rounded;
    }

    function render() {
        if (balanceElement) balanceElement.textContent = String(getBalance());
    }

    // Beide Spiele und der Ei-Kauf ändern hier dasselbe Guthaben.
    function setBalance(balance) {
        if (!Number.isFinite(balance) || balance < 0) {
            throw new TypeError('The Pokemo points balance must be a non-negative number.');
        }
        const rounded = Math.ceil(balance);
        if (!Number.isSafeInteger(rounded)) {
            throw new RangeError('The Pokemo points balance is too large.');
        }
        localStorage.setItem(storageKey, String(rounded));
        render();
        global.dispatchEvent(new CustomEvent('pokemo-points-change', { detail: rounded }));
    }

    function reset() {
        setBalance(initialBalance);
    }

    global.PokemoPoints = Object.freeze({ getBalance, setBalance, reset });
    // Auch Änderungen aus einem anderen Tab sollen im Profil erscheinen.
    global.addEventListener('storage', (event) => {
        if (event.key === storageKey) render();
    });
    render();
})(window);
