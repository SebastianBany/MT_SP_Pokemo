const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const path = require('path');
const requestLogger = require('morgan');
const eggRoutes = require('./routes/egg');
const { hatchRarityOdds, pokemonRarityPools } = require('./services/egg-service');

const server = express();

// Dieselben Seltenheiten wie beim Ausbrüten für alle Seiten bereitstellen.
const rarityByName = {};
for (const [rarity, names] of Object.entries(pokemonRarityPools)) {
  for (const name of names) rarityByName[name] = rarity;
}
server.locals.eggPokemonRarityByName = rarityByName;
server.locals.eggPokemonCount = Object.keys(rarityByName).length;
server.locals.eggRarityOdds = hatchRarityOdds.map(rarity => ({
  ...rarity,
  pokemonCount: pokemonRarityPools[rarity.id].length
}));

// Middleware
server.use(express.static(path.join(__dirname, 'public')));
server.use(express.urlencoded({ extended: false }));
server.use(requestLogger('dev'));
server.use('/api/egg', eggRoutes);

// Gemeinsames Layout für die Seiten
server.use(expressLayouts);
server.set('view engine', 'ejs');
server.set('views', path.join(__dirname, 'views'));
server.set('layout', 'layouts/main');

function page(view, title, assets = {}) {
  return (req, res) => res.render(view, { title, ...assets });
}

server.get('/', page('index', 'Pokemo', { pageCss: '/stylesheets/home.css' }));
for (const game of ['Glutox', 'Pokecross']) {
  const name = game.toLowerCase();
  server.get('/' + name, page(name, game, {
    pageCss: `/stylesheets/${name}.css`,
    pageJs: `/javascripts/${name}.js`
  }));
}
server.get('/impressum', page('impressum', 'Impressum'));
server.get('/datenschutz', page('datenschutz', 'Datenschutz'));

module.exports = server;
