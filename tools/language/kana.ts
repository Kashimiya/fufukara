/** 按拍切分日语假名。拗音合并、促音停顿和长音延伸在制包时完成。汉字需要由创作者标出实际唱法。
 * Adapted from gianfans (GPL-3.0-only). See THIRD_PARTY.md.
 */

// ─────────────────────────────────────────────────────────────
// 基础表
// ─────────────────────────────────────────────────────────────

/** 清音 + 浊音 + 半浊音，平假名与片假名并列。 */
const BASE: Readonly<Record<string, string>> = {
  // 元音
  あ: 'a',
  い: 'i',
  う: 'u',
  え: 'e',
  お: 'o',
  ア: 'a',
  イ: 'i',
  ウ: 'u',
  エ: 'e',
  オ: 'o',
  // か行
  か: 'ka',
  き: 'ki',
  く: 'ku',
  け: 'ke',
  こ: 'ko',
  カ: 'ka',
  キ: 'ki',
  ク: 'ku',
  ケ: 'ke',
  コ: 'ko',
  // さ行
  さ: 'sa',
  し: 'shi',
  す: 'su',
  せ: 'se',
  そ: 'so',
  サ: 'sa',
  シ: 'shi',
  ス: 'su',
  セ: 'se',
  ソ: 'so',
  // た行
  た: 'ta',
  ち: 'chi',
  つ: 'tsu',
  て: 'te',
  と: 'to',
  タ: 'ta',
  チ: 'chi',
  ツ: 'tsu',
  テ: 'te',
  ト: 'to',
  // な行
  な: 'na',
  に: 'ni',
  ぬ: 'nu',
  ね: 'ne',
  の: 'no',
  ナ: 'na',
  ニ: 'ni',
  ヌ: 'nu',
  ネ: 'ne',
  ノ: 'no',
  // は行
  は: 'ha',
  ひ: 'hi',
  ふ: 'fu',
  へ: 'he',
  ほ: 'ho',
  ハ: 'ha',
  ヒ: 'hi',
  フ: 'fu',
  ヘ: 'he',
  ホ: 'ho',
  // ま行
  ま: 'ma',
  み: 'mi',
  む: 'mu',
  め: 'me',
  も: 'mo',
  マ: 'ma',
  ミ: 'mi',
  ム: 'mu',
  メ: 'me',
  モ: 'mo',
  // や行
  や: 'ya',
  ゆ: 'yu',
  よ: 'yo',
  ヤ: 'ya',
  ユ: 'yu',
  ヨ: 'yo',
  // ら行
  ら: 'ra',
  り: 'ri',
  る: 'ru',
  れ: 're',
  ろ: 'ro',
  ラ: 'ra',
  リ: 'ri',
  ル: 'ru',
  レ: 're',
  ロ: 'ro',
  // わ行
  わ: 'wa',
  ゐ: 'wi',
  ゑ: 'we',
  を: 'wo',
  ワ: 'wa',
  ヰ: 'wi',
  ヱ: 'we',
  ヲ: 'wo',
  // 撥音
  ん: 'n',
  ン: 'n',
  // が行
  が: 'ga',
  ぎ: 'gi',
  ぐ: 'gu',
  げ: 'ge',
  ご: 'go',
  ガ: 'ga',
  ギ: 'gi',
  グ: 'gu',
  ゲ: 'ge',
  ゴ: 'go',
  // ざ行
  ざ: 'za',
  じ: 'ji',
  ず: 'zu',
  ぜ: 'ze',
  ぞ: 'zo',
  ザ: 'za',
  ジ: 'ji',
  ズ: 'zu',
  ゼ: 'ze',
  ゾ: 'zo',
  // だ行
  だ: 'da',
  ぢ: 'ji',
  づ: 'zu',
  で: 'de',
  ど: 'do',
  ダ: 'da',
  ヂ: 'ji',
  ヅ: 'zu',
  デ: 'de',
  ド: 'do',
  // ば行
  ば: 'ba',
  び: 'bi',
  ぶ: 'bu',
  べ: 'be',
  ぼ: 'bo',
  バ: 'ba',
  ビ: 'bi',
  ブ: 'bu',
  ベ: 'be',
  ボ: 'bo',
  // ぱ行
  ぱ: 'pa',
  ぴ: 'pi',
  ぷ: 'pu',
  ぺ: 'pe',
  ぽ: 'po',
  パ: 'pa',
  ピ: 'pi',
  プ: 'pu',
  ペ: 'pe',
  ポ: 'po',
  // ヴ（浊点ウ）
  ゔ: 'vu',
  ヴ: 'vu',
};

/**
 * 拗音的词干：把 i 段假名的罗马音去掉尾部元音，用于接 ゃゅょ。
 *
 * し → sh（不是 s）、ち → ch、じ → j 是黑本式的三个特例，
 * 其余都是简单地去掉 i。
 */
const PALATAL_STEMS: Readonly<Record<string, string>> = {
  き: 'k',
  キ: 'k',
  し: 'sh',
  シ: 'sh',
  ち: 'ch',
  チ: 'ch',
  に: 'n',
  ニ: 'n',
  ひ: 'h',
  ヒ: 'h',
  み: 'm',
  ミ: 'm',
  り: 'r',
  リ: 'r',
  ぎ: 'g',
  ギ: 'g',
  じ: 'j',
  ジ: 'j',
  ぢ: 'j',
  ヂ: 'j',
  び: 'b',
  ビ: 'b',
  ぴ: 'p',
  ピ: 'p',
  て: 't',
  テ: 't',
  で: 'd',
  デ: 'd',
  い: 'y',
  イ: 'y', // イェ = ye
  う: 'w',
  ウ: 'w', // ウィ/ウェ/ウォ = wi/we/wo
  ふ: 'f',
  フ: 'f', // ファ/フィ = fa/fi
  ゔ: 'v',
  ヴ: 'v', // ヴァ/ヴィ = va/vi
};

/**
 * 小書き ゃゅょ → 元音。这一组要在词干和元音之间插入 `y`：
 * き + ょ = **kyo**（不是 ko）。
 */
const SMALL_Y: Readonly<Record<string, string>> = {
  ゃ: 'a',
  ゅ: 'u',
  ょ: 'o',
  ャ: 'a',
  ュ: 'u',
  ョ: 'o',
};

/**
 * 小書き ァィゥェォ → 元音。这一组**不**插 y，直接替换词干的元音：
 * フ + ァ = fa、テ + ィ = ti、ウ + ィ = wi、ヴ + ァ = va。
 */
const SMALL_V: Readonly<Record<string, string>> = {
  ァ: 'a',
  ィ: 'i',
  ゥ: 'u',
  ェ: 'e',
  ォ: 'o',
  ｧ: 'a',
  ｨ: 'i',
  ｩ: 'u',
  ｪ: 'e',
  ｫ: 'o',
};

/**
 * 接 ゃゅょ 时**不加** y 的词干。
 *
 * 黑本式里 sh/ch/j 本身已经含了腭化信息：しゃ = sha（不是 shya）、
 * ちゃ = cha、じゃ = ja。其余词干都要加 y：きゃ = kya、にゃ = nya。
 */
const NO_Y_STEMS: ReadonlySet<string> = new Set(['sh', 'ch', 'j']);

/** 两组小書き的并集，用于 isAllKana 与促音的向前看。 */
const SMALL_VOWELS: Readonly<Record<string, string>> = { ...SMALL_Y, ...SMALL_V };

/** 促音。 */
const SOKUON = new Set(['っ', 'ッ', 'ゎ', 'ヮ']);

/** 长音符（片假名延音）。 */
const CHOUON = new Set(['ー', '〜', 'ｰ']);

// ─────────────────────────────────────────────────────────────
// 转换
// ─────────────────────────────────────────────────────────────

/** 一个 mora 的转换结果：罗马音 + 它消费了原文的哪些字符。 */
export interface KanaMoraRomaji {
  readonly romaji: string;
  /** 消费的原文字符数（拗音是 2，普通假名是 1） */
  readonly chars: number;
}

export function splitKanaMoras(text: string): KanaMoraRomaji[] {
  const chars = [...text];
  const out: KanaMoraRomaji[] = [];

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    const next = chars[i + 1];

    // 拗音 / 外来音节：当前假名 + 下一个小書き
    if (next !== undefined) {
      const stem = PALATAL_STEMS[c];
      if (stem !== undefined) {
        const yVowel = SMALL_Y[next];
        if (yVowel !== undefined) {
          // ゃゅょ：插入 y（sh/ch/j 除外）
          const y = NO_Y_STEMS.has(stem) ? '' : 'y';
          out.push({ romaji: stem + y + yVowel, chars: 2 });
          i++;
          continue;
        }
        const vVowel = SMALL_V[next];
        if (vVowel !== undefined) {
          // ァィゥェォ：直接替换元音，不插 y
          out.push({ romaji: stem + vVowel, chars: 2 });
          i++;
          continue;
        }
      }
      // 没有词干（如 あ + ゃ）：退化成两个独立 mora
    }

    if (SOKUON.has(c)) {
      out.push({ romaji: "'" + sokuonConsonant(chars, i + 1), chars: 1 });
      continue;
    }

    // 长音符：重复前一个 mora 的元音
    if (CHOUON.has(c)) {
      out.push({ romaji: previousVowel(out), chars: 1 });
      continue;
    }

    const base = BASE[c];
    if (base !== undefined) {
      out.push({ romaji: base, chars: 1 });
      continue;
    }

    // 非假名：原样保留，作为"无读音"的标记
    out.push({ romaji: c, chars: 1 });
  }

  return out;
}

function sokuonConsonant(chars: readonly string[], from: number): string {
  // 促音 + 小書き 的组合（如 ッ + ャ）不存在，直接看下一个字符
  const next = chars[from];
  if (next === undefined) return 't';
  const base = BASE[next];
  if (base === undefined) return 't';
  const stem = PALATAL_STEMS[next];
  const r =
    stem !== undefined && chars[from + 1] !== undefined && SMALL_VOWELS[chars[from + 1]!] !== undefined
      ? stem
      : base;
  return r[0] ?? 't';
}

/** 长音符取前一个 mora 的尾部元音；开头就是长音符时退回 'a'。 */
function previousVowel(prev: readonly KanaMoraRomaji[]): string {
  const last = prev[prev.length - 1]?.romaji;
  if (last === undefined || last === '') return 'a';
  const tail = last[last.length - 1]!;
  return 'aiueo'.includes(tail) ? tail : 'a';
}

/**
 * 把假名文本转成罗马音字符串（空格分隔，一拍一个）。
 *
 * 便捷封装，用于展示和调试。要构建时间轴请用 splitKanaMoras()。
 */
export function kanaToRomaji(text: string): string {
  return splitKanaMoras(text)
    .map((m) => m.romaji)
    .join(' ');
}

export function isAllKana(text: string): boolean {
  const chars = [...text];
  if (chars.length === 0) return false;
  return chars.every(
    (c) => BASE[c] !== undefined || SMALL_VOWELS[c] !== undefined || SOKUON.has(c) || CHOUON.has(c),
  );
}

// ─────────────────────────────────────────────────────────────
// 跨 token 的拗音合并
// ─────────────────────────────────────────────────────────────

const ROMAJI_STEMS: Readonly<Record<string, string>> = {
  ki: 'k',
  shi: 'sh',
  chi: 'ch',
  ji: 'j',
  ni: 'n',
  hi: 'h',
  mi: 'm',
  ri: 'r',
  gi: 'g',
  bi: 'b',
  pi: 'p',
  ti: 't',
  di: 'd',
  fu: 'f',
  vu: 'v',
  i: 'y',
  u: 'w',
};

/** 是否整个 token 都是小書き假名（需要与前一个 token 合并）。 */
export function isSmallKanaOnly(text: string): boolean {
  const chars = [...text];
  return chars.length > 0 && chars.every((c) => SMALL_VOWELS[c] !== undefined);
}

/**
 * 把小書き假名合并进前一个 token 的罗马音。
 *
 * `mergeSmallKana('ki', 'ょ')` → `'kyo'`；`mergeSmallKana('shi', 'ゃ')` → `'sha'`。
 * 返回 null 表示无法合并（前一个 token 不是可腭化的音节，比如汉字原样保留的情况），
 * 调用方应退回「独立输出」。
 */
export function mergeSmallKana(prevRomaji: string, smallKana: string): string | null {
  const stem = ROMAJI_STEMS[prevRomaji];
  if (stem === undefined) return null;

  const yVowel = SMALL_Y[smallKana];
  if (yVowel !== undefined) {
    return stem + (NO_Y_STEMS.has(stem) ? '' : 'y') + yVowel;
  }
  const vVowel = SMALL_V[smallKana];
  if (vVowel !== undefined) {
    return stem + vVowel;
  }
  return null;
}
