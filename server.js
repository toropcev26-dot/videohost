const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');

const { attachUser } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const videoRoutes = require('./routes/videos');
const adminRoutes = require('./routes/admin');

// инициализация БД (создаёт таблицы и админа при первом запуске)
require('./db/database');

const app = express();
const PORT = process.env.PORT || 3000;

// убеждаемся, что папки для загрузок существуют
const VIDEOS_DIR = path.join(__dirname, 'uploads', 'videos');
const THUMBS_DIR = path.join(__dirname, 'uploads', 'thumbnails');
fs.mkdirSync(VIDEOS_DIR, { recursive: true });
fs.mkdirSync(THUMBS_DIR, { recursive: true });

app.use(express.json());
app.use(cookieParser());
app.use(attachUser);

// статика: фронтенд
app.use(express.static(path.join(__dirname, 'public')));

// статика: загруженные файлы (видео и превью)
app.use('/uploads/videos', express.static(VIDEOS_DIR));
app.use('/uploads/thumbnails', express.static(THUMBS_DIR));

// API роуты
app.use('/api/auth', authRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/admin', adminRoutes);

// обработка ошибок multer (например, файл слишком большой / неверный формат)
app.use((err, req, res, next) => {
  if (err) {
    console.error(err.message);
    return res.status(400).json({ error: err.message || 'Ошибка загрузки файла' });
  }
  next();
});

app.listen(PORT, () => {
  console.log(`Видеохостинг запущен: http://localhost:${PORT}`);
});
