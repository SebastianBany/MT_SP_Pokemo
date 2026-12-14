const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const path = require('path');
const requestLogger = require('morgan');
const eggRoutes = require('./routes/egg');
const eggService = require('./services/egg-service');

const server = express();
server.locals.eggRarityOdds = eggService.hatchRarityOdds.map((rarity) => ({
  id: rarity.id,
  name: rarity.name,
  chance: rarity.chance,
  color: rarity.color,
  pokemonCount: eggService.pokemonRarityPools[rarity.id].length
}));
server.locals.eggPokemonRarityByName = {};
Object.entries(eggService.pokemonRarityPools).forEach(([rarity, names]) => {
  names.forEach((name) => {
    server.locals.eggPokemonRarityByName[name] = rarity;
  });
});
server.locals.eggPokemonCount = Object.values(eggService.pokemonRarityPools)
  .reduce((total, names) => total + names.length, 0);

// Middleware
server.use(express.static(path.join(__dirname, 'public')));
server.use(express.urlencoded({ extended: false }));
server.use(requestLogger('dev'));
server.use('/api/egg', eggRoutes);

// EJS template engine and layouts
server.use(expressLayouts);
server.set('view engine', 'ejs');
server.set('views', path.join(__dirname, 'views'));
server.set('layout', 'layouts/main');

// Routes
server.get('/', (request, response) => {
  response.render('index', {
    title: 'Pokemo',
    pageCss: '/stylesheets/home.css'
  });
});

server.get('/glutox', (request, response) => {
  response.render('glutox', {
    title: 'Glutox',
    pageCss: '/stylesheets/glutox.css',
    pageJs: '/javascripts/glutox.js'
  });
});

server.get('/pokecross', (request, response) => {
  response.render('pokecross', {
    title: 'Pokecross',
    pageCss: '/stylesheets/pokecross.css',
    pageJs: '/javascripts/pokecross.js'
  });
});

server.get('/impressum', (request, response) => {
  response.render('impressum', { title: 'Impressum' });
});
server.get('/datenschutz', (request, response) => {
  response.render('datenschutz', { title: 'Datenschutz' });
});

module.exports = server;