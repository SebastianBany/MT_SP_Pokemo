(function () {
    const rowCount = 8;
    const columnCount = 3;
    const firstRowSurvivalChance = 0.75;
    const lastRowSurvivalChance = 0.10;
    const jumpAnimationDuration = 380;
    const spriteLoadTimeout = 5000;
    const board = document.getElementById('glutoxBoard');
    const tiles = Array.from(document.querySelectorAll('.glutox-tile'));
    const pokemon = document.getElementById('glutoxPokemon');
    const startButton = document.getElementById('glutoxStart');
    const exitButton = document.getElementById('glutoxExit');
    const stakeInput = document.getElementById('glutoxStake');
    const allInButton = document.getElementById('glutoxAllIn');
    const betPanel = document.getElementById('glutoxBet');
    const availablePoints = document.getElementById('glutoxAvailablePoints');
    const status = document.getElementById('glutoxStatus');
    const stateLabel = document.getElementById('glutoxStateLabel');
    const multiplierLabel = document.getElementById('glutoxMultiplier');
    const payout = document.getElementById('glutoxPayout');
    const payoutAmount = document.getElementById('glutoxPayoutAmount');
    const gameOverOverlay = document.getElementById('glutoxGameOverOverlay');
    const restartButton = document.getElementById('glutoxRestart');

    if (!board || tiles.length !== rowCount * columnCount || !pokemon || !startButton
        || !exitButton || !stakeInput || !allInButton || !betPanel || !availablePoints || !status
        || !stateLabel || !multiplierLabel || !payout || !payoutAmount
        || !gameOverOverlay || !restartButton) {
        throw new Error('Glutox is missing required game elements.');
    }

    if (!window.PokemoPoints || !window.PokemoProfile || !window.PokeAPI) {
        throw new Error('Glutox requires the shared profile, points, and PokéAPI services.');
    }
    if (!window.PokemoEggCollection) {
        throw new Error('Glutox requires the shared Pokémon egg collection service.');
    }
    if (!window.PokemoStats || !window.PokemoAchievements || !window.PokemoProgression) {
        throw new Error('Glutox requires the shared statistics, achievements, and progression services.');
    }

    if (!window.PokemoAnimations) {
        throw new Error('Glutox requires the shared game animation service.');
    }

    let gameState = 'loading';
    let pokemonImageLoaded = false;
    let currentLevel = 0;
    let currentStake = 0;
    let allInSelected = false;
    let positionedTile = null;
    let transitionTimer = null;
    let roundRecorded = true;

    // Anzeige und Auszahlung verwenden für jede Reihe denselben Multiplikator.
    function multiplierFor(level) {
        if (level <= 0) {
            return 1;
        }

        return 1.04 * Math.pow(20 / 1.04, (level - 1) / (rowCount - 1));
    }

    // Die Chance auf eine sichere Landung sinkt von Reihe zu Reihe gleichmäßig.
    function survivalChanceFor(row) {
        const progress = row / (rowCount - 1);
        return firstRowSurvivalChance
            + (lastRowSurvivalChance - firstRowSurvivalChance) * progress;
    }

    // Zeigt den Multiplikator mit höchstens zwei Nachkommastellen an.
    function formatMultiplier(level) {
        return Number(multiplierFor(level).toFixed(2)).toString();
    }

    // Erlaubt Zehnerschritte oder bei „All-in“ das gesamte Guthaben.
    function stakeForRound(balance) {
        const stake = stakeInput.valueAsNumber;
        return Number.isSafeInteger(stake) && stake > 0
            && (stake % 10 === 0 || (allInSelected && stake === balance)) ? stake : null;
    }

    // Passt die Schaltflächen und Anzeigen an den aktuellen Spielstand an.
    function updateInterface() {
        const isPlaying = gameState === 'playing';
        const isRoundActive = isPlaying || gameState === 'jumping' || gameState === 'losing'
            || gameState === 'cashing-out' || gameState === 'game-over';
        const balance = window.PokemoPoints.getBalance();
        const stake = stakeForRound(balance);
        const labels = {
            loading: 'POKÉMON LÄDT',
            ready: 'BEREIT',
            playing: 'RUN LÄUFT',
            jumping: 'SPRUNG',
            losing: 'ABSTURZ',
            'cashing-out': 'GEWINN',
            lost: 'RUN BEENDET',
            'cashed-out': 'AUSGESTIEGEN',
            won: 'ZIEL ERREICHT',
            'game-over': 'GAME OVER',
            'load-error': 'OFFLINE'
        };

        betPanel.hidden = isRoundActive;
        exitButton.hidden = !isPlaying;
        exitButton.disabled = !isPlaying;
        exitButton.textContent = `Auszahlen (x${formatMultiplier(currentLevel)})`;
        availablePoints.textContent = balance.toLocaleString('de-DE');
        stakeInput.max = String(Math.floor(balance));
        allInButton.disabled = Math.floor(balance) < 1;
        startButton.disabled = gameState === 'loading'
            || (gameState !== 'load-error' && (!pokemonImageLoaded || stake === null || stake > balance));
        startButton.textContent = gameState === 'loading'
            ? 'Pokemo wird geladen ...'
            : gameState === 'load-error'
                ? 'Pokemo erneut laden'
                : gameState === 'ready' ? 'Runde starten' : 'Neue Runde';
        multiplierLabel.textContent = `x${formatMultiplier(currentLevel)}`;
        stateLabel.textContent = labels[gameState];
        stateLabel.dataset.state = gameState;
        window.PokemoAnimations.setGameOverVisible(
            gameOverOverlay,
            gameState === 'game-over',
            restartButton
        );

        tiles.forEach((tile) => {
            const row = Number(tile.dataset.row);
            tile.disabled = !isPlaying || row !== currentLevel;
        });
    }

    // Sucht in der Antwort der PokéAPI nach Bildern für das Pokémon.
    function spriteUrlsFor(pokemon) {
        const sprites = pokemon && pokemon.sprites;
        const artwork = sprites && sprites.other && sprites.other['official-artwork'];
        return [
            artwork && artwork.front_default,
            sprites && sprites.front_default
        ].filter(Boolean);
    }

    // Wenn ein Bild nicht lädt, probieren wir die nächste Adresse.
    function loadSprite(urls, index) {
        if (index >= urls.length) {
            return Promise.reject(new Error('No usable Pokemo image was returned by PokéAPI.'));
        }

        return new Promise((resolve, reject) => {
            const image = new Image();
            let timeout;
            const tryNextSprite = () => {
                window.clearTimeout(timeout);
                image.onload = null;
                image.onerror = null;
                loadSprite(urls, index + 1).then(resolve, reject);
            };

            image.onload = () => {
                window.clearTimeout(timeout);
                resolve(image);
            };
            image.onerror = tryNextSprite;
            timeout = window.setTimeout(tryNextSprite, spriteLoadTimeout);
            image.src = urls[index];
        });
    }

    // Wenn kein Bild lädt, läuft das Spiel ohne Pokémon-Bild weiter.
    function handlePokemonSpriteError(error) {
        console.warn('Glutox could not load the Pokemo image; the game will continue without it.', error);
        pokemonImageLoaded = true;
        pokemon.hidden = true;
        if (window.PokemoPoints.getBalance() === 0) {
            enterGameOver();
            return;
        }
        gameState = 'ready';
        status.textContent = 'Pokemo konnte nicht geladen werden. Du kannst trotzdem spielen.';
        updateInterface();
    }

    // Lädt das aktuelle Pokémon beim Spielstart und bei Änderungen im Profil.
    function loadPokemon() {
        gameState = 'loading';
        pokemonImageLoaded = false;
        status.textContent = 'Dein Pokemo wird geladen ...';
        updateInterface();

        const pokemonId = window.PokemoProfile.getCurrentPokemonId();
        window.PokeAPI.getPokemon(pokemonId)
            .then((pokemon) => loadSprite(spriteUrlsFor(pokemon), 0))
            .then((image) => {
                pokemon.src = image.src;
                pokemon.alt = `Pokemo Nummer ${pokemonId}`;
                pokemonImageLoaded = true;
                if (window.PokemoPoints.getBalance() === 0) {
                    enterGameOver();
                    return;
                }
                gameState = 'ready';
                status.textContent = `Dein Pokemo ist bereit. Wähle ein Feld in Reihe 1. Deine Chance: ${Math.round(survivalChanceFor(0) * 100)} %.`;
                updateInterface();
            })
            .catch(handlePokemonSpriteError);
    }

    // Setzt das Pokémon in die Mitte des Feldes oder auf die Startlinie.
    function positionPokemon(tile) {
        const boardRect = board.getBoundingClientRect();
        const target = tile || board.querySelector('.glutox-start-line');
        const targetRect = target.getBoundingClientRect();
        pokemon.style.left = `${targetRect.left - boardRect.left + targetRect.width / 2}px`;
        pokemon.style.top = `${targetRect.top - boardRect.top + targetRect.height / 2}px`;
        positionedTile = tile;
    }

    function clearTileHighlights() {
        tiles.forEach((tile) => {
            tile.classList.remove('is-safe', 'is-danger', 'is-unselected');
        });
    }

    // Entfernt die Markierungen und setzt das Pokémon zurück auf die Startlinie.
    function resetBoard() {
        clearTileHighlights();
        currentLevel = 0;
        pokemon.classList.remove('is-jumping');
        pokemon.style.opacity = '';
        pokemon.style.transform = '';
        pokemon.hidden = !pokemonImageLoaded;
        positionPokemon(null);
    }

    // Schreibt den Gewinn gut und zählt die Auszahlung auf dem Bildschirm hoch.
    function runPayout(state, message) {
        const amount = Math.round(currentStake * multiplierFor(currentLevel) * 10) / 10;
        const multiplier = formatMultiplier(currentLevel);
        gameState = 'cashing-out';
        payoutAmount.textContent = '+0';
        status.textContent = message;
        status.setAttribute('aria-live', 'off');
        window.PokemoPoints.setBalance(window.PokemoPoints.getBalance() + amount);
        updateInterface();
        payout.hidden = false;

        window.PokemoAnimations.animatePayout(payoutAmount, amount, () => {
            payout.hidden = true;
            gameState = state;
            const completedRound = recordCompletedRound(state === 'won', amount, false);
            if (state === 'won' && completedRound) {
                window.PokemoAchievements.recordGlutoxVictory();
            }
            status.setAttribute('aria-live', 'polite');
            status.textContent = `${message} Du erhältst ${amount.toLocaleString('de-DE')} Pokemo-Punkte (x${multiplier}).`;
            updateInterface();
        });
    }

    // Prüft die Feldwahl und entscheidet per Zufall, ob das Pokémon sicher landet.
    function chooseTile(tile) {
        if (gameState !== 'playing') {
            return;
        }

        const row = Number(tile.dataset.row);
        if (row !== currentLevel) {
            return;
        }

        const survivalChance = survivalChanceFor(row);
        const isSafe = Math.random() < survivalChance;
        tiles.forEach((rowTile) => {
            if (Number(rowTile.dataset.row) === row && rowTile !== tile) {
                rowTile.classList.add('is-unselected');
            }
        });
        tile.classList.add(isSafe ? 'is-safe' : 'is-danger');
        gameState = isSafe ? 'jumping' : 'losing';
        positionPokemon(tile);
        pokemon.classList.add('is-jumping');
        status.textContent = isSafe
            ? `Sicher! Reihe ${row + 1} geschafft, der Multiplikator steigt auf x${formatMultiplier(currentLevel + 1)}.`
            : `Oh nein! Dein Pokemo stürzt in Reihe ${row + 1} ab. Deine Chance lag bei ${Math.round(survivalChance * 100)} %.`;
        updateInterface();

        transitionTimer = window.setTimeout(() => {
            pokemon.classList.remove('is-jumping');
            if (!isSafe) {
                window.PokemoAnimations.animateFall((progress) => {
                    pokemon.style.opacity = String(1 - progress);
                    pokemon.style.transform = `translate(-50%, ${-78 + 173 * progress}%) rotate(${75 * progress}deg)`;
                }, () => {
                    pokemon.style.opacity = '';
                    pokemon.style.transform = '';
                    pokemon.hidden = true;
                    gameState = 'lost';
                    recordCompletedRound(false, 0, true);
                    status.textContent = `Bei deinem Sprung in Reihe ${row + 1} bist du abgestürzt. Dein bisher sicherer Weg bleibt grün markiert. Dein Einsatz von ${currentStake} Pokemo-Punkten ist verloren.`;
                    if (window.PokemoPoints.getBalance() === 0) {
                        enterGameOver();
                        return;
                    }
                    updateInterface();
                });
                return;
            }

            currentLevel += 1;
            if (currentLevel === rowCount) {
                runPayout('won', 'Alle acht Reihen geschafft!');
                return;
            }

            gameState = 'playing';
            status.textContent = `Sicher gelandet! Wähle ein Feld in Reihe ${currentLevel + 1}. Deine Chance: ${Math.round(survivalChanceFor(currentLevel) * 100)} %.`;
            updateInterface();
        }, jumpAnimationDuration);
    }

    // Prüft den Einsatz und zieht ihn zu Beginn der Runde vom Guthaben ab.
    function startGame() {
        if (!pokemonImageLoaded) {
            return;
        }

        const balance = window.PokemoPoints.getBalance();
        const stake = stakeForRound(balance);
        if (stake === null || stake > balance) {
            status.textContent = 'Der Einsatz muss ein Vielfaches von 10 oder dein gesamtes Guthaben sein.';
            updateInterface();
            stakeInput.focus();
            return;
        }

        currentStake = stake;
        allInSelected = false;
        window.PokemoPoints.setBalance(balance - currentStake);
        roundRecorded = false;
        window.clearTimeout(transitionTimer);
        payout.hidden = true;
        resetBoard();
        gameState = 'playing';
        status.textContent = `Die Runde läuft. Deine Chance in Reihe 1: ${Math.round(survivalChanceFor(0) * 100)} %.`;
        updateInterface();
    }

    function recordCompletedRound(won, earnedPoints, wasLoss) {
        if (!roundRecorded) {
            roundRecorded = true;
            window.PokemoStats.completeRound(won, earnedPoints);
            window.PokemoProgression.completeGame(wasLoss);
            return true;
        }
        return false;
    }

    // Beim Aussteigen zählt der Multiplikator der erreichten Reihe.
    function exitGame() {
        if (gameState !== 'playing') {
            return;
        }
        runPayout('cashed-out', `Du zahlst mit x${formatMultiplier(currentLevel)} aus.`);
    }

    // Wenn alle Punkte weg sind, werden Profil und Guthaben zurückgesetzt.
    function enterGameOver() {
        gameState = 'game-over';
        gameOverOverlay.classList.add('glutox-final-loss');
        currentStake = 0;
        stakeInput.value = '10';
        window.PokemoPoints.reset();
        window.PokemoProfile.reset();
        status.textContent = 'Game Over. Punkte, Pokémon, XP und Legendäre werden zurückgesetzt ...';
        updateInterface();
        window.PokemoEggCollection.reset()
            .then(() => {
                if (gameState === 'game-over') {
                    status.textContent = 'Game Over. Punkte, Pokémon, XP und Legendäre wurden zurückgesetzt.';
                }
            })
            .catch((error) => {
                console.error('Die Legendär-Sammlung konnte bei Game Over nicht zurückgesetzt werden.', error);
                if (gameState === 'game-over') {
                    status.textContent = 'Game Over. Punkte, Pokémon und XP wurden zurückgesetzt, aber die Legendäre konnten nicht gelöscht werden.';
                }
            });
    }

    function restartGame() {
        if (gameState === 'game-over') {
            gameOverOverlay.classList.remove('glutox-final-loss');
            clearTileHighlights();
            currentLevel = 0;
            pokemon.hidden = true;
            loadPokemon();
        }
    }

    startButton.addEventListener('click', () => {
        if (gameState === 'load-error') {
            loadPokemon();
        } else {
            startGame();
        }
    });
    tiles.forEach((tile) => tile.addEventListener('click', () => chooseTile(tile)));
    exitButton.addEventListener('click', exitGame);
    window.PokemoAnimations.bindAllInButton(
        allInButton,
        stakeInput,
        () => window.PokemoPoints.getBalance(),
        () => {
            allInSelected = true;
            updateInterface();
        }
    );
    restartButton.addEventListener('click', restartGame);
    stakeInput.addEventListener('input', () => {
        allInSelected = false;
        updateInterface();
    });
    window.addEventListener('pokemo-points-change', updateInterface);
    window.addEventListener('pokemo-starter-change', () => {
        if (!['playing', 'jumping', 'losing', 'cashing-out', 'game-over'].includes(gameState)) {
            loadPokemon();
        }
    });
    window.addEventListener('pokemo-progression-change', (event) => {
        if (event.detail.formChanged
            && !['playing', 'jumping', 'losing', 'cashing-out', 'game-over'].includes(gameState)
            && !(gameState === 'lost' && window.PokemoPoints.getBalance() === 0)) {
            loadPokemon();
        }
    });
    window.addEventListener('resize', () => positionPokemon(positionedTile));

    updateInterface();
    loadPokemon();
})();
