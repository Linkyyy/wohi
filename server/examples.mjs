import english from '../public/assets/wordnet-zh.json' with { type: 'json' };
import japanese from '../public/assets/tatoeba-zh.json' with { type: 'json' };
import { withChinese } from '../public/examples.js';

export const japaneseExample = example => withChinese(example, 'ja', japanese);
export const englishExample = example => withChinese(example, 'en', english);
