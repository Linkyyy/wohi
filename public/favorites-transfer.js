import { favoriteTable, makeFavoritesFile, readFavoritesFile, selectFavorites } from './favorites-files.js';
import { escapeHtml, icon } from './ui.js';

function download(blob, extension) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `wohi-favorites-${new Date().toISOString().slice(0, 10)}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function printFavorites(snapshot, report) {
  const [labels, ...rows] = favoriteTable(snapshot);
  const cells = (items, tag) => items.map(item => `<${tag}>${escapeHtml(item)}</${tag}>`).join('');
  const content = rows.map(([word, language, meaning, reading, phonetic, folder]) =>
    `<tr><th scope="row" lang="${language}">${escapeHtml(word)}</th>
      ${cells([meaning, reading || phonetic, folder], 'td')}</tr>`).join('');
  report.innerHTML = `<h1>Wohi 生词本</h1>
    <p>${escapeHtml(snapshot.folders.map(folder => folder.name).join(' · '))}　·　${snapshot.entries.length} 条收藏</p>
    <table><thead><tr>${cells([labels[0], labels[2], '读音', labels[5]], 'th')}</tr></thead>
    <tbody>${content}</tbody></table>`;
  window.addEventListener('afterprint', () => report.replaceChildren(), { once: true });
  window.print();
}

export function connectFavoritesTransfer(dialog, report, { getFavorites, getLanguage, merge, onSuccess }) {
  let operation;
  function open(kind, folder) {
    const exporting = kind === 'export';
    operation = { kind, folder };
    dialog.innerHTML = `<form id="transfer-form">
      <header class="dialog-header">
        <h2 id="transfer-heading">${exporting ? '导出收藏' : '导入收藏'}</h2>
        <button type="button" class="icon-button" data-transfer-close aria-label="关闭">${icon('close')}</button>
      </header>
      <div class="dialog-content transfer-fields">
        ${exporting ? `<label class="name-field">导出范围
          <select name="scope" class="name-input"><option value="folder">当前收藏夹 · ${escapeHtml(folder.name)}</option>
            <option value="all">全部收藏夹</option></select></label>
          <label class="name-field">文件格式
            <select name="format" class="name-input">
              <option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF（打印或保存）</option>
              <option value="csv">CSV (.csv)</option><option value="tsv">TSV (.tsv)</option>
              <option value="json">JSON 完整备份 (.json)</option>
            </select></label>
          <p id="transfer-hint">JSON 完整备份会保留读音、例句和收藏夹。</p>` : `
          <label class="name-field">选择收藏文件
            <input name="file" type="file" class="name-input" accept=".xlsx,.xls,.csv,.tsv,.txt,.json" required></label>
          <label class="name-field">导入到
            <select name="scope" class="name-input"><option value="source">按文件里的收藏夹合并</option>
              <option value="folder">当前收藏夹 · ${escapeHtml(folder.name)}</option></select></label>
          <p>支持 Excel、CSV、TSV、TXT 和 JSON。表格需有单词或原文列，以及中文释义列。单独收藏的句子请在类型列填写「例句」。文件没有收藏夹时，导入当前夹。</p>`}
        <p class="form-error transfer-error" role="alert" hidden></p>
      </div>
      <div class="dialog-footer"><button type="button" class="button secondary-button" data-transfer-close>取消</button>
        <button type="submit" class="primary-button">${exporting ? '导出' : '导入'}</button></div>
    </form>`;
    dialog.showModal();
  }

  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-transfer-close]')) dialog.close();
  });
  dialog.addEventListener('close', () => { operation = null; });
  dialog.addEventListener('change', event => {
    if (event.target.name !== 'format') return;
    dialog.querySelector('#transfer-hint').textContent = event.target.value === 'pdf'
      ? '在打印窗口选择「另存为 PDF」。' : 'JSON 完整备份会保留读音、例句和收藏夹。';
  });

  dialog.addEventListener('submit', async event => {
    event.preventDefault();
    if (!operation) return;
    const current = operation;
    const fields = new FormData(event.target);
    const submit = event.submitter;
    const error = dialog.querySelector('.transfer-error');
    const target = fields.get('scope') === 'folder' ? current.folder.id : undefined;
    error.hidden = true;
    if (submit) submit.disabled = true;
    try {
      if (current.kind === 'import') {
        const snapshot = await readFavoritesFile(fields.get('file'), getLanguage());
        if (!dialog.open || current !== operation) return;
        const result = await merge(snapshot, target ?? (snapshot.folders.length ? undefined : current.folder.id));
        if (dialog.open && current === operation) dialog.close();
        onSuccess(result);
      } else {
        const favorites = getFavorites();
        favorites.refresh();
        const snapshot = selectFavorites(favorites.snapshot(), target);
        if (!snapshot.entries.length) throw new Error('所选范围内没有收藏。');
        const format = fields.get('format');
        if (format === 'pdf') {
          dialog.close();
          printFavorites(snapshot, report);
        } else {
          const file = await makeFavoritesFile(snapshot, format);
          if (!dialog.open || current !== operation) return;
          download(file, format);
          dialog.close();
        }
      }
    } catch (reason) {
      error.textContent = reason.message;
      error.hidden = false;
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  return open;
}
