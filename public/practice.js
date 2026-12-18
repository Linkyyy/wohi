import { clipFor, spokenText, stopVoice } from './voice.js';
import { readingLabel } from './pitch.js';
import { favoriteWordKey } from './favorites.js';
import { dictionaryLanguage, escapeHtml, icon } from './ui.js';

const MODES = {
  cards: { title: '卡片速记', hint: '翻面看释义，自评记忆', symbol: 'cards' },
  random: { title: '随机 100 词', hint: '打乱次序，抽取最多 100 词', symbol: 'shuffle' },
  listen: { title: '听音选词', hint: '播放发音，选出说的词', symbol: 'headphones' }
};

function distinct(entries) {
  const words = entries.filter(entry => entry.kind !== 'example');
  return [...new Map(words.map(entry => [favoriteWordKey(entry), entry])).values()];
}

function shuffle(entries, random) {
  const queue = [...entries];
  for (let index = queue.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [queue[index], queue[swap]] = [queue[swap], queue[index]];
  }
  return queue;
}

export function practiceQuestions(mode, entries, allEntries = entries, random = Math.random) {
  const words = distinct(entries);
  if (mode === 'cards') return words.map(entry => ({ entry }));
  if (mode === 'random') return shuffle(words, random).slice(0, 100).map(entry => ({ entry }));
  const sameLanguage = { en: [], ja: [] };
  const positions = new Map();
  for (const entry of distinct([...entries, ...allEntries])) {
    const pool = sameLanguage[dictionaryLanguage(entry.language)];
    positions.set(favoriteWordKey(entry), pool.length);
    pool.push(entry);
  }
  return shuffle(words, random).flatMap(entry => {
    const pool = sameLanguage[dictionaryLanguage(entry.language)];
    if (pool.length < 2) return [];
    const excluded = [positions.get(favoriteWordKey(entry))];
    const choices = [entry];
    while (choices.length < Math.min(4, pool.length)) {
      let index = Math.floor(random() * (pool.length - excluded.length));
      for (const used of excluded) if (used <= index) index += 1;
      excluded.push(index);
      excluded.sort((first, second) => first - second);
      choices.push(pool[index]);
    }
    return [{ entry, choices: shuffle(choices, random) }];
  });
}

export function practiceMenu(entries) {
  if (!entries.length) return '';
  return `<section class="practice-menu" aria-label="收藏练习">
    ${Object.entries(MODES).map(([mode, { title, hint, symbol }]) =>
      `<button type="button" data-action="practice" data-mode="${mode}" title="${hint}">
        ${icon(symbol)}${title}
      </button>`).join('')}
  </section>`;
}

function meanings(entry) {
  const lines = entry.meanings.map(item => `<li>${escapeHtml(item.zh)}</li>`).join('');
  const reading = readingLabel(entry) || (entry.phonetic ? '/' + entry.phonetic + '/' : '');
  return `<div class="practice-answer">${reading ? `<p class="practice-reading">${escapeHtml(reading)}</p>` : ''}
    <ul>${lines}</ul></div>`;
}

export function connectPractice(dialog, speak, toast) {
  let session;
  const action = (name, label, style = 'primary-button') =>
    `<button class="${style}" type="button" data-practice="${name}">${label}</button>`;
  const secondary = 'button secondary-button';

  function render(focus) {
    const { mode, questions, position, folder, revealed, selected, missed } = session;
    const question = questions[position];
    const listen = mode === 'listen';
    const tally = questions.length - missed.length;
    let body;
    let controls = '';
    if (!question) {
      body = `<div class="practice-finish">
        <h3>本轮完成</h3>
        <strong>${tally}<small> / ${questions.length}</small></strong>
        <p>${listen ? '答对' : '记住'} ${tally} 个 · 待复习 ${missed.length} 个</p></div>`;
      controls = action('restart', '再练一轮', secondary)
        + (missed.length ? action('retry-missed', '复习错词') : action('close', '完成'));
    } else {
      const { entry, choices } = question;
      const answered = selected !== null;
      const headword = `<p class="practice-word" lang="${dictionaryLanguage(entry.language)}">${escapeHtml(entry.word)}</p>`;
      const play = `<button type="button" class="icon-button" data-practice="play" aria-label="播放发音" title="播放发音">${icon('speaker')}</button>`;
      body = `<div class="practice-progress"><progress value="${position + 1}" max="${questions.length}" aria-label="练习进度"></progress>
        <span>${position + 1} / ${questions.length}</span></div>`;
      if (listen) {
        const options = choices.map((choice, index) => {
          const correct = favoriteWordKey(choice) === favoriteWordKey(entry);
          const state = answered ? correct ? 'correct' : selected === index ? 'wrong' : '' : '';
          const cue = state === 'correct' ? '<small>正确答案</small>' : state === 'wrong' ? '<small>你的选择</small>' : '';
          return `<button class="practice-option" type="button" data-practice="guess" data-choice="${index}"
            data-result="${state}" ${answered ? 'disabled' : ''}>${escapeHtml(choice.word)}${cue}</button>`;
        }).join('');
        body += `<div class="practice-listening"><p>先听发音，再选择单词。</p>${play}</div>
          <div class="practice-options">${options}</div>${answered ? `<div aria-live="polite">
            <p class="practice-feedback">${favoriteWordKey(choices[selected]) === favoriteWordKey(entry) ? '答对了' : '这题再记一次'}</p>
            ${meanings(entry)}</div>` : ''}`;
        if (answered) controls = action('next', position + 1 === questions.length ? '查看结果' : '下一题');
      } else {
        body += `<div class="practice-card">
          ${headword}${play}${revealed ? meanings(entry) : ''}</div>`;
        controls = revealed ? action('again', '还不熟', secondary) + action('known', '记住了') : action('reveal', '显示释义');
      }
    }
    const credit = question?.entry.language === 'ja' ? '<small class="voice-credit">VOICEVOX Nemo</small>' : '';
    dialog.innerHTML = `<header class="dialog-header practice-header">
      <div><h2 id="practice-heading">${MODES[mode].title}</h2><p>${escapeHtml(folder)}</p></div>
      <button class="icon-button" type="button" data-practice="close" aria-label="结束练习">${icon('close')}</button>
    </header><div class="dialog-content practice-body">${body}${credit}<p class="practice-audio-status" role="status"></p></div>
    ${controls ? `<div class="practice-controls practice-footer">${controls}</div>` : ''}`;
    if (focus) {
      const selector = question ? `[data-practice="${focus}"]` : '.practice-footer button';
      dialog.querySelector(selector)?.focus({ preventScroll: true });
    }
  }

  function reset(questions) {
    Object.assign(session, { questions, position: 0, revealed: false, selected: null, missed: [] });
    render(session.mode === 'listen' ? 'play' : 'reveal');
  }

  function advance() {
    session.position += 1;
    session.revealed = false;
    session.selected = null;
    stopVoice();
    render(session.mode === 'listen' ? 'play' : 'reveal');
  }

  dialog.addEventListener('click', event => {
    const button = event.target.closest('button[data-practice]');
    if (!button || !session) return;
    const question = session.questions[session.position];
    switch (button.dataset.practice) {
      case 'close': dialog.close(); break;
      case 'play': {
        const status = dialog.querySelector('.practice-audio-status');
        status.textContent = '';
        const { entry } = question;
        speak(spokenText(entry), entry.language, message => { status.textContent = message; }, clipFor(entry), button);
        break;
      }
      case 'reveal':
        session.revealed = true;
        render('known');
        break;
      case 'again':
        session.missed.push(question.entry);
        advance();
        break;
      case 'known': case 'next': advance(); break;
      case 'guess': {
        session.selected = Number(button.dataset.choice);
        if (favoriteWordKey(question.choices[session.selected]) !== favoriteWordKey(question.entry)) {
          session.missed.push(question.entry);
        }
        render('next');
        break;
      }
      case 'restart':
        reset(practiceQuestions(session.mode, session.entries, session.allEntries));
        break;
      case 'retry-missed':
        reset(practiceQuestions(session.mode, session.missed, session.allEntries));
        break;
    }
  });
  dialog.addEventListener('close', () => {
    stopVoice();
    session = null;
  });

  return function start(mode, entries, allEntries, folder) {
    const questions = practiceQuestions(mode, entries, allEntries);
    if (!questions.length) {
      toast(mode === 'listen' ? '听音选词至少需要收藏两个同语言的单词。' : '请先在这个收藏夹里添加单词。');
      return;
    }
    session = { mode, entries, allEntries, folder };
    reset(questions);
    dialog.showModal();
    dialog.querySelector(mode === 'listen' ? '[data-practice="play"]' : '[data-practice="reveal"]').focus();
  };
}
