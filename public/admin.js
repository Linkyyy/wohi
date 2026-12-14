const $ = id => document.getElementById(id);
const loginForm = $('admin-login');
const configForm = $('admin-config');
const fields = $('provider-fields');
const logout = $('admin-logout');
const disable = $('provider-disable');
let busy = false;
let writable = false;

function message(text = '', error = false) {
  const status = $('admin-message');
  status.textContent = text;
  status.dataset.error = String(error);
  status.hidden = !text;
}

async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message || '请求失败，请重试。');
    error.status = response.status;
    throw error;
  }
  return data;
}

function showLogin(available = true) {
  configForm.hidden = true;
  logout.hidden = true;
  loginForm.hidden = false;
  loginForm.reset();
  $('provider-key').value = '';
  for (const input of loginForm.elements) input.disabled = !available;
  if (!available) message('请在服务端设置 WOJI_ADMIN_PASSWORD，启用管理员登录。');
}

function showConfig(status) {
  loginForm.hidden = true;
  loginForm.reset();
  configForm.hidden = false;
  logout.hidden = false;
  writable = status.writable;
  fields.disabled = !writable;
  $('provider-key').value = '';
  $('provider-model').value = status.model;
  $('provider-status').textContent = status.configured ? '已配置密钥' : '智能补词已停用';
  $('provider-storage').textContent = writable
    ? `配置加密保存在 ${status.storage} 中。`
    : '请在部署环境中绑定 Upstash Redis 以保存配置。';
}

async function run(action) {
  if (busy) return;
  busy = true;
  message();
  try {
    await action();
  } catch (error) {
    if (error.status === 401 && !configForm.hidden) showLogin();
    message(error.message, true);
  } finally {
    busy = false;
  }
}

async function loadConfig() {
  configForm.hidden = false;
  logout.hidden = false;
  loginForm.hidden = true;
  fields.disabled = true;
  try {
    showConfig(await api('/api/admin-deepseek'));
  } catch (error) {
    if (error.status !== 401) {
      writable = true;
      fields.disabled = false;
      $('provider-storage').textContent = '若更换过后台密码，可重新填写密钥并保存。';
    }
    throw error;
  }
}

loginForm.addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const password = new FormData(loginForm).get('password');
    await api('/api/admin-session', 'POST', { password });
    loginForm.reset();
    await loadConfig();
  });
});

configForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!writable) return;
  run(async () => {
    const data = new FormData(configForm);
    showConfig(await api('/api/admin-deepseek', 'PUT', {
      apiKey: data.get('apiKey'), model: data.get('model')
    }));
    message('配置已保存，后续查询会使用新的设置。');
  });
});

disable.addEventListener('click', () => {
  if (!writable || !window.confirm('停用智能补词并清除后台保存的密钥？')) return;
  run(async () => {
    showConfig(await api('/api/admin-deepseek', 'DELETE'));
    message('智能补词已停用。');
  });
});

logout.addEventListener('click', () => {
  run(async () => {
    await api('/api/admin-session', 'DELETE');
    showLogin();
    message('已退出管理后台。');
  });
});

run(async () => {
  const session = await api('/api/admin-session');
  if (session.authenticated) await loadConfig();
  else showLogin(session.available);
});
