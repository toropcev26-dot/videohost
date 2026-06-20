// ---------- Иконка-диафрагма (signature element) ----------
function apertureSVG(size = 26, spin = false) {
  const blades = 6;
  let paths = '';
  for (let i = 0; i < blades; i++) {
    const angle = (360 / blades) * i;
    paths += `<path class="blade" d="M50 50 L50 8 A42 42 0 0 1 86 30 Z" fill="var(--accent)" opacity="0.85" transform="rotate(${angle} 50 50)" />`;
  }
  return `<svg class="aperture ${spin ? 'aperture-spin' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="48" fill="var(--surface-2)" />
    ${paths}
    <circle cx="50" cy="50" r="16" fill="var(--bg)" />
  </svg>`;
}

function playOverlaySVG() {
  return `<svg width="48" height="48" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="48" fill="rgba(18,20,28,.55)" stroke="var(--accent)" stroke-width="2"/>
    <path d="M40 32 L70 50 L40 68 Z" fill="var(--accent)" />
  </svg>`;
}

// ---------- Утилиты ----------
function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function initials(name) {
  return (name || '?').trim().charAt(0).toUpperCase();
}

function timeAgo(dateStr) {
  const diffMs = Date.now() - new Date(dateStr.replace(' ', 'T') + 'Z').getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return 'только что';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs} ч назад`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} дн назад`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} мес назад`;
  return `${Math.floor(months / 12)} г назад`;
}

function formatViews(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace('.0', '') + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace('.0', '') + 'K';
  return String(n);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Что-то пошло не так');
  return data;
}

// ---------- Текущий пользователь ----------
let currentUser = null;

async function loadCurrentUser() {
  try {
    const data = await api('/api/auth/me');
    currentUser = data.user;
  } catch {
    currentUser = null;
  }
  renderTopbarAuth();
  return currentUser;
}

function renderTopbarAuth() {
  const el = document.getElementById('topbar-auth');
  if (!el) return;

  if (currentUser) {
    el.innerHTML = `
      <a href="/upload.html" class="btn">${uploadIconSVG()} Загрузить</a>
      ${currentUser.is_admin ? `<a href="/admin/index.html" class="btn">Админ-панель</a>` : ''}
      <div class="user-chip" id="user-menu-trigger" style="cursor:pointer;">
        <span class="avatar">${initials(currentUser.username)}</span>
        ${escapeHTML(currentUser.username)}
      </div>
    `;
    document.getElementById('user-menu-trigger').addEventListener('click', async () => {
      if (confirm('Выйти из аккаунта?')) {
        await api('/api/auth/logout', { method: 'POST' });
        location.reload();
      }
    });
  } else {
    el.innerHTML = `<button class="btn btn-accent" id="open-login-btn">Войти</button>`;
    document.getElementById('open-login-btn').addEventListener('click', () => openAuthModal('login'));
  }
}

function uploadIconSVG() {
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 16V4M12 4l-5 5M12 4l5 5"/><path d="M3 16v3a2 2 0 002 2h14a2 2 0 002-2v-3"/></svg>`;
}

// ---------- Модалка логина / регистрации ----------
function buildAuthModal() {
  if (document.getElementById('auth-modal-backdrop')) return;
  const wrap = document.createElement('div');
  wrap.id = 'auth-modal-backdrop';
  wrap.className = 'modal-backdrop';
  wrap.style.display = 'none';
  wrap.innerHTML = `
    <div class="modal" style="position:relative;">
      <button class="modal-close" id="auth-modal-close">&times;</button>
      <div id="auth-modal-body"></div>
    </div>
  `;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closeAuthModal(); });
  document.getElementById('auth-modal-close').addEventListener('click', closeAuthModal);
}

function closeAuthModal() {
  const backdrop = document.getElementById('auth-modal-backdrop');
  if (backdrop) backdrop.style.display = 'none';
}

function openAuthModal(mode = 'login') {
  buildAuthModal();
  const backdrop = document.getElementById('auth-modal-backdrop');
  const body = document.getElementById('auth-modal-body');

  if (mode === 'login') {
    body.innerHTML = `
      <h2>Вход в аккаунт</h2>
      <p class="modal-sub">Войдите, чтобы загружать видео и оставлять комментарии</p>
      <div class="form-error" id="auth-error"></div>
      <form id="login-form">
        <div class="field"><label>Email</label><input type="email" name="email" required autocomplete="email" /></div>
        <div class="field"><label>Пароль</label><input type="password" name="password" required autocomplete="current-password" /></div>
        <button type="submit" class="btn btn-accent" style="width:100%; justify-content:center;">Войти</button>
      </form>
      <div class="modal-switch">Нет аккаунта? <a id="switch-to-register">Зарегистрироваться</a></div>
    `;
    document.getElementById('switch-to-register').addEventListener('click', () => openAuthModal('register'));
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') }) });
        location.reload();
      } catch (err) {
        showAuthError(err.message);
      }
    });
  } else {
    body.innerHTML = `
      <h2>Регистрация</h2>
      <p class="modal-sub">Создайте аккаунт, чтобы начать загружать видео</p>
      <div class="form-error" id="auth-error"></div>
      <form id="register-form">
        <div class="field"><label>Имя пользователя</label><input type="text" name="username" required minlength="2" /></div>
        <div class="field"><label>Email</label><input type="email" name="email" required /></div>
        <div class="field"><label>Пароль</label><input type="password" name="password" required minlength="6" /></div>
        <button type="submit" class="btn btn-accent" style="width:100%; justify-content:center;">Создать аккаунт</button>
      </form>
      <div class="modal-switch">Уже есть аккаунт? <a id="switch-to-login">Войти</a></div>
    `;
    document.getElementById('switch-to-login').addEventListener('click', () => openAuthModal('login'));
    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: fd.get('username'), email: fd.get('email'), password: fd.get('password') }) });
        location.reload();
      } catch (err) {
        showAuthError(err.message);
      }
    });
  }

  backdrop.style.display = 'flex';
}

function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  if (el) { el.textContent = msg; el.classList.add('visible'); }
}

// ---------- Инициализация шапки на странице ----------
function initTopbar() {
  const logoEl = document.getElementById('logo-icon');
  if (logoEl) logoEl.innerHTML = apertureSVG(26);
  loadCurrentUser();

  const searchForm = document.getElementById('search-form');
  if (searchForm) {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    if (q) searchForm.querySelector('input').value = q;
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = searchForm.querySelector('input').value.trim();
      location.href = value ? `/index.html?q=${encodeURIComponent(value)}` : '/index.html';
    });
  }
}

document.addEventListener('DOMContentLoaded', initTopbar);
