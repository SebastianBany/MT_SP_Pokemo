(function (global) {
    const defaultStarterPokemonId = 1;
    const starterPokemonIds = [1, 4, 7];
    const storageKey = 'pokemoStarterPokemonId';
    let starterPokemon = [];
    const profilePokemonById = new Map();

    if (!global.PokemoProgression) {
        throw new Error('The Pokemo profile requires the shared progression service.');
    }

    function getStarterPokemonId() {
        const savedId = localStorage.getItem(storageKey);
        if (savedId === null) {
            return defaultStarterPokemonId;
        }

        const pokemonId = Number(savedId);
        return starterPokemonIds.includes(pokemonId)
            ? pokemonId
            : defaultStarterPokemonId;
    }

    function hasStarterSelection() {
        const savedId = localStorage.getItem(storageKey);
        return savedId !== null && starterPokemonIds.includes(Number(savedId));
    }

    function setStarterPokemonId(pokemonId) {
        if (!starterPokemonIds.includes(pokemonId)) {
            throw new RangeError('Wähle eines der drei Starter-Pokemos.');
        }
        if (hasStarterSelection() && getStarterPokemonId() !== pokemonId) {
            throw new Error('Dein Starter-Pokemo bleibt bis zum Game Over festgelegt.');
        }

        localStorage.setItem(storageKey, String(pokemonId));
        updatePickerAvailability();
        global.dispatchEvent(new CustomEvent('pokemo-starter-change', {
            detail: pokemonId
        }));
        renderProfilePokemon();
    }

    function getCurrentPokemonId() {
        return global.PokemoProgression.getActivePokemonId(getStarterPokemonId());
    }

    function getPokemonImage(pokemon) {
        return pokemon.sprites.other['official-artwork'].front_default
            || pokemon.sprites.front_default;
    }

    function updatePickerAvailability() {
        const button = document.querySelector('.pokemon-profile-button');
        if (!button) {
            return;
        }

        const selectionLocked = hasStarterSelection();
        button.disabled = selectionLocked;
        button.setAttribute('aria-label', selectionLocked
            ? 'Pokemo-Auswahl bis zum Game Over gesperrt'
            : 'Pokemo auswählen');
    }

    function renderProfilePokemon() {
        const button = document.querySelector('.pokemon-profile-button');
        const image = document.querySelector('.profile-pokemon-image');
        if (!button || !image) {
            return;
        }

        const pokemonId = getCurrentPokemonId();
        const pokemon = starterPokemon.find((item) => item.id === pokemonId)
            || profilePokemonById.get(pokemonId);
        if (pokemon) {
            applyProfilePokemon(button, image, pokemon);
            return;
        }

        PokeAPI.getPokemon(pokemonId)
            .then((loadedPokemon) => {
                profilePokemonById.set(pokemonId, loadedPokemon);
                if (getCurrentPokemonId() === pokemonId) {
                    applyProfilePokemon(button, image, loadedPokemon);
                }
            })
            .catch((error) => {
                console.error('Das Profil-Pokémon konnte nicht von der PokéAPI geladen werden.', error);
            });
    }

    function applyProfilePokemon(button, image, pokemon) {
        image.src = getPokemonImage(pokemon);
        image.alt = pokemon.name;
        image.hidden = false;
        button.classList.add('has-pokemon');
        const selectionLocked = hasStarterSelection();
        button.disabled = selectionLocked;
        button.setAttribute('aria-label', selectionLocked
            ? `Pokemo-Auswahl bis zum Game Over gesperrt. Aktuell ausgewählt: ${pokemon.name}`
            : `Pokemo auswählen. Aktuell ausgewählt: ${pokemon.name}`);
    }

    async function loadStarterPokemon() {
        if (starterPokemon.length !== starterPokemonIds.length) {
            starterPokemon = await Promise.all(starterPokemonIds.map((pokemonId) =>
                PokeAPI.getPokemon(pokemonId)
            ));
        }
    }

    async function openPokemonPicker() {
        if (hasStarterSelection()) {
            return;
        }

        const picker = document.getElementById('pokemonPicker');
        if (!picker) {
            return;
        }

        if (!picker.open) {
            picker.showModal();
        }

        try {
            await loadStarterPokemon();
            renderStarterPokemon();
        } catch (error) {
            document.getElementById('pokemonCount').textContent =
                'Starter-Pokemos konnten nicht geladen werden.';
        }
    }

    function renderStarterPokemon() {
        const list = document.getElementById('starterPokemonList');
        const count = document.getElementById('pokemonCount');
        list.innerHTML = '';

        starterPokemon.forEach((pokemon) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'starter-pokemon-option';
            button.setAttribute('aria-label', `${pokemon.name} auswählen`);
            button.classList.toggle('is-selected',
                hasStarterSelection() && pokemon.id === getStarterPokemonId());
            button.disabled = hasStarterSelection() && pokemon.id !== getStarterPokemonId();

            const image = document.createElement('img');
            image.src = getPokemonImage(pokemon);
            image.alt = '';

            const name = document.createElement('span');
            name.textContent = pokemon.name;

            button.appendChild(image);
            button.appendChild(name);
            button.addEventListener('click', () => {
                setStarterPokemonId(pokemon.id);
                renderStarterPokemon();
                closePokemonPicker();
            });
            list.appendChild(button);
        });

        count.textContent = hasStarterSelection()
            ? 'Dein Starter-Pokemo bleibt bis zum Game Over festgelegt.'
            : 'Wähle eines der drei Starter-Pokemos.';
    }

    function closePokemonPicker() {
        const picker = document.getElementById('pokemonPicker');
        if (picker && picker.open) {
            picker.close();
        }
    }

    global.openPokemonPicker = openPokemonPicker;
    global.closePokemonPicker = closePokemonPicker;

    function reset() {
        global.PokemoProgression.reset();
        localStorage.removeItem(storageKey);
        updatePickerAvailability();
        global.dispatchEvent(new CustomEvent('pokemo-starter-change', {
            detail: defaultStarterPokemonId
        }));
        renderProfilePokemon();
        if (starterPokemon.length > 0) {
            renderStarterPokemon();
        }
    }

    global.PokemoProfile = Object.freeze({
        getStarterPokemonId,
        getCurrentPokemonId,
        setStarterPokemonId,
        reset
    });

    document.addEventListener('DOMContentLoaded', () => {
        updatePickerAvailability();
        if (!hasStarterSelection()) {
            openPokemonPicker();
        }

        PokeAPI.getPokemon(getStarterPokemonId())
            .then((pokemon) => {
                starterPokemon = [pokemon];
                renderProfilePokemon();
            })
            .catch((error) => {
                console.error('Das Pokemo-Profil konnte nicht geladen werden.', error);
            });

        const picker = document.getElementById('pokemonPicker');
        if (picker) {
            picker.addEventListener('click', (event) => {
                if (event.target === picker) {
                    closePokemonPicker();
                }
            });
        }
    });

    global.addEventListener('pokemo-progression-change', renderProfilePokemon);
})(window);