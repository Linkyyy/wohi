import { readingLabel } from './pitch.js';
import { DICTIONARIES, escapeHtml, icon } from './ui.js';

export function validatedQuery(value) {
  const query = value?.trim() ?? '';
  return query && [...query].length <= 80 && /[\p{L}\p{N}]/u.test(query) ? query : '';
}

export function searchBox(query = '', language = 'en', { mobileTools = '', compact = false } = {}) {
  const dictionary = DICTIONARIES[language];
  return `<div class="search-field">
    ${mobileTools}
    <form class="search-box" role="search" action="/results">
      ${compact
        ? `<button class="search-icon" type="submit" aria-label="搜索">${icon('search')}</button>`
        : `<span class="search-icon">${icon('search')}</span>`}
      ${language === 'ja' ? '<input type="hidden" name="lang" value="ja">' : ''}
      <input id="query" name="q" role="combobox" type="text" aria-label="${dictionary.input}" aria-autocomplete="list" aria-expanded="false" aria-controls="suggestion-list" maxlength="80" placeholder="${dictionary.placeholder}" value="${escapeHtml(query)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" required>
      <button class="clear-search icon-button" type="button" aria-label="清空搜索" ${query ? '' : 'hidden'}>${icon('close')}</button>
      ${compact ? '' : `<button class="primary-button search-submit" type="submit">搜索${icon('arrow-right')}</button>`}
    </form>
    <ul class="suggestions" id="suggestion-list" role="listbox" aria-label="候选词" hidden></ul>
    <p class="visually-hidden" data-suggestion-status role="status"></p>
  </div>`;
}

export function connectSearchBox(container, { language, onLookup, onInvalid, onFocus, onExit }) {
  const input = container.querySelector('#query');
  const list = container.querySelector('#suggestion-list');
  const clear = container.querySelector('.clear-search');
  const status = container.querySelector('[data-suggestion-status]');
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  let active = -1;
  let candidates = [];
  let controller;
  let delay;
  let composing = false;

  function dismiss() {
    clearTimeout(delay);
    controller?.abort();
    candidates = [];
    active = -1;
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    status.textContent = '';
  }

  function preview() {
    dismiss();
    clear.hidden = input.value.length === 0;
    const query = validatedQuery(input.value);
    if (!query || composing) return;
    const request = new AbortController();
    controller = request;
    delay = setTimeout(async () => {
      try {
        const response = await fetch(`/api/suggestions?${new URLSearchParams({ q: query, lang: language })}`, { signal: request.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (request.signal.aborted || input !== document.activeElement || !data.entries.length) return;
        candidates = data.entries;
        list.innerHTML = candidates.map((candidate, index) => `<li id="suggestion-${index}" role="option" data-index="${index}" aria-selected="false">
          <div class="suggestion-body">
            <p><strong lang="${language}">${escapeHtml(candidate.word)}</strong>
              ${candidate.reading ? `<span class="suggestion-phonetic" lang="ja">${escapeHtml(readingLabel(candidate))}</span>` : ''}
              ${candidate.phonetic ? `<span class="suggestion-phonetic">/${escapeHtml(candidate.phonetic)}/</span>` : ''}
            </p>
            <p class="suggestion-gloss">${escapeHtml(candidate.gloss)}</p>
          </div>
          ${icon('arrow-right')}
        </li>`).join('');
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        status.textContent = `${candidates.length} 个候选词，可用上下方向键选择。`;
      } catch {
        // Submitting a query still works when typeahead is unavailable.
      }
    }, 130);
  }

  function choose(candidate) {
    dismiss();
    // Keep the matched reading and conjugated form when selecting a Japanese suggestion.
    const query = language === 'ja' ? validatedQuery(input.value) : candidate.word;
    onLookup(query || candidate.word, candidate.id);
  }

  function move(direction) {
    if (!candidates.length) return;
    active = active === -1
      ? (direction === 1 ? 0 : candidates.length - 1)
      : (active + direction + candidates.length) % candidates.length;
    for (const [index, option] of [...list.children].entries()) {
      option.setAttribute('aria-selected', String(index === active));
    }
    const selected = list.children[active];
    input.setAttribute('aria-activedescendant', selected.id);
    selected.scrollIntoView({ block: 'nearest' });
  }

  input.addEventListener('input', preview, options);
  input.addEventListener('focus', () => {
    onFocus?.();
    // Keep the current results in view until the user edits the query.
    if (input.value !== input.defaultValue) preview();
  }, options);
  container.querySelector('[data-search-exit]')?.addEventListener('click', () => {
    dismiss();
    onExit?.();
  }, options);
  input.addEventListener('compositionstart', () => { composing = true; dismiss(); }, options);
  input.addEventListener('compositionend', () => { composing = false; preview(); }, options);
  input.addEventListener('keydown', event => {
    if (composing || event.isComposing) return;
    if (event.key === 'Escape') {
      dismiss();
      onExit?.();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (candidates.length) {
        event.preventDefault();
        move(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === 'ArrowDown') {
        preview();
      }
    }
  }, options);
  container.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    if (composing) return;
    if (active >= 0) return choose(candidates[active]);
    const query = validatedQuery(input.value);
    if (query) {
      dismiss();
      onLookup(query);
    } else {
      onInvalid();
      input.focus();
    }
  }, options);
  clear.addEventListener('click', () => {
    input.value = '';
    preview();
    input.focus();
  }, options);
  list.addEventListener('mousedown', event => event.preventDefault(), options);
  list.addEventListener('click', event => {
    const option = event.target.closest('[data-index]');
    if (option && candidates[Number(option.dataset.index)]) choose(candidates[Number(option.dataset.index)]);
  }, options);
  container.addEventListener('focusout', event => {
    if (event.relatedTarget && !container.contains(event.relatedTarget)) dismiss();
  }, options);
  document.addEventListener('pointerdown', event => {
    if (!container.contains(event.target)) dismiss();
  }, options);

  return () => { dismiss(); lifetime.abort(); };
}
