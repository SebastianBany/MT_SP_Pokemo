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

// 6000 von 10000 möglichen Zufallszahlen ergeben „Common“, also 60 %.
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

// Sortiert nach der Summe der Basiswerte, bei Gleichstand nach Pokédex-Nummer.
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

// Jedes Pokémon hat genau eine Seltenheit und eine feste Variante.
const assignmentError = 'Every hatchable Pokémon must have exactly one rarity and variant assignment.';
function indexPools(pools) {
    const byName = new Map();
    for (const [group, names] of Object.entries(pools)) {
        for (const name of names) {
            if (byName.has(name)) throw new Error(assignmentError);
            byName.set(name, group);
        }
    }
    return byName;
}

const rarityByName = indexPools(pokemonRarityPools);
const variantByName = indexPools(legendaryVariantPools);
if (rarityByName.size !== variantByName.size ||
    [...variantByName.keys()].some(name => !rarityByName.has(name))) {
    throw new Error(assignmentError);
}

function sumOdds(odds) {
    return odds.reduce((sum, item) => sum + item.chance, 0);
}

function checkOdds() {
    if (sumOdds(hatchRarityOdds) !== 10000) {
        throw new Error('Rarity chances must add up to 100%.');
    }
}

function drawFromOdds(odds, draw) {
    if (!Number.isInteger(draw) || draw < 0 || draw >= 10000) {
        throw new RangeError('The random number must be between 0 and 9999.');
    }

    // Beim Addieren der Chancen entsteht für jede Seltenheit ein eigener Zahlenbereich.
    let limit = 0;
    for (const item of odds) {
        limit += item.chance;
        if (draw < limit) return item;
    }
    throw new Error('The random number did not match a chance range.');
}

function getAssignedPool(pool, groups, byName, id, type) {
    if (!Object.hasOwn(groups, id)) throw new Error(`Unknown Pokémon ${type}: ${id}`);
    const missing = pool.filter(p => !byName.has(p.name)).map(p => p.name);
    if (missing.length) {
        throw new Error(`Legendary Pokémon have no ${type} assignment: ${missing.join(', ')}.`);
    }
    return pool.filter(p => byName.get(p.name) === id);
}

function getLegendaryVariantPool(pool, variantId) {
    return getAssignedPool(pool, legendaryVariantPools, variantByName, variantId, 'variant');
}

function getPokemonRarityPool(pool, rarityId) {
    return getAssignedPool(pool, pokemonRarityPools, rarityByName, rarityId, 'rarity');
}

function getVariantResult(variant, shinyAvailable) {
    const fallbackMessage = variant.id === 'shiny' && !shinyAvailable
        ? 'Das Shiny-Bild ist nicht verfügbar. Das Standardbild wird mit dem Shiny-Effekt angezeigt.'
        : '';
    return { variant, fallbackMessage };
}

const duplicateBonuses = Object.fromEntries(hatchRarityOdds.map(rarity => [rarity.id, 500]));
function getDuplicateBonus(rarityId) {
    return duplicateBonuses[rarityId] || 0;
}

// Dateien erst nach einem vollständigen Schreibvorgang ersetzen.
async function writeJson(file, data, indent) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fs.writeFile(temp, JSON.stringify(data, null, indent), 'utf8');
    await fs.rename(temp, file);
}

async function readJson(file, fallback) {
    try {
        return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return fallback;
        throw error;
    }
}

async function fetchText(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`Request failed with status ${response.status}: ${url}`);
        return await response.text();
    } finally {
        clearTimeout(timeout);
    }
}

async function fetchJson(url) {
    return JSON.parse(await fetchText(url));
}

// Für den Katalog reicht pro legendärer Art die erste Standardform.
function getLegendaryPool(catalog) {
    const pool = Array.isArray(catalog.legendary) ? catalog.legendary : [];
    const seen = new Set();
    return pool.filter(pokemon => {
        if (!pokemon.isLegendary || !pokemon.isDefault || seen.has(pokemon.speciesId)) return false;
        seen.add(pokemon.speciesId);
        return true;
    });
}

function parseCsv(text) {
    const [header, ...lines] = text.trim().split(/\r?\n/);
    if (!lines.length) throw new Error('The PokeAPI CSV file did not contain any data.');
    const keys = header.split(',');
    return lines.map(line => {
        const values = line.split(',');
        const row = {};
        keys.forEach((key, index) => { row[key] = values[index] || ''; });
        return row;
    });
}

function buildCatalog(pokemonRows, speciesRows) {
    const species = new Map(speciesRows.map(row => [Number(row.id), row]));
    const entries = pokemonRows.map(row => ({
        id: Number(row.id),
        speciesId: Number(row.species_id),
        name: row.identifier,
        isLegendary: species.get(Number(row.species_id))?.is_legendary === '1',
        isDefault: row.is_default === '1'
    }));
    const legendary = getLegendaryPool({ legendary: entries });
    if (!legendary.length) throw new Error('No default legendary Pokémon were found in the PokeAPI data.');
    return { legendary };
}

// Der gespeicherte Katalog erspart uns nach einem Neustart den erneuten Download.
async function loadCatalog() {
    const saved = await readJson(catalogFile);
    if (saved !== undefined) {
        const legendary = getLegendaryPool(saved);
        if (!legendary.length) throw new Error('The saved Pokémon catalog contains no legendary base forms.');
        return { legendary };
    }

    const [pokemon, species] = await Promise.all([
        fetchText(`${pokemonCsvUrl}pokemon.csv`),
        fetchText(`${pokemonCsvUrl}pokemon_species.csv`)
    ]);
    const catalog = buildCatalog(parseCsv(pokemon), parseCsv(species));
    try {
        await writeJson(catalogFile, catalog);
    } catch (error) {
        console.error('Pokémon catalog could not be cached on disk.', error);
    }
    return catalog;
}

let catalogPromise;
function getCatalog() {
    catalogPromise ??= loadCatalog().catch(error => {
        catalogPromise = null;
        throw error;
    });
    return catalogPromise;
}

function getHatchableLegendaryPool(catalog) {
    return getLegendaryPool(catalog).filter(pokemon => variantByName.has(pokemon.name));
}

function buildHatchPool(catalog) {
    const sprites = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
    return getHatchableLegendaryPool(catalog).map(({ id, name }) => ({
        id, name,
        image: `${sprites}/other/official-artwork/${id}.png`,
        fallbackImage: `${sprites}/${id}.png`
    }));
}

async function getHatchPool() {
    return buildHatchPool(await getCatalog());
}

async function loadAvailability(variant) {
    try {
        const data = await fetchJson(`${pokemonGoApiUrl}${variant.toLowerCase()}_pokemon.json`);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('The Pokémon GO availability response is invalid.');
        }
        const ids = Object.keys(data).map(Number);
        return new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0));
    } catch (error) {
        console.error(`Pokémon GO ${variant} availability could not be loaded.`, error);
        return new Set();
    }
}

const pokemonDetailsCache = new Map();
function getPokemonDetails(id) {
    // Gleichzeitige Anfragen für dasselbe Pokémon teilen sich einen Download.
    if (!pokemonDetailsCache.has(id)) {
        const request = fetchJson(`${pokemonApiUrl}${id}/`).catch(error => {
            pokemonDetailsCache.delete(id);
            throw error;
        });
        pokemonDetailsCache.set(id, request);
    }
    return pokemonDetailsCache.get(id);
}

async function getPokemonForRarity(catalog, rarityId) {
    const pool = getPokemonRarityPool(getHatchableLegendaryPool(catalog), rarityId);
    if (!pool.length) throw new Error(`No legendary Pokémon are assigned to the ${rarityId} rarity.`);

    // Ab einem zufälligen Startpunkt bis zu acht Bilder probieren.
    const start = crypto.randomInt(pool.length);
    for (let i = 0; i < Math.min(pool.length, 8); i++) {
        const entry = pool[(start + i) % pool.length];
        try {
            const details = await getPokemonDetails(entry.id);
            const sprites = details.sprites || {};
            const artwork = sprites.other?.['official-artwork'] || {};
            const normal = artwork.front_default || sprites.front_default;
            const shiny = artwork.front_shiny || sprites.front_shiny;
            if (normal) return { entry, name: details.name, normal, shiny, poolSize: pool.length };
        } catch (error) {
            console.error(`Pokémon ${entry.id} could not be loaded from PokéAPI.`, error);
        }
    }
    throw new Error('No usable legendary Pokémon image could be loaded.');
}

// Zugriffe nacheinander ausführen, damit kein Spieler die Änderungen eines anderen überschreibt.
let storeQueue = Promise.resolve();
function runStoreOperation(operation) {
    const task = storeQueue.then(async () => {
        const store = await readJson(collectionFile, { players: {} });
        if (!store.players || typeof store.players !== 'object') {
            throw new Error('The Pokémon collection file has an invalid format.');
        }
        return operation(store);
    });
    storeQueue = task.catch(() => {});
    return task;
}

function getCollection(playerId) {
    return runStoreOperation(store => Object.values(store.players[playerId] || {}));
}

function resetCollection(playerId) {
    return runStoreOperation(async store => {
        if (!Object.hasOwn(store.players, playerId)) return;
        delete store.players[playerId];
        await writeJson(collectionFile, store, 2);
    });
}

function saveHatch(playerId, hatch) {
    return runStoreOperation(async store => {
        const collection = store.players[playerId] || {};
        // Für den Duplikatbonus zählt die Art, auch wenn die Variante anders ist.
        const sameSpecies = entry => entry.pokemon.speciesId === hatch.pokemon.speciesId;
        const duplicate = Object.values(collection).filter(sameSpecies).length > 0;
        const pointsBonus = duplicate ? getDuplicateBonus(hatch.rarity.id) : 0;
        const key = `${hatch.pokemon.id}:${hatch.variant.id}`;
        const count = collection[key] ? collection[key].count + 1 : 1;
        collection[key] = { ...hatch, count, hatchedAt: new Date().toISOString() };
        store.players[playerId] = collection;
        await writeJson(collectionFile, store, 2);

        const pokemonCount = Object.values(collection)
            .filter(sameSpecies)
            .reduce((sum, entry) => sum + entry.count, 0);
        return { ...hatch, duplicate, pointsBonus, pokemonCount };
    });
}

let availabilityPromise;
async function hatchPokemon(playerId) {
    checkOdds();
    const catalog = await getCatalog();
    availabilityPromise ??= Promise.all([loadAvailability('Shiny'), loadAvailability('Shadow')]);
    const [shinyIds, shadowIds] = await availabilityPromise;

    // Wir ziehen zuerst die Seltenheit und dann ein Pokémon aus dieser Gruppe.
    const rarity = drawFromOdds(hatchRarityOdds, crypto.randomInt(10000));
    const { entry, name, normal, shiny, poolSize } = await getPokemonForRarity(catalog, rarity.id);
    const { id, speciesId, isLegendary, isDefault } = entry;
    const shinyAvailable = shinyIds.has(speciesId) && Boolean(shiny) && shiny !== normal;
    const variantId = variantByName.get(entry.name);
    const variantName = variantId[0].toUpperCase() + variantId.slice(1);
    const chancePercent = rarity.chance / 100;

    return saveHatch(playerId, {
        pokemon: {
            id, speciesId, name, form: 'Standardform', isLegendary, isDefault,
            shinyAvailable,
            shadowAvailable: shadowIds.has(speciesId),
            image: variantId === 'shiny' && shinyAvailable ? shiny : normal,
            normalImage: normal
        },
        rarity: { id: rarity.id, name: rarity.name, chancePercent, color: rarity.color, poolSize },
        ...getVariantResult({ id: variantId, name: variantName }, shinyAvailable),
        probability: { rarityPercent: chancePercent }
    });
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
