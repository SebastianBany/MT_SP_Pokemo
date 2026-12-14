const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const homeScriptPath = path.join(__dirname, '..', 'public', 'javascripts', 'pokemo-home.js');

function createElement(tagName) {
    return {
        tagName,
        children: [],
        attributes: {},
        hidden: false,
        appendChild(child) {
            this.children.push(child);
            return child;
        },
        replaceChildren(...children) {
            this.children = children;
        },
        setAttribute(name, value) {
            this.attributes[name] = value;
        }
    };
}

function createHomeHarness(collection) {
    const elements = {
        legendaryEnclosureField: createElement('div'),
        legendaryEnclosureCount: createElement('span')
    };
    const eventHandlers = {};
    const storage = {
        pokemoEggCollection: collection === null ? null : JSON.stringify(collection)
    };
    const errors = [];
    const context = {
        pokemoEggPokemonCount: 55,
        pokemoEggRarityByName: {
            articuno: 'uncommon',
            mewtwo: 'legendary',
            lugia: 'rare',
            'ho-oh': 'epic',
            terapagos: 'common'
        },
        addEventListener(eventName, callback) {
            eventHandlers[eventName] = callback;
        },
        console: {
            error(...args) {
                errors.push(args);
            }
        },
        document: {
            createElement,
            getElementById(id) {
                return elements[id] || null;
            }
        },
        localStorage: {
            getItem(key) {
                return storage[key] || null;
            }
        }
    };
    context.window = context;
    vm.runInNewContext(fs.readFileSync(homeScriptPath, 'utf8'), context, {
        filename: homeScriptPath
    });

    return { elements, errors, eventHandlers, storage };
}

test('Home enclosure shows progress and uses current rarity for old collection entries', () => {
    const harness = createHomeHarness({
        144: {
            name: 'articuno',
            rarity: 'legendary',
            count: 2,
            image: '/articuno.png'
        },
        150: {
            name: 'mewtwo',
            rarity: 'common',
            count: 1
        },
        249: {
            name: 'lugia',
            rarity: 'legendary',
            count: 1
        },
        250: {
            name: 'ho-oh',
            rarity: 'legendary',
            count: 1
        },
        1024: {
            name: 'terapagos',
            rarity: 'legendary',
            count: 8
        },
        25: {
            name: 'pikachu',
            rarity: 'common',
            count: 10
        }
    });

    const { legendaryEnclosureCount, legendaryEnclosureField } = harness.elements;
    assert.equal(legendaryEnclosureCount.textContent, '5 / 55 gesammelt');
    assert.equal(legendaryEnclosureField.children.length, 5);
    assert.equal(legendaryEnclosureField.children[0].children[0].alt, 'articuno');
    assert.equal(legendaryEnclosureField.children[0].children[1].textContent, 'x2');
    assert.equal(legendaryEnclosureField.children[1].children[0].alt, 'mewtwo');
    assert.equal(legendaryEnclosureField.children[1].children.length, 1);
    assert.equal(legendaryEnclosureField.children[2].children[0].alt, 'lugia');
    assert.equal(legendaryEnclosureField.children[3].children[0].alt, 'ho oh');
    assert.equal(legendaryEnclosureField.children[4].children[0].alt, 'terapagos');
    assert.equal(legendaryEnclosureField.children[4].children[1].textContent, 'x8');
    assert.deepEqual(
        legendaryEnclosureField.children.map((card) => card.className),
        [
            'legendary-display-card rarity-uncommon',
            'legendary-display-card rarity-legendary',
            'legendary-display-card rarity-rare',
            'legendary-display-card rarity-epic',
            'legendary-display-card rarity-common'
        ]
    );
    assert.equal(harness.errors.length, 0);
});

test('Home enclosure refreshes when a hatch changes the local collection', () => {
    const harness = createHomeHarness(null);
    harness.storage.pokemoEggCollection = JSON.stringify({
        144: { name: 'articuno', rarity: 'legendary', count: 1 }
    });

    harness.eventHandlers['pokemo-egg-collection-change']();

    assert.equal(harness.elements.legendaryEnclosureCount.textContent, '1 / 55 gesammelt');
    assert.equal(harness.elements.legendaryEnclosureField.children.length, 1);
});

test('Home enclosure falls back to the standard sprite when saved artwork fails', () => {
    const artworkUrl =
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/144.png';
    const harness = createHomeHarness({
        144: {
            name: 'articuno',
            rarity: 'legendary',
            image: artworkUrl,
            normalImage: artworkUrl
        }
    });
    const image = harness.elements.legendaryEnclosureField.children[0].children[0];

    image.onerror();

    assert.equal(
        image.src,
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/144.png'
    );
    assert.equal(image.hidden, false);
});

test('Home enclosure reports invalid saved collection data', () => {
    const harness = createHomeHarness(null);
    harness.storage.pokemoEggCollection = '{invalid';

    harness.eventHandlers.storage({ key: 'pokemoEggCollection' });

    assert.equal(harness.elements.legendaryEnclosureCount.textContent, 'Nicht verfügbar');
    assert.equal(harness.elements.legendaryEnclosureField.children.length, 0);
    assert.equal(harness.errors.length, 1);
});
