(function (global) {
    const starterIds = [1, 4, 7];
    const storageKey = 'pokemoStarterPokemonId';
    const profileButton = document.querySelector('.pokemon-profile-button');
    const profileImage = document.querySelector('.profile-pokemon-image');
    const picker = document.getElementById('pokemonPicker');
    const count = document.getElementById('pokemonCount');
    const lockedMessage = 'Dein Starter-Pokemo bleibt bis zum Game Over festgelegt.';
    const chooseMessage = 'Wähle eines der drei Starter-Pokemos.';
    const profileCache = new Map();
    let starters = [];

    if (!global.PokemoProgression) {
        throw new Error('The Pokemo profile requires the shared progression service.');
    }

    function selectedId() {
        const id = Number(localStorage.getItem(storageKey));
        return starterIds.includes(id) ? id : null;
    }

    function getStarterPokemonId() {
        // Bis zur Auswahl zeigen wir den ersten Starter an, ohne ihn festzulegen.
        return selectedId() ?? starterIds[0];
    }

    function getCurrentPokemonId() {
        return global.PokemoProgression.getActivePokemonId(getStarterPokemonId());
    }

    function setStarterPokemonId(id) {
        if (!starterIds.includes(id)) throw new RangeError(chooseMessage);
        const selected = selectedId();
        if (selected !== null && selected !== id) throw new Error(lockedMessage);

        localStorage.setItem(storageKey, String(id));
        notifySelection(id);
    }

    // Nach dem Game Over darf der Spieler wieder einen Starter wählen.
    function reset() {
        global.PokemoProgression.reset();
        localStorage.removeItem(storageKey);
        notifySelection(starterIds[0]);
        if (starters.length) renderStarters();
    }

    function notifySelection(id) {
        updateButton();
        global.dispatchEvent(new CustomEvent('pokemo-starter-change', { detail: id }));
        renderProfile();
    }

    function updateButton(name) {
        if (!profileButton) return;
        profileButton.disabled = selectedId() !== null;
        const label = profileButton.disabled
            ? 'Pokemo-Auswahl bis zum Game Over gesperrt'
            : 'Pokemo auswählen';
        profileButton.setAttribute('aria-label', name ? `${label}. Aktuell ausgewählt: ${name}` : label);
    }

    function getImage(pokemon) {
        return pokemon.sprites.other['official-artwork'].front_default || pokemon.sprites.front_default;
    }

    function renderProfile() {
        if (!profileButton || !profileImage) return;
        const id = getCurrentPokemonId();
        const cached = starters.find((item) => item.id === id) || profileCache.get(id);
        if (cached) return showProfile(cached);

        PokeAPI.getPokemon(id)
            .then((pokemon) => {
                profileCache.set(id, pokemon);
                // Während des Ladens kann sich das Pokemo weiterentwickelt haben.
                if (getCurrentPokemonId() === id) showProfile(pokemon);
            })
            .catch((error) => console.error('Das Profil-Pokémon konnte nicht von der PokéAPI geladen werden.', error));
    }

    function showProfile(pokemon) {
        profileImage.src = getImage(pokemon);
        profileImage.alt = pokemon.name;
        profileImage.hidden = false;
        profileButton.classList.add('has-pokemon');
        updateButton(pokemon.name);
    }

    function renderStarters() {
        const list = document.getElementById('starterPokemonList');
        const selected = selectedId();
        list.replaceChildren();
        for (const pokemon of starters) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'starter-pokemon-option';
            button.setAttribute('aria-label', `${pokemon.name} auswählen`);
            button.classList.toggle('is-selected', pokemon.id === selected);
            button.disabled = selected !== null && pokemon.id !== selected;

            const image = document.createElement('img');
            image.src = getImage(pokemon);
            image.alt = '';
            const name = document.createElement('span');
            name.textContent = pokemon.name;
            button.append(image, name);
            button.addEventListener('click', () => {
                setStarterPokemonId(pokemon.id);
                renderStarters();
                closePokemonPicker();
            });
            list.appendChild(button);
        }
        count.textContent = selected !== null ? lockedMessage : chooseMessage;
    }

    async function openPokemonPicker() {
        if (selectedId() !== null || !picker) return;
        if (!picker.open) picker.showModal();

        try {
            if (starters.length !== starterIds.length) {
                // Wir laden alle drei Starter gleichzeitig und zeigen sie zusammen an.
                starters = await Promise.all(starterIds.map((id) => PokeAPI.getPokemon(id)));
            }
            renderStarters();
        } catch {
            count.textContent = 'Starter-Pokemos konnten nicht geladen werden.';
        }
    }

    function closePokemonPicker() {
        if (picker?.open) picker.close();
    }

    global.openPokemonPicker = openPokemonPicker;
    global.closePokemonPicker = closePokemonPicker;
    global.PokemoProfile = Object.freeze({ getStarterPokemonId, getCurrentPokemonId, setStarterPokemonId, reset });

    document.addEventListener('DOMContentLoaded', () => {
        updateButton();
        openPokemonPicker();
        PokeAPI.getPokemon(getStarterPokemonId())
            .then((pokemon) => {
                starters = [pokemon];
                renderProfile();
            })
            .catch((error) => console.error('Das Pokemo-Profil konnte nicht geladen werden.', error));

        picker?.addEventListener('click', (event) => {
            if (event.target === picker) closePokemonPicker();
        });
    });
    global.addEventListener('pokemo-progression-change', renderProfile);
})(window);
