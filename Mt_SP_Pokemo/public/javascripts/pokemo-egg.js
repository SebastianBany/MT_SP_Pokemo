(function (global) {
    if (!global.PokemoAchievements) {
        throw new Error('Pokemo eggs require the shared achievement service.');
    }

    const collectionKey = 'pokemoEggCollection';
    const eggCost = 5000;
    const prefersReducedMotion = global.matchMedia
        && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rouletteFrameDelays = prefersReducedMotion
        ? [117, 150, 183, 217, 267]
        : [67, 83, 117, 150, 183, 217, 267];
    const variantClasses = [
        'variant-shiny',
        'variant-golden',
        'variant-diamond',
        'variant-rainbow',
        'variant-shadow'
    ];
    let isOpening = false;
    let roulettePool = null;
    let roulettePoolPromise = null;

    function formatPoints(points) {
        return points.toLocaleString('de-DE');
    }

    function updateOpenButton() {
        const openButton = document.getElementById('eggOpenButton');
        if (!openButton) {
            return;
        }

        const balance = global.PokemoPoints.getBalance();
        const isLoadingPool = Boolean(roulettePoolPromise && !roulettePool);
        openButton.textContent = `Ei öffnen – ${formatPoints(eggCost)} Pokemo-Punkte`;
        openButton.hidden = isOpening;
        openButton.disabled = isOpening || isLoadingPool || balance < eggCost;
    }

    function loadRoulettePool() {
        if (roulettePool) {
            return Promise.resolve(roulettePool);
        }
        if (!roulettePoolPromise) {
            roulettePoolPromise = fetch('/api/egg/pool', {
                credentials: 'same-origin'
            })
                .then(async (response) => {
                    const pool = await response.json();
                    if (!response.ok) {
                        throw new Error(pool.error || 'Die ziehbaren Pokémon konnten nicht geladen werden.');
                    }
                    if (!Array.isArray(pool) || pool.length === 0 || pool.some((pokemon) =>
                        !pokemon
                        || !Number.isSafeInteger(pokemon.id)
                        || typeof pokemon.name !== 'string'
                        || typeof pokemon.image !== 'string'
                        || typeof pokemon.fallbackImage !== 'string')) {
                        throw new Error('Der Ei-Pokémon-Pool ist ungültig.');
                    }
                    roulettePool = pool;
                    return roulettePool;
                })
                .catch((error) => {
                    roulettePoolPromise = null;
                    throw error;
                })
                .finally(updateOpenButton);
        }
        return roulettePoolPromise;
    }

    function showInsufficientBalance(balance) {
        const missingPoints = eggCost - balance;
        document.getElementById('eggMessage').textContent =
            `Ein Ei kostet ${formatPoints(eggCost)} Pokemo-Punkte. Dir fehlen ${formatPoints(missingPoints)} ${missingPoints === 1 ? 'Punkt' : 'Punkte'}.`;
    }

    function resetEggDisplay() {
        const eggAnimation = document.getElementById('eggAnimation');
        const eggImage = document.getElementById('eggSpinnerImage');
        const pokemonImage = document.getElementById('eggPokemonImage');
        const pokemonName = document.getElementById('eggPokemonName');
        const rouletteName = document.getElementById('eggRouletteName');
        const variantText = document.getElementById('eggVariant');
        const resultArea = document.querySelector('.egg-result-area');

        eggAnimation.hidden = false;
        eggAnimation.classList.remove('is-spinning');
        eggImage.hidden = false;
        pokemonImage.hidden = true;
        pokemonImage.alt = '';
        pokemonImage.classList.remove(...variantClasses, 'is-revealing');
        pokemonImage.onanimationend = null;
        pokemonName.textContent = '';
        rouletteName.hidden = true;
        rouletteName.textContent = '';
        variantText.textContent = '';
        variantText.className = 'egg-variant';
        resultArea.className = 'egg-result-area';
        document.getElementById('eggMessage').textContent =
            'Klicke auf „Ei öffnen“, um ein Pokemo zu ziehen.';
    }

    function startPokemonRoulette(pool) {
        const eggImage = document.getElementById('eggSpinnerImage');
        const pokemonImage = document.getElementById('eggPokemonImage');
        const pokemonName = document.getElementById('eggRouletteName');
        let index = 0;
        let frameIndex = 0;
        let timeoutId = null;
        let isStopped = false;
        let resolveFinished;
        const finished = new Promise((resolve) => {
            resolveFinished = resolve;
        });

        function showPokemon() {
            const pokemon = pool[index];
            const imageUrl = pokemon.image;
            pokemonImage.onerror = () => {
                if (pokemonImage.src === imageUrl) {
                    pokemonImage.src = pokemon.fallbackImage;
                }
            };
            pokemonImage.src = imageUrl;
            pokemonImage.alt = '';
            pokemonImage.hidden = false;
            pokemonName.textContent = pokemon.name.replace(/-/g, ' ');
        }

        function scheduleNextFrame() {
            timeoutId = global.setTimeout(() => {
                timeoutId = null;
                if (isStopped) {
                    return;
                }
                if (frameIndex === rouletteFrameDelays.length - 1) {
                    pokemonImage.hidden = true;
                    eggImage.hidden = false;
                    pokemonName.hidden = true;
                    resolveFinished();
                    return;
                }

                index = (index + 1) % pool.length;
                frameIndex += 1;
                showPokemon();
                scheduleNextFrame();
            }, rouletteFrameDelays[frameIndex]);
        }

        eggImage.hidden = true;
        pokemonName.hidden = false;
        showPokemon();
        scheduleNextFrame();

        return {
            finished,
            stop(keepPokemon) {
                if (isStopped) {
                    return;
                }
                isStopped = true;
                if (timeoutId !== null) {
                    global.clearTimeout(timeoutId);
                }
                pokemonImage.onerror = null;
                pokemonName.hidden = true;
                if (!keepPokemon) {
                    pokemonImage.hidden = true;
                    eggImage.hidden = false;
                }
            }
        };
    }

    function openEggBox() {
        const box = document.getElementById('eggBox');
        const wasClosed = box && !box.open;
        if (wasClosed) {
            box.showModal();
            resetEggDisplay();
        }

        const balance = global.PokemoPoints.getBalance();
        if (balance < eggCost) {
            showInsufficientBalance(balance);
        } else if (!roulettePool) {
            const message = document.getElementById('eggMessage');
            message.textContent = 'Ziehbare Legendäre werden geladen ...';
            loadRoulettePool()
                .then(() => {
                    if (box && box.open && !isOpening) {
                        message.textContent = 'Klicke auf „Ei öffnen“, um ein Legendäres zu ziehen.';
                    }
                })
                .catch((error) => {
                    console.error('Die ziehbaren Ei-Pokémon konnten nicht geladen werden.', error);
                    if (box && box.open && !isOpening) {
                        message.textContent = error.message
                            || 'Die ziehbaren Pokémon konnten nicht geladen werden.';
                    }
                });
        }
        updateOpenButton();
    }

    function closeEggBox() {
        const box = document.getElementById('eggBox');
        if (box && box.open) {
            box.close();
        }
    }

    function formatChance(chance) {
        return `${chance.toLocaleString('de-DE', { maximumFractionDigits: 12 })} %`;
    }

    function getSavedCollection() {
        const savedCollection = localStorage.getItem(collectionKey);
        return savedCollection ? JSON.parse(savedCollection) : {};
    }

    function saveLocalCopy(hatch) {
        const collection = getSavedCollection();
        const pokemonId = String(hatch.pokemon.speciesId);
        const previous = collection[pokemonId] || {};
        const previousCount = Number.isSafeInteger(previous.count) ? previous.count : 0;

        collection[pokemonId] = {
            name: hatch.pokemon.name,
            rarity: hatch.rarity.id,
            variant: 'normal',
            image: hatch.pokemon.normalImage,
            normalImage: hatch.pokemon.normalImage,
            count: Math.max(
                previousCount + 1,
                Number.isSafeInteger(hatch.pokemonCount) && hatch.pokemonCount > 0
                    ? hatch.pokemonCount
                    : previousCount + 1
            )
        };
        localStorage.setItem(collectionKey, JSON.stringify(collection));
        global.dispatchEvent(new global.Event('pokemo-egg-collection-change'));
    }

    async function resetCollection() {
        const response = await fetch('/api/egg/collection', {
            method: 'DELETE',
            headers: { 'X-Pokemo-Request': 'egg-reset' },
            credentials: 'same-origin'
        });
        if (!response.ok) {
            throw new Error('Die Legendär-Sammlung konnte nicht zurückgesetzt werden.');
        }

        localStorage.removeItem(collectionKey);
        global.dispatchEvent(new global.Event('pokemo-egg-collection-change'));
    }

    function updateResult(hatch) {
        const resultArea = document.querySelector('.egg-result-area');
        const pokemonImage = document.getElementById('eggPokemonImage');
        const pokemonName = document.getElementById('eggPokemonName');
        const variantText = document.getElementById('eggVariant');
        const message = document.getElementById('eggMessage');

        resultArea.className = 'egg-result-area';
        pokemonImage.classList.remove(...variantClasses, 'is-revealing');

        pokemonImage.onerror = function () {
            pokemonImage.hidden = true;
            message.textContent = 'Das Pokemo wurde gespeichert, aber sein Bild konnte nicht geladen werden.';
        };
        pokemonImage.src = hatch.pokemon.normalImage;
        pokemonImage.alt = hatch.pokemon.name;
        pokemonImage.hidden = false;
        pokemonImage.classList.add('is-revealing');
        pokemonImage.onanimationend = (event) => {
            if (event.animationName === 'egg-pokemon-reveal') {
                pokemonImage.classList.remove('is-revealing');
                pokemonImage.onanimationend = null;
                resultArea.className = `egg-result-area egg-result-${hatch.rarity.id}`;
            }
        };
        pokemonName.textContent = hatch.pokemon.name.replace(/-/g, ' ');
        variantText.textContent =
            `${hatch.rarity.name} (${formatChance(hatch.probability.rarityPercent)})`;
        variantText.className = `egg-variant rarity-label-${hatch.rarity.id}`;

        let resultMessage = hatch.duplicate
            ? `Duplikat! Du erhältst ${hatch.pointsBonus} Pokemo-Punkte.`
            : `${hatch.pokemon.form} wurde deiner Sammlung hinzugefügt.`;
        try {
            global.PokemoAchievements.recordEggHatch();
        } catch (error) {
            console.error('Das Abzeichen „Frisch geschlüpft“ konnte nicht gespeichert werden.', error);
            resultMessage += ' Das Abzeichen konnte nicht gespeichert werden.';
        }
        try {
            saveLocalCopy(hatch);
        } catch (error) {
            console.error('Die lokale Kopie der Sammlung konnte nicht aktualisiert werden.', error);
            resultMessage += ' Die lokale Sammlung konnte nicht aktualisiert werden.';
        }

        if (hatch.pointsBonus > 0) {
            try {
                global.PokemoPoints.setBalance(
                    global.PokemoPoints.getBalance() + hatch.pointsBonus
                );
            } catch (error) {
                console.error('Der Duplikat-Bonus konnte nicht gespeichert werden.', error);
                resultMessage += ' Der Punktebonus konnte nicht gespeichert werden.';
            }
        }

        message.textContent = resultMessage;
    }

    async function openEgg() {
        if (isOpening) {
            return;
        }

        const eggAnimation = document.getElementById('eggAnimation');
        const message = document.getElementById('eggMessage');

        const balance = global.PokemoPoints.getBalance();
        if (balance < eggCost) {
            showInsufficientBalance(balance);
            updateOpenButton();
            return;
        }

        isOpening = true;
        updateOpenButton();
        resetEggDisplay();
        message.textContent = roulettePool
            ? 'Die Legendären rotieren ...'
            : 'Ziehbare Legendäre werden geladen ...';

        let charged = false;
        let stopRoulette = () => {};
        try {
            const pool = await loadRoulettePool();
            const availableBalance = global.PokemoPoints.getBalance();
            if (availableBalance < eggCost) {
                showInsufficientBalance(availableBalance);
                return;
            }

            global.PokemoPoints.setBalance(availableBalance - eggCost);
            charged = true;
            eggAnimation.classList.add('is-spinning');
            message.textContent = 'Die ziehbaren Legendären rotieren ...';
            const roulette = startPokemonRoulette(pool);
            stopRoulette = roulette.stop;
            const hatchRequest = fetch('/api/egg/hatch', {
                method: 'POST',
                headers: { 'X-Pokemo-Request': 'egg-hatch' },
                credentials: 'same-origin'
            }).then(async (response) => ({
                response,
                result: await response.json()
            }));
            const [, hatch] = await Promise.all([
                roulette.finished,
                hatchRequest
            ]);
            const { response, result } = hatch;
            if (!response.ok) {
                throw new Error(result.error || 'Das Ei konnte nicht geöffnet werden.');
            }

            charged = false;
            stopRoulette(true);
            document.getElementById('eggSpinnerImage').hidden = true;
            eggAnimation.classList.remove('is-spinning');
            updateResult(result);
        } catch (error) {
            let failureMessage = error instanceof TypeError
                ? 'Der Spielserver ist nicht erreichbar. Bitte starte ihn neu und versuche es noch einmal.'
                : error.message || 'Das Ei konnte nicht geöffnet werden.';
            if (charged) {
                try {
                    global.PokemoPoints.setBalance(global.PokemoPoints.getBalance() + eggCost);
                } catch (refundError) {
                    console.error('Der Ei-Kauf konnte nicht erstattet werden.', refundError);
                    failureMessage += ' Die Rückerstattung der Punkte ist fehlgeschlagen.';
                }
            }
            stopRoulette();
            eggAnimation.classList.remove('is-spinning');
            eggAnimation.hidden = false;
            message.textContent = failureMessage;
            console.error('Das Pokemo-Ei konnte nicht ausgebrütet werden.', error);
        } finally {
            stopRoulette();
            isOpening = false;
            updateOpenButton();
        }
    }

    global.openEggBox = openEggBox;
    global.closeEggBox = closeEggBox;
    global.openEgg = openEgg;
    global.PokemoEggCollection = Object.freeze({ reset: resetCollection });

    document.addEventListener('DOMContentLoaded', () => {
        const box = document.getElementById('eggBox');
        if (box) {
            box.addEventListener('click', (event) => {
                if (event.target === box) {
                    closeEggBox();
                }
            });
        }

        updateOpenButton();
    });

    global.addEventListener('pokemo-points-change', updateOpenButton);
})(window);
