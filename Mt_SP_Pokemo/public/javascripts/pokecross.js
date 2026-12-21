(function () {
    const circleCount = 22;
    const visibleCircleCount = 5;
    const firstJumpSurvivalChance = 0.95;
    const lastJumpSurvivalChance = 0.2;
    const animationDuration = 380;
    const spriteLoadTimeout = 5000;
    const canvas = document.getElementById('canvasPokecross');
    const canvasContainer = canvas && canvas.parentElement;
    const startButton = document.getElementById('startGame');
    const crossButton = document.getElementById('crossButton');
    const exitButton = document.getElementById('exitButton');
    const stakeInput = document.getElementById('stakeAmount');
    const allInButton = document.getElementById('allInButton');
    const betPanel = document.getElementById('gameBet');
    const availablePoints = document.getElementById('availablePoints');
    const status = document.getElementById('gameStatus');
    const gameStateLabel = document.getElementById('gameStateLabel');
    const payoutAnimation = document.getElementById('payoutAnimation');
    const payoutAmount = document.getElementById('payoutAmount');
    const gameOverOverlay = document.getElementById('gameOverOverlay');
    const restartButton = document.getElementById('restartGame');

    if (!canvas || !canvasContainer || !startButton || !crossButton || !exitButton
        || !stakeInput || !allInButton || !betPanel || !availablePoints || !status || !gameStateLabel
        || !payoutAnimation || !payoutAmount || !gameOverOverlay || !restartButton) {
        throw new Error('Pokecross is missing required game elements.');
    }

    if (!window.PokemoPoints || !window.PokemoProfile) {
        throw new Error('Pokecross requires the shared Pokemo profile and points services.');
    }
    if (!window.PokemoEggCollection) {
        throw new Error('Pokecross requires the shared Pokémon egg collection service.');
    }
    if (!window.PokemoStats || !window.PokemoAchievements || !window.PokemoProgression) {
        throw new Error('Pokecross requires the shared statistics, achievements, and progression services.');
    }

    if (!window.PokemoAnimations) {
        throw new Error('Pokecross requires the shared game animation service.');
    }

    const context = canvas.getContext('2d');
    if (!context) {
        throw new Error('Pokecross requires a browser with Canvas support.');
    }

    let gameState = 'loading';
    let failedJump = null;
    let position = 0;
    let animation = null;
    let fallAnimation = null;
    let pokemonImage = null;
    let pokemonReady = false;
    let currentStake = 0;
    let roundRecorded = true;

    // Der Multiplikator eines Feldes bestimmt die Höhe der Auszahlung.
    function multiplierFor(jump) {
        if (jump <= 0) {
            return 1;
        }

        return Math.pow(circleCount, (jump - 1) / (circleCount - 1));
    }

    // Durch das Quadrieren sinkt die Chance auf eine sichere Landung anfangs nur langsam.
    function survivalChanceFor(jump) {
        const progress = (jump - 1) / (circleCount - 1);
        const easedProgress = progress * progress;
        return firstJumpSurvivalChance
            * Math.pow(lastJumpSurvivalChance / firstJumpSurvivalChance, easedProgress);
    }

    // Zeigt den Multiplikator mit höchstens zwei Nachkommastellen an.
    function formatMultiplier(jump) {
        return Number(multiplierFor(jump).toFixed(2)).toString();
    }

    // Erlaubt Zehnerschritte oder bei „All-in“ das gesamte Guthaben.
    function stakeForRound(balance) {
        const stake = stakeInput.valueAsNumber;
        return Number.isSafeInteger(stake) && stake > 0
            && (stake % 10 === 0 || (allInSelected && stake === balance)) ? stake : null;
    }

    // Berechnet Größe und Abstände der Kreise passend zur Breite des Spielfelds.
    function getLayout() {
        const viewportWidth = canvasContainer.clientWidth;
        const height = canvasContainer.clientHeight;
        const margin = Math.max(44, Math.min(76, viewportWidth * 0.12));
        const spacing = (viewportWidth - margin * 2) / visibleCircleCount;
        const width = margin * 2 + spacing * circleCount;

        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;

        return {
            width,
            height,
            viewportWidth,
            margin,
            spacing,
            centerY: height * 0.68,
            radius: Math.min(48, spacing * 0.35, height * 0.14)
        };
    }

    // Berechnet aus der Sprungnummer die Position auf der waagerechten Achse.
    function xForPosition(jump, layout) {
        return layout.margin + jump * layout.spacing;
    }

    // Zeichnet zuerst den Hintergrund des Spielfelds.
    function drawBackground(layout) {
        context.fillStyle = '#f3edcf';
        context.fillRect(0, 0, layout.width, layout.height);
    }

    // Zeichnet den Weg von der Startlinie bis zum Ziel hinter den Kreisen.
    function drawTrack(layout) {
        context.save();
        context.beginPath();
        context.moveTo(xForPosition(0, layout), layout.centerY);
        context.lineTo(xForPosition(circleCount, layout), layout.centerY);
        context.lineWidth = 8;
        context.lineCap = 'round';
        context.strokeStyle = '#d9e7bc';
        context.stroke();
        context.strokeStyle = '#a8c77d';
        context.lineWidth = 3;
        context.stroke();
        context.restore();

        context.save();
        context.font = '700 10px Arial';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = '#73865c';
        context.fillText('START', xForPosition(0, layout), layout.centerY + layout.radius + 30);
        context.fillText('ZIEL', xForPosition(circleCount, layout), layout.centerY + layout.radius + 30);
        context.restore();
    }

    // Zeigt den Multiplikator in jedem Kreis und markiert gelungene und misslungene Sprünge.
    function drawCircles(layout) {
        const revealFailedCircle = gameState !== 'playing' && failedJump !== null;

        for (let jump = 1; jump <= circleCount; jump += 1) {
            const x = xForPosition(jump, layout);
            const isFailedCircle = revealFailedCircle && jump === failedJump;
            const hasPassed = jump <= position && !isFailedCircle;

            context.save();
            context.beginPath();
            context.arc(x, layout.centerY, layout.radius, 0, Math.PI * 2);
            if (isFailedCircle) {
                const danger = context.createRadialGradient(x - 5, layout.centerY - 7, 2, x, layout.centerY, layout.radius * 1.4);
                danger.addColorStop(0, '#ff817d');
                danger.addColorStop(1, '#a8233e');
                context.fillStyle = danger;
                context.shadowColor = 'rgba(255, 74, 94, 0.75)';
            } else if (hasPassed) {
                const safe = context.createRadialGradient(x - 5, layout.centerY - 7, 2, x, layout.centerY, layout.radius * 1.4);
                safe.addColorStop(0, '#d7f0a9');
                safe.addColorStop(1, '#8ebc58');
                context.fillStyle = safe;
                context.shadowColor = 'rgba(115, 160, 65, 0.28)';
            } else {
                const idle = context.createRadialGradient(x - 5, layout.centerY - 7, 2, x, layout.centerY, layout.radius * 1.4);
                idle.addColorStop(0, '#ffffff');
                idle.addColorStop(1, '#eaf2d8');
                context.fillStyle = idle;
                context.shadowColor = 'rgba(91, 119, 62, 0.16)';
            }
            context.shadowBlur = isFailedCircle || hasPassed ? 8 : 5;
            context.fill();
            context.shadowBlur = 0;
            context.lineWidth = isFailedCircle ? 3 : 2;
            context.strokeStyle = isFailedCircle
                ? '#d97662'
                : hasPassed ? '#79a547' : '#c5d3aa';
            context.stroke();

            context.fillStyle = isFailedCircle ? '#ffffff' : '#425638';
            context.font = `700 ${Math.max(12, Math.min(17, layout.radius * 0.43))}px Arial`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(`x${formatMultiplier(jump)}`, x, layout.centerY);

            context.fillStyle = '#73865c';
            context.font = '700 11px Arial';
            context.fillText(String(jump).padStart(2, '0'), x, layout.centerY + layout.radius + 16);
            context.restore();
        }
    }

    // Zeichnet das Pokémon an seiner aktuellen Position beim Sprung oder Fall.
    function drawPokemon(x, layout, jumpHeight, fallProgress) {
        const groundY = layout.centerY - layout.radius - 3;
        const spriteHeight = Math.min(132, layout.height * 0.34);
        const fallOffset = fallProgress * Math.min(150, layout.height * 0.34);
        const pokemonX = x + fallProgress * layout.radius * 0.75;

        context.save();
        context.globalAlpha = (animation ? 0.62 : 0.32) * (1 - fallProgress * 0.65);
        context.fillStyle = '#9fbd75';
        context.beginPath();
        context.ellipse(pokemonX, groundY + 9 + fallOffset, layout.radius * 0.8, 4, 0, 0, Math.PI * 2);
        context.fill();
        context.restore();

        if (!pokemonImage) {
            context.save();
            context.globalAlpha = 1 - fallProgress * 0.55;
            context.beginPath();
            context.arc(pokemonX, groundY - 27 - jumpHeight + fallOffset, 18, 0, Math.PI * 2);
            context.fillStyle = 'rgba(132, 174, 87, 0.22)';
            context.fill();
            context.strokeStyle = 'rgba(106, 151, 66, 0.7)';
            context.lineWidth = 2;
            context.stroke();
            context.restore();
            return;
        }

        const aspectRatio = pokemonImage.width / pokemonImage.height || 1;
        const spriteWidth = spriteHeight * aspectRatio;
        context.save();
        context.shadowColor = 'rgba(99, 138, 58, 0.24)';
        context.shadowBlur = 12;
        context.globalAlpha = 1 - fallProgress * 0.55;
        context.translate(pokemonX, groundY - spriteHeight / 2 - jumpHeight + fallOffset);
        context.rotate(fallProgress * Math.PI * 0.45);
        context.drawImage(
            pokemonImage,
            -spriteWidth / 2,
            -spriteHeight / 2,
            spriteWidth,
            spriteHeight
        );
        context.restore();
    }

    // Zeichnet das gesamte Spielfeld für jedes Bild der Animation neu.
    function draw() {
        const layout = getLayout();
        context.clearRect(0, 0, layout.width, layout.height);
        drawBackground(layout);
        drawTrack(layout);
        drawCircles(layout);

        let playerX = xForPosition(position, layout);
        let jumpHeight = 0;
        let fallProgress = 0;
        if (animation) {
            const progress = animation.progress;
            const easedProgress = progress * progress * (3 - 2 * progress);
            playerX = xForPosition(animation.from, layout)
                + (xForPosition(animation.to, layout) - xForPosition(animation.from, layout)) * easedProgress;
            jumpHeight = Math.sin(progress * Math.PI) * Math.min(78, layout.height * 0.22);
        }
        if (fallAnimation) {
            fallProgress = fallAnimation.progress;
        }
        const cameraOffset = Math.max(0, playerX - layout.viewportWidth / 2);
        canvas.style.transform = `translate3d(${-cameraOffset}px, 0, 0)`;
        drawPokemon(playerX, layout, jumpHeight, fallProgress);
    }

    // Passt die Zeichenfläche an die Fenstergröße und die Pixeldichte des Bildschirms an.
    function resizeCanvas() {
        const layout = getLayout();
        const pixelRatio = window.devicePixelRatio || 1;

        canvas.width = Math.round(layout.width * pixelRatio);
        canvas.height = Math.round(layout.height * pixelRatio);
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        draw();
    }

    // Passt die Schaltflächen und Anzeigen an den aktuellen Spielstand an.
    function updateInterface() {
        const isPlaying = gameState === 'playing';
        const isRoundActive = isPlaying || gameState === 'losing' || gameState === 'cashing-out'
            || gameState === 'game-over';
        const balance = window.PokemoPoints.getBalance();
        const stake = stakeForRound(balance);
        const labels = {
            loading: 'POKEMON LÄDT',
            ready: 'BEREIT',
            playing: 'RUN LÄUFT',
            losing: 'ABSTURZ',
            'cashing-out': 'GEWINN',
            lost: 'RUN BEENDET',
            'cashed-out': 'AUSGESTIEGEN',
            won: 'ZIEL ERREICHT',
            'game-over': 'GAME OVER',
            'load-error': 'OFFLINE'
        };

        startButton.hidden = isRoundActive;
        crossButton.hidden = !isPlaying;
        exitButton.hidden = !isPlaying;
        betPanel.hidden = isRoundActive;
        payoutAnimation.hidden = gameState !== 'cashing-out';
        availablePoints.textContent = String(balance);
        stakeInput.max = String(Math.floor(balance));
        allInButton.disabled = Math.floor(balance) < 1;
        startButton.disabled = gameState === 'loading'
            || (gameState !== 'load-error' && (!pokemonReady || stake === null || stake > balance));
        startButton.textContent = gameState === 'loading'
            ? 'Pokemo wird geladen ...'
            : gameState === 'load-error'
                ? 'Pokemo erneut laden'
                : gameState === 'ready' ? 'Runde starten' : 'Neue Runde';
        window.PokemoAnimations.setGameOverVisible(
            gameOverOverlay,
            gameState === 'game-over',
            restartButton
        );
        crossButton.disabled = Boolean(animation) || position >= circleCount;
        exitButton.disabled = Boolean(animation);
        exitButton.textContent = `Aussteigen (x${formatMultiplier(position)})`;
        gameStateLabel.textContent = labels[gameState];
        gameStateLabel.dataset.state = gameState;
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
            return Promise.reject(new Error('No usable Pokemo image was returned by PokeAPI.'));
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

    // Wenn das Bild fehlt, zeigt das Spiel einen Kreis als Platzhalter.
    function handlePokemonSpriteError(error) {
        console.warn('Pokecross could not load the Pokemo image; the game will continue without it.', error);
        pokemonReady = true;
        pokemonImage = null;
        if (window.PokemoPoints.getBalance() === 0) {
            enterGameOver();
            return;
        }
        gameState = 'ready';
        status.textContent = 'Das Pokemo-Bild konnte nicht geladen werden. Du kannst trotzdem spielen.';
        updateInterface();
        draw();
    }

    // Lädt das aktuelle Pokémon beim Spielstart und bei Änderungen im Profil.
    function loadPokemon() {
        gameState = 'loading';
        pokemonReady = false;
        status.textContent = 'Dein Pokemo wird geladen ...';
        updateInterface();
        draw();

        const pokemonId = window.PokemoProfile.getCurrentPokemonId();
        window.PokeAPI.getPokemon(pokemonId)
            .then((pokemon) => loadSprite(spriteUrlsFor(pokemon), 0))
            .then((image) => {
                pokemonImage = image;
                pokemonReady = true;
                if (window.PokemoPoints.getBalance() === 0) {
                    enterGameOver();
                    return;
                }
                gameState = 'ready';
                status.textContent = 'Dein Pokemo ist bereit. Wie weit traust du dich?';
                updateInterface();
                draw();
            })
            .catch(handlePokemonSpriteError);
    }

    // Prüft den Einsatz und zieht ihn zu Beginn der Runde vom Guthaben ab.
    function startGame() {
        if (!pokemonReady) {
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
        failedJump = null;
        position = 0;
        animation = null;
        canvas.style.transform = 'translate3d(0, 0, 0)';
        gameState = 'playing';
        status.textContent = 'Die Runde läuft. Mit jedem sicheren Sprung steigt dein Multiplikator.';
        updateInterface();
        draw();
    }

    // Nach dem Sprung entscheidet der Zufall, ob das Pokémon landet oder abstürzt.
    function finishJump(nextPosition) {
        position = nextPosition;
        animation = null;

        if (Math.random() >= survivalChanceFor(position)) {
            failedJump = position;
            gameState = 'losing';
            status.textContent = `Bei Sprung ${position} bist du abgestürzt. Deine Überlebenschance lag bei ${Math.round(survivalChanceFor(position) * 100)} %. Dein Einsatz von ${currentStake} Pokemo-Punkten ist verloren.`;
            animateFall();
            return;
        }

        window.PokemoAchievements.recordPokecrossProgress(position);
        if (position === circleCount) {
            exitGame();
            return;
        }

        status.textContent = `Sicher gelandet! Überlebenschance beim nächsten Sprung: ${Math.round(survivalChanceFor(position + 1) * 100)} %.`;
        updateInterface();
        draw();
    }

    // Zeigt den Absturz und wertet die Runde als verloren.
    function animateFall() {
        fallAnimation = {
            progress: 0
        };
        updateInterface();

        window.PokemoAnimations.animateFall((progress) => {
            fallAnimation.progress = progress;
            draw();
        }, () => {
            fallAnimation = null;
            gameState = 'lost';
            recordCompletedRound(false, 0, true);
            if (window.PokemoPoints.getBalance() === 0) {
                enterGameOver();
                return;
            }
            updateInterface();
            draw();
            stakeInput.focus();
        });
    }

    // Zeigt den Sprung und ruft danach finishJump() für die Landung auf.
    function animateJump(nextPosition) {
        animation = {
            from: position,
            to: nextPosition,
            progress: 0
        };
        updateInterface();

        window.PokemoAnimations.animateProgress(animationDuration, (progress) => {
            animation.progress = progress;
            draw();
        }, () => {
            finishJump(nextPosition);
        });
    }

    // Startet den nächsten Sprung erst, wenn der vorherige beendet ist.
    function cross() {
        if (gameState !== 'playing' || animation || position >= circleCount) {
            return;
        }
        animateJump(position + 1);
    }

    // Beim Ausstieg oder im Ziel wird der Gewinn für das erreichte Feld ausgezahlt.
    function exitGame() {
        if (gameState !== 'playing' || animation) {
            return;
        }

        const hasWon = position === circleCount;
        const payout = Number((currentStake * multiplierFor(position)).toFixed(1));
        const multiplier = formatMultiplier(position);
        gameState = 'cashing-out';
        payoutAmount.textContent = '+0';
        status.textContent = hasWon
            ? 'Ziel erreicht! Die Auszahlung wird angezeigt.'
            : `Du steigst mit x${multiplier} aus. Dein Gewinn wird angezeigt.`;
        status.setAttribute('aria-live', 'off');
        window.PokemoPoints.setBalance(window.PokemoPoints.getBalance() + payout);
        updateInterface();
        draw();
        animatePayout(payout, multiplier, hasWon);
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

    // Zählt die Auszahlung hoch und speichert danach das Rundenergebnis.
    function animatePayout(payout, multiplier, hasWon) {
        window.PokemoAnimations.animatePayout(payoutAmount, payout, () => {
            gameState = 'cashed-out';
            if (hasWon) {
                gameState = 'won';
            }
            recordCompletedRound(hasWon, payout, false);
            status.setAttribute('aria-live', 'polite');
            status.textContent = hasWon
                ? `Ziel erreicht! Du erhältst ${payout.toLocaleString('de-DE')} Pokemo-Punkte (x${multiplier}).`
                : `Du steigst mit x${multiplier} aus und erhältst ${payout.toLocaleString('de-DE')} Pokemo-Punkte.`;
            updateInterface();
            draw();
            stakeInput.focus();
        });
    }

    function enterGameOver() {
        gameState = 'game-over';
        position = 0;
        failedJump = null;
        animation = null;
        fallAnimation = null;
        currentStake = 0;
        stakeInput.value = '10';
        canvas.style.transform = 'translate3d(0, 0, 0)';
        window.PokemoPoints.reset();
        window.PokemoProfile.reset();
        status.textContent = 'Game Over. Punkte, Pokémon, XP und Legendäre werden zurückgesetzt ...';
        updateInterface();
        draw();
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
        if (gameState !== 'game-over') {
            return;
        }

        loadPokemon();
    }

    startButton.addEventListener('click', () => {
        if (gameState === 'load-error') {
            loadPokemon();
        } else {
            startGame();
        }
    });
    crossButton.addEventListener('click', cross);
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
        if (gameState !== 'playing' && gameState !== 'game-over') {
            loadPokemon();
        }
    });
    window.addEventListener('pokemo-progression-change', (event) => {
        if (event.detail.formChanged
            && gameState !== 'playing'
            && gameState !== 'game-over'
            && !(gameState === 'lost' && window.PokemoPoints.getBalance() === 0)) {
            loadPokemon();
        }
    });
    window.addEventListener('resize', resizeCanvas);

    updateInterface();
    resizeCanvas();
    loadPokemon();
})();
