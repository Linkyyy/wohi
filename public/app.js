const DEFAULT_QUERY = 'serendipity';
const SAVED_KEY = 'lexicon.saved.v1';
const RECENT_KEY = 'lexicon.recent.v1';

const icons = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  bookmark: '<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4z"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="var(--panel)"/><circle cx="15" cy="17" r="2.5" fill="var(--panel)"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7"/>',
  related: '<path d="M9 12h6m-7 4H6a4 4 0 0 1 0-8h2m8 0h2a4 4 0 0 1 0 8h-2"/>',
  history: '<path d="M4 11a8 8 0 1 1 2 6m-2-6V5m0 6h6m2-4v5l3 2"/>',
  book: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a3 3 0 0 1-3-3V5a1 1 0 0 1 1-1Zm-1 13a3 3 0 0 1 3-3h12M8 8h7"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9Zm12 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
  link: '<path d="M10 13.5a3.75 3.75 0 0 0 5.3 0l3.7-3.7a3.75 3.75 0 0 0-5.3-5.3l-1.5 1.5m1.8 4.5a3.75 3.75 0 0 0-5.3 0L5 14.2a3.75 3.75 0 0 0 5.3 5.3l1.5-1.5"/>',
  sparkles: '<path d="M12 2c0 5.6 3.4 9 9 9-5.6 0-9 3.4-9 9 0-5.6-3.4-9-9-9 5.6 0 9-3.4 9-9Zm7 14v5m-2.5-2.5h5"/>',
  quote: '<path d="M4 12h6v6H4v-6c0-3 1.6-4.6 4-6m6 6h6v6h-6v-6c0-3 1.6-4.6 4-6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>'
};

const posLabels = {
  'n.': '名词', 'v.': '动词', 'vi.': '不及物动词', 'vt.': '及物动词', 'adj.': '形容词',
  'adv.': '副词', 'interj.': '感叹词', 'prep.': '介词', 'pron.': '代词',
  'conj.': '连词', 'phrase': '短语', 'phr. v.': '动词短语', 'idiom': '习语'
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`;
}

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);
}

function readList(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function storeList(key, values) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Keep the current session usable when storage is blocked.
  }
}

const $ = id => document.getElementById(id);
const queryInput = $('query');
const detail = $('detail');
const results = $('results');
const settings = $('settings-dialog');
const mediaSmall = matchMedia('(max-width: 660px)');

const state = {
  view: 'dictionary',
  query: DEFAULT_QUERY,
  entries: [],
  total: 0,
  status: 'loading',
  source: null,
  selection: null,
  savedSelection: null,
  saved: readList(SAVED_KEY).filter(item => typeof item?.id === 'string' && Array.isArray(item.meanings)),
  recent: readList(RECENT_KEY).filter(item => typeof item === 'string').slice(0, 6),
  error: '',
  search: null,
  searched: false
};

let toastTimer;

function toast(message) {
  const toastElement = $('toast');
  toastElement.textContent = message;
  toastElement.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastElement.hidden = true; }, 2800);
}

function showingSaved() {
  return state.view === 'saved';
}

function visibleEntries() {
  return showingSaved() ? state.saved : state.entries;
}

function activeEntry() {
  const currentId = showingSaved() ? state.savedSelection : state.selection;
  const entries = visibleEntries();
  return entries.find(entry => entry.id === currentId) ?? entries[0];
}

function syncSearchInput() {
  $('clear-query').hidden = queryInput.value.length === 0;
}

function updateNav() {
  for (const button of document.querySelectorAll('.nav-button')) {
    const current = button.dataset.action === state.view;
    button.classList.toggle('is-current', current);
    if (current) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('saved-count').textContent = state.saved.length;
  $('saved-count').hidden = state.saved.length === 0;
}

function renderResults(entry) {
  const items = visibleEntries();
  const total = showingSaved() ? items.length : state.total;
  const loading = !showingSaved() && state.status === 'loading';
  const displayCount = total > items.length ? `${items.length} / ${total}` : total;
  $('results-heading').textContent = showingSaved() ? '已收藏' : '搜索结果';
  $('result-count').textContent = loading ? '查询中' : `${displayCount} 个词条`;
  results.setAttribute('aria-busy', String(loading));

  if (!items.length) {
    const message = loading ? '正在查询词库…' : showingSaved() ? '还没有收藏词条。' : '没有可显示的词条。';
    $('result-list').innerHTML = `<p class="list-status">${message}</p>`;
    return;
  }

  $('result-list').innerHTML = items.map(item => {
    const current = entry?.id === item.id;
    const shortPos = item.meanings[0]?.pos ?? '';
    const phonetic = item.phonetic ? `<span class="result-reading">/${escapeHtml(item.phonetic)}/</span>` : '';
    return `<button class="result-button${current ? ' is-selected' : ''}" type="button" data-action="select" data-id="${escapeHtml(item.id)}" aria-current="${current}" aria-controls="detail">
      <span class="result-symbol">${icon('book')}</span>
      <span>
        <span class="result-title"><strong class="result-word" lang="en">${escapeHtml(item.word)}</strong>${phonetic}</span>
        <span class="result-gloss">${escapeHtml(shortPos)} ${escapeHtml(item.meanings[0]?.zh)}</span>
      </span>
      <span class="row-arrow">${icon('chevron')}</span>
    </button>`;
  }).join('');
}

function renderRelated(entry) {
  const related = entry?.related ?? [];
  $('related').hidden = related.length === 0;
  $('related-list').innerHTML = related.map(item => `<button class="related-button" type="button" data-action="lookup" data-query="${escapeHtml(item.word)}">
      <span><span class="related-title"><strong lang="en">${escapeHtml(item.word)}</strong></span>
      ${item.zh ? `<span class="related-gloss">${escapeHtml(item.zh)}</span>` : ''}</span>
      <span class="row-arrow">${icon('chevron')}</span>
    </button>`).join('');
}

function renderRecent() {
  $('recent').hidden = showingSaved() || state.recent.length === 0;
  $('recent-list').innerHTML = state.recent.map(query => `<button type="button" data-action="lookup" data-query="${escapeHtml(query)}">${escapeHtml(query)}</button>`).join('');
}

function emptyDetail() {
  if (showingSaved()) {
    return ['bookmark', '收藏常用词语', '在词条详情里点按收藏图标，即可在这里复习。', 'dictionary', '去查词'];
  }
  switch (state.status) {
    case 'loading':
      return ['search', '正在查询', '词库未命中时，会尝试生成英语释义。'];
    case 'ai_unconfigured':
      return ['sparkles', '本地词库没有这个词条', '配置 DeepSeek 后，可以生成释义、音标和例句。', 'settings', '打开 DeepSeek 设置'];
    case 'error':
      return ['search', '查询未完成', state.error, 'retry', '重试'];
    default:
      return ['book', '没有找到词条', '请检查拼写，或试试更短的搜索词。'];
  }
}

function iconButton(action, label, name, attributes = '', extraClass = '') {
  return `<button class="icon-button ${extraClass}" type="button" data-action="${action}" aria-label="${label}" title="${label}" ${attributes}>${icon(name)}</button>`;
}

function sourceBadge(entry) {
  if (entry.origin === 'local') {
    const title = entry.corpus === 'ecdict' ? 'ECDICT 词库' : '内置双语词条';
    return `<span class="source-label" title="${title}">${icon('database')}本地词库</span>`;
  }
  const cached = !showingSaved() && state.source === 'cache';
  return `<span class="source-label is-ai">${icon('sparkles')}${cached ? 'AI 缓存' : 'DeepSeek 生成'}</span>`;
}

function renderMeanings(entry) {
  return `<section class="entry-section" aria-labelledby="meaning-heading">
    <h3 class="section-title" id="meaning-heading">${icon('book')}释义</h3>
    <ol class="meaning-list">${entry.meanings.map(meaning => `<li class="meaning">
      <p class="meaning-zh"><span class="language-tag">${escapeHtml(meaning.pos || '中')}</span><span>${escapeHtml(meaning.zh)}</span></p>
      ${meaning.en ? `<p class="meaning-en"><span class="language-tag">英</span><span lang="en">${escapeHtml(meaning.en)}</span></p>` : ''}
    </li>`).join('')}</ol>
  </section>`;
}

function renderEnglish(entry) {
  if (!entry.english.length) return '';
  return `<section class="entry-section" aria-labelledby="english-heading">
    <h3 class="section-title" id="english-heading">${icon('layers')}英文释义</h3>
    <ol class="english-list" lang="en">${entry.english.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ol>
  </section>`;
}

function renderExamples(entry) {
  if (!entry.examples.length) return '';
  return `<section class="entry-section" aria-labelledby="examples-heading">
    <h3 class="section-title" id="examples-heading">${icon('quote')}双语例句</h3>
    <ol class="example-list">${entry.examples.map(example => `<li class="example">
      <div><p class="example-en" lang="en">${escapeHtml(example.en)}</p><p class="example-zh">${escapeHtml(example.zh)}</p></div>
      ${iconButton('speak', '播放例句', 'speaker', `data-speech="${escapeHtml(example.en)}"`)}
    </li>`).join('')}</ol>
  </section>`;
}

function renderDetail(entry) {
  if (!entry) {
    const [symbol, heading, message, action, button] = emptyDetail();
    detail.innerHTML = `<div class="detail-placeholder">
      <span class="placeholder-icon">${icon(symbol)}</span>
      <h2>${heading}</h2><p>${escapeHtml(message)}</p>
      ${action ? `<button class="primary-button" type="button" data-action="${action}">${button}</button>` : ''}
    </div>`;
    return;
  }

  const saved = state.saved.some(item => item.id === entry.id);
  const pos = entry.pos.split(' / ').map(tag => posLabels[tag] ?? tag).filter(Boolean).join(' / ');
  const phonetic = entry.phonetic ? `<p class="reading"><span class="phonetic" aria-label="音标">/${escapeHtml(entry.phonetic)}/</span></p>` : '';
  detail.innerHTML = `<header class="entry-header">
    <div class="entry-top">
      <div class="entry-meta">${pos ? `<span class="pos-label">${escapeHtml(pos)}</span>` : ''}${sourceBadge(entry)}</div>
      <div class="entry-actions">
        ${iconButton('speak', '播放发音', 'speaker', `data-speech="${escapeHtml(entry.word)}"`, 'play-button')}
        ${iconButton('bookmark', saved ? '取消收藏' : '收藏词条', 'bookmark', `aria-pressed="${saved}"`)}
        ${iconButton('share', '复制词条链接', 'link')}
      </div>
    </div>
    <h2 class="headword" lang="en">${escapeHtml(entry.word)}</h2>
    ${phonetic}
  </header>
  <div class="entry-content">
    ${renderMeanings(entry)}
    ${renderEnglish(entry)}
    ${renderExamples(entry)}
    ${entry.origin === 'ai' ? '<p class="ai-note">AI 生成内容可能有误，建议结合上下文核对。</p>' : ''}
  </div>`;
}

function render() {
  const entry = activeEntry();
  $('hero').hidden = showingSaved();
  $('saved-intro').hidden = !showingSaved();
  updateNav();
  renderResults(entry);
  renderDetail(entry);
  renderRelated(entry);
  renderRecent();
}

function setRoute(method) {
  if (!method) return;
  const url = new URL(location.href);
  if (showingSaved()) {
    url.searchParams.set('view', 'saved');
    url.searchParams.delete('q');
    url.searchParams.delete('entry');
  } else {
    url.searchParams.delete('view');
    url.searchParams.set('q', state.query);
    if (state.selection) url.searchParams.set('entry', state.selection);
    else url.searchParams.delete('entry');
  }
  if (url.href !== location.href) history[method](null, '', url);
}

function remember(query) {
  state.recent = [query, ...state.recent.filter(item => item.toLowerCase() !== query.toLowerCase())].slice(0, 6);
  storeList(RECENT_KEY, state.recent);
}

async function lookup(raw, { route = 'pushState', wanted = null, record = true, scroll = false } = {}) {
  const query = raw.trim();
  if (!query || [...query].length > 80 || !/[\p{L}\p{N}]/u.test(query)) {
    toast('请输入 1–80 个字符的词语。');
    queryInput.focus();
    return;
  }
  state.search?.abort();
  const controller = new AbortController();
  state.search = controller;
  state.searched = true;
  state.view = 'dictionary';
  state.query = query;
  state.source = null;
  state.selection = wanted;
  state.entries = [];
  state.total = 0;
  state.status = 'loading';
  queryInput.value = query;
  syncSearchInput();
  if (record) remember(query);
  setRoute(route);
  render();

  try {
    const response = await fetch('/api/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: controller.signal
    });
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) throw new Error(data.message || '暂时无法完成查询。');
    state.entries = data.entries;
    state.total = data.total;
    state.source = data.source;
    state.status = data.status;
    const entry = state.entries.find(item => item.id === wanted) ?? state.entries[0];
    state.selection = entry?.id ?? null;
    $('announcement').textContent = entry ? `找到 ${state.total} 个词条。当前显示 ${entry.word}。` : '没有找到词条。';
  } catch (error) {
    if (controller.signal.aborted) return;
    state.status = 'error';
    state.error = error instanceof TypeError ? '无法连接词典服务，请检查连接后重试。' : error.message;
    $('announcement').textContent = '查询未完成。';
  }
  if (!showingSaved() && route) setRoute('replaceState');
  render();
  if (!showingSaved() && scroll && mediaSmall.matches) results.scrollIntoView({ block: 'start' });
}

function showSaved(route = 'pushState') {
  state.view = 'saved';
  setRoute(route);
  render();
  window.scrollTo({ top: 0 });
}

function showDictionary(route = 'pushState') {
  if (!state.searched) {
    lookup(DEFAULT_QUERY, { route, record: false });
    return;
  }
  state.view = 'dictionary';
  setRoute(route);
  render();
  window.scrollTo({ top: 0 });
}

function select(id) {
  if (!visibleEntries().some(entry => entry.id === id)) return;
  if (showingSaved()) state.savedSelection = id;
  else state.selection = id;
  setRoute('replaceState');
  render();
  if (mediaSmall.matches) {
    detail.focus({ preventScroll: true });
    detail.scrollIntoView({ block: 'start' });
  } else {
    document.querySelector(`.result-button[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }
}

function toggleBookmark() {
  const entry = activeEntry();
  if (!entry) return;
  const alreadySaved = state.saved.some(item => item.id === entry.id);
  state.saved = alreadySaved
    ? state.saved.filter(item => item.id !== entry.id)
    : [{ ...entry, lookupQuery: state.query }, ...state.saved];
  storeList(SAVED_KEY, state.saved);
  render();
  detail.querySelector('[data-action="bookmark"]')?.focus({ preventScroll: true });
  toast(alreadySaved ? '已移出生词本' : '已加入生词本');
}

function speak(text) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    toast('当前浏览器不支持语音播放。');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  const voice = voices.find(item => item.lang === 'en-US') ?? voices.find(item => /^en\b/i.test(item.lang));
  if (voices.length && !voice) {
    toast('未找到英语语音，请在系统设置中启用。');
    return;
  }
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? 'en-US';
  utterance.rate = 0.9;
  utterance.onerror = event => {
    if (!['canceled', 'interrupted'].includes(event.error)) toast('发音暂时不可用，请检查浏览器的英语语音设置。');
  };
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

async function shareEntry() {
  const entry = activeEntry();
  if (!entry) return;
  const url = new URL(location.pathname, location.origin);
  const query = showingSaved() ? entry.lookupQuery : state.query;
  url.searchParams.set('q', entry.origin === 'ai' ? query || entry.word : entry.word);
  url.searchParams.set('entry', entry.id);
  try {
    await navigator.clipboard.writeText(url.href);
    toast('已复制词条链接');
  } catch {
    toast('未能复制链接，请检查浏览器的剪贴板权限。');
  }
}

function restoreRoute() {
  const params = new URLSearchParams(location.search);
  if (params.get('view') === 'saved') {
    showSaved(null);
    return;
  }
  const query = params.get('q')?.trim();
  const valid = query && [...query].length <= 80 && /[\p{L}\p{N}]/u.test(query);
  lookup(valid ? query : DEFAULT_QUERY, { route: null, wanted: params.get('entry'), record: false });
}

async function loadStatus() {
  try {
    const response = await fetch('/api/info');
    if (!response.ok) throw new Error('Unavailable');
    const data = await response.json();
    $('dictionary-size').textContent = `本地词库 · ${data.entries.toLocaleString('zh-CN')} 个词条`;
    $('ai-status').textContent = data.aiConfigured ? '已配置 API 密钥' : '尚未配置 API 密钥';
    $('ai-status').classList.toggle('is-connected', data.aiConfigured);
  } catch {
    $('ai-status').textContent = '暂时无法读取服务状态。';
  }
}

document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
queryInput.addEventListener('input', syncSearchInput);
$('search-form').addEventListener('submit', event => {
  event.preventDefault();
  lookup(queryInput.value, { scroll: true });
});
document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  if (control.matches('a')) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  }
  switch (control.dataset.action) {
    case 'dictionary': showDictionary(); break;
    case 'saved': showSaved(); break;
    case 'settings': settings.showModal(); break;
    case 'lookup': lookup(control.dataset.query, { scroll: true }); break;
    case 'select': select(control.dataset.id); break;
    case 'speak': speak(control.dataset.speech); break;
    case 'bookmark': toggleBookmark(); break;
    case 'share': shareEntry(); break;
    case 'retry': lookup(state.query, { route: 'replaceState', record: false }); break;
    case 'clear':
      queryInput.value = '';
      syncSearchInput();
      queryInput.focus();
      break;
    case 'clear-history':
      state.recent = [];
      storeList(RECENT_KEY, state.recent);
      renderRecent();
      toast('已清除查询记录');
      break;
  }
});
document.addEventListener('keydown', event => {
  if (event.isComposing || settings.open || showingSaved()) return;
  const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
  const slash = event.key === '/' && !event.target.closest('input, textarea, [contenteditable]');
  if (shortcut || slash) {
    event.preventDefault();
    queryInput.focus();
    queryInput.select();
  }
});
window.addEventListener('popstate', restoreRoute);

loadStatus();
restoreRoute();
