(function (global) {
    const apiUrl = 'https://pokeapi.co/api/v2';
    const cache = new Map();

    function normalizeSegment(value, name) {
        const segment = String(value).trim().toLowerCase();
        if (!/^[a-z0-9-]+$/.test(segment)) {
            throw new TypeError(`${name} must contain only letters, numbers, and hyphens.`);
        }
        return segment;
    }

    async function load(url) {
        const controller = new AbortController();
        // Nach acht Sekunden brechen wir die Anfrage ab, damit die Seite nicht endlos wartet.
        const timeout = global.setTimeout(() => controller.abort(), 8000);
        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) {
                throw new Error(`PokeAPI request failed with status ${response.status}.`);
            }
            return await response.json();
        } finally {
            global.clearTimeout(timeout);
        }
    }

    // Profil und Spiel können dieselbe Anfrage nutzen, auch wenn sie noch läuft.
    function request(url) {
        if (!cache.has(url)) {
            const pending = load(url).catch((error) => {
                // Beim nächsten Aufruf soll die Seite es erneut versuchen können.
                cache.delete(url);
                throw error;
            });
            cache.set(url, pending);
        }
        return cache.get(url);
    }

    async function get(resource, identifier) {
        const path = normalizeSegment(resource, 'Resource');
        const id = identifier == null ? '' : normalizeSegment(identifier, 'Identifier') + '/';
        return request(`${apiUrl}/${path}/${id}`);
    }

    async function getPokemonList() {
        const data = await request(`${apiUrl}/pokemon?limit=100000&offset=0`);
        return data.results.map(({ url, name }) => ({
            id: Number(url.split('/').at(-2)), name
        }));
    }

    global.PokeAPI = Object.freeze({
        get, getPokemonList, getPokemon: (id) => get('pokemon', id)
    });
})(window);
