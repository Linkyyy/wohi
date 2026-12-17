import assert from 'node:assert/strict';
import test from 'node:test';
import { conjugate } from '../public/conjugation.js';
import { renderEntry, renderVerbDialog } from '../public/ui.js';

function verb(word, reading, pos) {
  return { language: 'ja', word, readings: [reading], pos, meanings: [{ zh: '动词' }], origin: 'local' };
}

test('godan sound changes, irregular stems and kana follow the dictionary form', () => {
  for (const [word, reading, te, past, negative] of [
    ['買う', 'かう', '買って', '買った', '買わない'],
    ['書く', 'かく', '書いて', '書いた', '書かない'],
    ['泳ぐ', 'およぐ', '泳いで', '泳いだ', '泳がない'],
    ['話す', 'はなす', '話して', '話した', '話さない'],
    ['待つ', 'まつ', '待って', '待った', '待たない'],
    ['死ぬ', 'しぬ', '死んで', '死んだ', '死なない'],
    ['遊ぶ', 'あそぶ', '遊んで', '遊んだ', '遊ばない'],
    ['読む', 'よむ', '読んで', '読んだ', '読まない'],
    ['走る', 'はしる', '走って', '走った', '走らない'],
    ['行く', 'いく', '行って', '行った', '行かない'],
    ['有る', 'ある', '有って', '有った', 'ない'],
    ['問う', 'とう', '問うて', '問うた', '問わない']
  ]) {
    const forms = conjugate(verb(word, reading, '五段动词'));
    const find = label => forms.find(form => form.label === label).word;
    assert.deepEqual([find('て形'), find('た形'), find('ない形')], [te, past, negative], word);
  }
  const kuru = conjugate(verb('来る', 'くる', 'カ变动词'));
  for (const [word, reading] of [['来ました', 'きました'], ['来ない', 'こない'], ['来れば', 'くれば'], ['来い', 'こい']]) {
    assert.equal(kuru.find(form => form.word === word).reading, reading);
  }
  const study = conjugate(verb('勉強', 'べんきょう', '名词 / サ变动词'));
  assert.equal(study[0].word, '勉強する');
  assert.ok(study.some(form => form.word === '勉強した' && form.reading === 'べんきょうした'));
  assert.ok(conjugate(verb('する', 'する', 'サ变动词')).some(form => form.word === 'できる'));
});

test('verb entries open their forms in a separate dialog with pronunciation and match highlighting', () => {
  const eat = verb('食べる', 'たべる', '一段动词（他动词）');
  const forms = conjugate(eat);
  const inflection = forms.find(form => form.word === '食べました');
  assert.equal(inflection.reading, 'たべました');
  assert.ok(forms.some(form => form.word === '食べさせられる'));
  const matched = { ...eat, inflection };
  const html = renderEntry(matched, 'local', false);
  assert.match(html, /<button[^>]*aria-haspopup="dialog"[^>]*aria-controls="verb-dialog"[^>]*>.*变型/);
  assert.match(html, /class="form-match".*食べました/);
  assert.doesNotMatch(html, /class="form-list"|<details/);
  const dialog = renderVerbDialog(matched);
  assert.match(dialog, /id="verb-heading".*食べる.*动词变形/);
  assert.match(dialog, /method="dialog".*关闭变形表/);
  assert.match(dialog, /class="matched-form"[\s\S]*data-speech="たべました"/);
  assert.equal(dialog.match(/<dt>/g).length, forms.length);
  assert.doesNotMatch(dialog, /id="verb-reading"/);
  const noun = { ...verb('人', 'ひと', '名词'), meanings: [{ reading: 'ひと', zh: '人' }] };
  assert.deepEqual(conjugate(noun), []);
  assert.doesNotMatch(renderEntry(noun, 'local', false), /verb-dialog|forms-toggle/);
});

test('multi-reading verbs keep the correct forms and audio for each selectable reading', () => {
  const stay = {
    ...verb('居る', 'いる', '一段动词 / 五段动词'), readings: ['いる', 'おる'],
    meanings: [{ reading: 'いる', pos: '一段动词', zh: '在' }, { reading: 'おる', pos: '五段动词', zh: '在（自谦）' }]
  };
  assert.ok(conjugate(stay, 'いる').some(form => form.reading === 'いました'));
  assert.ok(conjugate(stay, 'おる').some(form => form.reading === 'おりました'));
  const dialog = renderVerbDialog(stay);
  assert.match(dialog, /id="verb-reading".*<option>いる<\/option><option>おる<\/option>/);
  const [first, second] = dialog.split('<dl class="form-list"').slice(1);
  assert.match(first, /^>[\s\S]*data-speech="いました"/);
  assert.match(second, /^ hidden>[\s\S]*data-speech="おりました"/);
});
