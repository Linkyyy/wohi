import { playClip, playSpeech, playUtterance, stopVoice } from './voice.js';
import { readingLabel, restorePitch } from './pitch.js';
import { hasChinese, restoreExamples } from './examples.js';
import { connectAccount } from './account.js';
import { createFavorites, DEFAULT_FOLDER, exampleFavorite, exampleId, FAVORITES_KEY, filterSavedEntries } from './favorites.js';
import { connectFavoritesTransfer } from './favorites-transfer.js';
import { connectPractice, practiceMenu } from './practice.js';
import { connectSearchBox, searchBox, validatedQuery } from './search-box.js';
import {
  bookmarkButton, bookmarkLabel, dictionaryLanguage, DICTIONARIES, escapeHtml, homePath, icon, iconButton,
  renderCandidate, renderEntry, renderSavedCandidate, renderSavedExample, renderSavedRow, renderVerbDialog, resultPath
} from './ui.js';

const RECENT_KEYS = { en: 'lexicon.recent.v1', ja: 'woji.recent.ja.v1' };
const LANGUAGE_KEY = 'woji.dictionary-language.v1';
const $ = id => document.getElementById(id);
const app = $('app');
const settings = $('settings-dialog');
const libraryDialog = $('library-dialog');
const verbDialog = $('verb-dialog');
const accountDialog = $('account-dialog');
const practiceDialog = $('practice-dialog');
const transferDialog = $('transfer-dialog');
const mobileLayout = matchMedia('(max-width: 640px)');
const splitLayout = matchMedia('(min-width: 900px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const themes = globalThis.wojiTheme;

let storage;
try {
  storage = localStorage;
} catch {
  storage = null;
}
const recent = { en: readRecent('en'), ja: readRecent('ja') };
const counts = new Map();
let preferredLanguage = readLanguage();
let language = preferredLanguage;
let storageProblem = false;
const guestFavorites = createFavorites(storage, () => { storageProblem = true; });
let favorites = guestFavorites;

let page = 'home';
let folderId = DEFAULT_FOLDER;
let favoriteFilter = 'all';
let result = null;
let lookupRequest;
let disconnectSearch;
let modal;
let toastTimer;
const folderPositions = new Map();

function readLanguage() {
  try {
    return dictionaryLanguage(storage?.getItem(LANGUAGE_KEY));
  } catch {
    return 'en';
  }
}

function readRecent(selectedLanguage) {
  try {
    const data = JSON.parse(storage?.getItem(RECENT_KEYS[selectedLanguage]) ?? '[]');
    return Array.isArray(data) ? data.filter(item => typeof item === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecent(selectedLanguage) {
  try {
    storage?.setItem(RECENT_KEYS[selectedLanguage], JSON.stringify(recent[selectedLanguage]));
  } catch {
    // Query history can still be used in the current session.
  }
}

function remember(query, selectedLanguage) {
  if (!query) return;
  recent[selectedLanguage] = [query, ...recent[selectedLanguage].filter(item => item.toLowerCase() !== query.toLowerCase())].slice(0, 6);
  saveRecent(selectedLanguage);
}

function toast(message) {
  const element = $('toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 2800);
}

function favoriteToast(message) {
  toast(storageProblem ? message + '。浏览器存储不可用，本次更改仅保留在当前会话。' : message);
}

function updateNav() {
  const current = page === 'favorites' ? 'favorites-nav' : 'search-nav';
  for (const id of ['search-nav', 'favorites-nav']) {
    if (id === current) $(id).setAttribute('aria-current', 'page');
    else $(id).removeAttribute('aria-current');
  }
  const count = favorites.count();
  $('saved-count').textContent = count;
  $('saved-count').hidden = count === 0;
  $('search-nav').href = homePath(language);
}

function folderPath(id = DEFAULT_FOLDER) {
  return id === DEFAULT_FOLDER ? '/favorites' : '/favorites?' + new URLSearchParams({ folder: id });
}

function navigate(href, { replace = false, record = true } = {}) {
  const url = new URL(href, location.href);
  let restore = 0;
  if (mobileLayout.matches) {
    if (page === 'favorites' && url.pathname === '/results' && url.searchParams.get('folder') === folderId) {
      folderPositions.set(folderId, window.scrollY);
    }
    const sourceFolder = new URLSearchParams(location.search).get('folder');
    if (page === 'results' && url.pathname === '/favorites' && sourceFolder === (url.searchParams.get('folder') || DEFAULT_FOLDER)) {
      restore = folderPositions.get(sourceFolder) ?? 0;
    }
  }
  if (url.pathname === '/results' && !url.searchParams.has('folder') && record) {
    remember(validatedQuery(url.searchParams.get('q')), dictionaryLanguage(url.searchParams.get('lang')));
  }
  if (url.href !== location.href) {
    if (result?.folderId) rememberSavedView();
    const fromSaved = result?.folderId && url.pathname === '/results' && url.searchParams.get('folder') === folderId;
    history[replace ? 'replaceState' : 'pushState'](fromSaved ? { fromSaved: true } : null, '', url);
  }
  renderRoute();
  window.scrollTo(0, restore);
  app.focus({ preventScroll: true });
}

function openMobileSearch() {
  if (page !== 'home' || !mobileLayout.matches || document.body.dataset.searchActive === 'true') return;
  const form = app.querySelector('.home-search .search-box');
  const origin = form.getBoundingClientRect();
  document.body.dataset.searchActive = 'true';
  const destination = form.getBoundingClientRect();
  if (!reducedMotion.matches && form.animate && destination.width) {
    form.animate([
      { transform: `translate(${origin.left - destination.left}px, ${origin.top - destination.top}px) scale(${origin.width / destination.width}, ${origin.height / destination.height})` },
      { transform: 'none' }
    ], { duration: 320, easing: 'cubic-bezier(.22,.75,.28,1)' });
  }
}

function closeMobileSearch() {
  if (document.body.dataset.searchActive !== 'true') return;
  document.body.removeAttribute('data-search-active');
  app.focus({ preventScroll: true });
}

function updateVisualViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const inset = viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - viewport.height - viewport.offsetTop));
  const height = viewport.scale > 1.01 ? innerHeight : Math.round(viewport.height);
  document.documentElement.style.setProperty('--keyboard-inset', `${inset}px`);
  document.documentElement.style.setProperty('--visual-height', `${height}px`);
  document.documentElement.style.setProperty('--visual-top', `${viewport.scale > 1.01 ? 0 : viewport.offsetTop}px`);
  document.body.dataset.keyboard = inset > 80 ? 'open' : 'closed';
}

mobileLayout.addEventListener('change', closeMobileSearch);
splitLayout.addEventListener('change', () => {
  if (page !== 'favorites') return;
  stopVoice();
  if (verbDialog.open) verbDialog.close();
  renderFavorites();
});
window.visualViewport?.addEventListener('resize', updateVisualViewport);
window.visualViewport?.addEventListener('scroll', updateVisualViewport);
updateVisualViewport();

function initialRoute() {
  const url = new URL(location.href);
  if (url.pathname === '/') {
    let destination;
    if (url.searchParams.get('view') === 'saved') destination = '/favorites';
    else if (url.searchParams.has('q')) destination = resultPath(url.searchParams.get('q'), {
      entryId: url.searchParams.get('entry'), language: dictionaryLanguage(url.searchParams.get('lang'))
    });
    if (destination) {
      history.replaceState(null, '', destination);
      return new URL(location.href);
    }
  }
  return url;
}

function bindSearch() {
  disconnectSearch = connectSearchBox(app.querySelector('.search-field'), {
    language,
    onLookup: (query, entryId) => navigate(resultPath(query, { entryId, language })),
    onInvalid: () => toast('请输入 1–80 个字符的词语。'),
    onFocus: openMobileSearch,
    onExit: closeMobileSearch
  });
}

function termLink(query) {
  return `<a class="chip" href="${escapeHtml(resultPath(query, { language }))}" data-nav>${escapeHtml(query)}</a>`;
}

function renderHome() {
  const dictionary = DICTIONARIES[language];
  const history = recent[language];
  document.title = 'Wohi';
  app.innerHTML = `<section class="home-page" aria-labelledby="home-heading">
    <div class="home-search">
      <nav class="language-switch" aria-label="词库语言">
        ${Object.entries(DICTIONARIES).map(([code, entry]) =>
          `<a href="${homePath(code)}" data-nav ${code === language ? 'aria-current="page"' : ''}>${entry.label}</a>`
        ).join('')}
      </nav>
      <h1 id="home-heading"><span class="home-wordmark" lang="en" aria-hidden="true">Wohi</span>${dictionary.heading}</h1>
      <p class="home-intro">${dictionary.hint}</p>
      ${searchBox('', language, { mobileTools: `
        <button class="mobile-search-cancel" type="button" data-search-exit>${icon('arrow-left')}取消</button>
        <section class="mobile-search-starters" aria-label="${history.length ? '最近查询' : '试试这些词'}">
          <h2>${history.length ? '最近查询' : '试试这些词'}</h2>
          <div class="word-chips">${(history.length ? history : dictionary.samples).map(termLink).join('')}</div>
        </section>` })}
      <div class="home-samples"><span>试试</span><div class="word-chips">${dictionary.samples.map(termLink).join('')}</div></div>
    </div>
    ${history.length ? `<section class="recent-searches" aria-labelledby="recent-heading">
      <div class="section-bar"><h2 id="recent-heading">${icon('history')}最近查询</h2>
        <button class="text-button" type="button" data-action="clear-history">清除</button></div>
      <div class="word-chips">${history.map(termLink).join('')}</div>
    </section>` : ''}
  </section>`;
  bindSearch();
}

function placeholder(symbol, heading, description, action, label) {
  return `<div class="empty-state">
    <div class="empty-icon">${icon(symbol)}</div>
    <h2>${heading}</h2><p>${escapeHtml(description)}</p>
    ${action ? `<button type="button" class="button secondary-button" data-action="${action}">${label}</button>` : ''}
  </div>`;
}

function activeEntry() {
  return result?.entries.find(entry => entry.id === result.selected) ?? result?.entries[0];
}

function renderDetail(entry) {
  const saved = favorites.memberships(entry.id).length > 0;
  if ($('mobile-bookmark')) $('mobile-bookmark').innerHTML = bookmarkButton(saved);
  const region = $('entry-region');
  region.innerHTML = entry.kind === 'example'
    ? renderSavedExample(entry, folderId) : renderEntry(entry, result.source, saved);
  updateExampleBookmarks(entry);
}

async function restoreSavedExamples(entry) {
  if (!entry.examples?.some(example => !hasChinese(example))) return;
  const view = result;
  const examples = await restoreExamples(entry.examples, dictionaryLanguage(entry.language));
  if (view !== result || examples === entry.examples) return;
  entry.examples = examples;
  if (activeEntry() === entry) renderDetail(entry);
}

function displayEntry(entry) {
  renderDetail(entry);
  const region = $('entry-region');
  region.scrollTop = 0;
  if (page === 'favorites') {
    const position = result.entries.indexOf(entry) + 1;
    result.query = entry.kind === 'example'
      ? (entry.lookupQuery || entry.sourceWord || '').slice(0, 180) : entry.lookupQuery || entry.word;
    $('saved-position').textContent = `${position} / ${result.total}`;
    $('announcement').textContent = `第 ${position} 条收藏，${entry.word}。`;
    restoreSavedExamples(entry);
    return;
  }
  document.title = `${entry.word} · Wohi`;
  $('announcement').textContent = `找到 ${result.total} 个词条，当前显示 ${entry.word}。`;
}

function selectCandidate(id) {
  const entry = result?.entries.find(item => item.id === id);
  if (!entry || entry === activeEntry()) return;
  stopVoice();
  result.selected = entry.id;
  if (page === 'favorites') {
    rememberSavedView();
  } else {
    const url = new URL(location.href);
    url.searchParams.set('entry', entry.id);
    history.replaceState(history.state, '', url);
    $('result-candidates').value = entry.id;
  }
  const list = $('candidate-list');
  list.querySelector('[aria-current="true"]')?.setAttribute('aria-current', 'false');
  list.children[result.entries.indexOf(entry)].querySelector('.candidate').setAttribute('aria-current', 'true');
  displayEntry(entry);
}

function displayResults() {
  const toolbar = $('result-toolbar');
  const region = $('entry-region');
  const entry = activeEntry();
  const mobileBookmark = $('mobile-bookmark');
  toolbar.hidden = result.entries.length < 2;
  mobileBookmark.hidden = !entry;
  $('candidate-panel').hidden = !entry;
  if (entry) {
    const limited = result.total > result.entries.length;
    const count = `共 ${result.total} 个词条${limited ? ` · 显示前 ${result.entries.length} 个` : ''}`;
    $('candidate-count').textContent = count;
    const list = $('candidate-list');
    list.innerHTML = result.entries.map(item => renderCandidate(item, item === entry)).join('');
    list.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    toolbar.innerHTML = `<span>${count}</span>
      <label class="candidate-picker"><span>候选词</span>
        <span class="select-wrap"><select id="result-candidates" aria-label="选择候选词">${result.entries.map(item => `<option value="${escapeHtml(item.id)}" ${item.id === entry.id ? 'selected' : ''}>${escapeHtml(item.word)}${item.readings?.[0] ? `（${escapeHtml(readingLabel(item, item.readings[0]))}）` : ''}</option>`).join('')}</select>${icon('down')}</span>
      </label>`;
    displayEntry(entry);
    return;
  }
  if (!['loading', 'invalid'].includes(result.status)) {
    $('announcement').textContent = result.status === 'error' ? '查询未完成。' : '没有找到词条。';
  }
  region.innerHTML = (() => {
    switch (result.status) {
      case 'loading':
        return placeholder('search', '正在查询', '正在查找释义与例句。');
      case 'error':
        return placeholder('search', '查询未完成', result.error, 'retry', '重试');
      case 'invalid':
        return placeholder('search', '开始查词', `${DICTIONARIES[language].input}。`, 'focus-search', '输入词语');
      default:
        return placeholder('book', '没有找到词条', '请检查拼写，或试试更短的搜索词。', 'focus-search', '修改搜索词');
    }
  })();
}

async function renderResults(url) {
  const query = validatedQuery(url.searchParams.get('q'));
  const selected = url.searchParams.get('entry');
  const fromFolder = url.searchParams.get('folder');
  document.title = query ? `${query} · Wohi` : '查询结果 · Wohi';
  app.innerHTML = `<section class="results-page split-page" data-language="${language}" aria-label="查询结果">
    <a class="back-link" href="${escapeHtml(fromFolder ? folderPath(fromFolder) : homePath(language))}" data-nav>
      ${icon('arrow-left')}<span class="back-destination">${fromFolder ? '生词本' : '首页'}</span><span class="back-mobile">返回</span>
    </a>
    <div class="results-dock split-dock">
      <div class="results-search">
        ${searchBox(query, language, { compact: true })}
      </div>
      <div id="result-toolbar" class="result-toolbar" hidden></div>
      <nav id="candidate-panel" aria-labelledby="candidate-heading" hidden>
        <div class="candidate-header">
          <h2 id="candidate-heading">候选词</h2><span id="candidate-count"></span>
        </div>
        <ul id="candidate-list"></ul>
      </nav>
    </div>
    <div id="entry-region" aria-busy="true"></div>
    <div id="mobile-bookmark" class="mobile-bookmark" hidden></div>
  </section>`;
  bindSearch();

  const savedEntry = fromFolder && selected ? favorites.entry(selected) : null;
  // A saved sentence can point to a different reading of an already saved word.
  const snapshot = savedEntry?.kind !== 'example' && (!savedEntry?.lookupQuery || savedEntry.lookupQuery === query)
    ? savedEntry : null;
  result = {
    query,
    selected,
    status: snapshot ? 'ok' : query ? 'loading' : 'invalid',
    entries: snapshot ? [snapshot] : [],
    total: snapshot ? 1 : 0,
    source: snapshot ? 'saved' : null
  };
  displayResults();
  if (snapshot?.language === 'ja' && !snapshot.pitchAccents) {
    const savedResult = result;
    const updated = await restorePitch([snapshot]);
    if (result !== savedResult) return;
    if (updated) displayResults();
  }
  if (snapshot || !query) {
    const savedResult = result;
    if (snapshot) await restoreSavedExamples(snapshot);
    if (result !== savedResult) return;
    $('entry-region').setAttribute('aria-busy', 'false');
    return;
  }

  const controller = new AbortController();
  lookupRequest = controller;
  try {
    const response = await fetch('/api/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, lang: language }),
      signal: controller.signal
    });
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) throw new Error(data.message || '暂时无法完成查询。');
    Object.assign(result, data);
  } catch (error) {
    if (controller.signal.aborted) return;
    result.status = 'error';
    result.error = error instanceof TypeError ? '无法连接词典服务，请检查连接后重试。' : error.message;
  }
  $('entry-region').setAttribute('aria-busy', 'false');
  displayResults();
}

function rememberSavedView() {
  if (!result?.folderId) return;
  // Restore on reload and Back without putting private searches in the URL.
  const saved = {
    folderId, id: result.selected, filter: favoriteFilter, search: result.search,
    listTop: $('candidate-list').scrollTop
  };
  history.replaceState({ ...history.state, saved }, '');
}

function displaySavedList(items, selected, previousIndex = 0) {
  const search = $('saved-query').value;
  const entries = filterSavedEntries(items, search);
  const current = entries.find(item => item.id === selected) ?? entries[Math.min(previousIndex, entries.length - 1)];
  if (current?.id !== result?.selected) stopVoice();
  result = { folderId, items, search, entries, selected: current?.id, total: entries.length, source: 'saved' };
  $('clear-saved-search').hidden = !search;
  $('saved-matches').textContent = search.trim() ? `${entries.length} 条匹配` : '';
  const list = $('candidate-list');
  list.innerHTML = entries.map(entry => renderSavedCandidate(entry, entry === current)).join('');
  if (current) {
    displayEntry(current);
    return;
  }
  $('saved-position').textContent = '';
  $('announcement').textContent = items.length ? '没有匹配的收藏。' : '收藏夹还是空的。';
  $('entry-region').innerHTML = items.length
    ? placeholder('search', '没有匹配的收藏', '试试其他单词、假名或中文释义。', 'clear-saved-search', '清空搜索')
    : emptyFolder();
}

function emptyFolder() {
  return `<div class="empty-state">
    <div class="empty-icon">${icon('bookmark')}</div>
    <h3>收藏夹还是空的</h3><p>在词条中点「收藏」保存单词，点例句旁的星标保存例句。</p>
    <a class="button secondary-button" href="${homePath(language)}" data-nav>去查词${icon('arrow-right')}</a>
  </div>`;
}

function renderFavorites({ resetSelection = false } = {}) {
  const url = new URL(location.href);
  const folder = favorites.folder(url.searchParams.get('folder')) ?? favorites.folder(DEFAULT_FOLDER);
  const split = splitLayout.matches;
  const previous = split && result?.folderId === folder.id ? result : null;
  const stored = split && history.state?.saved?.folderId === folder.id ? history.state.saved : null;
  if (folderId !== folder.id) favoriteFilter = 'all';
  if (stored && !resetSelection) favoriteFilter = stored.filter;
  folderId = folder.id;
  const entries = favorites.entries(folderId);
  const words = entries.filter(entry => entry.kind !== 'example');
  const examples = entries.filter(entry => entry.kind === 'example');
  const mixed = words.length > 0 && examples.length > 0;
  const heading = words.length ? '单词' : examples.length ? '例句' : '收藏';
  if (!mixed) favoriteFilter = 'all';
  const visible = { all: entries, word: words, example: examples }[favoriteFilter];
  const search = previous?.search ?? stored?.search ?? '';
  const listTop = previous ? $('candidate-list').scrollTop : stored?.listTop ?? 0;
  const detailTop = $('entry-region')?.scrollTop ?? 0;
  const focusedRow = document.activeElement?.matches('.candidate');
  const inSearch = document.activeElement?.id === 'saved-query';
  const caret = inSearch ? document.activeElement.selectionStart : null;
  if (words.some(entry => entry.language === 'ja' && !entry.pitchAccents)) {
    restorePitch(words).then(updated => {
      if (updated && page === 'favorites' && folderId === folder.id) renderFavorites();
    });
  }
  document.title = '生词本 · Wohi';
  app.innerHTML = `<section class="favorites-page frame split-page" aria-labelledby="favorites-heading">
    <div class="library-layout split-dock">
    <header class="library-heading">
      <div><h1 id="favorites-heading">生词本</h1><p>${favorites.count()} 条收藏 · ${favorites.folders().length} 个收藏夹</p></div>
      <div class="library-toolbar">
        <label class="folder-switcher">${icon('folder')}<span>收藏夹</span>
          <select id="folder-select" aria-label="切换收藏夹">
            ${favorites.folders().map(item => `<option value="${escapeHtml(item.id)}" ${item.id === folderId ? 'selected' : ''}>${escapeHtml(item.name)} · ${item.entryIds.length}</option>`).join('')}
          </select>
        </label>
        <details class="collection-actions">
          <summary class="button secondary-button" aria-label="收藏管理" title="收藏管理"><span class="collection-trigger-label">管理</span>${icon('down')}${icon('more')}</summary>
          <div class="collection-menu">
            ${practiceMenu(words)}
            <button type="button" data-action="new-folder">${icon('plus')}新建收藏夹</button>
            <button type="button" data-action="rename-folder">${icon('edit')}重命名收藏夹</button>
            <button type="button" data-action="import-favorites">${icon('upload')}导入收藏</button>
            <button type="button" data-action="export-favorites" ${favorites.count() ? '' : 'disabled'}>${icon('download')}导出收藏</button>
            ${folderId === DEFAULT_FOLDER ? '' : `<button class="collection-danger" type="button" data-action="delete-folder">${icon('trash')}删除收藏夹</button>`}
          </div>
        </details>
      </div>
    </header>
      ${split ? `<div class="results-search">
        <div class="search-box" role="search">
          <span class="search-icon">${icon('search')}</span>
          <input id="saved-query" type="text" value="${escapeHtml(search)}" aria-label="搜索当前收藏夹" placeholder="搜索当前收藏夹" autocomplete="off" aria-controls="candidate-list">
          ${iconButton('clear-saved-search', '清空搜索', 'close', 'id="clear-saved-search" hidden')}
        </div>
      </div>` : ''}
      <section class="saved-panel" aria-labelledby="folder-heading">
        <div class="saved-panel-header">
          ${!split ? `<h2 id="folder-heading" tabindex="-1">${escapeHtml(folder.name)}</h2>` : mixed ? '' : `<h2>${heading}</h2>`}
          ${mixed ? `<div class="saved-filters" role="group" aria-label="筛选收藏">
            ${[['all', '全部', entries], ['word', '单词', words], ['example', '例句', examples]].map(([type, label, group]) =>
              `<button type="button" data-action="filter-favorites" data-filter="${type}" aria-pressed="${favoriteFilter === type}">${label} ${group.length}</button>`).join('')}
          </div>` : ''}
          ${split ? '<span id="saved-matches"></span>' : ''}
        </div>
        ${split ? '<ul id="candidate-list" class="saved-list"></ul>' : visible.length
          ? `<ul class="saved-list">${visible.map(entry => renderSavedRow(entry, folderId)).join('')}</ul>` : emptyFolder()}
        ${!split && visible.some(entry => entry.kind === 'example' && entry.language === 'ja') ? '<small class="voice-credit">VOICEVOX Nemo</small>' : ''}
      </section>
    </div>
    ${split ? `<div class="saved-context">${icon('folder')}<h2 id="folder-heading" tabindex="-1">${escapeHtml(folder.name)}</h2><span id="saved-position"></span></div>
    <div id="entry-region"></div>` : ''}
  </section>`;
  if (!split) {
    result = null;
    return;
  }
  const keep = previous && !resetSelection;
  const index = keep ? previous.entries.findIndex(item => item.id === previous.selected) : 0;
  const selected = resetSelection ? null : stored?.id ?? previous?.selected;
  displaySavedList(visible, selected, Math.max(0, index));
  const list = $('candidate-list');
  if (!resetSelection) list.scrollTop = listTop;
  const current = list.querySelector('[aria-current="true"]');
  if (keep && previous.selected === result.selected) $('entry-region').scrollTop = detailTop;
  current?.scrollIntoView({ block: 'nearest' });
  if (focusedRow) current?.focus({ preventScroll: true });
  if (inSearch) {
    $('saved-query').focus({ preventScroll: true });
    $('saved-query').setSelectionRange(caret, caret);
  }
}

function renderRoute() {
  stopVoice();
  document.body.removeAttribute('data-search-active');
  lookupRequest?.abort();
  disconnectSearch?.();
  disconnectSearch = null;
  if (libraryDialog.open) libraryDialog.close();
  if (verbDialog.open) verbDialog.close();
  if (settings.open) settings.close();
  if (accountDialog.open) accountDialog.close();
  if (practiceDialog.open) practiceDialog.close();
  if (transferDialog.open) transferDialog.close();
  result = null;
  $('announcement').textContent = '';
  const url = initialRoute();
  const path = url.pathname.replace(/\/$/, '');
  page = path === '/results' ? 'results' : path === '/favorites' ? 'favorites' : 'home';
  const explicit = url.searchParams.get('lang');
  if (page === 'home') {
    language = dictionaryLanguage(explicit ?? history.state?.dictionaryLanguage ?? preferredLanguage);
    history.replaceState({ ...history.state, dictionaryLanguage: language }, '', url);
    if (preferredLanguage !== language) {
      preferredLanguage = language;
      try {
        storage?.setItem(LANGUAGE_KEY, language);
      } catch {
        // Keep using the chosen dictionary until the browser is refreshed.
      }
    }
  } else {
    language = page === 'results' ? dictionaryLanguage(explicit) : preferredLanguage;
  }
  document.body.dataset.page = page;
  updateNav();
  loadStatus(language);
  if (page === 'results') renderResults(url);
  else if (page === 'favorites') renderFavorites();
  else renderHome();
}

function updateBookmark() {
  if (page === 'favorites') {
    renderFavorites();
    rememberSavedView();
    return;
  }
  const entry = activeEntry();
  if (!entry) return;
  const saved = favorites.memberships(entry.id).length > 0;
  for (const button of app.querySelectorAll('[data-action="bookmark"]')) {
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', saved ? '管理收藏' : '收藏词条');
    button.innerHTML = bookmarkLabel(saved);
  }
  updateExampleBookmarks(entry);
}

function updateExampleBookmarks(entry) {
  const lang = dictionaryLanguage(entry.language);
  for (const button of app.querySelectorAll('[data-action="bookmark-example"]')) {
    const example = entry.examples[button.dataset.index];
    const saved = Boolean(favorites.entry(exampleId(lang, example[lang])));
    const label = !saved ? '收藏例句' : favorites.folders().length > 1 ? '管理例句收藏' : '取消收藏例句';
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

async function bookmarkExample(button) {
  const entry = activeEntry();
  const example = entry?.examples?.[button.dataset.index];
  if (!example) return;
  favorites.refresh();
  const sentence = exampleFavorite(dictionaryLanguage(entry.language), example, entry);
  if (favorites.folders().length > 1) {
    chooseFolders(sentence);
    return;
  }
  const folders = favorites.entry(sentence.id) ? [] : [DEFAULT_FOLDER];
  const query = result.query;
  button.disabled = true;
  try {
    await changeFavorites('save', { entry: sentence, folders, query }, sentence, folders, query);
    updateNav();
    updateBookmark();
    favoriteToast(folders.length ? '例句已收藏' : '已取消收藏例句');
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

function syncPaletteOptions() {
  const current = themes.current();
  for (const option of settings.querySelectorAll('input[name="palette"]')) {
    option.checked = option.value === current;
  }
}

function openPalettePicker() {
  syncPaletteOptions();
  settings.showModal();
  settings.querySelector('input:checked')?.focus();
}

function dialogHeader(title) {
  return `<header class="dialog-header"><h2 id="library-dialog-title">${title}</h2>
    ${iconButton('close-dialog', '关闭', 'close')}</header>`;
}

function cancelButton() {
  return '<button class="button secondary-button" data-action="close-dialog" type="button">取消</button>';
}

function renderLibraryDialog() {
  if (modal.kind === 'choose') {
    libraryDialog.innerHTML = `${dialogHeader('收藏到收藏夹')}
      <div class="dialog-content">
        <p class="${modal.entry.kind === 'example' ? 'dialog-example' : 'dialog-word'}" lang="${dictionaryLanguage(modal.entry.language)}">${escapeHtml(modal.entry.word)}</p>
        <form id="membership-form" data-dialog-form="membership">
          <fieldset class="folder-options">
            <legend class="visually-hidden">选择收藏夹</legend>
            ${favorites.folders().map(item => `<label class="folder-option">
              <input type="checkbox" value="${escapeHtml(item.id)}" ${modal.selected.has(item.id) ? 'checked' : ''}>
              ${icon('folder')}<span>${escapeHtml(item.name)}</span><small>${item.entryIds.length}</small>
            </label>`).join('')}
          </fieldset>
        </form>
        ${modal.creating ? `<form class="inline-folder-form" data-dialog-form="inline-folder">
          <input class="name-input" name="folder-name" aria-label="新收藏夹名称" placeholder="收藏夹名称" maxlength="32" required>
          <button class="button secondary-button" type="submit">创建</button>
        </form>` : `<button class="text-button inline-folder-trigger" data-action="inline-folder" type="button">${icon('plus')}新建收藏夹</button>`}
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="dialog-footer">${cancelButton()}<button class="primary-button" type="submit" form="membership-form">保存收藏</button></div>`;
    return;
  }
  const current = favorites.folder(modal.id);
  if (modal.kind === 'delete') {
    libraryDialog.innerHTML = `${dialogHeader('删除收藏夹')}
      <form data-dialog-form="delete">
        <div class="dialog-content"><p>删除「${escapeHtml(current?.name)}」后，只在这个收藏夹里的内容会移到「${escapeHtml(favorites.folder(DEFAULT_FOLDER).name)}」。</p></div>
        <div class="dialog-footer">${cancelButton()}<button class="button danger-button" type="submit">删除收藏夹</button></div>
      </form>`;
    return;
  }
  const renaming = modal.kind === 'rename';
  libraryDialog.innerHTML = `${dialogHeader(renaming ? '重命名收藏夹' : '新建收藏夹')}
    <form data-dialog-form="name-folder">
      <div class="dialog-content"><label class="name-field">收藏夹名称
        <input class="name-input" name="folder-name" placeholder="例如：阅读、旅行" maxlength="32" value="${escapeHtml(renaming ? current?.name : '')}" required autofocus>
      </label><p class="form-error" role="alert" hidden></p></div>
      <div class="dialog-footer">${cancelButton()}<button class="primary-button" type="submit">${renaming ? '保存名称' : '创建收藏夹'}</button></div>
    </form>`;
}

function showLibraryDialog(state) {
  favorites.refresh();
  modal = state;
  renderLibraryDialog();
  libraryDialog.showModal();
}

function chooseFolders(entry = activeEntry()) {
  if (!entry) return;
  favorites.refresh();
  const memberships = favorites.memberships(entry.id);
  showLibraryDialog({
    kind: 'choose',
    entry,
    query: result.query,
    selected: new Set(memberships.length ? memberships : [page === 'favorites' ? folderId : DEFAULT_FOLDER]),
    creating: false
  });
}

function showDialogError(error) {
  const element = libraryDialog.querySelector('.form-error');
  if (element) {
    element.textContent = error.message;
    element.hidden = false;
  } else {
    toast(error.message);
  }
}

libraryDialog.addEventListener('change', event => {
  if (modal?.kind !== 'choose' || !event.target.matches('input[type="checkbox"]')) return;
  const checkbox = event.target;
  if (checkbox.checked) modal.selected.add(checkbox.value);
  else modal.selected.delete(checkbox.value);
});

libraryDialog.addEventListener('submit', async event => {
  const action = event.target.dataset.dialogForm;
  if (!action || !modal) return;
  event.preventDefault();
  const data = new FormData(event.target);
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    if (action === 'membership') {
      const { entry, query } = modal;
      const folders = [...modal.selected];
      await changeFavorites('save', { entry, folders, query }, entry, folders, query);
      libraryDialog.close();
      updateNav();
      updateBookmark();
      favoriteToast(modal.selected.size ? '收藏已保存' : '已移除收藏');
      return;
    }
    if (action === 'inline-folder') {
      const name = data.get('folder-name');
      const id = await changeFavorites('createFolder', { name }, name);
      if (!libraryDialog.open) return;
      modal.selected.add(id);
      modal.creating = false;
      renderLibraryDialog();
      libraryDialog.querySelector(`input[value="${CSS.escape(id)}"]`)?.focus();
      favoriteToast('已新建收藏夹');
      return;
    }
    if (action === 'delete') {
      const { id } = modal;
      await changeFavorites('deleteFolder', { id }, id);
      libraryDialog.close();
      navigate(folderPath(), { replace: true });
      favoriteToast('已删除收藏夹');
      return;
    }
    const name = data.get('folder-name');
    const renaming = modal.kind === 'rename';
    const id = renaming ? modal.id : await changeFavorites('createFolder', { name }, name);
    if (renaming) await changeFavorites('renameFolder', { id, name }, id, name);
    libraryDialog.close();
    navigate(folderPath(id), { replace: renaming });
    favoriteToast(renaming ? '名称已更新' : '已新建收藏夹');
  } catch (error) {
    showDialogError(error);
  } finally {
    if (submit) submit.disabled = false;
  }
});

function speak(text, selectedLanguage, onError, clip, button) {
  if (clip) return playClip(clip, onError, button);
  const locale = dictionaryLanguage(selectedLanguage);
  playSpeech(text, locale, onError, button, () => speakOutsideCatalog(text, locale, onError));
}

function speakOutsideCatalog(text, locale, onError) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    onError('当前浏览器不支持语音播放。');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  const { voice: preferredVoice, label } = DICTIONARIES[locale];
  const voice = voices.find(item => item.lang === preferredVoice)
    ?? voices.find(item => item.lang.toLowerCase().split('-')[0] === locale);
  if (voices.length && !voice) {
    onError(`未找到${label}语音，请在系统设置中启用。`);
    return;
  }
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? preferredVoice;
  utterance.rate = 0.9;
  utterance.onerror = event => {
    if (!['canceled', 'interrupted'].includes(event.error)) onError(`发音暂时不可用，请检查浏览器的${label}语音设置。`);
  };
  playUtterance(utterance);
}

function showVerbReading(index = 0) {
  const viewport = verbDialog.querySelector('.forms-scroll');
  viewport.querySelectorAll('.form-list').forEach((list, i) => { list.hidden = i !== index; });
  const match = viewport.querySelector('.form-list:not([hidden]) .matched-form');
  // Only scroll the list. The dictionary page should stay exactly where it was.
  viewport.scrollTop = 0;
  if (match && match.offsetTop + match.offsetHeight > viewport.clientHeight) {
    viewport.scrollTop = match.offsetTop - (viewport.clientHeight - match.offsetHeight) / 2;
  }
}

function openVerbDialog(button) {
  const entry = activeEntry();
  if (!entry) return;
  verbDialog.innerHTML = renderVerbDialog(entry);
  button.focus({ preventScroll: true });
  verbDialog.showModal();
  showVerbReading();
}

verbDialog.addEventListener('change', event => {
  if (event.target.id === 'verb-reading') showVerbReading(event.target.selectedIndex);
});

// Older browsers do not support the dialog's native light dismissal.
if (!('closedBy' in verbDialog)) {
  verbDialog.addEventListener('click', event => {
    if (event.target !== verbDialog) return;
    const { left, top, right, bottom } = verbDialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) verbDialog.close();
  });
}

// Drag only from the sheet header, leaving vertical swipes in the list for scrolling.
let sheetDrag;
verbDialog.addEventListener('pointerdown', event => {
  if (!mobileLayout.matches || !event.isPrimary || event.button !== 0 ||
    !event.target.closest('.dialog-header') || event.target.closest('button, label')) return;
  sheetDrag = { id: event.pointerId, start: event.clientY };
  verbDialog.setPointerCapture(event.pointerId);
});
verbDialog.addEventListener('pointermove', event => {
  if (sheetDrag?.id !== event.pointerId) return;
  verbDialog.style.translate = `0 ${Math.max(0, event.clientY - sheetDrag.start)}px`;
});
verbDialog.addEventListener('pointerup', event => {
  if (sheetDrag?.id === event.pointerId && event.clientY - sheetDrag.start > 72) verbDialog.close();
});
function resetSheetDrag() {
  sheetDrag = null;
  verbDialog.style.translate = '';
}
verbDialog.addEventListener('lostpointercapture', resetSheetDrag);
verbDialog.addEventListener('close', () => {
  if (verbDialog.open) return;
  stopVoice();
  resetSheetDrag();
  verbDialog.replaceChildren();
});

async function shareEntry() {
  const entry = activeEntry();
  if (!entry) return;
  const query = entry.origin === 'ai' || entry.language === 'ja'
    ? entry.lookupQuery || result.query || entry.word : entry.word;
  try {
    const path = resultPath(query, { entryId: entry.id, language: dictionaryLanguage(entry.language) });
    await navigator.clipboard.writeText(new URL(path, location.href).href);
    toast('已复制词条链接');
  } catch {
    toast('未能复制链接，请检查浏览器的剪贴板权限。');
  }
}

app.addEventListener('change', event => {
  if (event.target.id === 'folder-select') {
    navigate(folderPath(event.target.value));
    $('folder-select').focus({ preventScroll: true });
    return;
  }
  if (event.target.id === 'result-candidates') selectCandidate(event.target.value);
});

function searchSavedItems() {
  displaySavedList(result.items, result.selected);
  const list = $('candidate-list');
  list.scrollTop = 0;
  list.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  rememberSavedView();
}

app.addEventListener('input', event => {
  if (event.target.id === 'saved-query') searchSavedItems();
});

app.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.target.id === 'saved-query') {
    if (event.key === 'Escape') $('clear-saved-search').click();
    if (event.key === 'ArrowDown' || event.key === 'Enter') {
      event.preventDefault();
      $('candidate-list').querySelector('[aria-current="true"]')?.focus();
    }
    return;
  }
  const row = event.target.closest('.candidate')?.parentElement;
  if (!row || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = {
    ArrowDown: row.nextElementSibling, ArrowUp: row.previousElementSibling,
    Home: row.parentElement.firstElementChild, End: row.parentElement.lastElementChild
  }[event.key]?.querySelector('.candidate');
  if (next) {
    next.focus();
    selectCandidate(next.dataset.id);
  }
});

document.addEventListener('click', async event => {
  const collectionMenu = app.querySelector('.collection-actions[open]');
  if (collectionMenu) {
    const action = event.target.closest('.collection-menu button');
    if (action || !collectionMenu.contains(event.target)) {
      collectionMenu.open = false;
      if (action) collectionMenu.querySelector('summary').focus({ preventScroll: true });
    }
  }
  const link = event.target.closest('a[data-nav]');
  if (link && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (link.classList.contains('back-link') && history.state?.fromSaved) history.back();
    else navigate(link.href);
    return;
  }
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  switch (button.dataset.action) {
    case 'settings': openPalettePicker(); break;
    case 'select-candidate': selectCandidate(button.dataset.id); break;
    case 'bookmark': chooseFolders(); break;
    case 'bookmark-example': await bookmarkExample(button); break;
    case 'filter-favorites':
      favoriteFilter = button.dataset.filter;
      renderFavorites({ resetSelection: true });
      rememberSavedView();
      app.querySelector('.saved-filters [aria-pressed="true"]')?.focus({ preventScroll: true });
      break;
    case 'clear-saved-search':
      $('saved-query').value = '';
      searchSavedItems();
      $('saved-query').focus();
      break;
    case 'share': shareEntry(); break;
    case 'verb-forms': openVerbDialog(button); break;
    case 'speak': {
      const error = button.closest('.verb-dialog')?.querySelector('.verb-error');
      if (error) error.textContent = '';
      speak(button.dataset.speech, button.dataset.language, error ? message => { error.textContent = message; } : toast, button.dataset.clip, button);
      break;
    }
    case 'new-folder': showLibraryDialog({ kind: 'create' }); break;
    case 'practice':
      startPractice(button.dataset.mode, favorites.entries(folderId), favorites.snapshot().entries, favorites.folder(folderId).name);
      break;
    case 'import-favorites': openFavoritesTransfer('import', favorites.folder(folderId)); break;
    case 'export-favorites': openFavoritesTransfer('export', favorites.folder(folderId)); break;
    case 'rename-folder': showLibraryDialog({ kind: 'rename', id: folderId }); break;
    case 'delete-folder': showLibraryDialog({ kind: 'delete', id: folderId }); break;
    case 'close-dialog': libraryDialog.close(); break;
    case 'inline-folder':
      modal.creating = true;
      renderLibraryDialog();
      libraryDialog.querySelector('.name-input').focus();
      break;
    case 'remove-word': {
      const id = button.dataset.id;
      try {
        await changeFavorites('removeFromFolder', { id, folderId }, id, folderId);
      } catch (error) {
        toast(error.message);
        break;
      }
      if (page !== 'favorites') break;
      updateNav();
      renderFavorites();
      rememberSavedView();
      (app.querySelector('.candidate[aria-current="true"]') ?? $('folder-heading'))?.focus({ preventScroll: true });
      favoriteToast('已从此收藏夹移除');
      break;
    }
    case 'clear-history':
      recent[language] = [];
      saveRecent(language);
      app.querySelector('.recent-searches')?.remove();
      $('query')?.focus();
      toast('已清除查询记录');
      break;
    case 'focus-search':
      if (page === 'results' && mobileLayout.matches) navigate(homePath(language));
      $('query')?.focus();
      break;
    case 'retry': renderRoute(); break;
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.body.dataset.searchActive === 'true' && event.target.id !== 'query') {
    closeMobileSearch();
    return;
  }
  if (event.key === 'Escape') {
    const collectionMenu = app.querySelector('.collection-actions[open]');
    if (collectionMenu) {
      collectionMenu.open = false;
      collectionMenu.querySelector('summary').focus({ preventScroll: true });
      return;
    }
  }
  if (event.isComposing || settings.open || libraryDialog.open || accountDialog.open
    || practiceDialog.open || transferDialog.open || verbDialog.open) return;
  const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
  const slash = event.key === '/' && !event.target.closest('input, textarea, select, [contenteditable]');
  if (!shortcut && !slash) return;
  event.preventDefault();
  if ($('saved-query')) {
    $('saved-query').focus();
    $('saved-query').select();
    return;
  }
  if (page === 'favorites' || page === 'results' && mobileLayout.matches) navigate(homePath(language));
  $('query')?.focus();
  $('query')?.select();
});

window.addEventListener('storage', event => {
  if (event.key !== FAVORITES_KEY && event.key !== null) return;
  favorites.refresh();
  updateNav();
  if (page === 'favorites') renderFavorites();
  else if (page === 'results') updateBookmark();
});
window.addEventListener('popstate', renderRoute);

async function loadStatus(selectedLanguage) {
  const source = $('dictionary-source');
  source.href = DICTIONARIES[selectedLanguage].source;
  source.textContent = selectedLanguage === 'ja' ? '日汉词库来源' : '词库来源';
  const suffix = selectedLanguage === 'ja' ? ' 个日语词条' : ' 个本地词条';
  const counter = $('dictionary-size');
  const known = counts.get(selectedLanguage);
  counter.textContent = known ? known.toLocaleString('zh-CN') + suffix : DICTIONARIES[selectedLanguage].heading;
  if (known) return;
  try {
    const response = await fetch(`/api/info?${new URLSearchParams({ lang: selectedLanguage })}`);
    if (!response.ok) throw new Error('Unavailable');
    const data = await response.json();
    counts.set(selectedLanguage, data.entries);
    if (language === selectedLanguage) counter.textContent = data.entries.toLocaleString('zh-CN') + suffix;
  } catch {
    // The footer can fall back to its general dictionary label.
  }
}

document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
$('palette-options').insertAdjacentHTML('beforeend', themes.palettes.map(palette => `<label class="palette-option">
  <span class="palette-swatch" data-palette="${escapeHtml(palette.id)}" aria-hidden="true"></span>
  <span>${escapeHtml(palette.name)}</span>
  <input type="radio" name="palette" value="${escapeHtml(palette.id)}">
</label>`).join(''));
document.addEventListener('woji-theme-change', syncPaletteOptions);
settings.addEventListener('change', event => {
  if (!event.target.matches('input[name="palette"]')) return;
  if (!themes.choose(event.target.value)) toast('配色已应用。浏览器存储不可用，本次选择仅保留在当前会话。');
});
renderRoute();

const changeFavorites = connectAccount(guestFavorites, library => {
  favorites = library;
  updateNav();
  if (page === 'favorites' && !libraryDialog.open) renderFavorites();
  else if (page === 'results') updateBookmark();
}, toast);

const startPractice = connectPractice(practiceDialog, speak, toast);
const openFavoritesTransfer = connectFavoritesTransfer(transferDialog, $('favorites-print'), {
  getFavorites: () => favorites,
  getLanguage: () => preferredLanguage,
  merge: (guest, targetId) => changeFavorites('merge', { guest, folderId: targetId }, guest, targetId),
  onSuccess({ imported, added }) {
    updateNav();
    if (page === 'favorites') renderFavorites();
    favoriteToast(`已合并 ${imported} 条收藏，新增 ${added} 条`);
  }
});
