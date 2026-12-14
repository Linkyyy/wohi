import { createFavorites } from './favorites.js';

async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  }).catch(() => {
    throw new Error('无法连接账号服务，请检查网络后重试。');
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.message || '账号服务暂不可用，请稍后重试。');
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

export function connectAccount(guest, onLibrary, onMessage) {
  const $ = id => document.getElementById(id);
  const dialog = $('account-dialog');
  const dismiss = dialog.querySelector('.account-dismiss button');
  const accountButton = $('account-button');
  const form = $('account-login');
  const usernameField = $('account-username');
  const password = $('account-password');
  const passwordToggle = $('account-password-toggle');
  const modeButtons = [...form.querySelectorAll('[data-account-mode]')];
  const profile = $('account-profile');
  const status = $('account-message');
  const merge = $('account-merge');
  const logout = $('account-logout');
  let username = null;
  let available = true;
  let version = -1;
  let busy = false;
  let mode = 'login';
  let pendingLabel = '';

  function render(message = '', tone = 'info') {
    const signedIn = Boolean(username);
    const registering = mode === 'register';
    const avatar = username?.charAt(0).toUpperCase() ?? '';
    accountButton.dataset.signedIn = String(signedIn);
    $('account-button-label').textContent = signedIn ? '账号' : '登录';
    $('account-button-icon').hidden = signedIn;
    $('account-button-avatar').hidden = !signedIn;
    $('account-button-avatar').textContent = avatar;
    $('account-profile-avatar').textContent = avatar;
    $('account-title').textContent = signedIn ? '我的账号' : registering ? '注册' : '登录';
    $('account-wordmark').hidden = signedIn;
    $('account-mark').hidden = signedIn;
    $('account-intro').hidden = signedIn;
    $('account-submit-label').textContent = pendingLabel || (registering ? '创建账号' : '登录');
    $('account-username-hint').hidden = !registering;
    if (registering) usernameField.setAttribute('aria-describedby', 'account-username-hint');
    else usernameField.removeAttribute('aria-describedby');
    password.autocomplete = registering ? 'new-password' : 'current-password';
    password.placeholder = registering ? '至少 10 个字符' : '输入密码';
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.accountMode === mode));
    form.hidden = signedIn;
    form.setAttribute('aria-busy', String(busy));
    profile.hidden = !signedIn;
    $('account-user').textContent = username ?? '';
    status.textContent = message || (!available ? '账号同步尚未启用。' : '');
    status.dataset.tone = tone;
    for (const control of form.elements) control.disabled = busy || !available;
    merge.disabled = busy || !guest.count() && guest.folders().length === 1;
    logout.disabled = busy;
  }

  function showPassword(visible) {
    password.type = visible ? 'text' : 'password';
    passwordToggle.textContent = visible ? '隐藏' : '显示';
    passwordToggle.setAttribute('aria-label', visible ? '隐藏密码' : '显示密码');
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

  async function run(action, progress = '') {
    if (busy) return;
    busy = true;
    pendingLabel = progress;
    render();
    let message;
    let tone;
    try {
      message = await action();
    } catch (error) {
      message = error.message;
      tone = 'error';
    } finally {
      busy = false;
      pendingLabel = '';
      render(message, tone);
      if (dialog.open && !usernameField.disabled && !username
        && document.activeElement === dismiss && !matchMedia('(pointer: coarse)').matches) usernameField.focus();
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
    accountButton.setAttribute('aria-expanded', 'true');
    run(refresh);
  });

  dialog.addEventListener('close', () => {
    accountButton.setAttribute('aria-expanded', 'false');
    form.reset();
    mode = 'login';
    showPassword(false);
    render();
  });

  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      mode = button.dataset.accountMode;
      showPassword(false);
      render();
    });
  }
  passwordToggle.addEventListener('click', () => showPassword(password.type === 'password'));

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = { ...Object.fromEntries(new FormData(form)), mode };
    run(async () => {
      await api('/api/session', 'POST', data);
      form.reset();
      showPassword(false);
      await refresh();
      if (dialog.open) $('account-heading').focus();
      return data.mode === 'register' ? '账号已创建，收藏夹已启用同步。' : '';
    }, mode === 'register' ? '正在创建…' : '正在登录…');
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
