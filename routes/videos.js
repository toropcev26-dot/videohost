const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const VIDEOS_DIR = path.join(__dirname, '..', 'uploads', 'videos');
const THUMBS_DIR = path.join(__dirname, '..', 'uploads', 'thumbnails');

// --- Настройка загрузки файлов ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'thumbnail') cb(null, THUMBS_DIR);
    else cb(null, VIDEOS_DIR);
  },
  filename: (req, file, cb) => {
    const unique = crypto.randomBytes(8).toString('hex');
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}_${unique}${ext}`);
  }
});

const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const upload = multer({
  storage,
  limits: { fileSize: 1024 * 1024 * 1024 }, // 1GB на видео
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'video') {
      if (!ALLOWED_VIDEO_TYPES.includes(file.mimetype)) {
        return cb(new Error('Недопустимый формат видео'));
      }
    } else if (file.fieldname === 'thumbnail') {
      if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
        return cb(new Error('Недопустимый формат изображения'));
      }
    }
    cb(null, true);
  }
});

// --- СПИСОК ВИДЕО (главная страница) ---
router.get('/', (req, res) => {
  const search = req.query.q ? `%${req.query.q}%` : null;

  let videos;
  if (search) {
    videos = db.prepare(`
      SELECT videos.*, users.username
      FROM videos JOIN users ON videos.user_id = users.id
      WHERE videos.status = 'published' AND videos.title LIKE ?
      ORDER BY videos.created_at DESC
    `).all(search);
  } else {
    videos = db.prepare(`
      SELECT videos.*, users.username
      FROM videos JOIN users ON videos.user_id = users.id
      WHERE videos.status = 'published'
      ORDER BY videos.created_at DESC
    `).all();
  }

  res.json({ videos });
});

// --- ОДНО ВИДЕО ПО ID ---
router.get('/:id', (req, res) => {
  const video = db.prepare(`
    SELECT videos.*, users.username
    FROM videos JOIN users ON videos.user_id = users.id
    WHERE videos.id = ?
  `).get(req.params.id);

  if (!video) return res.status(404).json({ error: 'Видео не найдено' });

  // увеличиваем счётчик просмотров
  db.prepare('UPDATE videos SET views = views + 1 WHERE id = ?').run(req.params.id);
  video.views += 1;

  const likes = db.prepare('SELECT COALESCE(SUM(CASE WHEN value=1 THEN 1 ELSE 0 END),0) AS likes, COALESCE(SUM(CASE WHEN value=-1 THEN 1 ELSE 0 END),0) AS dislikes FROM likes WHERE video_id = ?').get(req.params.id);

  const comments = db.prepare(`
    SELECT comments.*, users.username
    FROM comments JOIN users ON comments.user_id = users.id
    WHERE video_id = ?
    ORDER BY comments.created_at DESC
  `).all(req.params.id);

  res.json({ video, likes, comments });
});

// --- ЗАГРУЗКА НОВОГО ВИДЕО ---
router.post('/', requireAuth, upload.fields([
  { name: 'video', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 }
]), (req, res) => {
  const { title, description } = req.body;

  if (!title || !req.files || !req.files.video) {
    return res.status(400).json({ error: 'Укажите название и выберите видеофайл' });
  }

  const videoFile = req.files.video[0];
  const thumbFile = req.files.thumbnail ? req.files.thumbnail[0] : null;

  const result = db.prepare(`
    INSERT INTO videos (title, description, filename, thumbnail, user_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(title, description || '', videoFile.filename, thumbFile ? thumbFile.filename : null, req.user.id);

  res.json({ success: true, videoId: result.lastInsertRowid });
});

// --- УДАЛЕНИЕ ВИДЕО (автор или админ) ---
router.delete('/:id', requireAuth, (req, res) => {
  const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id);
  if (!video) return res.status(404).json({ error: 'Видео не найдено' });

  if (video.user_id !== req.user.id && !req.user.is_admin) {
    return res.status(403).json({ error: 'Нет прав на удаление этого видео' });
  }

  // удаляем файлы с диска
  const videoPath = path.join(VIDEOS_DIR, video.filename);
  if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
  if (video.thumbnail) {
    const thumbPath = path.join(THUMBS_DIR, video.thumbnail);
    if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
  }

  db.prepare('DELETE FROM videos WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// --- ЛАЙК / ДИЗЛАЙК ---
router.post('/:id/like', requireAuth, (req, res) => {
  const { value } = req.body; // 1 или -1
  if (value !== 1 && value !== -1) {
    return res.status(400).json({ error: 'value должно быть 1 или -1' });
  }

  const existing = db.prepare('SELECT * FROM likes WHERE video_id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (existing) {
    if (existing.value === value) {
      db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id); // повторный клик — снимаем лайк
    } else {
      db.prepare('UPDATE likes SET value = ? WHERE id = ?').run(value, existing.id);
    }
  } else {
    db.prepare('INSERT INTO likes (video_id, user_id, value) VALUES (?, ?, ?)')
      .run(req.params.id, req.user.id, value);
  }

  const likes = db.prepare('SELECT COALESCE(SUM(CASE WHEN value=1 THEN 1 ELSE 0 END),0) AS likes, COALESCE(SUM(CASE WHEN value=-1 THEN 1 ELSE 0 END),0) AS dislikes FROM likes WHERE video_id = ?').get(req.params.id);
  res.json({ success: true, ...likes });
});

// --- КОММЕНТАРИИ ---
router.post('/:id/comments', requireAuth, (req, res) => {
  const { text } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: 'Комментарий не может быть пустым' });
  }

  db.prepare('INSERT INTO comments (video_id, user_id, text) VALUES (?, ?, ?)')
    .run(req.params.id, req.user.id, text.trim());

  res.json({ success: true });
});

module.exports = router;
