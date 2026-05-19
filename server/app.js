const express = require('express');
const fs = require('fs');
const path = require('path');
const hbs = require('hbs');
const MySQL = require('./utilsMySQL');

const app = express();
const port = 3000;

// Detectar si estem al Proxmox (si és pm2)
const isProxmox = !!process.env.PM2_HOME;

// Iniciar connexió MySQL
const db = new MySQL();
if (!isProxmox) {
  db.init({
    host: 'localhost',
    port: 3306,
    user: 'appuser',
    password: '1234',
    database: 'sakila'
  });
} else {
  db.init({
    host: '127.0.0.1',
    port: 3306,
    user: 'super',
    password: '1234',
    database: 'sakila'
  });
}

// Static files - ONLY ONCE
app.use(express.static('public'))
app.use(express.urlencoded({ extended: true }))

// Disable cache
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

// Handlebars
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'hbs');

// Registrar "Helpers .hbs" aquí
hbs.registerHelper('eq', (a, b) => a == b);
hbs.registerHelper('gt', (a, b) => a > b);

// Partials de Handlebars
hbs.registerPartials(path.join(__dirname, 'views', 'partials'));

// Route
app.get('/', async (req, res) => {
  try {

    const moviesRows = await db.query(`
      SELECT 
        f.film_id,
        f.title,
        f.release_year,
        GROUP_CONCAT(CONCAT(a.first_name,' ',a.last_name) SEPARATOR ', ') AS actors
      FROM film f
      LEFT JOIN film_actor fa ON fa.film_id = f.film_id
      LEFT JOIN actor a ON a.actor_id = fa.actor_id
      GROUP BY f.film_id
      ORDER BY f.film_id
      LIMIT 5;
    `);

    const categoriesRows = await db.query(`
      SELECT category_id, name
      FROM category
      ORDER BY category_id
      LIMIT 5;
    `);

    const moviesJson = db.table_to_json(moviesRows, {
      film_id: 'number',
      title: 'string',
      release_year: 'number',
      actors: 'string'
    });

    const categoriesJson = db.table_to_json(categoriesRows, {
      category_id: 'number',
      name: 'string'
    });

    const commonData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8')
    );

    res.render('index', {
      movies: moviesJson,
      categories: categoriesJson,
      common: commonData
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD');
  }
});

app.get('/movies', async (req, res) => {
  try {

    const moviesRows = await db.query(`
      SELECT 
        f.film_id,
        f.title,
        f.release_year,
        f.description,
        GROUP_CONCAT(CONCAT(a.first_name,' ',a.last_name) SEPARATOR ', ') AS actors
      FROM film f
      LEFT JOIN film_actor fa ON fa.film_id = f.film_id
      LEFT JOIN actor a ON a.actor_id = fa.actor_id
      GROUP BY f.film_id
      ORDER BY f.film_id DESC
      LIMIT 15;
    `);

    const moviesJson = db.table_to_json(moviesRows, {
      film_id: 'number',
      title: 'string',
      release_year: 'number',
      description: 'string',
      actors: 'string'
    });

    const commonData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8')
    );

    res.render('movies', {
      movies: moviesJson,
      common: commonData
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD');
  }
});

app.get('/customers', async (req, res) => {
  try {

    const customersRows = await db.query(`
      SELECT 
        c.customer_id,
        c.first_name,
        c.last_name,
        GROUP_CONCAT(f.title ORDER BY r.rental_date DESC SEPARATOR ', ') AS rentals
      FROM customer c
      LEFT JOIN rental r ON r.customer_id = c.customer_id
      LEFT JOIN inventory i ON i.inventory_id = r.inventory_id
      LEFT JOIN film f ON f.film_id = i.film_id
      GROUP BY c.customer_id
      ORDER BY c.customer_id
      LIMIT 25;
    `);

    const customersJson = db.table_to_json(customersRows, {
      customer_id: 'number',
      first_name: 'string',
      last_name: 'string',
      rentals: 'string'
    });

    const commonData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8')
    );

    res.render('customers', {
      customers: customersJson,
      common: commonData
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD');
  }
});

// GET /movie/:id - Fitxa d'una pel·lícula
app.get('/movie/:id', async (req, res) => {
  try {
    const filmId = parseInt(req.params.id);

    const movieRows = await db.query(`
      SELECT
        f.film_id,
        f.title,
        f.release_year,
        f.description,
        f.length,
        f.rating,
        f.language_id,
        l.name AS language,
        GROUP_CONCAT(DISTINCT CONCAT(a.first_name,' ',a.last_name) SEPARATOR ', ') AS actors,
        GROUP_CONCAT(DISTINCT c.name SEPARATOR ', ') AS categories
      FROM film f
      LEFT JOIN language l ON l.language_id = f.language_id
      LEFT JOIN film_actor fa ON fa.film_id = f.film_id
      LEFT JOIN actor a ON a.actor_id = fa.actor_id
      LEFT JOIN film_category fc ON fc.film_id = f.film_id
      LEFT JOIN category c ON c.category_id = fc.category_id
      WHERE f.film_id = ${filmId}
      GROUP BY f.film_id;
    `);

    if (!movieRows || movieRows.length === 0) {
      return res.status(404).send('Pel·lícula no trobada');
    }

    const movieJson = db.table_to_json(movieRows, {
      film_id: 'number',
      title: 'string',
      release_year: 'number',
      description: 'string',
      length: 'number',
      rating: 'string',
      language_id: 'number',
      language: 'string',
      actors: 'string',
      categories: 'string'
    })[0];

    const commonData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8')
    );

    res.render('movie', { movie: movieJson, common: commonData });

  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD');
  }
});

// GET /movieAdd - Formulari per afegir pel·lícula
app.get('/movieAdd', async (req, res) => {
  try {
    const langRows = await db.query(`SELECT language_id, name FROM language ORDER BY name;`);
    const languages = db.table_to_json(langRows, { language_id: 'number', name: 'string' });

    const commonData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8')
    );

    res.render('movieAdd', { languages, common: commonData });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD');
  }
});

// GET /movieEdit/:id - Formulari per editar pel·lícula
app.get('/movieEdit/:id', async (req, res) => {
  try {
    const filmId = parseInt(req.params.id);

    const movieRows = await db.query(`
      SELECT film_id, title, description, release_year, language_id, length, rating
      FROM film
      WHERE film_id = ${filmId};
    `);

    if (!movieRows || movieRows.length === 0) {
      return res.status(404).send('Pel·lícula no trobada');
    }

    const movieJson = db.table_to_json(movieRows, {
      film_id: 'number',
      title: 'string',
      description: 'string',
      release_year: 'number',
      language_id: 'number',
      length: 'number',
      rating: 'string'
    })[0];

    const langRows = await db.query(`SELECT language_id, name FROM language ORDER BY name;`);
    const languages = db.table_to_json(langRows, { language_id: 'number', name: 'string' });

    const commonData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8')
    );

    res.render('movieEdit', { movie: movieJson, languages, common: commonData });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD');
  }
});

// POST /afegirPeli - Afegir nova pel·lícula
app.post('/afegirPeli', async (req, res) => {
  try {
    const { title, description, release_year, language_id, length, rating } = req.body;

    if (!title || !language_id) {
      const langRows = await db.query(`SELECT language_id, name FROM language ORDER BY name;`);
      const languages = db.table_to_json(langRows, { language_id: 'number', name: 'string' });
      const commonData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'common.json'), 'utf8'));
      return res.render('movieAdd', { languages, common: commonData, error: 'El títol i l\'idioma són obligatoris.' });
    }

    const safeTitle = title.replace(/'/g, "''");
    const safeDesc = description ? description.replace(/'/g, "''") : '';
    const safeYear = release_year ? parseInt(release_year) : 'NULL';
    const safeLang = parseInt(language_id);
    const safeLength = length ? parseInt(length) : 'NULL';
    const safeRating = rating || 'G';

    await db.query(`
      INSERT INTO film (title, description, release_year, language_id, length, rating, rental_duration, rental_rate, replacement_cost)
      VALUES ('${safeTitle}', '${safeDesc}', ${safeYear}, ${safeLang}, ${safeLength}, '${safeRating}', 3, 4.99, 19.99);
    `);

    res.redirect('/movies');
  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD: ' + err.message);
  }
});

// POST /editarPeli - Modificar pel·lícula existent
app.post('/editarPeli', async (req, res) => {
  try {
    const { film_id, title, description, release_year, language_id, length, rating } = req.body;

    if (!film_id || !title || !language_id) {
      return res.status(400).send('Dades incompletes');
    }

    const safeTitle = title.replace(/'/g, "''");
    const safeDesc = description ? description.replace(/'/g, "''") : '';
    const safeYear = release_year ? parseInt(release_year) : 'NULL';
    const safeLang = parseInt(language_id);
    const safeLength = length ? parseInt(length) : 'NULL';
    const safeRating = rating || 'G';
    const safeId = parseInt(film_id);

    await db.query(`
      UPDATE film SET
        title = '${safeTitle}',
        description = '${safeDesc}',
        release_year = ${safeYear},
        language_id = ${safeLang},
        length = ${safeLength},
        rating = '${safeRating}'
      WHERE film_id = ${safeId};
    `);

    res.redirect('/movie/' + safeId);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD: ' + err.message);
  }
});

// POST /esborrarPeli - Esborrar pel·lícula
app.post('/esborrarPeli', async (req, res) => {
  try {
    const { film_id } = req.body;
    if (!film_id) return res.status(400).send('ID no indicat');

    const safeId = parseInt(film_id);

    // Esborrar relacions primer (FK constraints)
    await db.query(`DELETE FROM film_actor WHERE film_id = ${safeId};`);
    await db.query(`DELETE FROM film_category WHERE film_id = ${safeId};`);
    await db.query(`DELETE FROM film WHERE film_id = ${safeId};`);

    res.redirect('/movies');
  } catch (err) {
    console.error(err);
    res.status(500).send('Error BD: ' + err.message);
  }
});

// Start server
const httpServer = app.listen(port, () => {
  console.log(`http://localhost:${port}`);
  console.log(`http://localhost:${port}/movies`);
  console.log(`http://localhost:${port}/customers`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  await db.end();
  httpServer.close();
  process.exit(0);
});