export interface NameToken {
  options: string[];
}

export interface NameMatchResult {
  isValidPrefix: boolean;
  isComplete: boolean;
  ghostSuffix: string;
  canonical: string;
}

const DIGRAPH_ROMAJI: Record<string, string[]> = {
  キャ: ['kya'],
  キュ: ['kyu'],
  キョ: ['kyo'],
  シャ: ['sha', 'sya'],
  シュ: ['shu', 'syu'],
  ショ: ['sho', 'syo'],
  チャ: ['cha', 'tya', 'cya'],
  チュ: ['chu', 'tyu', 'cyu'],
  チョ: ['cho', 'tyo', 'cyo'],
  ニャ: ['nya'],
  ニュ: ['nyu'],
  ニョ: ['nyo'],
  ヒャ: ['hya'],
  ヒュ: ['hyu'],
  ヒョ: ['hyo'],
  ミャ: ['mya'],
  ミュ: ['myu'],
  ミョ: ['myo'],
  リャ: ['rya'],
  リュ: ['ryu'],
  リョ: ['ryo'],
  ギャ: ['gya'],
  ギュ: ['gyu'],
  ギョ: ['gyo'],
  ジャ: ['ja', 'jya', 'zya'],
  ジュ: ['ju', 'jyu', 'zyu'],
  ジョ: ['jo', 'jyo', 'zyo'],
  ヂャ: ['ja', 'dya', 'jya'],
  ヂュ: ['ju', 'dyu', 'jyu'],
  ヂョ: ['jo', 'dyo', 'jyo'],
  ビャ: ['bya'],
  ビュ: ['byu'],
  ビョ: ['byo'],
  ピャ: ['pya'],
  ピュ: ['pyu'],
  ピョ: ['pyo'],
  ファ: ['fa', 'fua', 'hua'],
  フィ: ['fi', 'fui', 'hui'],
  フェ: ['fe', 'fue', 'hue'],
  フォ: ['fo', 'fuo', 'huo'],
  フュ: ['fyu'],
  ティ: ['ti', 'thi'],
  ディ: ['di', 'dhi'],
  トゥ: ['tu', 'twu'],
  ドゥ: ['du', 'dwu'],
  テュ: ['tyu', 'thu'],
  デュ: ['dyu', 'dhu'],
  ウィ: ['wi', 'ui'],
  ウェ: ['we', 'ue'],
  ウォ: ['wo', 'uo'],
  ヴァ: ['va', 'ba'],
  ヴィ: ['vi', 'bi'],
  ヴェ: ['ve', 'be'],
  ヴォ: ['vo', 'bo'],
  ヴュ: ['vyu', 'byu'],
  シェ: ['she', 'sye'],
  ジェ: ['je', 'jye', 'zye'],
  チェ: ['che', 'tye', 'cye'],
  ツァ: ['tsa'],
  ツィ: ['tsi'],
  ツェ: ['tse'],
  ツォ: ['tso'],
  クァ: ['kwa', 'qua'],
  クィ: ['kwi', 'qui'],
  クェ: ['kwe', 'que'],
  クォ: ['kwo', 'quo'],
  イェ: ['ye', 'ie'],
};

const SINGLE_KANA_ROMAJI: Record<string, string[]> = {
  ア: ['a'],
  イ: ['i'],
  ウ: ['u'],
  エ: ['e'],
  オ: ['o'],
  カ: ['ka'],
  キ: ['ki'],
  ク: ['ku'],
  ケ: ['ke'],
  コ: ['ko'],
  サ: ['sa'],
  シ: ['shi', 'si'],
  ス: ['su'],
  セ: ['se'],
  ソ: ['so'],
  タ: ['ta'],
  チ: ['chi', 'ti'],
  ツ: ['tsu', 'tu'],
  テ: ['te'],
  ト: ['to'],
  ナ: ['na'],
  ニ: ['ni'],
  ヌ: ['nu'],
  ネ: ['ne'],
  ノ: ['no'],
  ハ: ['ha'],
  ヒ: ['hi'],
  フ: ['fu', 'hu'],
  ヘ: ['he'],
  ホ: ['ho'],
  マ: ['ma'],
  ミ: ['mi'],
  ム: ['mu'],
  メ: ['me'],
  モ: ['mo'],
  ヤ: ['ya'],
  ユ: ['yu'],
  ヨ: ['yo'],
  ラ: ['ra'],
  リ: ['ri'],
  ル: ['ru'],
  レ: ['re'],
  ロ: ['ro'],
  ワ: ['wa'],
  ヲ: ['wo', 'o'],
  ガ: ['ga'],
  ギ: ['gi'],
  グ: ['gu'],
  ゲ: ['ge'],
  ゴ: ['go'],
  ザ: ['za'],
  ジ: ['ji', 'zi'],
  ズ: ['zu'],
  ゼ: ['ze'],
  ゾ: ['zo'],
  ダ: ['da'],
  ヂ: ['ji', 'di', 'zi'],
  ヅ: ['zu', 'du'],
  デ: ['de'],
  ド: ['do'],
  バ: ['ba'],
  ビ: ['bi'],
  ブ: ['bu'],
  ベ: ['be'],
  ボ: ['bo'],
  パ: ['pa'],
  ピ: ['pi'],
  プ: ['pu'],
  ペ: ['pe'],
  ポ: ['po'],
  ヴ: ['vu', 'bu'],
  ァ: ['a', 'xa', 'la'],
  ィ: ['i', 'xi', 'li'],
  ゥ: ['u', 'xu', 'lu'],
  ェ: ['e', 'xe', 'le'],
  ォ: ['o', 'xo', 'lo'],
  ャ: ['ya', 'xya', 'lya'],
  ュ: ['yu', 'xyu', 'lyu'],
  ョ: ['yo', 'xyo', 'lyo'],
};

const LABIAL_INITIAL_KANA = new Set([
  'バ', 'ビ', 'ブ', 'ベ', 'ボ',
  'パ', 'ピ', 'プ', 'ペ', 'ポ',
  'マ', 'ミ', 'ム', 'メ', 'モ',
]);

const dedupe = (items: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
};

const normalizeFullwidth = (input: string): string => {
  return input
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, ' ');
};

const hiraganaToKatakana = (input: string): string => {
  return input.replace(/[\u3041-\u3096]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60));
};

const getTrailingVowel = (romaji: string): string => {
  const last = romaji.slice(-1);
  return 'aeiou'.includes(last) ? last : '';
};

const tokenizeEnglishName = (name: string): NameToken[] => {
  const normalized = normalizeFullwidth(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .trim();

  const tokens: NameToken[] = [];
  for (const ch of normalized) {
    if (/^[a-z0-9]$/.test(ch)) {
      tokens.push({ options: [ch] });
    } else if (ch === ' ') {
      tokens.push({ options: [' ', ''] });
    } else if (ch === '-') {
      tokens.push({ options: ['-', '', ' '] });
    } else if (ch === '.' || ch === "'" || ch === ':') {
      tokens.push({ options: [ch, ''] });
    } else if (ch === '♀') {
      tokens.push({ options: ['', 'f'] });
    } else if (ch === '♂') {
      tokens.push({ options: ['', 'm'] });
    }
  }
  return tokens;
};

const lookupKanaAt = (str: string, idx: number): { options: string[]; length: number } | null => {
  if (idx + 1 < str.length) {
    const pair = str.slice(idx, idx + 2);
    if (DIGRAPH_ROMAJI[pair]) {
      return { options: DIGRAPH_ROMAJI[pair], length: 2 };
    }
  }
  const single = str[idx];
  if (SINGLE_KANA_ROMAJI[single]) {
    return { options: SINGLE_KANA_ROMAJI[single], length: 1 };
  }
  return null;
};

const tokenizeJapaneseName = (name: string): NameToken[] => {
  const normalized = hiraganaToKatakana(normalizeFullwidth(name)).trim();
  const tokens: NameToken[] = [];
  let lastVowel = '';
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    // Sokuon (small tsu) doubles the following consonant
    if (ch === 'ッ') {
      const next = lookupKanaAt(normalized, i + 1);
      if (next) {
        const doubled: string[] = [];
        for (const opt of next.options) {
          const first = opt[0];
          if (first && /^[bcdfghjklmnpqrstvwxyz]$/.test(first)) {
            doubled.push(first + opt);
            if (opt.startsWith('ch')) {
              doubled.push('t' + opt);
            }
          } else {
            doubled.push(opt);
          }
        }
        const uniqueOptions = dedupe(doubled);
        tokens.push({ options: uniqueOptions });
        lastVowel = getTrailingVowel(uniqueOptions[0] || '');
        i += 1 + next.length;
        continue;
      }
      tokens.push({ options: ['', 'xtu', 'ltsu'] });
      lastVowel = '';
      i += 1;
      continue;
    }

    // Chōonpu (prolonged sound mark)
    if (ch === 'ー') {
      if (lastVowel) {
        tokens.push({ options: [lastVowel, '-', ''] });
      } else {
        tokens.push({ options: ['-', ''] });
      }
      i += 1;
      continue;
    }

    // Syllabic N
    if (ch === 'ン') {
      const nextChar = normalized[i + 1] || '';
      if (LABIAL_INITIAL_KANA.has(nextChar)) {
        tokens.push({ options: ['n', 'm', 'nn'] });
      } else {
        tokens.push({ options: ['n', 'nn', "n'"] });
      }
      lastVowel = '';
      i += 1;
      continue;
    }

    // Long vowel ウ after u-ending or o-ending syllable (e.g. ピカチュウ -> pikachu / pikachuu)
    if (ch === 'ウ' && (lastVowel === 'u' || lastVowel === 'o')) {
      tokens.push({ options: lastVowel === 'u' ? ['', 'u'] : ['u', ''] });
      lastVowel = 'u';
      i += 1;
      continue;
    }

    // Digraph or single kana
    const kana = lookupKanaAt(normalized, i);
    if (kana) {
      tokens.push({ options: kana.options });
      lastVowel = getTrailingVowel(kana.options[0] || '');
      i += kana.length;
      continue;
    }

    // ASCII letters/digits (e.g. ポリゴン2, ポリゴンZ)
    const lower = ch.toLowerCase();
    if (/^[a-z0-9]$/.test(lower)) {
      tokens.push({ options: [lower] });
      lastVowel = getTrailingVowel(lower);
      i += 1;
      continue;
    }

    // Optional separators (e.g. タイプ：ヌル, カプ・コケコ)
    if (ch === '・' || ch === ':' || ch === '-' || ch === ' ') {
      tokens.push({ options: ['', ' ', '-', ':'] });
      lastVowel = '';
      i += 1;
      continue;
    }

    if (ch === '♀') {
      tokens.push({ options: ['', 'f'] });
      lastVowel = '';
      i += 1;
      continue;
    }

    if (ch === '♂') {
      tokens.push({ options: ['', 'm'] });
      lastVowel = '';
      i += 1;
      continue;
    }

    i += 1;
  }

  return tokens;
};

export const tokenizePokemonName = (name: string, lang: 'en' | 'ja'): NameToken[] => {
  return lang === 'ja' ? tokenizeJapaneseName(name) : tokenizeEnglishName(name);
};

export const matchPokemonNameInput = (rawInput: string, tokens: NameToken[]): NameMatchResult => {
  const input = rawInput.toLowerCase();
  const canonical = tokens.map(t => t.options[0] ?? '').join('');

  if (tokens.length === 0) {
    return { isValidPrefix: false, isComplete: false, ghostSuffix: '', canonical };
  }

  if (!input) {
    return { isValidPrefix: true, isComplete: false, ghostSuffix: canonical, canonical };
  }

  const n = tokens.length;
  const fullMemo = new Map<string, boolean>();

  const canMatchFull = (tokenIdx: number, inputPos: number): boolean => {
    if (tokenIdx === n) return inputPos === input.length;
    const key = `${tokenIdx}:${inputPos}`;
    const cached = fullMemo.get(key);
    if (cached !== undefined) return cached;

    const remaining = input.slice(inputPos);
    for (const opt of tokens[tokenIdx].options) {
      if (opt.length <= remaining.length && remaining.startsWith(opt)) {
        if (canMatchFull(tokenIdx + 1, inputPos + opt.length)) {
          fullMemo.set(key, true);
          return true;
        }
      }
    }

    fullMemo.set(key, false);
    return false;
  };

  const isComplete = canMatchFull(0, 0);
  if (isComplete) {
    return { isValidPrefix: true, isComplete: true, ghostSuffix: '', canonical };
  }

  const canonicalRest = (startIdx: number): string => {
    let out = '';
    for (let k = startIdx; k < n; k++) {
      out += tokens[k].options[0] ?? '';
    }
    return out;
  };

  const ghostMemo = new Map<string, string | null>();

  const findGhost = (tokenIdx: number, inputPos: number): string | null => {
    if (inputPos === input.length) {
      return canonicalRest(tokenIdx);
    }
    if (tokenIdx === n) {
      return null;
    }

    const key = `${tokenIdx}:${inputPos}`;
    if (ghostMemo.has(key)) {
      return ghostMemo.get(key) ?? null;
    }

    const remaining = input.slice(inputPos);
    for (const opt of tokens[tokenIdx].options) {
      if (opt.length <= remaining.length) {
        if (remaining.startsWith(opt)) {
          const nextGhost = findGhost(tokenIdx + 1, inputPos + opt.length);
          if (nextGhost !== null) {
            ghostMemo.set(key, nextGhost);
            return nextGhost;
          }
        }
      } else if (opt.startsWith(remaining)) {
        const result = opt.slice(remaining.length) + canonicalRest(tokenIdx + 1);
        ghostMemo.set(key, result);
        return result;
      }
    }

    ghostMemo.set(key, null);
    return null;
  };

  const ghostSuffix = findGhost(0, 0);
  if (ghostSuffix === null) {
    return { isValidPrefix: false, isComplete: false, ghostSuffix: '', canonical };
  }

  return { isValidPrefix: true, isComplete: false, ghostSuffix, canonical };
};
