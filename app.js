const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Buat .env lokal dengan secret acak jika belum tersedia.
const envPath = path.join(__dirname, '.env');
if (!fs.existsSync(envPath)) {
  fs.writeFileSync(
    envPath,
    `SESSION_SECRET=${crypto.randomBytes(32).toString('hex')}\nPORT=3000\n`,
    { mode: 0o600 }
  );
}

require('dotenv').config({ path: envPath });

const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const db = require('./db');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 8
  }
}));

app.use(flash());

// Berikan data pengguna dan flash message ke semua template.
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.successMessages = req.flash('success');
  res.locals.errorMessages = req.flash('error');
  next();
});

app.use('/', require('./routes/auth'));
app.use('/', require('./routes/student'));
app.use('/admin', require('./routes/admin'));

app.use((req, res) => {
  res.status(404).send('Halaman tidak ditemukan.');
});

// Tangani error tak terduga tanpa membocorkan detail internal ke browser.
app.use((err, req, res, next) => {
  console.error(err);
  req.flash('error', 'Terjadi kesalahan pada server.');
  res.redirect(req.session.user ? '/dashboard' : '/login');
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`LMS berjalan di http://localhost:${port}`);
});