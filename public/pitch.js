// A small kana usually shares a beat with the preceding kana. Long vowels,
// ん and っ each take a beat, including the small vowels in spellings like ナァ.
export function moras(reading) {
  const beats = [];
  for (const char of reading.normalize('NFKC')) {
    const last = beats.at(-1);
    if (char === '・' && last) {
      beats[beats.length - 1] += char;
    } else if (last && /[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]/.test(char)
      && !/([ばまなバマナ][ぁァ]|[ねげせでネゲセデ][ぇェ]|[じぢジヂ][ぃィ]|[ぴピ][ぉォ])$/.test(last + char)) {
      beats[beats.length - 1] += char;
    } else {
      beats.push(char);
    }
  }
  return beats;
}

export function validPitch(accent) {
  if (!accent || typeof accent.reading !== 'string' || !accent.reading || accent.reading.length > 160) return false;
  const length = moras(accent.reading).length;
  const valid = (n, size) => Number.isInteger(n) && n >= 0 && n <= size;
  if (accent.positions !== undefined) {
    if (!Array.isArray(accent.positions) || accent.phrases !== undefined) return false;
    return accent.positions.length > 0 && accent.positions.length <= length + 1
      && accent.positions.every(n => valid(n, length));
  }
  return Array.isArray(accent.phrases) && accent.phrases.length <= length
    && accent.phrases.every(part => Number.isInteger(part?.length) && part.length > 0 && valid(part.position, part.length))
    && accent.phrases.reduce((sum, part) => sum + part.length, 0) === length;
}

export function pitchFor(entry, table) {
  const records = Object.hasOwn(table, entry.word) ? table[entry.word] : {};
  const readings = entry.readings?.length ? entry.readings : entry.reading?.split(' · ') ?? [];
  return readings.flatMap(reading => {
    const supplied = entry.pitchAccents?.find(item => item.reading === reading);
    if (supplied) return [supplied];
    if (!Object.hasOwn(records, reading)) return [];
    const [source, ...values] = records[reading];
    const pattern = Array.isArray(values[0])
      ? { phrases: values.map(([length, position]) => ({ length, position })) }
      : { positions: values };
    return [{ reading, source, ...pattern }];
  });
}

export function pitchNumber(n) {
  if (n === 0) return '⓪';
  return n <= 20 ? String.fromCodePoint(0x245f + n) : `[${n}]`;
}

export function pitchCode(accent) {
  const code = accent.positions ? accent.positions.map(pitchNumber).join('/')
    : accent.phrases.map(part => pitchNumber(part.position)).join('·');
  return code + (accent.source === 'estimated' ? '（推测）' : '');
}

export function readingLabel(entry, reading = entry.reading) {
  if (!reading || !Array.isArray(entry.pitchAccents)) return reading;
  return reading.split(' · ').map(kana => {
    const accent = entry.pitchAccents.find(item => item?.reading === kana && validPitch(item));
    return accent ? kana + ' ' + pitchCode(accent) : kana;
  }).join(' · ');
}

// Older bookmarks predate pitchAccents. Fetch a single public table without
// transmitting a user's saved words, and keep offline bookmarks usable.
let pitchTable;
export async function restorePitch(entries) {
  const missing = entries.filter(item => item.language === 'ja' && !item.pitchAccents);
  if (!missing.length) return false;
  pitchTable ??= fetch('/assets/japanese-pitch.json').then(response => {
    if (!response.ok) throw new Error('音调表暂时不可用');
    return response.json();
  });
  const request = pitchTable;
  try {
    const table = await request;
    for (const entry of missing) {
      if (!entry.reading && Object.hasOwn(table, entry.word)) {
        if (!entry.readings?.length) entry.readings = Object.keys(table[entry.word]);
        entry.reading = entry.readings.join(' · ');
      }
      entry.pitchAccents = pitchFor(entry, table);
    }
    return true;
  } catch {
    if (pitchTable === request) pitchTable = null;
    return false;
  }
}
