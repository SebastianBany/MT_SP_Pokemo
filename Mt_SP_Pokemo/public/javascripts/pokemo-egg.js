(function (global) {
    if (!global.PokemoAchievements) {
        throw new Error('Pokemo eggs require the shared achievement service.');
    }

    const collectionKey = 'pokemoEggCollection';
    const eggCost = 5000;
    const price = `${eggCost.toLocaleString('de-DE')} Pokemo-Punkte`;
    const loadingMessage = 'Ziehbare Legendäre werden geladen ...';
    const poolError = 'Die ziehbaren Pokémon konnten nicht geladen werden.';
    const hatchError = 'Das Ei konnte nicht geöffnet werden.';
    const reducedMotion = global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const frameDelays = [67, 83, 117, 150, 183, 217, 267].slice(reducedMotion ? 2 : 0);
    const variantClasses = ['variant-shiny', 'variant-golden', 'variant-diamond', 'variant-rainbow', 'variant-shadow'];

    const box = document.getElementById('eggBox');
    const openButton = document.getElementById('eggOpenButton');
    const message = document.getElementById('eggMessage');
    const animation = document.getElementById('eggAnimation');
    const eggImage = document.getElementById('eggSpinnerImage');
    const pokemonImage = document.getElementById('eggPokemonImage');
    const pokemonName = document.getElementById('eggPokemonName');
    const rouletteName = document.getElementById('eggRouletteName');
    const variantText = document.getElementById('eggVariant');
    const resultArea = document.querySelector('.egg-result-area');

    let isOpening = false;
    let roulettePool = null;
    let poolRequest = null;

    function updateOpenButton() {
        if (!openButton) return;
        const balance = global.PokemoPoints.getBalance();
        openButton.textContent = `Ei öffnen – ${price}`;
        openButton.hidden = isOpening;
        const loading = poolRequest !== null && !roulettePool;
        openButton.disabled = isOpening || loading || balance < eggCost;
    }

    function showInsufficientBalance(balance) {
        const missing = eggCost - balance;
        const unit = missing === 1 ? 'Punkt' : 'Punkte';
        message.textContent = `Ein Ei kostet ${price}. Dir fehlen ${missing.toLocaleString('de-DE')} ${unit}.`;
    }

    function isValidCandidate(pokemon) {
        return pokemon && Number.isSafeInteger(pokemon.id)
            && typeof pokemon.name === 'string'
            && typeof pokemon.image === 'string'
            && typeof pokemon.fallbackImage === 'string';
    }

    async function readPool(response) {
        const pool = await response.json();
        if (!response.ok) throw new Error(pool.error || poolError);
        if (!Array.isArray(pool) || !pool.length || !pool.every(isValidCandidate)) {
            throw new Error('Der Ei-Pokémon-Pool ist ungültig.');
        }
        roulettePool = pool;
        return pool;
    }

    function loadRoulettePool() {
        if (roulettePool) return Promise.resolve(roulettePool);
        // Dialog und Kauf teilen sich dieselbe laufende Anfrage.
        if (poolRequest) return poolRequest;
        poolRequest = fetch('/api/egg/pool', { credentials: 'same-origin' })
            .then(readPool)
            .catch((error) => {
                poolRequest = null;
                throw error;
            })
            .finally(updateOpenButton);
        return poolRequest;
    }

    function showEgg() {
        eggImage.hidden = false;
        pokemonImage.hidden = true;
        rouletteName.hidden = true;
    }

    function resetEggDisplay() {
        showEgg();
        animation.hidden = false;
        animation.classList.remove('is-spinning');
        pokemonImage.alt = '';
        pokemonImage.classList.remove(...variantClasses, 'is-revealing');
        pokemonImage.onanimationend = null;
        pokemonName.textContent = '';
        rouletteName.textContent = '';
        variantText.textContent = '';
        variantText.className = 'egg-variant';
        resultArea.className = 'egg-result-area';
        message.textContent = 'Klicke auf „Ei öffnen“, um ein Pokemo zu ziehen.';
    }

    function openEggBox() {
        if (box && !box.open) {
            box.showModal();
            resetEggDisplay();
        }
        const balance = global.PokemoPoints.getBalance();
        if (balance < eggCost) {
            showInsufficientBalance(balance);
        } else if (!roulettePool) {
            message.textContent = loadingMessage;
            loadRoulettePool().then(() => {
                if (box?.open && !isOpening) {
                    message.textContent = 'Klicke auf „Ei öffnen“, um ein Legendäres zu ziehen.';
                }
            }).catch((error) => {
                console.error('Die ziehbaren Ei-Pokémon konnten nicht geladen werden.', error);
                if (box?.open && !isOpening) message.textContent = error.message || poolError;
            });
        }
        updateOpenButton();
    }

    function closeEggBox() {
        if (box?.open) box.close();
    }

    // Die Bilder sind nur die Vorschau. Der Server zieht das Pokémon.
    function startPokemonRoulette(pool) {
        let timer = null;
        let stopped = false;
        eggImage.hidden = true;
        rouletteName.hidden = false;

        const finished = new Promise((resolve) => {
            function showFrame(index) {
                if (stopped) return;
                if (index === frameDelays.length) {
                    timer = null;
                    showEgg();
                    resolve();
                    return;
                }

                const pokemon = pool[index % pool.length];
                pokemonImage.onerror = () => {
                    if (pokemonImage.src === pokemon.image) pokemonImage.src = pokemon.fallbackImage;
                };
                pokemonImage.src = pokemon.image;
                pokemonImage.alt = '';
                pokemonImage.hidden = false;
                rouletteName.textContent = pokemon.name.replace(/-/g, ' ');
                timer = global.setTimeout(() => showFrame(index + 1), frameDelays[index]);
            }
            showFrame(0);
        });

        function stop(keepPokemon) {
            if (stopped) return;
            stopped = true;
            if (timer !== null) global.clearTimeout(timer);
            pokemonImage.onerror = null;
            rouletteName.hidden = true;
            if (!keepPokemon) showEgg();
        }
        return { finished, stop };
    }

    function notifyCollectionChange() {
        global.dispatchEvent(new global.Event('pokemo-egg-collection-change'));
    }

    // Die Startseite liest diese Kopie der Sammlung direkt aus dem Browser.
    function saveLocalCopy({ pokemon, rarity, pokemonCount }) {
        const saved = localStorage.getItem(collectionKey);
        const collection = saved ? JSON.parse(saved) : {};
        const previous = collection[pokemon.speciesId]?.count;
        const localCount = Number.isSafeInteger(previous) ? previous + 1 : 1;
        const serverCount = Number.isSafeInteger(pokemonCount) && pokemonCount > 0 ? pokemonCount : localCount;

        collection[pokemon.speciesId] = {
            name: pokemon.name,
            rarity: rarity.id,
            variant: 'normal',
            image: pokemon.normalImage,
            normalImage: pokemon.normalImage,
            count: Math.max(localCount, serverCount)
        };
        localStorage.setItem(collectionKey, JSON.stringify(collection));
        notifyCollectionChange();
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
        notifyCollectionChange();
    }

    function showPokemon({ pokemon, rarity, probability }) {
        resultArea.className = 'egg-result-area';
        pokemonImage.classList.remove(...variantClasses, 'is-revealing');
        pokemonImage.onerror = () => {
            pokemonImage.hidden = true;
            message.textContent = 'Das Pokemo wurde gespeichert, aber sein Bild konnte nicht geladen werden.';
        };
        pokemonImage.src = pokemon.normalImage;
        pokemonImage.alt = pokemon.name;
        pokemonImage.hidden = false;
        pokemonImage.classList.add('is-revealing');
        pokemonImage.onanimationend = (event) => {
            if (event.animationName !== 'egg-pokemon-reveal') return;
            pokemonImage.classList.remove('is-revealing');
            pokemonImage.onanimationend = null;
            resultArea.className = `egg-result-area egg-result-${rarity.id}`;
        };

        pokemonName.textContent = pokemon.name.replace(/-/g, ' ');
        const chance = probability.rarityPercent.toLocaleString('de-DE', { maximumFractionDigits: 12 });
        variantText.textContent = `${rarity.name} (${chance} %)`;
        variantText.className = `egg-variant rarity-label-${rarity.id}`;
    }

    function addPoints(amount) {
        global.PokemoPoints.setBalance(global.PokemoPoints.getBalance() + amount);
    }

    function saveRewards(hatch) {
        let result = hatch.duplicate
            ? `Duplikat! Du erhältst ${hatch.pointsBonus} Pokemo-Punkte.`
            : `${hatch.pokemon.form} wurde deiner Sammlung hinzugefügt.`;

        // Ein Fehler beim Speichern soll die anderen Belohnungen nicht verhindern.
        try {
            global.PokemoAchievements.recordEggHatch();
        } catch (error) {
            console.error('Das Abzeichen „Frisch geschlüpft“ konnte nicht gespeichert werden.', error);
            result += ' Das Abzeichen konnte nicht gespeichert werden.';
        }
        try {
            saveLocalCopy(hatch);
        } catch (error) {
            console.error('Die lokale Kopie der Sammlung konnte nicht aktualisiert werden.', error);
            result += ' Die lokale Sammlung konnte nicht aktualisiert werden.';
        }
        if (hatch.pointsBonus > 0) {
            try {
                addPoints(hatch.pointsBonus);
            } catch (error) {
                console.error('Der Duplikat-Bonus konnte nicht gespeichert werden.', error);
                result += ' Der Punktebonus konnte nicht gespeichert werden.';
            }
        }
        message.textContent = result;
    }

    function requestHatch() {
        return fetch('/api/egg/hatch', {
            method: 'POST',
            headers: { 'X-Pokemo-Request': 'egg-hatch' },
            credentials: 'same-origin'
        }).then(async (response) => ({ response, result: await response.json() }));
    }

    async function openEgg() {
        // Ein Doppelklick soll nur ein Ei kaufen.
        if (isOpening) return;
        const balance = global.PokemoPoints.getBalance();
        if (balance < eggCost) {
            showInsufficientBalance(balance);
            updateOpenButton();
            return;
        }

        isOpening = true;
        updateOpenButton();
        resetEggDisplay();
        message.textContent = roulettePool ? 'Die Legendären rotieren ...' : loadingMessage;

        let charged = false;
        let roulette;
        try {
            const pool = await loadRoulettePool();
            // Der Punktestand kann sich während des Ladens geändert haben.
            const available = global.PokemoPoints.getBalance();
            if (available < eggCost) {
                showInsufficientBalance(available);
                return;
            }
            global.PokemoPoints.setBalance(available - eggCost);
            charged = true;
            animation.classList.add('is-spinning');
            message.textContent = 'Die ziehbaren Legendären rotieren ...';
            roulette = startPokemonRoulette(pool);

            // Erst anzeigen, wenn Server und Animation fertig sind.
            const [hatch] = await Promise.all([requestHatch(), roulette.finished]);
            if (!hatch.response.ok) throw new Error(hatch.result.error || hatchError);

            charged = false;
            roulette.stop(true);
            eggImage.hidden = true;
            animation.classList.remove('is-spinning');
            showPokemon(hatch.result);
            saveRewards(hatch.result);
        } catch (error) {
            let failure = error instanceof TypeError
                ? 'Der Spielserver ist nicht erreichbar. Bitte starte ihn neu und versuche es noch einmal.'
                : error.message || hatchError;
            // Wenn die Ziehung fehlschlägt, bekommt der Spieler seine Punkte zurück.
            if (charged) {
                try {
                    addPoints(eggCost);
                } catch (refundError) {
                    console.error('Der Ei-Kauf konnte nicht erstattet werden.', refundError);
                    failure += ' Die Rückerstattung der Punkte ist fehlgeschlagen.';
                }
            }
            roulette?.stop();
            animation.classList.remove('is-spinning');
            animation.hidden = false;
            message.textContent = failure;
            console.error('Das Pokemo-Ei konnte nicht ausgebrütet werden.', error);
        } finally {
            isOpening = false;
            updateOpenButton();
        }
    }

    global.openEggBox = openEggBox;
    global.closeEggBox = closeEggBox;
    global.openEgg = openEgg;
    global.PokemoEggCollection = Object.freeze({ reset: resetCollection });

    document.addEventListener('DOMContentLoaded', () => {
        box?.addEventListener('click', (event) => {
            if (event.target === box) closeEggBox();
        });
        updateOpenButton();
    });
    global.addEventListener('pokemo-points-change', updateOpenButton);
})(window);
