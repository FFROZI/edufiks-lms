const express = require('express');
const path = require('path');

const db = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * Hitung progres siswa pada satu kursus.
 * Untuk kursus tanpa materi, total dan persentase bernilai 0.
 */
function getCourseProgress(userId, courseId) {
  const result = db.prepare(`
    SELECT
      COUNT(materials.id) AS total,
      COUNT(material_progress.id) AS completed
    FROM materials
    LEFT JOIN material_progress
      ON material_progress.material_id = materials.id
      AND material_progress.course_id = materials.course_id
      AND material_progress.user_id = ?
    WHERE materials.course_id = ?
  `).get(userId, courseId);

  const total = result.total;
  const completed = result.completed;
  const percentage = total === 0
    ? 0
    : Math.round((completed / total) * 100);

  return {
    completed,
    total,
    percentage,
    isComplete: total > 0 && completed === total
  };
}

router.get('/dashboard', requireLogin, requireRole('siswa'), (req, res) => {
  const userId = req.session.user.id;

  const courses = db.prepare(`
    SELECT
      courses.id,
      courses.title,
      courses.description,
      CASE WHEN enrollments.id IS NULL THEN 0 ELSE 1 END AS enrolled
    FROM courses
    LEFT JOIN enrollments
      ON enrollments.course_id = courses.id
      AND enrollments.user_id = ?
    ORDER BY courses.created_at DESC, courses.id DESC
  `).all(userId);

  const enrolledCourses = db.prepare(`
    SELECT courses.id, courses.title, courses.description
    FROM courses
    INNER JOIN enrollments ON enrollments.course_id = courses.id
    WHERE enrollments.user_id = ?
    ORDER BY enrollments.created_at DESC
  `).all(userId).map(course => ({
    ...course,
    progress: getCourseProgress(userId, course.id)
  }));

  res.render('student/dashboard', {
    title: 'Dashboard Siswa',
    courses,
    enrolledCourses
  });
});

router.post(
  '/courses/:id/enroll',
  requireLogin,
  requireRole('siswa'),
  (req, res) => {
    const courseId = Number(req.params.id);

    if (!Number.isInteger(courseId) || courseId < 1) {
      req.flash('error', 'Kursus tidak valid.');
      return res.redirect('/dashboard');
    }

    const course = db.prepare(
      'SELECT id FROM courses WHERE id = ?'
    ).get(courseId);

    if (!course) {
      req.flash('error', 'Kursus tidak ditemukan.');
      return res.redirect('/dashboard');
    }

    try {
      db.prepare(`
        INSERT INTO enrollments (user_id, course_id)
        VALUES (?, ?)
      `).run(req.session.user.id, courseId);

      req.flash('success', 'Berhasil mendaftar kursus.');
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        req.flash('error', 'Anda sudah terdaftar di kursus ini.');
      } else {
        throw error;
      }
    }

    return res.redirect('/dashboard');
  }
);

router.get(
  '/courses/:id',
  requireLogin,
  requireRole('siswa'),
  (req, res) => {
    const courseId = Number(req.params.id);

    if (!Number.isInteger(courseId) || courseId < 1) {
      req.flash('error', 'Kursus tidak valid.');
      return res.redirect('/dashboard');
    }

    const course = db.prepare(
      'SELECT id, title, description FROM courses WHERE id = ?'
    ).get(courseId);

    if (!course) {
      req.flash('error', 'Kursus tidak ditemukan.');
      return res.redirect('/dashboard');
    }

    const userId = req.session.user.id;

    const enrollment = db.prepare(`
      SELECT id
      FROM enrollments
      WHERE user_id = ? AND course_id = ?
    `).get(userId, courseId);

    const materials = db.prepare(`
      SELECT
        materials.id,
        materials.title,
        materials.content,
        materials.media_type,
        materials.media_value,
        materials.created_at,
        CASE
          WHEN material_progress.id IS NULL THEN 0
          ELSE 1
        END AS completed
      FROM materials
      LEFT JOIN material_progress
        ON material_progress.material_id = materials.id
        AND material_progress.course_id = materials.course_id
        AND material_progress.user_id = ?
      WHERE materials.course_id = ?
      ORDER BY materials.created_at ASC, materials.id ASC
    `).all(userId, courseId);

    res.render('student/course', {
      title: course.title,
      course,
      materials,
      enrolled: Boolean(enrollment),
      progress: getCourseProgress(userId, courseId)
    });
  }
);

/**
 * Tandai materi selesai atau batalkan status selesai.
 * Form POST mengirim action="complete" atau action="undo".
 */
router.post(
  '/materials/:id/progress',
  requireLogin,
  requireRole('siswa'),
  (req, res) => {
    const materialId = Number(req.params.id);
    const action = req.body.action;
    const userId = req.session.user.id;

    if (!Number.isInteger(materialId) || materialId < 1) {
      req.flash('error', 'Materi tidak valid.');
      return res.redirect('/dashboard');
    }

    if (action !== 'complete' && action !== 'undo') {
      req.flash('error', 'Aksi progres tidak valid.');
      return res.redirect('/dashboard');
    }

    // Ambil kursus dari materi, bukan dari input form.
    const material = db.prepare(`
      SELECT id, course_id
      FROM materials
      WHERE id = ?
    `).get(materialId);

    if (!material) {
      req.flash('error', 'Materi tidak ditemukan.');
      return res.redirect('/dashboard');
    }

    // Hanya siswa yang terdaftar pada kursus materi yang boleh mengubah progres.
    const enrollment = db.prepare(`
      SELECT id
      FROM enrollments
      WHERE user_id = ? AND course_id = ?
    `).get(userId, material.course_id);

    if (!enrollment) {
      req.flash('error', 'Anda harus terdaftar di kursus ini untuk mengubah progres.');
      return res.redirect('/dashboard');
    }

    if (action === 'complete') {
      // Idempoten: aksi complete berulang tidak membuat progres ganda
      // dan tidak membatalkan status selesai.
      db.prepare(`
        INSERT INTO material_progress (user_id, course_id, material_id)
        VALUES (?, ?, ?)
        ON CONFLICT (user_id, material_id) DO NOTHING
      `).run(userId, material.course_id, material.id);

      req.flash('success', 'Materi ditandai selesai.');
    } else {
      db.prepare(`
        DELETE FROM material_progress
        WHERE user_id = ? AND course_id = ? AND material_id = ?
      `).run(userId, material.course_id, material.id);

      req.flash('success', 'Status selesai materi dibatalkan.');
    }

    return res.redirect(`/courses/${material.course_id}`);
  }
);

// Kirim PDF hanya kepada siswa yang terdaftar di kursus terkait.
router.get(
  '/materials/:id/pdf',
  requireLogin,
  requireRole('siswa'),
  (req, res) => {
    const materialId = Number(req.params.id);

    if (!Number.isInteger(materialId) || materialId < 1) {
      req.flash('error', 'Materi tidak valid.');
      return res.redirect('/dashboard');
    }

    const material = db.prepare(`
      SELECT materials.id, materials.media_value, materials.course_id
      FROM materials
      INNER JOIN enrollments
        ON enrollments.course_id = materials.course_id
        AND enrollments.user_id = ?
      WHERE materials.id = ?
        AND materials.media_type = 'pdf'
    `).get(req.session.user.id, materialId);

    if (!material) {
      req.flash('error', 'PDF tidak ditemukan atau Anda belum terdaftar di kursus ini.');
      return res.redirect('/dashboard');
    }

    // Batasi nama file ke basename agar nilai database tidak bisa menunjuk ke path lain.
    const filename = path.basename(material.media_value);
    const filePath = path.join(__dirname, '..', 'data', 'uploads', filename);

    return res.sendFile(
      filePath,
      {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline; filename="materi.pdf"'
        }
      },
      error => {
        if (error && !res.headersSent) {
          req.flash('error', 'File PDF tidak dapat dibuka.');
          res.redirect(`/courses/${material.course_id}`);
        }
      }
    );
  }
);

module.exports = router;