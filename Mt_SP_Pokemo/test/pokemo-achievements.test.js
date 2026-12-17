const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const achievementsScriptPath = path.join(
    __dirname,
    '..',
    'public',
    'javascripts',
    'pokemo-achievements.js'
);

function createAchievementsHarness() {
    const storage = new Map();
    const context = {
        PokemoStats: {
            getStats() {
                return { playedRounds: 0 };
            }
        },
        addEventListener() {},
        document: {
            getElementById() {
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
    };
    context.window = context;
    vm.runInNewContext(fs.readFileSync(achievementsScriptPath, 'utf8'), context, {
        filename: achievementsScriptPath
    });

    return { context, storage };
}

test('Hatching an egg unlocks and persists Frisch geschlüpft only once', () => {
    const { context, storage } = createAchievementsHarness();

    context.PokemoAchievements.recordEggHatch();
    const firstSave = storage.get('pokemoAchievements');
    const data = JSON.parse(firstSave);

    assert.equal(typeof data.unlocked['pokemo-veteran'], 'string');

    context.PokemoAchievements.recordEggHatch();

    assert.equal(storage.get('pokemoAchievements'), firstSave);
});
