const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scriptsDirectory = path.join(__dirname, '..', 'public', 'javascripts');

function loadScript(filename, globals) {
    const context = { ...globals };
    context.window = context;
    vm.runInNewContext(
        fs.readFileSync(path.join(scriptsDirectory, filename), 'utf8'),
        context,
        { filename }
    );
    return context;
}

test('PokéAPI caches and returns successful Pokémon requests', async () => {
    let requestCount = 0;
    const context = loadScript('pokeapi.js', {
        AbortController,
        clearTimeout,
        fetch: async () => {
            requestCount += 1;
            return {
                ok: true,
                json: async () => ({ id: 1, name: 'bulbasaur' })
            };
        },
        setTimeout
    });

    const pokemon = await Promise.all([
        context.PokeAPI.getPokemon(1),
        context.PokeAPI.getPokemon(1)
    ]);

    assert.deepEqual(pokemon.map((item) => item.name), ['bulbasaur', 'bulbasaur']);
    assert.equal(requestCount, 1);
});

test('Pokemo profile accepts its configured starter Pokémon', () => {
    const context = loadScript('pokemo-profile.js', {
        PokemoProgression: {
            getActivePokemonId: (starterPokemonId) => starterPokemonId
        },
        addEventListener() {},
        document: {
            addEventListener() {},
            getElementById() {
                return null;
            },
            querySelector() {
                return null;
            }
        },
        localStorage: {
            getItem: () => '4'
        }
    });

    assert.equal(context.PokemoProfile.getStarterPokemonId(), 4);
});

test('Resetting the profile resets the starter Pokémon and progression', () => {
    const storage = new Map([['pokemoStarterPokemonId', '7']]);
    let progressionResetCount = 0;
    const context = loadScript('pokemo-profile.js', {
        CustomEvent: function (type, options) {
            this.type = type;
            this.detail = options.detail;
        },
        PokemoProgression: {
            getActivePokemonId: (starterPokemonId) => starterPokemonId,
            reset() {
                progressionResetCount += 1;
            }
        },
        addEventListener() {},
        dispatchEvent() {},
        document: {
            addEventListener() {},
            getElementById() {
                return null;
            },
            querySelector() {
                return null;
            }
        },
        localStorage: {
            getItem(key) {
                return storage.has(key) ? storage.get(key) : null;
            },
            setItem(key, value) {
                storage.set(key, value);
            }
        }
    });

    context.PokemoProfile.reset();

    assert.equal(storage.get('pokemoStarterPokemonId'), '1');
    assert.equal(progressionResetCount, 1);
});

test('Resetting progression clears saved XP and returns to level one', () => {
    const storage = new Map([['pokemoProgression', JSON.stringify({ level: 2, xp: 30 })]]);
    const events = [];
    const levelElement = { textContent: '' };
    const xpProgress = { style: {}, setAttribute() {} };
    const xpBar = { setAttribute() {} };
    const xpLabel = { textContent: '', title: '' };
    const context = loadScript('pokemo-progression.js', {
        CustomEvent: function (type, options) {
            this.type = type;
            this.detail = options.detail;
        },
        addEventListener() {},
        dispatchEvent(event) {
            events.push(event);
        },
        document: {
            getElementById(id) {
                return id === 'profileLevel' ? levelElement : null;
            },
            querySelector(selector) {
                return selector === '.xp-progress' ? xpProgress
                    : selector === '.xp-bar' ? xpBar
                        : selector === '.xp-label' ? xpLabel
                            : null;
            }
        },
        localStorage: {
            getItem(key) {
                return storage.has(key) ? storage.get(key) : null;
            },
            removeItem(key) {
                storage.delete(key);
            },
            setItem(key, value) {
                storage.set(key, value);
            }
        }
    });

    const progress = context.PokemoProgression.reset();

    assert.equal(storage.has('pokemoProgression'), false);
    assert.equal(progress.level, 1);
    assert.equal(progress.xp, 0);
    assert.equal(levelElement.textContent, 'Level 1');
    assert.equal(xpLabel.textContent, '0 / 100 XP');
    assert.equal(events.at(-1).type, 'pokemo-progression-change');
    assert.equal(events.at(-1).detail.formChanged, true);
});
