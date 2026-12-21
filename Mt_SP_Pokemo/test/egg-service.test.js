const assert = require('node:assert/strict');
const test = require('node:test');
const eggService = require('../services/egg-service');

test('Rarity chances match the configured percentages and add up to 100 percent', () => {
    assert.deepEqual(eggService.hatchRarityOdds.map((item) => item.id), [
        'common', 'uncommon', 'rare', 'epic', 'legendary'
    ]);
    assert.deepEqual(eggService.hatchRarityOdds.map((item) => item.chance), [
        6000, 2500, 1000, 450, 50
    ]);
    assert.equal(eggService.sumOdds(eggService.hatchRarityOdds), 10000);
});

test('Rarity selection respects every probability boundary', () => {
    const rarityBoundaries = [
        [0, 'common'],
        [5999, 'common'],
        [6000, 'uncommon'],
        [8499, 'uncommon'],
        [8500, 'rare'],
        [9499, 'rare'],
        [9500, 'epic'],
        [9949, 'epic'],
        [9950, 'legendary'],
        [9999, 'legendary']
    ];

    rarityBoundaries.forEach(([draw, expected]) => {
        assert.equal(eggService.drawFromOdds(eggService.hatchRarityOdds, draw).id, expected);
    });
});

test('Legendary Pokémon are assigned once to progressively rarer variants', () => {
    const pools = eggService.legendaryVariantPools;
    const allNames = Object.values(pools).flat();
    const expectedNames = [
        'articuno', 'zapdos', 'moltres', 'mewtwo',
        'raikou', 'entei', 'suicune', 'lugia', 'ho-oh',
        'regirock', 'regice', 'registeel', 'latias', 'latios', 'kyogre', 'groudon', 'rayquaza',
        'uxie', 'mesprit', 'azelf', 'dialga', 'palkia', 'heatran', 'regigigas',
        'giratina-altered', 'cresselia',
        'cobalion', 'terrakion', 'virizion', 'tornadus-incarnate', 'thundurus-incarnate',
        'landorus-incarnate', 'reshiram', 'zekrom', 'kyurem',
        'xerneas', 'yveltal', 'zygarde-50',
        'type-null', 'tapu-koko', 'tapu-lele', 'tapu-bulu', 'tapu-fini',
        'solgaleo', 'lunala', 'necrozma',
        'zacian', 'zamazenta', 'eternatus', 'regieleki', 'regidrago',
        'koraidon', 'miraidon', 'ogerpon', 'terapagos'
    ];
    const excludedNames = [
        'cosmog', 'cosmoem', 'silvally',
        'kubfu', 'urshifu-single-strike', 'glastrier', 'spectrier', 'calyrex',
        'enamorus-incarnate',
        'wo-chien', 'chien-pao', 'ting-lu', 'chi-yu', 'okidogi', 'munkidori', 'fezandipiti'
    ];

    assert.deepEqual(
        Object.fromEntries(Object.entries(pools).map(([variant, names]) => [variant, names.length])),
        { normal: 22, shiny: 15, golden: 8, diamond: 5, rainbow: 3, shadow: 2 }
    );
    assert.deepEqual([...allNames].sort(), [...expectedNames].sort());
    assert.equal(new Set(allNames).size, 55);
    assert.deepEqual(allNames.filter((name) => excludedNames.includes(name)), []);

    const rarityPools = eggService.pokemonRarityPools;
    const rarityNames = Object.values(rarityPools).flat();
    assert.deepEqual(
        Object.fromEntries(Object.entries(rarityPools).map(([rarity, names]) => [rarity, names.length])),
        { common: 22, uncommon: 15, rare: 8, epic: 7, legendary: 3 }
    );
    assert.equal(new Set(rarityNames).size, 55);
    assert.deepEqual([...rarityNames].sort(), [...expectedNames].sort());
    assert.deepEqual(rarityPools.legendary, ['eternatus', 'mewtwo', 'lugia']);

    const catalogPool = eggService.getLegendaryPool({
        legendary: [
            { id: 144, name: 'articuno', speciesId: 144, isLegendary: true, isDefault: true },
            { id: 145, name: 'zapdos', speciesId: 145, isLegendary: true, isDefault: true },
            { id: 487, name: 'giratina-altered', speciesId: 487, isLegendary: true, isDefault: true }
        ]
    });

    assert.deepEqual(
        eggService.getLegendaryVariantPool(catalogPool, 'shiny').map((pokemon) => pokemon.name),
        ['zapdos']
    );
    assert.deepEqual(
        eggService.getPokemonRarityPool(catalogPool, 'uncommon').map((pokemon) => pokemon.name),
        ['articuno', 'zapdos']
    );
    assert.throws(
        () => eggService.getLegendaryVariantPool([
            { name: 'unassigned-legendary' }
        ], 'normal'),
        /no variant assignment/
    );
    assert.throws(
        () => eggService.getPokemonRarityPool([{ name: 'unassigned-legendary' }], 'common'),
        /no rarity assignment/
    );
});

test('The legendary pool excludes alternate forms and duplicate species', () => {
    const pool = eggService.getLegendaryPool({
        legendary: [
            { speciesId: 1, isLegendary: true, isDefault: true },
            { speciesId: 1, isLegendary: true, isDefault: false },
            { speciesId: 1, isLegendary: true, isDefault: true },
            { speciesId: 2, isLegendary: true, isDefault: true },
            { speciesId: 3, isLegendary: false, isDefault: true }
        ]
    });

    assert.deepEqual(pool.map((pokemon) => pokemon.speciesId), [1, 2]);
});

test('The roulette pool contains only hatching candidates with sprite fallbacks', () => {
    const pool = eggService.buildHatchPool({
        legendary: [
            { id: 144, name: 'articuno', speciesId: 144, isLegendary: true, isDefault: true },
            { id: 772, name: 'silvally', speciesId: 772, isLegendary: true, isDefault: true },
            { id: 789, name: 'cosmog', speciesId: 789, isLegendary: true, isDefault: true },
            { id: 10000, name: 'kubfu', speciesId: 10000, isLegendary: true, isDefault: true },
            { id: 10001, name: 'wo-chien', speciesId: 10001, isLegendary: true, isDefault: true },
            { id: 10002, name: 'articuno-form', speciesId: 144, isLegendary: true, isDefault: false },
            { id: 150, name: 'mewtwo', speciesId: 150, isLegendary: true, isDefault: true },
            { id: 25, name: 'pikachu', speciesId: 25, isLegendary: false, isDefault: true }
        ]
    });

    assert.deepEqual(pool.map((pokemon) => pokemon.id), [144, 150]);
    assert.equal(pool[0].image,
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/144.png');
    assert.equal(pool[0].fallbackImage,
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/144.png');
});

test('The catalog keeps only default legendary Pokémon', () => {
    const catalog = eggService.buildCatalog(
        [
            { id: '1', species_id: '1', identifier: 'legendary-one', is_default: '1' },
            { id: '2', species_id: '1', identifier: 'legendary-one-form', is_default: '0' },
            { id: '3', species_id: '2', identifier: 'regular-one', is_default: '1' },
            { id: '4', species_id: '3', identifier: 'legendary-two', is_default: '1' }
        ],
        [
            { id: '1', is_legendary: '1' },
            { id: '2', is_legendary: '0' },
            { id: '3', is_legendary: '1' }
        ]
    );

    assert.deepEqual(catalog.legendary.map((pokemon) => pokemon.id), [1, 4]);
});

test('Assigned visual variants stay intact when Shiny artwork is unavailable', () => {
    const shinyFallback = eggService.getVariantResult({ id: 'shiny', name: 'Shiny' }, false);
    assert.equal(shinyFallback.variant.id, 'shiny');
    assert.match(shinyFallback.fallbackMessage, /Standardbild/);

    const shadowResult = eggService.getVariantResult({ id: 'shadow', name: 'Shadow' }, false);
    assert.equal(shadowResult.variant.id, 'shadow');
});

test('Duplicate hatches award 500 points at every rarity', () => {
    eggService.hatchRarityOdds.forEach((rarity) => {
        assert.equal(eggService.getDuplicateBonus(rarity.id), 500);
    });
});

test('A seeded simulation of 100,000 hatches follows the configured rarity chances', () => {
    const total = 100000;
    const rarityCounts = {};
    // Der feste Startwert liefert bei jedem Test dieselben Zufallszahlen.
    let seed = 872341;

    function nextDraw() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor(seed / 4294967296 * 10000);
    }

    for (let hatch = 0; hatch < total; hatch += 1) {
        const rarity = eggService.drawFromOdds(eggService.hatchRarityOdds, nextDraw());
        rarityCounts[rarity.id] = (rarityCounts[rarity.id] || 0) + 1;
    }

    function checkDistribution(odds, counts) {
        odds.forEach((item) => {
            const expected = total * item.chance / 10000;
            const allowedDifference = Math.max(4 * Math.sqrt(expected), 4);
            assert.ok(
                Math.abs(counts[item.id] - expected) <= allowedDifference,
                `${item.id}: expected about ${expected}, received ${counts[item.id]}`
            );
        });
    }

    checkDistribution(eggService.hatchRarityOdds, rarityCounts);
    console.log('100,000 hatch simulation:', { rarityCounts });
});
