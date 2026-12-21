const crypto = require('crypto');
const express = require('express');
const eggs = require('../services/egg-service');

const router = express.Router();
const cookieName = 'pokemoEggPlayer';
const cookieMaxAge = 60 * 60 * 24 * 365;

// Über die ID im Cookie findet der Server die Sammlung auch ohne Anmeldung.
function getPlayerId(req, res) {
    const cookie = (req.headers.cookie || '').split(';')
        .map(part => part.trim())
        .find(part => part.startsWith(`${cookieName}=`));
    const savedId = cookie?.slice(cookieName.length + 1);
    if (/^[a-f0-9]{64}$/.test(savedId)) return savedId;

    const id = crypto.randomBytes(32).toString('hex');
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.append('Set-Cookie',
        `${cookieName}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${cookieMaxAge}${secure}`);
    return id;
}

// Express 4 fängt Fehler aus asynchronen Routen nicht selbst ab.
function handle(logMessage, userMessage, action) {
    return async (req, res) => {
        try {
            await action(req, res);
        } catch (error) {
            console.error(logMessage, error);
            res.status(503).json({ error: userMessage });
        }
    };
}

router.get('/pool', handle(
    'The Pokémon egg pool could not be loaded.',
    'Die möglichen Ei-Pokémon konnten gerade nicht geladen werden.',
    async (req, res) => res.json(await eggs.getHatchPool())
));

router.get('/collection', handle(
    'The Pokémon collection could not be loaded.',
    'Deine Sammlung konnte gerade nicht geladen werden.',
    async (req, res) => res.json(await eggs.getCollection(getPlayerId(req, res)))
));

// Beim Ausbrüten und Zurücksetzen muss der Browser die Aktion im Header angeben.
router.post('/hatch', handle(
    'The Pokémon egg could not be hatched.',
    'Das Ei konnte gerade nicht ausgebrütet werden. Bitte versuche es später erneut.',
    async (req, res) => {
        if (req.get('X-Pokemo-Request') !== 'egg-hatch') {
            return res.status(403).json({ error: 'Diese Ei-Anfrage wurde abgelehnt.' });
        }
        res.json(await eggs.hatchPokemon(getPlayerId(req, res)));
    }
));

router.delete('/collection', handle(
    'The Pokémon collection could not be reset.',
    'Deine Legendär-Sammlung konnte gerade nicht zurückgesetzt werden.',
    async (req, res) => {
        if (req.get('X-Pokemo-Request') !== 'egg-reset') {
            return res.status(403).json({ error: 'Diese Sammlungsanfrage wurde abgelehnt.' });
        }
        await eggs.resetCollection(getPlayerId(req, res));
        res.status(204).end();
    }
));

module.exports = router;
