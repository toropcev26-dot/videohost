const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { signToken } = require('../middleware/auth');

const router = express.Router();

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 дней
};

// --- РЕГИСТРАЦИЯ ---
router.post('/register', (req, res) => {
  const { username, email, password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Заполните все поля' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ? OR username = ?')
    .get(email, username);

  if (existing) {
    return res.status(409).json({ error: 'Пользователь с таким email или именем уже существует' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);

  const result = db.prepare(`
    INSERT INTO users (username, email, password_hash, is_admin)
    VALUES (?, ?, ?, 0)
  `).run(username, email, passwordHash);

  const user = { id: result.lastInsertRowid, username, is_admin: 0 };
  const token = signToken(user);

  res.cookie('token', token, COOKIE_OPTIONS);
  res.json({ success: true, user: { id: user.id, username: user.username, is_admin: false } });
});

// --- ВХОД ---
router.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Введите email и пароль' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверный email или пароль' });
  }

  const token = signToken(user);
  res.cookie('token', token, COOKIE_OPTIONS);
  res.json({
    success: true,
    user: { id: user.id, username: user.username, is_admin: !!user.is_admin }
  });
});

// --- ВЫХОД ---
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ success: true });
});

// --- ТЕКУЩИЙ ПОЛЬЗОВАТЕЛЬ ---
router.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: req.user });
});

module.exports = router;
