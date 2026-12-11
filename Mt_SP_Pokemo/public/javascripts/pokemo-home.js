(function (global) {
    const collectionKey = 'pokemoEggCollection';
    const field = document.getElementById('legendaryEnclosureField');
    const countLabel = document.getElementById('legendaryEnclosureCount');

    if (!field || !countLabel) {
        return;
    }

    const rarities = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']);
    const rarityByPokemonName = global.pokemoEggRarityByName;
    const possiblePokemonCount = global.pokemoEggPokemonCount;

    if (!rarityByPokemonName || typeof rarityByPokemonName !== 'object'
        || Object.keys(rarityByPokemonName).length === 0
        || !Number.isSafeInteger(possiblePokemonCount) || possiblePokemonCount < 1) {
        console.error('Die Gehege-Seltenheiten konnten nicht geladen werden.');
        countLabel.textContent = 'Nicht verfügbar';
        return;
    }

    function showCollectionError(error) {
        console.error('Die lokale Ei-Sammlung konnte nicht angezeigt werden.', error);
        field.replaceChildren();
        countLabel.textContent = 'Nicht verfügbar';
    }

    function readCollection() {
        let savedCollection;
        try {
            savedCollection = global.localStorage.getItem(collectionKey);
        } catch (error) {
            showCollectionError(error);
            return null;
        }

        if (!savedCollection) {
            return {};
        }

        let collection;
        try {
            collection = JSON.parse(savedCollection);
        } catch (error) {
            showCollectionError(error);
            return null;
        }

        if (!collection || typeof collection !== 'object' || Array.isArray(collection)) {
            showCollectionError(new Error('Die gespeicherte Ei-Sammlung hat ein ungültiges Format.'));
            return null;
        }

        return collection;
    }

    function getImageUrl(savedUrl, fallbackUrl) {
        if (typeof savedUrl === 'string'
            && (savedUrl.startsWith('/') && !savedUrl.startsWith('//')
                || savedUrl.startsWith('https://raw.githubusercontent.com/PokeAPI/sprites/'))) {
            return savedUrl;
        }
        return fallbackUrl;
    }

    function createPokemonCard(entry) {
        const card = document.createElement('figure');
        const rarityClass = rarities.has(entry.rarity) ? ` rarity-${entry.rarity}` : '';
        card.className = `legendary-display-card${rarityClass}`;
        card.setAttribute('role', 'listitem');

        const image = document.createElement('img');
        image.alt = entry.name.replace(/-/g, ' ');
        image.loading = 'lazy';
        image.decoding = 'async';

        const artworkUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${entry.id}.png`;
        const spriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${entry.id}.png`;
        const imageUrl = getImageUrl(entry.image, artworkUrl);
        let fallbackUrl = getImageUrl(entry.normalImage, spriteUrl);
        if (fallbackUrl === imageUrl) {
            fallbackUrl = imageUrl === spriteUrl ? artworkUrl : spriteUrl;
        }
        let usedFallback = false;

        image.onerror = function () {
            if (!usedFallback && imageUrl !== fallbackUrl) {
                usedFallback = true;
                image.src = fallbackUrl;
                return;
            }

            image.hidden = true;
            console.error(`Das Bild für ${entry.name} konnte nicht geladen werden.`);
        };
        image.src = imageUrl;
        card.appendChild(image);

        if (entry.count > 1) {
            const duplicateCount = document.createElement('span');
            duplicateCount.className = 'legendary-display-count';
            duplicateCount.textContent = `x${entry.count}`;
            duplicateCount.setAttribute('aria-label', `${entry.count} Exemplare`);
            card.appendChild(duplicateCount);
        }

        return card;
    }

    function renderCollection() {
        const collection = readCollection();
        if (!collection) {
            return;
        }

        const entries = [];
        Object.entries(collection).forEach(([speciesId, pokemon]) => {
            if (!pokemon) {
                return;
            }

            const id = Number(speciesId);
            if (!Number.isSafeInteger(id) || id < 1
                || typeof pokemon.name !== 'string' || pokemon.name.trim() === '') {
                console.error('Ein ungültiger Eintrag in der Ei-Sammlung wurde übersprungen.', speciesId);
                return;
            }

            const name = pokemon.name.trim();
            const rarity = rarityByPokemonName[name];
            if (!rarity || !rarities.has(rarity)) {
                return;
            }

            entries.push({
                id,
                name,
                rarity,
                image: pokemon.image,
                normalImage: pokemon.normalImage,
                count: Number.isSafeInteger(pokemon.count) && pokemon.count > 0
                    ? pokemon.count
                    : 1
            });
        });
        entries.sort((first, second) => first.id - second.id);

        field.replaceChildren(...entries.map(createPokemonCard));
        countLabel.textContent = `${entries.length} / ${possiblePokemonCount} gesammelt`;
    }

    global.addEventListener('pokemo-egg-collection-change', renderCollection);
    global.addEventListener('storage', (event) => {
        if (event.key === collectionKey) {
            renderCollection();
        }
    });

    renderCollection();
})(window);
