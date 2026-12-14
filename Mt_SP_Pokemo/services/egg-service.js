const crypto = require('crypto');
const fs = require('fs').promises;
const path = require('path');

const dataDirectory = process.env.POKEMO_EGG_DATA_DIR
    || path.join(__dirname, '..', 'data');
const catalogFile = path.join(dataDirectory, 'pokemon-catalog.json');
const collectionFile = process.env.POKEMO_EGG_COLLECTION_FILE
    || path.join(dataDirectory, 'egg-collection.json');
const pokemonApiUrl = 'https://pokeapi.co/api/v2/pokemon/';
const pokemonCsvUrl = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';
const pokemonGoApiUrl = 'https://pogoapi.net/api/v1/';

const hatchRarityOdds = Object.freeze([
    { id: 'common', name: 'Common', chance: 6000, color: '#808080' },
    { id: 'uncommon', name: 'Uncommon', chance: 2500, color: '#4caf50' },
    { id: 'rare', name: 'Rare', chance: 1000, color: '#2196f3' },
    { id: 'epic', name: 'Epic', chance: 450, color: '#9c27b0' },
    { id: 'legendary', name: 'Legendary', chance: 50, color: '#d5a500' }
]);

const legendaryVariantPools = Object.freeze({
    normal: Object.freeze([
        'articuno', 'moltres', 'regirock', 'regice', 'registeel', 'uxie', 'mesprit',
        'azelf', 'heatran', 'cobalion', 'terrakion', 'virizion', 'tornadus-incarnate',
        'thundurus-incarnate', 'landorus-incarnate', 'type-null', 'tapu-koko', 'tapu-lele',
        'tapu-bulu', 'tapu-fini', 'regieleki', 'regidrago'
    ]),
    shiny: Object.freeze([
        'zapdos', 'raikou', 'entei', 'suicune', 'latias', 'latios', 'cresselia',
        'reshiram', 'kyurem', 'zygarde-50', 'zacian', 'zamazenta', 'koraidon',
        'ogerpon', 'terapagos'
    ]),
    golden: Object.freeze([
        'mewtwo', 'lugia', 'regigigas', 'solgaleo', 'lunala', 'necrozma', 'eternatus',
        'miraidon'
    ]),
    diamond: Object.freeze(['kyogre', 'groudon', 'dialga', 'palkia', 'zekrom']),
    rainbow: Object.freeze(['ho-oh', 'rayquaza', 'xerneas']),
    shadow: Object.freeze(['giratina-altered', 'yveltal'])
});

// Ranked by base-stat total, with lower Pokédex IDs first when totals tie.
const pokemonRarityPools = Object.freeze({
    common: Object.freeze([
        'suicune', 'regirock', 'regice', 'registeel', 'uxie', 'mesprit', 'azelf',
        'cresselia', 'cobalion', 'terrakion', 'virizion', 'tornadus-incarnate',
        'thundurus-incarnate', 'regieleki', 'regidrago', 'tapu-koko', 'tapu-lele',
        'tapu-bulu', 'tapu-fini', 'ogerpon', 'type-null', 'terapagos'
    ]),
    uncommon: Object.freeze([
        'miraidon', 'kyurem', 'zacian', 'zamazenta', 'latias', 'latios', 'heatran',
        'landorus-incarnate', 'zygarde-50', 'necrozma', 'articuno', 'zapdos',
        'moltres', 'raikou', 'entei'
    ]),
    rare: Object.freeze([
        'xerneas', 'yveltal', 'solgaleo', 'lunala', 'kyogre', 'groudon', 'regigigas',
        'koraidon'
    ]),
    epic: Object.freeze([
        'ho-oh', 'rayquaza', 'dialga', 'palkia', 'giratina-altered', 'reshiram', 'zekrom'
    ]),
    legendary: Object.freeze(['eternatus', 'mewtwo', 'lugia'])
});

const duplicateBonuses = Object.freeze({
    common: 500,
    uncommon: 500,
    rare: 500,
    epic: 500,
    legendary: 500
});

let catalogPromise;
let goAvailabilityPromise;
let storeQueue = Promise.resolve();
const pokemonDetailsCache = new Map();

function sumOdds(odds) {
    return odds.reduce((sum, item) => sum + item.chance, 0);
}

function checkOdds() {
    if (sumOdds(hatchRarityOdds) !== 10000) {
        throw new Error('Rarity chances must add up to 100%.');
    }

    const variantNames = Object.values(legendaryVariantPools).flat();
    const rarityNames = Object.values(pokemonRarityPools).flat();
    if (new Set(variantNames).size !== variantNames.length
        || new Set(rarityNames).size !== rarityNames.length
        || variantNames.length !== rarityNames.length
        || variantNames.some((name) => !rarityNames.includes(name))) {
        throw new Error('Every hatchable Pokémon must have exactly one rarity and variant assignment.');
    }
}

function drawFromOdds(odds, draw) {
    if (!Number.isInteger(draw) || draw < 0 || draw >= 10000) {
        throw new RangeError('The random number must be between 0 and 9999.');
    }

    let limit = 0;
    for (const item of odds) {
        limit += item.chance;
        if (draw < limit) {
            return item;
        }
    }

    throw new Error('The random number did not match a chance range.');
}

function parseCsv(text) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) {
        throw new Error('The PokeAPI CSV file did not contain any data.');
    }

    const headings = lines[0].split(',');
    return lines.slice(1).map((line) => {
        const values = line.split(',');
        const row = {};
        headings.forEach((heading, index) => {
            row[heading] = values[index] || '';
        });
        return row;
    });
}

async function fetchText(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            throw new Error(`Request failed with status ${response.status}: ${url}`);
        }
        return await response.text();
    } finally {
        clearTimeout(timeout);
    }
}

async function fetchJson(url) {
    const text = await fetchText(url);
    return JSON.parse(text);
}

function buildCatalog(pokemonRows, speciesRows) {
    const speciesById = new Map();
    speciesRows.forEach((species) => {
        speciesById.set(Number(species.id), species);
    });

    const catalog = { legendary: [] };
    const speciesIds = new Set();

    pokemonRows.forEach((pokemon) => {
        const speciesId = Number(pokemon.species_id);
        const species = speciesById.get(speciesId);
        if (!species || species.is_legendary !== '1' || pokemon.is_default !== '1'
            || speciesIds.has(speciesId)) {
            return;
        }

        speciesIds.add(speciesId);
        catalog.legendary.push({
            id: Number(pokemon.id),
            speciesId: speciesId,
            name: pokemon.identifier,
            isLegendary: true,
            isDefault: true
        });
    });

    if (catalog.legendary.length === 0) {
        throw new Error('No default legendary Pokémon were found in the PokeAPI data.');
    }

    return catalog;
}

async function loadCatalog() {
    try {
        const savedCatalog = JSON.parse(await fs.readFile(catalogFile, 'utf8'));
        const legendary = getLegendaryPool(savedCatalog);
        if (legendary.length > 0) {
            return { legendary: legendary };
        }
        throw new Error('The saved Pokémon catalog contains no legendary base forms.');
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }

    const [pokemonText, speciesText] = await Promise.all([
        fetchText(`${pokemonCsvUrl}pokemon.csv`),
        fetchText(`${pokemonCsvUrl}pokemon_species.csv`)
    ]);
    const catalog = buildCatalog(parseCsv(pokemonText), parseCsv(speciesText));

    try {
        await fs.mkdir(dataDirectory, { recursive: true });
        const temporaryFile = `${catalogFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
        await fs.writeFile(temporaryFile, JSON.stringify(catalog), 'utf8');
        await fs.rename(temporaryFile, catalogFile);
    } catch (error) {
        console.error('Pokémon catalog could not be cached on disk.', error);
    }

    return catalog;
}

function getCatalog() {
    if (!catalogPromise) {
        catalogPromise = loadCatalog().catch((error) => {
            catalogPromise = null;
            throw error;
        });
    }
    return catalogPromise;
}

function idsFromAvailability(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('The Pokémon GO availability response is invalid.');
    }

    return new Set(Object.keys(data)
        .map((id) => Number(id))
        .filter((id) => Number.isSafeInteger(id) && id > 0));
}

async function loadGoAvailability() {
    const results = await Promise.all([
        fetchJson(`${pokemonGoApiUrl}shiny_pokemon.json`)
            .then(idsFromAvailability)
            .catch((error) => {
                console.error('Pokémon GO Shiny availability could not be loaded.', error);
                return new Set();
            }),
        fetchJson(`${pokemonGoApiUrl}shadow_pokemon.json`)
            .then(idsFromAvailability)
            .catch((error) => {
                console.error('Pokémon GO Shadow availability could not be loaded.', error);
                return new Set();
            })
    ]);

    return { shinyIds: results[0], shadowIds: results[1] };
}

function getGoAvailability() {
    if (!goAvailabilityPromise) {
        goAvailabilityPromise = loadGoAvailability();
    }
    return goAvailabilityPromise;
}

async function getPokemonDetails(pokemonId) {
    if (!pokemonDetailsCache.has(pokemonId)) {
        const request = fetchJson(`${pokemonApiUrl}${pokemonId}/`)
            .catch((error) => {
                pokemonDetailsCache.delete(pokemonId);
                throw error;
            });
        pokemonDetailsCache.set(pokemonId, request);
    }
    return pokemonDetailsCache.get(pokemonId);
}

function getImages(pokemon) {
    const sprites = pokemon.sprites || {};
    const artwork = sprites.other && sprites.other['official-artwork']
        ? sprites.other['official-artwork']
        : {};

    return {
        normal: artwork.front_default || sprites.front_default || null,
        shiny: artwork.front_shiny || sprites.front_shiny || null
    };
}

function formatRarity(rarityId, poolSize) {
    const rarity = hatchRarityOdds.find((item) => item.id === rarityId);
    if (!rarity) {
        throw new Error(`Unknown Pokémon rarity: ${rarityId}`);
    }
    return {
        id: rarity.id,
        name: rarity.name,
        chancePercent: rarity.chance / 100,
        color: rarity.color,
        poolSize: poolSize
    };
}

function formatVariant(variantId) {
    const variantNames = {
        normal: 'Normal',
        shiny: 'Shiny',
        golden: 'Golden',
        diamond: 'Diamond',
        rainbow: 'Rainbow',
        shadow: 'Shadow'
    };
    const name = variantNames[variantId];
    if (!name) {
        throw new Error(`Unknown legendary variant: ${variantId}`);
    }
    return {
        id: variantId,
        name: name
    };
}

function getVariantResult(variant, shinyAvailable) {
    const fallbackMessage = variant.id === 'shiny' && !shinyAvailable
        ? 'Das Shiny-Bild ist nicht verfügbar. Das Standardbild wird mit dem Shiny-Effekt angezeigt.'
        : '';
    return {
        variant: variant,
        fallbackMessage: fallbackMessage
    };
}

function getAssignedPokemonPool(pool, assignments, assignmentId, assignmentType) {
    if (!Object.prototype.hasOwnProperty.call(assignments, assignmentId)) {
        throw new Error(`Unknown Pokémon ${assignmentType}: ${assignmentId}`);
    }

    const assignmentByName = new Map();
    Object.entries(assignments).forEach(([assignedId, names]) => {
        names.forEach((name) => {
            if (assignmentByName.has(name)) {
                throw new Error(`Legendary Pokémon ${name} has multiple ${assignmentType} assignments.`);
            }
            assignmentByName.set(name, assignedId);
        });
    });

    const unassignedPokemon = pool.filter((pokemon) => !assignmentByName.has(pokemon.name));
    if (unassignedPokemon.length > 0) {
        throw new Error(
            `Legendary Pokémon have no ${assignmentType} assignment: ${unassignedPokemon.map((pokemon) => pokemon.name).join(', ')}.`
        );
    }

    return pool.filter((pokemon) => assignmentByName.get(pokemon.name) === assignmentId);
}

function getLegendaryVariantPool(pool, variantId) {
    return getAssignedPokemonPool(pool, legendaryVariantPools, variantId, 'variant');
}

function getPokemonRarityPool(pool, rarityId) {
    return getAssignedPokemonPool(pool, pokemonRarityPools, rarityId, 'rarity');
}

function getPokemonVariant(pokemonName) {
    const assignment = Object.entries(legendaryVariantPools)
        .find(([, names]) => names.includes(pokemonName));
    if (!assignment) {
        throw new Error(`Legendary Pokémon ${pokemonName} has no variant assignment.`);
    }
    return formatVariant(assignment[0]);
}

function getHatchableLegendaryPool(catalog) {
    const assignedNames = new Set(Object.values(legendaryVariantPools).flat());
    return getLegendaryPool(catalog)
        .filter((pokemon) => assignedNames.has(pokemon.name));
}

async function getPokemonForRarity(catalog, rarityId) {
    const fullPool = getHatchableLegendaryPool(catalog);
    const pool = getPokemonRarityPool(fullPool, rarityId);
    if (!Array.isArray(pool) || pool.length === 0) {
        throw new Error(`No legendary Pokémon are assigned to the ${rarityId} rarity.`);
    }

    const firstIndex = crypto.randomInt(pool.length);
    const attempts = Math.min(pool.length, 8);
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        const entry = pool[(firstIndex + attempt) % pool.length];
        try {
            const details = await getPokemonDetails(entry.id);
            const images = getImages(details);
            if (images.normal) {
                return {
                    entry: entry,
                    details: details,
                    images: images,
                    poolSize: pool.length
                };
            }
        } catch (error) {
            console.error(`Pokémon ${entry.id} could not be loaded from PokéAPI.`, error);
        }
    }

    throw new Error('No usable legendary Pokémon image could be loaded.');
}

function getLegendaryPool(catalog) {
    const pool = Array.isArray(catalog.legendary) ? catalog.legendary : [];
    const speciesIds = new Set();

    return pool.filter((pokemon) => {
        if (!pokemon.isLegendary || !pokemon.isDefault || speciesIds.has(pokemon.speciesId)) {
            return false;
        }
        speciesIds.add(pokemon.speciesId);
        return true;
    });
}

function buildHatchPool(catalog) {
    return getHatchableLegendaryPool(catalog).map((pokemon) => ({
        id: pokemon.id,
        name: pokemon.name,
        image: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.id}.png`,
        fallbackImage: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemon.id}.png`
    }));
}

async function getHatchPool() {
    return buildHatchPool(await getCatalog());
}

function getDuplicateBonus(rarityId) {
    return duplicateBonuses[rarityId] || 0;
}

async function readStore() {
    try {
        const store = JSON.parse(await fs.readFile(collectionFile, 'utf8'));
        if (!store.players || typeof store.players !== 'object') {
            throw new Error('The Pokémon collection file has an invalid format.');
        }
        return store;
    } catch (error) {
        if (error.code === 'ENOENT') {
            return { players: {} };
        }
        throw error;
    }
}

async function writeStore(store) {
    const directory = path.dirname(collectionFile);
    await fs.mkdir(directory, { recursive: true });
    const temporaryFile = `${collectionFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fs.writeFile(temporaryFile, JSON.stringify(store, null, 2), 'utf8');
    await fs.rename(temporaryFile, collectionFile);
}

function runStoreOperation(operation) {
    const task = storeQueue.then(operation);
    storeQueue = task.catch(() => {});
    return task;
}

function saveHatch(playerId, hatch) {
    return runStoreOperation(async () => {
        const store = await readStore();
        const playerCollection = store.players[playerId] || {};
        const speciesId = hatch.pokemon.speciesId;
        const previousEntries = Object.values(playerCollection)
            .filter((entry) => entry.pokemon.speciesId === speciesId);
        const isDuplicate = previousEntries.length > 0;
        const pointsBonus = isDuplicate ? getDuplicateBonus(hatch.rarity.id) : 0;
        const key = `${hatch.pokemon.id}:${hatch.variant.id}`;
        const previousEntry = playerCollection[key];
        const count = previousEntry ? previousEntry.count + 1 : 1;
        const savedHatch = Object.assign({}, hatch, {
            count: count,
            hatchedAt: new Date().toISOString()
        });

        playerCollection[key] = savedHatch;
        store.players[playerId] = playerCollection;
        await writeStore(store);

        const pokemonCount = Object.values(playerCollection)
            .filter((entry) => entry.pokemon.speciesId === speciesId)
            .reduce((sum, entry) => sum + entry.count, 0);

        return Object.assign({}, hatch, {
            duplicate: isDuplicate,
            pointsBonus: pointsBonus,
            pokemonCount: pokemonCount
        });
    });
}

function getCollection(playerId) {
    return runStoreOperation(async () => {
        const store = await readStore();
        const collection = store.players[playerId] || {};
        return Object.values(collection);
    });
}

function resetCollection(playerId) {
    return runStoreOperation(async () => {
        const store = await readStore();
        if (Object.prototype.hasOwnProperty.call(store.players, playerId)) {
            delete store.players[playerId];
            await writeStore(store);
        }
    });
}

async function hatchPokemon(playerId) {
    checkOdds();
    const catalog = await getCatalog();
    const availability = await getGoAvailability();
    const rarity = drawFromOdds(hatchRarityOdds, crypto.randomInt(10000));
    const pokemonResult = await getPokemonForRarity(catalog, rarity.id);
    const pokemonData = pokemonResult.entry;
    const pokemonImages = pokemonResult.images;
    const assignedVariant = getPokemonVariant(pokemonData.name);

    let image = pokemonImages.normal;
    const shinyAvailable = availability.shinyIds.has(pokemonData.speciesId)
        && Boolean(pokemonImages.shiny)
        && pokemonImages.shiny !== pokemonImages.normal;
    const shadowAvailable = availability.shadowIds.has(pokemonData.speciesId);
    const variantResult = getVariantResult(assignedVariant, shinyAvailable);
    const variant = variantResult.variant;

    if (variant.id === 'shiny' && shinyAvailable) {
        image = pokemonImages.shiny;
    }

    const rarityInfo = formatRarity(rarity.id, pokemonResult.poolSize);

    const hatch = {
        pokemon: {
            id: pokemonData.id,
            speciesId: pokemonData.speciesId,
            name: pokemonResult.details.name,
            form: 'Standardform',
            isLegendary: pokemonData.isLegendary,
            isDefault: pokemonData.isDefault,
            shinyAvailable: shinyAvailable,
            shadowAvailable: shadowAvailable,
            image: image,
            normalImage: pokemonImages.normal
        },
        rarity: rarityInfo,
        variant: variant,
        fallbackMessage: variantResult.fallbackMessage,
        probability: {
            rarityPercent: rarity.chance / 100
        }
    };

    return saveHatch(playerId, hatch);
}

checkOdds();

module.exports = {
    hatchRarityOdds,
    buildCatalog,
    buildHatchPool,
    drawFromOdds,
    getCollection,
    getDuplicateBonus,
    getHatchPool,
    getLegendaryPool,
    getLegendaryVariantPool,
    getPokemonRarityPool,
    getVariantResult,
    hatchPokemon,
    legendaryVariantPools,
    pokemonRarityPools,
    resetCollection,
    sumOdds
};
