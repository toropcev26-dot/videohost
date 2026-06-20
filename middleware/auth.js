const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production-12345';

// Достаёт пользователя из cookie-токена, если он есть. Не блокирует запрос.
function attachUser(req, res, next) {
  const token = req.cookies && req.cookies.token;
  req.user = null;

  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = payload; // { id, username, is_admin }
    } catch (err) {
      // токен невалиден/просрочен — просто считаем что юзер не вошёл
    }
  }
  next();
}

// Требует, чтобы пользователь был авторизован
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Требуется авторизация' });
  }
  next();
}

// Требует, чтобы пользователь был администратором
function requireAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin) {
    return res.status(403).json({ error: 'Доступ только для администратора' });
  }
  next();
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, is_admin: !!user.is_admin },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

module.exports = { attachUser, requireAuth, requireAdmin, signToken, JWT_SECRET };
