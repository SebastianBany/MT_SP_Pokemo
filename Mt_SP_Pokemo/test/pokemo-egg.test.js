const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const eggScriptPath = path.join(__dirname, '..', 'public', 'javascripts', 'pokemo-egg.js');

// Der Test stellt die Webseite und die Antworten des Servers nach.
function createEggHarness(balance, response, poolResponse, deferAnimation = false, resetResponse) {
    const elements = new Map();
    function createClassList() {
        const values = new Set();
        return {
            add(...classNames) {
                classNames.forEach((className) => values.add(className));
            },
            remove(...classNames) {
                classNames.forEach((className) => values.delete(className));
            },
            contains(className) {
                return values.has(className);
            }
        };
    }
    [
        'eggAnimation',
        'eggMessage',
        'eggOpenButton',
        'eggPokemonImage',
        'eggPokemonName',
        'eggSpinnerImage',
        'eggRouletteName',
        'eggVariant',
        'eggBox'
    ].forEach((id) => {
        elements.set(id, { classList: createClassList(), textContent: '', hidden: false });
    });

    const eggBox = elements.get('eggBox');
    eggBox.open = false;
    eggBox.showModal = function () {
        this.open = true;
    };
    eggBox.close = function () {
        this.open = false;
    };
    eggBox.addEventListener = function () {};

    let onDomReady;
    const resultArea = { className: '' };
    const storage = {};
    const dispatchedEvents = [];
    let fetchCount = 0;
    let poolFetchCount = 0;
    let resetFetchCount = 0;
    let eggAchievementCount = 0;
    let rouletteFrameName = null;
    const rouletteFrameNames = [];
    let finishAnimation;
    let signalAnimationStarted;
    const animationStarted = new Promise((resolve) => {
        signalAnimationStarted = resolve;
    });
    const timerDelays = [];
    const points = {
        balance,
        getBalance() {
            return this.balance;
        },
        setBalance(value) {
            this.balance = value;
        }
    };
    const context = {
        Event: function (type) {
            this.type = type;
        },
        PokemoAchievements: {
            recordEggHatch() {
                eggAchievementCount += 1;
            }
        },
        PokemoPoints: points,
        addEventListener() {},
        dispatchEvent(event) {
            dispatchedEvents.push(event.type);
        },
        console: { error() {} },
        document: {
            addEventListener(eventName, callback) {
                if (eventName === 'DOMContentLoaded') {
                    onDomReady = callback;
                }
            },
            getElementById(id) {
                return elements.get(id);
            },
            querySelector() {
                return resultArea;
            }
        },
        fetch: async (url, options = {}) => {
            if (url === '/api/egg/pool') {
                poolFetchCount += 1;
                return poolResponse || successfulPoolResponse();
            }
            if (url === '/api/egg/collection' && options.method === 'DELETE') {
                resetFetchCount += 1;
                return resetResponse || { ok: true, status: 204 };
            }
            fetchCount += 1;
            return response;
        },
        localStorage: {
            getItem(key) {
                return storage[key] || null;
            },
            setItem(key, value) {
                storage[key] = value;
            },
            removeItem(key) {
                delete storage[key];
            }
        },
        setTimeout(callback, delay) {
            timerDelays.push(delay);
            if (deferAnimation && delay === 267) {
                finishAnimation = callback;
                signalAnimationStarted();
                return timerDelays.length;
            }
            queueMicrotask(() => {
                callback();
                const currentName = elements.get('eggRouletteName').textContent;
                if (currentName && currentName !== rouletteFrameName) {
                    rouletteFrameNames.push(currentName);
                    rouletteFrameName = currentName;
                }
            });
            return timerDelays.length;
        },
        clearTimeout() {
        }
    };
    context.window = context;
    vm.runInNewContext(fs.readFileSync(eggScriptPath, 'utf8'), context, {
        filename: eggScriptPath
    });
    onDomReady();

    return {
        context,
        elements,
        get fetchCount() {
            return fetchCount;
        },
        get poolFetchCount() {
            return poolFetchCount;
        },
        get resetFetchCount() {
            return resetFetchCount;
        },
        get eggAchievementCount() {
            return eggAchievementCount;
        },
        storage,
        dispatchedEvents,
        rouletteFrameNames,
        animationStarted,
        finishAnimation() {
            finishAnimation();
        },
        get rouletteFrameName() {
            return rouletteFrameName;
        },
        timerDelays,
        points
    };
}

function successfulPoolResponse() {
    return {
        ok: true,
        json: async () => [
            {
                id: 144,
                name: 'articuno',
                image: 'https://sprites.example/144.png',
                fallbackImage: 'https://sprites.example/basic/144.png'
            },
            {
                id: 150,
                name: 'mewtwo',
                image: 'https://sprites.example/150.png',
                fallbackImage: 'https://sprites.example/basic/150.png'
            }
        ]
    };
}

function successfulHatchResponse(overrides = {}) {
    return {
        ok: true,
        json: async () => ({
            duplicate: overrides.duplicate || false,
            fallbackMessage: 'Shiny-Bild nicht verfügbar.',
            pointsBonus: overrides.pointsBonus || 0,
            pokemon: {
                form: 'Standardform',
                image: '/shiny-pokemon.png',
                name: 'pikachu',
                normalImage: '/pokemon.png',
                speciesId: 25
            },
            probability: { rarityPercent: 60 },
            rarity: { id: 'common', name: 'Common' },
            variant: { id: 'shiny', name: 'Shiny' }
        })
    };
}

test('Opening an egg displays its price and deducts 5000 points', async () => {
    const harness = createEggHarness(6000, successfulHatchResponse());

    assert.equal(
        harness.elements.get('eggOpenButton').textContent,
        'Ei öffnen – 5.000 Pokemo-Punkte'
    );
    await harness.context.openEgg();

    assert.equal(harness.points.getBalance(), 1000);
    assert.equal(harness.eggAchievementCount, 1);
    assert.equal(harness.fetchCount, 1);
    assert.equal(harness.poolFetchCount, 1);
    assert.deepEqual(harness.timerDelays, [67, 83, 117, 150, 183, 217, 267]);
    assert.deepEqual(harness.rouletteFrameNames, [
        'mewtwo',
        'articuno',
        'mewtwo',
        'articuno',
        'mewtwo',
        'articuno'
    ]);
    assert.equal(harness.elements.get('eggPokemonImage').hidden, false);
    assert.equal(harness.elements.get('eggPokemonImage').src, '/pokemon.png');
    assert.equal(harness.elements.get('eggPokemonImage').classList.contains('variant-shiny'), false);
    assert.equal(harness.elements.get('eggPokemonImage').classList.contains('is-revealing'), true);
    assert.equal(harness.elements.get('eggSpinnerImage').hidden, true);
    assert.equal(harness.elements.get('eggVariant').textContent, 'Common (60 %)');
    assert.equal(harness.elements.get('eggMessage').textContent,
        'Standardform wurde deiner Sammlung hinzugefügt.');
    assert.equal(harness.context.document.querySelector().className, 'egg-result-area');
    assert.deepEqual(JSON.parse(harness.storage.pokemoEggCollection), {
        25: {
            name: 'pikachu',
            rarity: 'common',
            variant: 'normal',
            image: '/pokemon.png',
            normalImage: '/pokemon.png',
            count: 1
        }
    });
    assert.deepEqual(harness.dispatchedEvents, ['pokemo-egg-collection-change']);

    harness.elements.get('eggPokemonImage').onanimationend({ animationName: 'egg-pokemon-reveal' });

    assert.equal(harness.elements.get('eggPokemonImage').classList.contains('is-revealing'), false);
    assert.equal(harness.context.document.querySelector().className, 'egg-result-area egg-result-common');
});

test('A duplicate hatch refunds 500 points', async () => {
    const harness = createEggHarness(
        6000,
        successfulHatchResponse({ duplicate: true, pointsBonus: 500 })
    );

    await harness.context.openEgg();

    assert.equal(harness.points.getBalance(), 1500);
    assert.equal(harness.elements.get('eggMessage').textContent,
        'Duplikat! Du erhältst 500 Pokemo-Punkte.');
});

test('Egg opening is unavailable without enough points', async () => {
    const harness = createEggHarness(4999, successfulHatchResponse());

    harness.context.openEggBox();
    await harness.context.openEgg();

    assert.equal(harness.elements.get('eggOpenButton').disabled, true);
    assert.equal(harness.elements.get('eggMessage').textContent,
        'Ein Ei kostet 5.000 Pokemo-Punkte. Dir fehlen 1 Punkt.');
    assert.equal(harness.points.getBalance(), 4999);
    assert.equal(harness.fetchCount, 0);
    assert.equal(harness.poolFetchCount, 0);
});

test('Reopening the egg dialog resets the previous Pokémon to the egg', () => {
    const harness = createEggHarness(6000, successfulHatchResponse());
    harness.elements.get('eggSpinnerImage').hidden = true;
    harness.elements.get('eggPokemonImage').hidden = false;
    harness.elements.get('eggPokemonImage').classList.add('is-revealing');
    harness.elements.get('eggPokemonName').textContent = 'zekrom';
    harness.elements.get('eggVariant').textContent = 'Normal';
    harness.context.document.querySelector().className = 'egg-result-area egg-result-legendary';

    harness.context.openEggBox();

    assert.equal(harness.elements.get('eggBox').open, true);
    assert.equal(harness.elements.get('eggSpinnerImage').hidden, false);
    assert.equal(harness.elements.get('eggPokemonImage').hidden, true);
    assert.equal(harness.elements.get('eggPokemonImage').classList.contains('is-revealing'), false);
    assert.equal(harness.elements.get('eggPokemonName').textContent, '');
    assert.equal(harness.elements.get('eggVariant').textContent, '');
    assert.equal(harness.context.document.querySelector().className, 'egg-result-area');
    assert.equal(harness.elements.get('eggOpenButton').hidden, false);
});

test('The purchase button is hidden during the roulette and returns with the result', async () => {
    const harness = createEggHarness(6000, successfulHatchResponse(), null, true);
    const opening = harness.context.openEgg();

    await harness.animationStarted;
    assert.equal(harness.elements.get('eggOpenButton').hidden, true);
    assert.equal(harness.elements.get('eggPokemonImage').hidden, false);
    assert.equal(harness.context.document.querySelector().className, 'egg-result-area');

    harness.finishAnimation();
    assert.equal(harness.elements.get('eggPokemonImage').hidden, true);
    assert.equal(harness.elements.get('eggSpinnerImage').hidden, false);
    assert.equal(harness.elements.get('eggRouletteName').hidden, true);
    await opening;

    assert.equal(harness.elements.get('eggOpenButton').hidden, false);
    assert.equal(harness.elements.get('eggPokemonImage').hidden, false);
    assert.equal(harness.context.document.querySelector().className, 'egg-result-area');
});

test('Failed egg opening refunds the points', async () => {
    const harness = createEggHarness(6000, {
        ok: false,
        json: async () => ({ error: 'Das Ei konnte gerade nicht ausgebrütet werden.' })
    });

    await harness.context.openEgg();

    assert.equal(harness.points.getBalance(), 6000);
    assert.equal(harness.fetchCount, 1);
    assert.equal(harness.eggAchievementCount, 0);
});

test('Resetting the egg collection deletes the server and local collections', async () => {
    const harness = createEggHarness(6000, successfulHatchResponse());
    harness.storage.pokemoEggCollection = JSON.stringify({ 144: { name: 'articuno' } });

    await harness.context.PokemoEggCollection.reset();

    assert.equal(harness.resetFetchCount, 1);
    assert.equal(harness.storage.pokemoEggCollection, undefined);
    assert.deepEqual(harness.dispatchedEvents, ['pokemo-egg-collection-change']);
});

test('A failed server collection reset preserves the local collection and reports an error', async () => {
    const harness = createEggHarness(
        6000,
        successfulHatchResponse(),
        null,
        false,
        { ok: false, status: 503 }
    );
    const savedCollection = JSON.stringify({ 144: { name: 'articuno' } });
    harness.storage.pokemoEggCollection = savedCollection;

    await assert.rejects(harness.context.PokemoEggCollection.reset(), /Legendär-Sammlung/);

    assert.equal(harness.resetFetchCount, 1);
    assert.equal(harness.storage.pokemoEggCollection, savedCollection);
    assert.deepEqual(harness.dispatchedEvents, []);
});
