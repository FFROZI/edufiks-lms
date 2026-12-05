const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get('/', (req, res) => {
  res.redirect(req.session.user
    ? (req.session.user.role === 'admin' ? '/admin/dashboard' : '/dashboard')
    : '/login');
});

router.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect(req.session.user.role === 'admin'
      ? '/admin/dashboard'
      : '/dashboard');
  }

  res.render('login', { title: 'Login' });
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      req.flash('error', 'Email dan password wajib diisi.');
      return res.redirect('/login');
    }

    const user = db.prepare(`
      SELECT id, name, email, password, role
      FROM users
      WHERE email = ?
    `).get(email);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      req.flash('error', 'Email atau password salah.');
      return res.redirect('/login');
    }

    // Hash password tidak pernah disimpan ke session.
    req.session.regenerate((error) => {
      if (error) return next(error);

      req.session.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      };

      req.flash('success', `Selamat datang, ${user.name}!`);
      req.session.save((saveError) => {
        if (saveError) return next(saveError);
        res.redirect(user.role === 'admin' ? '/admin/dashboard' : '/dashboard');
      });
    });
  } catch (error) {
    next(error);
  }
});

router.get('/register', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('register', { title: 'Register' });
});

router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const confirmation = String(req.body.confirmPassword || '');

    if (!name || !email || !password || !confirmation) {
      req.flash('error', 'Semua kolom wajib diisi.');
      return res.redirect('/register');
    }

    if (!emailPattern.test(email)) {
      req.flash('error', 'Format email tidak valid.');
      return res.redirect('/register');
    }

    if (password.length < 6) {
      req.flash('error', 'Password minimal 6 karakter.');
      return res.redirect('/register');
    }

    if (password !== confirmation) {
      req.flash('error', 'Konfirmasi password tidak sama.');
      return res.redirect('/register');
    }

    const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingUser) {
      req.flash('error', 'Email sudah terdaftar.');
      return res.redirect('/register');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Role ditetapkan di server; nilai role dari form tidak digunakan.
    db.prepare(`
      INSERT INTO users (name, email, password, role)
      VALUES (?, ?, ?, ?)
    `).run(name, email, passwordHash, 'siswa');

    req.flash('success', 'Akun berhasil dibuat. Silakan login.');
    res.redirect('/login');
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      req.flash('error', 'Email sudah terdaftar.');
      return res.redirect('/register');
    }
    next(error);
  }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
});

module.exports = router;