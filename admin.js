const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const db = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

// Simpan PDF di folder data, agar tidak bisa diakses tanpa route yang dilindungi login.
const uploadDirectory = path.join(__dirname, '..', 'data', 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    callback(null, uploadDirectory);
  },
  filename: (req, file, callback) => {
    // Gunakan nama acak agar nama file pengguna tidak dipakai di server.
    const filename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.pdf`;
    callback(null, filename);
  }
});

const uploadPdf = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    const isPdf = path.extname(file.originalname).toLowerCase() === '.pdf'
      && file.mimetype === 'application/pdf';

    if (!isPdf) {
      return callback(new Error('File harus berupa PDF.'));
    }

    callback(null, true);
  }
});

// Tangani error upload dan beri tahu admin melalui flash message.
function handlePdfUpload(req, res, next) {
  uploadPdf.single('pdfFile')(req, res, error => {
    if (!error) return next();

    const message = error.code === 'LIMIT_FILE_SIZE'
      ? 'Ukuran PDF maksimal 10 MB.'
      : (error.message || 'Gagal mengunggah PDF.');

    req.flash('error', message);
    res.redirect(`/admin/courses/${req.params.id}/materials/new`);
  });
}

function removeUploadedFile(file) {
  if (file && fs.existsSync(file.path)) {
    fs.unlinkSync(file.path);
  }
}

function validId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Semua route admin wajib login sebagai admin.
router.use(requireLogin, requireRole('admin'));

router.get('/dashboard', (req, res) => {
  const studentCount = db.prepare(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'siswa'"
  ).get().count;

  const courseCount = db.prepare(
    'SELECT COUNT(*) AS count FROM courses'
  ).get().count;

  const courses = db.prepare(`
    SELECT id, title, description, created_at
    FROM courses
    ORDER BY created_at DESC, id DESC
  `).all();

  res.render('admin/dashboard', {
    title: 'Dashboard Admin',
    studentCount,
    courseCount,
    courses
  });
});

router.get('/courses/new', (req, res) => {
  res.render('admin/course-form', {
    title: 'Tambah Kursus',
    course: null
  });
});

router.post('/courses', (req, res) => {
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();

  if (!title || !description) {
    req.flash('error', 'Judul dan deskripsi wajib diisi.');
    return res.redirect('/admin/courses/new');
  }

  db.prepare(`
    INSERT INTO courses (title, description)
    VALUES (?, ?)
  `).run(title, description);

  req.flash('success', 'Kursus berhasil ditambahkan.');
  res.redirect('/admin/dashboard');
});

router.get('/courses/:id/edit', (req, res) => {
  const id = validId(req.params.id);
  const course = id
    ? db.prepare('SELECT id, title, description FROM courses WHERE id = ?').get(id)
    : null;

  if (!course) {
    req.flash('error', 'Kursus tidak ditemukan.');
    return res.redirect('/admin/dashboard');
  }

  res.render('admin/course-form', {
    title: 'Edit Kursus',
    course
  });
});

router.post('/courses/:id/edit', (req, res) => {
  const id = validId(req.params.id);
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();

  if (!id || !db.prepare('SELECT id FROM courses WHERE id = ?').get(id)) {
    req.flash('error', 'Kursus tidak ditemukan.');
    return res.redirect('/admin/dashboard');
  }

  if (!title || !description) {
    req.flash('error', 'Judul dan deskripsi wajib diisi.');
    return res.redirect(`/admin/courses/${id}/edit`);
  }

  db.prepare(`
    UPDATE courses
    SET title = ?, description = ?
    WHERE id = ?
  `).run(title, description, id);

  req.flash('success', 'Kursus berhasil diperbarui.');
  res.redirect('/admin/dashboard');
});

router.post('/courses/:id/delete', (req, res) => {
  const id = validId(req.params.id);

  if (!id) {
    req.flash('error', 'Kursus tidak valid.');
    return res.redirect('/admin/dashboard');
  }

  const result = db.prepare('DELETE FROM courses WHERE id = ?').run(id);

  req.flash(result.changes ? 'success' : 'error', result.changes
    ? 'Kursus berhasil dihapus.'
    : 'Kursus tidak ditemukan.');

  res.redirect('/admin/dashboard');
});

router.get('/courses/:id/materials/new', (req, res) => {
  const id = validId(req.params.id);
  const course = id
    ? db.prepare('SELECT id, title FROM courses WHERE id = ?').get(id)
    : null;

  if (!course) {
    req.flash('error', 'Kursus tidak ditemukan.');
    return res.redirect('/admin/dashboard');
  }

  res.render('admin/material-form', {
    title: 'Tambah Materi',
    course
  });
});

router.post('/courses/:id/materials', handlePdfUpload, (req, res) => {
  const id = validId(req.params.id);
  const course = id
    ? db.prepare('SELECT id FROM courses WHERE id = ?').get(id)
    : null;

  if (!course) {
    removeUploadedFile(req.file);
    req.flash('error', 'Kursus tidak ditemukan.');
    return res.redirect('/admin/dashboard');
  }

  const title = String(req.body.title || '').trim();
  const content = String(req.body.content || '').trim();
  const mediaType = String(req.body.mediaType || '');

  if (!title) {
    removeUploadedFile(req.file);
    req.flash('error', 'Judul materi wajib diisi.');
    return res.redirect(`/admin/courses/${id}/materials/new`);
  }

  let mediaValue = '';

  if (mediaType === 'text') {
    if (!content) {
      req.flash('error', 'Isi materi wajib diisi.');
      return res.redirect(`/admin/courses/${id}/materials/new`);
    }
  } else if (mediaType === 'youtube') {
    try {
      const url = new URL(String(req.body.youtubeUrl || '').trim());
      const hostname = url.hostname.toLowerCase();
      let videoId = '';

      if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
        videoId = url.pathname.split('/').filter(Boolean)[0] || '';
      } else if (
        hostname === 'youtube.com'
        || hostname === 'www.youtube.com'
        || hostname === 'm.youtube.com'
      ) {
        if (url.pathname === '/watch') {
          videoId = url.searchParams.get('v') || '';
        } else {
          const parts = url.pathname.split('/').filter(Boolean);
          if (parts[0] === 'embed' || parts[0] === 'shorts') {
            videoId = parts[1] || '';
          }
        }
      }

      if (url.protocol !== 'https:' || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        throw new Error('URL YouTube tidak valid.');
      }

      // Simpan ID video, bukan HTML atau kode embed dari input pengguna.
      mediaValue = videoId;
    } catch {
      req.flash('error', 'Masukkan tautan YouTube yang valid.');
      return res.redirect(`/admin/courses/${id}/materials/new`);
    }
  } else if (mediaType === 'pdf') {
    if (!req.file) {
      req.flash('error', 'Pilih file PDF untuk diunggah.');
      return res.redirect(`/admin/courses/${id}/materials/new`);
    }

    // Periksa signature file, bukan hanya ekstensi atau tipe MIME.
    const descriptor = fs.openSync(req.file.path, 'r');
    const header = Buffer.alloc(5);

    try {
      fs.readSync(descriptor, header, 0, 5, 0);
    } finally {
      fs.closeSync(descriptor);
    }

    if (header.toString() !== '%PDF-') {
      removeUploadedFile(req.file);
      req.flash('error', 'Isi file tidak terdeteksi sebagai PDF yang valid.');
      return res.redirect(`/admin/courses/${id}/materials/new`);
    }

    mediaValue = req.file.filename;
  } else {
    removeUploadedFile(req.file);
    req.flash('error', 'Pilih jenis materi yang valid.');
    return res.redirect(`/admin/courses/${id}/materials/new`);
  }

  db.prepare(`
    INSERT INTO materials (course_id, title, content, media_type, media_value)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, title, content, mediaType, mediaValue);

  req.flash('success', 'Materi berhasil ditambahkan.');
  res.redirect('/admin/dashboard');
});

module.exports = router;