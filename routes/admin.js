const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('../db/database');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

const VIDEOS_DIR = path.join(__dirname, '..', 'uploads', 'videos');
const THUMBS_DIR = path.join(__dirname, '..', 'uploads', 'thumbnails');

// Все роуты этого файла доступны только администратору
router.use(requireAdmin);

// --- СТАТИСТИКА ДЛЯ ДАШБОРДА ---
router.get('/stats', (req, res) => {
  const videoCount = db.prepare('SELECT COUNT(*) AS c FROM videos').get().c;
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const totalViews = db.prepare('SELECT COALESCE(SUM(views),0) AS s FROM videos').get().s;
  const commentCount = db.prepare('SELECT COUNT(*) AS c FROM comments').get().c;

  res.json({ videoCount, userCount, totalViews, commentCount });
});

// --- ВСЕ ВИДЕО (включая скрытые) ---
router.get('/videos', (req, res) => {
  const videos = db.prepare(`
    SELECT videos.*, users.username
    FROM videos JOIN users ON videos.user_id = users.id
    ORDER BY videos.created_at DESC
  `).all();
  res.json({ videos });
});

// --- СКРЫТЬ / ОПУБЛИКОВАТЬ ВИДЕО ---
router.patch('/videos/:id/status', (req, res) => {
  const { status } = req.body; // 'published' | 'hidden'
  if (!['published', 'hidden'].includes(status)) {
    return res.status(400).json({ error: 'Недопустимый статус' });
  }
  db.prepare('UPDATE videos SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ success: true });
});

// --- УДАЛИТЬ ЛЮБОЕ ВИДЕО ---
router.delete('/videos/:id', (req, res) => {
  const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id);
  if (!video) return res.status(404).json({ error: 'Видео не найдено' });

  const videoPath = path.join(VIDEOS_DIR, video.filename);
  if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
  if (video.thumbnail) {
    const thumbPath = path.join(THUMBS_DIR, video.thumbnail);
    if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
  }

  db.prepare('DELETE FROM videos WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- ВСЕ ПОЛЬЗОВАТЕЛИ ---
router.get('/users', (req, res) => {
  const users = db.prepare(`
    SELECT id, username, email, is_admin, created_at,
      (SELECT COUNT(*) FROM videos WHERE videos.user_id = users.id) AS video_count
    FROM users ORDER BY created_at DESC
  `).all();
  res.json({ users });
});

// --- СДЕЛАТЬ / СНЯТЬ АДМИНА ---
router.patch('/users/:id/admin', (req, res) => {
  const { is_admin } = req.body;
  if (parseInt(req.params.id, 10) === req.user.id) {
    return res.status(400).json({ error: 'Нельзя изменить свою же роль' });
  }
  db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(is_admin ? 1 : 0, req.params.id);
  res.json({ success: true });
});

// --- УДАЛИТЬ ПОЛЬЗОВАТЕЛЯ ---
router.delete('/users/:id', (req, res) => {
  if (parseInt(req.params.id, 10) === req.user.id) {
    return res.status(400).json({ error: 'Нельзя удалить самого себя' });
  }

  // удаляем файлы видео этого пользователя
  const videos = db.prepare('SELECT * FROM videos WHERE user_id = ?').all(req.params.id);
  for (const video of videos) {
    const videoPath = path.join(VIDEOS_DIR, video.filename);
    if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
    if (video.thumbnail) {
      const thumbPath = path.join(THUMBS_DIR, video.thumbnail);
      if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
    }
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- УДАЛИТЬ КОММЕНТАРИЙ (модерация) ---
router.delete('/comments/:id', (req, res) => {
  db.prepare('DELETE FROM comments WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

module.exports = router;
