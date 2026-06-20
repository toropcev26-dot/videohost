async function adminGuard() {
  try {
    const { user } = await api('/api/auth/me');
    if (!user || !user.is_admin) {
      document.body.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:center; height:100vh; flex-direction:column; gap:14px; font-family:var(--font-body); color:var(--text);">
          <p style="color:var(--text-dim);">Доступ только для администраторов.</p>
          <a href="/index.html" class="btn btn-accent">На главную</a>
        </div>`;
      return null;
    }
    document.getElementById('admin-username').textContent = user.username;
    return user;
  } catch {
    location.href = '/index.html';
    return null;
  }
}

function adminNav(active) {
  const items = [
    { href: '/admin/index.html', label: 'Обзор', key: 'dashboard' },
    { href: '/admin/videos.html', label: 'Видео', key: 'videos' },
    { href: '/admin/users.html', label: 'Пользователи', key: 'users' },
  ];
  return items.map(i => `<a href="${i.href}" class="admin-nav-item ${i.key === active ? 'active' : ''}">${i.label}</a>`).join('');
}
