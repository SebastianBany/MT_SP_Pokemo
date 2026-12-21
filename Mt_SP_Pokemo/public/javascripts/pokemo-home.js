(function (global) {
    const field = document.getElementById('legendaryEnclosureField');
    const countLabel = document.getElementById('legendaryEnclosureCount');
    if (!field || !countLabel) return;

    const collectionKey = 'pokemoEggCollection';
    const spriteBase = 'https://raw.githubusercontent.com/PokeAPI/sprites/';
    const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
    const rarityByName = global.pokemoEggRarityByName;
    const total = global.pokemoEggPokemonCount;

    if (!rarityByName || typeof rarityByName !== 'object' || !Object.keys(rarityByName).length
        || !Number.isSafeInteger(total) || total < 1) {
        console.error('Die Gehege-Seltenheiten konnten nicht geladen werden.');
        countLabel.textContent = 'Nicht verfügbar';
        return;
    }

    function readCollection() {
        const saved = global.localStorage.getItem(collectionKey);
        const collection = saved ? JSON.parse(saved) : {};
        if (!collection || typeof collection !== 'object' || Array.isArray(collection)) {
            throw new Error('Die gespeicherte Ei-Sammlung hat ein ungültiges Format.');
        }

        const entries = [];
        for (const [speciesId, pokemon] of Object.entries(collection)) {
            if (!pokemon) continue;
            const id = Number(speciesId);
            const name = typeof pokemon.name === 'string' ? pokemon.name.trim() : '';
            if (!Number.isSafeInteger(id) || id < 1 || !name) {
                console.error('Ein ungültiger Eintrag in der Ei-Sammlung wurde übersprungen.', speciesId);
                continue;
            }

            // Auch ältere Einträge erhalten die aktuelle Seltenheit.
            const rarity = rarityByName[name];
            if (rarities.includes(rarity)) entries.push({ id, name, rarity, pokemon });
        }
        return entries.sort((a, b) => a.id - b.id);
    }

    function getImageUrl(url, fallback) {
        if (typeof url !== 'string') return fallback;
        const local = url.startsWith('/') && !url.startsWith('//');
        return local || url.startsWith(spriteBase) ? url : fallback;
    }

    function createPokemonCard({ id, name, rarity, pokemon }) {
        const card = document.createElement('figure');
        card.className = `legendary-display-card rarity-${rarity}`;
        card.setAttribute('role', 'listitem');

        const image = document.createElement('img');
        image.alt = name.replace(/-/g, ' ');
        image.loading = 'lazy';
        image.decoding = 'async';

        const sprites = spriteBase + 'master/sprites/pokemon/';
        const artwork = `${sprites}other/official-artwork/${id}.png`;
        const sprite = `${sprites}${id}.png`;
        const source = getImageUrl(pokemon.image, artwork);
        let fallback = getImageUrl(pokemon.normalImage, sprite);
        if (fallback === source) fallback = source === sprite ? artwork : sprite;

        // Falls das Bild fehlt, versuchen wir es einmal mit dem Ersatzbild.
        image.onerror = () => {
            if (fallback) {
                image.src = fallback;
                fallback = null;
            } else {
                image.hidden = true;
                console.error(`Das Bild für ${name} konnte nicht geladen werden.`);
            }
        };
        image.src = source;
        card.appendChild(image);

        // Doppelte Pokémon teilen sich eine Karte mit einem Zähler.
        if (Number.isSafeInteger(pokemon.count) && pokemon.count > 1) {
            const badge = document.createElement('span');
            badge.className = 'legendary-display-count';
            badge.textContent = `x${pokemon.count}`;
            badge.setAttribute('aria-label', `${pokemon.count} Exemplare`);
            card.appendChild(badge);
        }
        return card;
    }

    function renderCollection() {
        try {
            const entries = readCollection();
            field.replaceChildren(...entries.map(createPokemonCard));
            countLabel.textContent = `${entries.length} / ${total} gesammelt`;
        } catch (error) {
            console.error('Die lokale Ei-Sammlung konnte nicht angezeigt werden.', error);
            field.replaceChildren();
            countLabel.textContent = 'Nicht verfügbar';
        }
    }

    global.addEventListener('pokemo-egg-collection-change', renderCollection);
    global.addEventListener('storage', (event) => {
        if (event.key === collectionKey) renderCollection();
    });
    renderCollection();
})(window);
