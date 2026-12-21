const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const servicePath = path.join(__dirname, '..', 'services', 'egg-service.js');

test('Resetting a player collection preserves other players', async () => {
    // Wir nutzen eine eigene Testdatei, damit die echten Sammlungen erhalten bleiben.
    const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'pokemo-egg-reset-'));
    const collectionFile = path.join(temporaryDirectory, 'egg-collection.json');

    try {
        await fs.writeFile(collectionFile, JSON.stringify({
            players: {
                playerToReset: { '144:normal': { pokemon: { speciesId: 144 } } },
                otherPlayer: { '150:normal': { pokemon: { speciesId: 150 } } }
            }
        }), 'utf8');

        const script = [
            `const service = require(${JSON.stringify(servicePath)});`,
            "service.resetCollection('playerToReset').catch((error) => {",
            '  console.error(error);',
            '  process.exitCode = 1;',
            '});'
        ].join('\n');
        const result = spawnSync(process.execPath, ['-e', script], {
            encoding: 'utf8',
            env: Object.assign({}, process.env, {
                POKEMO_EGG_COLLECTION_FILE: collectionFile
            })
        });

        assert.equal(result.status, 0, result.stderr);
        const savedStore = JSON.parse(await fs.readFile(collectionFile, 'utf8'));
        assert.deepEqual(savedStore, {
            players: {
                otherPlayer: { '150:normal': { pokemon: { speciesId: 150 } } }
            }
        });
    } finally {
        await fs.rm(temporaryDirectory, { recursive: true, force: true });
    }
});
