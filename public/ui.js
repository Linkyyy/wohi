const icons = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  'arrow-left': '<path d="M20 12H5m6 6-6-6 6-6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  bookmark: '<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4z"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.4-3.4 1.2 1.2 0 0 1 .9-2.1h2.2A3.5 3.5 0 0 0 21 12a9 9 0 0 0-9-9Z"/><circle cx="7.6" cy="11" r=".75" fill="currentColor"/><circle cx="10" cy="7.9" r=".75" fill="currentColor"/><circle cx="14.3" cy="7.9" r=".75" fill="currentColor"/><circle cx="17" cy="11" r=".75" fill="currentColor"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="var(--surface)"/><circle cx="15" cy="17" r="2.5" fill="var(--surface)"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7"/>',
  history: '<path d="M4 11a8 8 0 1 1 2 6m-2-6V5m0 6h6m2-4v5l3 2"/>',
  book: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a3 3 0 0 1-3-3V5a1 1 0 0 1 1-1Zm-1 13a3 3 0 0 1 3-3h12M8 8h7"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9Zm12 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
  link: '<path d="M10 13.5a3.75 3.75 0 0 0 5.3 0l3.7-3.7a3.75 3.75 0 0 0-5.3-5.3l-1.5 1.5m1.8 4.5a3.75 3.75 0 0 0-5.3 0L5 14.2a3.75 3.75 0 0 0 5.3 5.3l1.5-1.5"/>',
  sparkles: '<path d="M12 2c0 5.6 3.4 9 9 9-5.6 0-9 3.4-9 9 0-5.6-3.4-9-9-5.6 0-9-3.4-9-9Zm7 14v5m-2.5-2.5h5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="m14.5 5.5 4 4M5 19l4.5-1 10-10a2.8 2.8 0 0 0-4-4l-10 10z"/>',
  trash: '<path d="M4 7h16m-10-3h4m4 3-1 13H7L6 7m4 4v5m4-5v5"/>'
};

const posLabels = {
  'n.': '名词', 'v.': '动词', 'vi.': '不及物动词', 'vt.': '及物动词', 'adj.': '形容词',
  'adv.': '副词', 'interj.': '感叹词', 'prep.': '介词', 'pron.': '代词',
  'conj.': '连词', 'phrase': '短语', 'phr. v.': '动词短语', 'idiom': '习语'
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`;
}

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);
}

export function resultPath(query, entryId, folderId) {
  const params = new URLSearchParams({ q: query });
  if (entryId) params.set('entry', entryId);
  if (folderId) params.set('folder', folderId);
  return `/results?${params}`;
}

export function iconButton(action, label, name, attrs = '') {
  return `<button class="icon-button" type="button" data-action="${action}" aria-label="${label}" title="${label}" ${attrs}>${icon(name)}</button>`;
}

function sourceLabel(entry, source) {
  if (entry.origin === 'local') {
    const name = entry.corpus === 'ecdict' ? 'ECDICT 词库' : '内置双语词条';
    return `<span class="entry-badge" title="${name}">${icon('database')}本地词库</span>`;
  }
  return `<span class="entry-badge entry-badge-ai">${icon('sparkles')}${source === 'cache' ? 'AI 缓存' : 'DeepSeek 生成'}</span>`;
}

export function bookmarkLabel(saved) {
  return `${icon('bookmark')}<span>${saved ? '已收藏' : '收藏'}</span>`;
}

function entryMeanings(entry) {
  return `<section class="entry-section" aria-labelledby="meaning-heading">
    <h2 id="meaning-heading">释义</h2>
    <ol class="meaning-list">${entry.meanings.map(meaning => `<li class="meaning">
      <div class="meaning-zh">${meaning.pos ? `<span class="pos-tag">${escapeHtml(meaning.pos)}</span>` : ''}<span>${escapeHtml(meaning.zh)}</span></div>
      ${meaning.en ? `<p class="meaning-en" lang="en">${escapeHtml(meaning.en)}</p>` : ''}
    </li>`).join('')}</ol>
  </section>`;
}

function entryEnglish(entry) {
  if (!entry.english?.length) return '';
  return `<section class="entry-section" aria-labelledby="english-heading">
    <h2 id="english-heading">英文释义</h2>
    <ol class="english-list" lang="en">${entry.english.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ol>
  </section>`;
}

function entryExamples(entry) {
  if (!entry.examples?.length) return '';
  return `<section class="entry-section" aria-labelledby="examples-heading">
    <h2 id="examples-heading">双语例句</h2>
    <ol class="example-list">${entry.examples.map(example => `<li class="example">
      <div><p class="example-en" lang="en">${escapeHtml(example.en)}</p><p class="example-zh">${escapeHtml(example.zh)}</p></div>
      ${iconButton('speak', '播放例句', 'speaker', `data-speech="${escapeHtml(example.en)}"`)}
    </li>`).join('')}</ol>
  </section>`;
}

function entryRelated(entry) {
  if (!entry.related?.length) return '';
  return `<section class="entry-section" aria-labelledby="related-heading">
    <h2 id="related-heading">关联词</h2>
    <div class="word-chips">${entry.related.map(item => `<a class="chip" data-nav href="${escapeHtml(resultPath(item.word))}" lang="en" title="${escapeHtml(item.zh)}">${escapeHtml(item.word)}${icon('arrow-right')}</a>`).join('')}</div>
  </section>`;
}

export function renderEntry(entry, source, saved) {
  const pos = String(entry.pos ?? '').split(' / ').map(tag => posLabels[tag] ?? tag).filter(Boolean).join(' / ');
  return `<article class="entry-card" aria-labelledby="entry-heading">
    <header class="entry-header">
      <div class="entry-top">
        <h1 id="entry-heading" class="headword" tabindex="-1" lang="en">${escapeHtml(entry.word)}</h1>
        <div class="entry-actions">
          <button class="bookmark-button" type="button" data-action="bookmark" aria-pressed="${saved}" aria-label="${saved ? '管理收藏' : '收藏词条'}">${bookmarkLabel(saved)}</button>
          ${iconButton('share', '复制词条链接', 'link')}
        </div>
      </div>
      <div class="pronunciation">
        ${entry.phonetic ? `<span>/${escapeHtml(entry.phonetic)}/</span>` : ''}
        ${iconButton('speak', '播放发音', 'speaker', `data-speech="${escapeHtml(entry.word)}"`)}
      </div>
      <div class="entry-meta">
        ${pos ? `<span class="entry-badge part-of-speech">${escapeHtml(pos)}</span>` : ''}
        ${sourceLabel(entry, source)}
      </div>
    </header>
    <div class="entry-content">
      ${entryMeanings(entry)}
      ${entryEnglish(entry)}
      ${entryExamples(entry)}
      ${entryRelated(entry)}
      ${entry.origin === 'ai' ? '<p class="ai-note">AI 生成内容可能有误，建议结合上下文核对。</p>' : ''}
    </div>
  </article>`;
}
