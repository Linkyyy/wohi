import { createFavorites } from './favorites.js';

async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message || '同步失败，请重试。');
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export function connectAccount(guest, onLibrary, onMessage) {
  const $ = id => document.getElementById(id);
  const dialog = $('account-dialog');
  const accountButton = $('account-button');
  const form = $('account-login');
  const profile = $('account-profile');
  const status = $('account-message');
  const merge = $('account-merge');
  const logout = $('account-logout');
  let username = null;
  let available = true;
  let version = -1;
  let busy = false;

  function render(message = '') {
    accountButton.textContent = username ? '账号' : '登录';
    form.hidden = Boolean(username);
    profile.hidden = !username;
    $('account-user').textContent = username ?? '';
    status.textContent = message || (!available ? '账号同步尚未启用。' : '');
    for (const control of form.elements) control.disabled = busy || !available;
    merge.disabled = busy || !guest.count() && guest.folders().length === 1;
    logout.disabled = busy;
  }

  function signedOut() {
    username = null;
    version = -1;
    onLibrary(guest);
  }

  function apply(data) {
    if (data.username !== username || data.version < version) return;
    version = data.version;
    onLibrary(createFavorites(null, undefined, data.library));
  }

  async function refresh() {
    const state = await api('/api/session');
    available = state.available;
    if (!state.username) {
      if (username) signedOut();
    } else {
      const data = await api('/api/user-favorites');
      if (username !== data.username) {
        username = data.username;
        version = -1;
      }
      apply(data);
    }
    render();
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    render();
    let message;
    try {
      message = await action();
    } catch (error) {
      message = error.message;
    } finally {
      busy = false;
      render(message);
    }
  }

  async function send(operation, fields) {
    try {
      const data = await api('/api/user-favorites', 'POST', { operation, ...fields, username });
      if (data.username !== username) throw new Error('账号已切换，请刷新后重试。');
      apply(data);
      return data.value;
    } catch (error) {
      if (error.status === 401) {
        signedOut();
        render('登录已过期，请重新登录。');
      }
      if (error.code === 'account_changed') await refresh();
      throw error;
    }
  }

  accountButton.addEventListener('click', () => {
    guest.refresh();
    render();
    dialog.showModal();
    run(refresh);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const { username, password } = Object.fromEntries(new FormData(form));
    run(async () => {
      await api('/api/session', 'POST', { username, password, mode: event.submitter?.value ?? 'login' });
      form.reset();
      await refresh();
      return '已登录。';
    });
  });

  logout.addEventListener('click', () => run(async () => {
    await api('/api/session', 'DELETE');
    signedOut();
    return '已退出账号。';
  }));

  merge.addEventListener('click', () => run(async () => {
    guest.refresh();
    await send('merge', { guest: guest.snapshot() });
    return '本机收藏已合并到账号。';
  }));

  window.addEventListener('focus', () => {
    if (username && !busy) run(refresh);
  });
  run(refresh);

  return async (operation, fields, ...guestArgs) => {
    if (!username) return guest[operation](...guestArgs);
    if (busy) throw new Error('账号正在同步，请稍后重试。');
    busy = true;
    try {
      const value = await send(operation, fields);
      onMessage('收藏夹已同步');
      return value;
    } finally {
      busy = false;
      render();
    }
  };
}
