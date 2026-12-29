/** 在相邻韩语音节之间处理连读、鼻音化、腭化等常见变化，再对实际音节做 RR 转写。词汇例外和跨词唱法请通过 reading 或 units 修正。
 * Adapted from gianfans (GPL-3.0-only). See THIRD_PARTY.md.
 */

// ─────────────────────────────────────────────────────────────
// jamo 表与音节分解
// ─────────────────────────────────────────────────────────────

/** 初声（19 个，索引 0–18）。 */
const CHO: readonly string[] = [
  'ㄱ',
  'ㄲ',
  'ㄴ',
  'ㄷ',
  'ㄸ',
  'ㄹ',
  'ㅁ',
  'ㅂ',
  'ㅃ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅉ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ',
];

/** 中声（21 个，索引 0–20）。 */
const JUNG: readonly string[] = [
  'ㅏ',
  'ㅐ',
  'ㅑ',
  'ㅒ',
  'ㅓ',
  'ㅔ',
  'ㅕ',
  'ㅖ',
  'ㅗ',
  'ㅘ',
  'ㅙ',
  'ㅚ',
  'ㅛ',
  'ㅜ',
  'ㅝ',
  'ㅞ',
  'ㅟ',
  'ㅠ',
  'ㅡ',
  'ㅢ',
  'ㅣ',
];

/** 终声（28 个，索引 0–27；0 = 无韵尾）。 */
const JONG: readonly string[] = [
  '',
  'ㄱ',
  'ㄲ',
  'ㄳ',
  'ㄴ',
  'ㄵ',
  'ㄶ',
  'ㄷ',
  'ㄹ',
  'ㄺ',
  'ㄻ',
  'ㄼ',
  'ㄽ',
  'ㄾ',
  'ㄿ',
  'ㅀ',
  'ㅁ',
  'ㅂ',
  'ㅄ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ',
];

const HANGUL_BASE = 0xac00;
const HANGUL_END = 0xd7a3;

/** 一个音节块分解后的三元组。coda 为 '' 表示无韵尾。 */
export interface HangulSyllable {
  onset: string; // 初声 jamo
  vowel: string; // 中声 jamo
  coda: string; // 终声 jamo（'' = 无）
}

/** 是否是谚文音节块（U+AC00–U+D7A3）。兼容 jamo（U+1100 区）不在此列。 */
export function isHangulSyllable(ch: string): boolean {
  if (ch.length !== 1) return false;
  const code = ch.codePointAt(0)!;
  return code >= HANGUL_BASE && code <= HANGUL_END;
}

/** 是否是谚文字母（jamo，U+3131–U+318E）。用于判断散写的字母。 */
export function isHangulJamo(ch: string): boolean {
  if (ch.length !== 1) return false;
  const code = ch.codePointAt(0)!;
  return (code >= 0x3131 && code <= 0x3163) || (code >= 0x1100 && code <= 0x11ff);
}

/**
 * 把音节块分解成 (初声, 中声, 终声)。
 *
 * 谚文音节块的编码是线性的：`0xAC00 + (cho*21 + jung)*28 + jong`。
 * 非音节块返回 null（调用方据此原样透传）。
 */
export function decomposeHangul(ch: string): HangulSyllable | null {
  if (!isHangulSyllable(ch)) return null;
  const code = ch.codePointAt(0)! - HANGUL_BASE;
  const jong = code % 28;
  const jung = Math.floor((code - jong) / 28) % 21;
  const cho = Math.floor(code / (21 * 28));
  return { onset: CHO[cho]!, vowel: JUNG[jung]!, coda: JONG[jong]! };
}

/**
 * 把 (初声, 中声, 终声) 合成回音节块。
 *
 * 传入的 jamo 必须在表内，否则返回 null（防御：音变规则若产出表外 jamo 说明有 bug）。
 */
export function composeHangul(syl: HangulSyllable): string | null {
  const cho = CHO.indexOf(syl.onset);
  const jung = JUNG.indexOf(syl.vowel);
  const jong = JONG.indexOf(syl.coda);
  if (cho < 0 || jung < 0 || jong < 0) return null;
  return String.fromCodePoint(HANGUL_BASE + (cho * 21 + jung) * 28 + jong);
}

/** 无韵尾音节的中声是否以 i / y 开头（구개음화 与 ㄴ첨가 的触发条件）。 */
function isIorYVowel(vowel: string): boolean {
  // ㅣ(i)、ㅑ/ㅕ/ㅛ/ㅠ(y*)、以及复合元音里以 y/i 起头的
  return (
    vowel === 'ㅣ' ||
    vowel === 'ㅑ' ||
    vowel === 'ㅕ' ||
    vowel === 'ㅛ' ||
    vowel === 'ㅠ' ||
    vowel === 'ㅒ' ||
    vowel === 'ㅖ'
  );
}

// ─────────────────────────────────────────────────────────────
// 겹받침（双韵尾）解析
// ─────────────────────────────────────────────────────────────

/**
 * 겹받침 → [留作韵尾的音, 连音时移到下一音节初声的音]。
 *
 * 规则（实测示例锚定）：
 * - ㄳ → ㄱ 留，ㅅ 移（없다 的 ㅄ 同理）
 * - ㄵ → ㄴ 留，ㅈ 移（앉아[안자]）
 * - ㄶ → ㄴ 留，ㅎ 移（ㅎ 移到元音前会脱落，많이[마니]）
 * - ㄺ → ㄹ 留，ㄱ 移（읽어[일거]）⚠️ 辅音前例外见 resolveBatchimBeforeConsonant
 * - ㄻ → ㅁ 留，ㄹ 移（삶아[살마]）⚠️ 词尾/辅音前读 ㅁ
 * - ㄼ → ㄹ 留，ㅂ 移（넓이[너비]）⚠️ 밟다 例外读 ㅂ
 * - ㄽ → ㄹ 留，ㅅ 移
 * - ㄾ → ㄹ 留，ㅌ 移
 * - ㄿ → ㄹ 留，ㅍ 移
 * - ㅀ → ㄹ 留，ㅎ 移（잃어[이러]，ㅎ 脱落）
 * - ㅄ → ㅂ 留，ㅅ 移（없어[업서]）
 */
const BATCHIM_SPLIT: Readonly<Record<string, readonly [string, string]>> = {
  ㄳ: ['ㄱ', 'ㅅ'],
  ㄵ: ['ㄴ', 'ㅈ'],
  ㄶ: ['ㄴ', 'ㅎ'],
  ㄺ: ['ㄹ', 'ㄱ'],
  ㄻ: ['ㅁ', 'ㄹ'], // 连音时 ㄹ 移（삶아[살마]）；词尾读 ㅁ
  ㄼ: ['ㄹ', 'ㅂ'],
  ㄽ: ['ㄹ', 'ㅅ'],
  ㄾ: ['ㄹ', 'ㅌ'],
  ㄿ: ['ㄹ', 'ㅍ'],
  ㅀ: ['ㄹ', 'ㅎ'],
  ㅄ: ['ㅂ', 'ㅅ'],
};

/**
 * 7종성 대표소리：单韵尾在「词尾或辅音前」归约成的 7 个代表音。
 *
 * ㄱㅋㄲ→ㄱ｜ㄴ→ㄴ｜ㄷㅅㅈㅊㅌㅎ→ㄷ｜ㄹ→ㄹ｜ㅁ→ㅁ｜ㅂㅍ→ㅂ｜ㅇ→ㅇ
 *
 * ⚠️ 这只用于韵尾**留下**的场合。连音（下一音节是元音）时移过去的是**原音**，
 * 不是代表音 —— 옷이[오시] 用 ㅅ，不是 ㄷ。这是韩语者最容易写错的点。
 *
 * 实际的归约函数 resolveCoda（含 겹받침 处理）在下方「音变规则」段。
 */
const CODA_NEUTRALIZE: Readonly<Record<string, string>> = {
  ㄱ: 'ㄱ',
  ㅋ: 'ㄱ',
  ㄲ: 'ㄱ',
  ㄴ: 'ㄴ',
  ㄷ: 'ㄷ',
  ㅅ: 'ㄷ',
  ㅈ: 'ㄷ',
  ㅊ: 'ㄷ',
  ㅌ: 'ㄷ',
  ㅎ: 'ㄷ',
  ㅆ: 'ㄷ',
  ㄹ: 'ㄹ',
  ㅁ: 'ㅁ',
  ㅂ: 'ㅂ',
  ㅍ: 'ㅂ',
  ㅇ: 'ㅇ',
};

// ─────────────────────────────────────────────────────────────
// 音变规则
// ─────────────────────────────────────────────────────────────

/** 送气化：ㄱㄷㅂㅈ → ㅋㅌㅍㅊ（격음화）。 */
const ASPIRATE: Readonly<Record<string, string>> = {
  ㄱ: 'ㅋ',
  ㄷ: 'ㅌ',
  ㅂ: 'ㅍ',
  ㅈ: 'ㅊ',
};

/** 紧音化：ㄱㄷㅂㅅㅈ → ㄲㄸㅃㅆㅉ（경음화）。 */
const TENSE: Readonly<Record<string, string>> = {
  ㄱ: 'ㄲ',
  ㄷ: 'ㄸ',
  ㅂ: 'ㅃ',
  ㅅ: 'ㅆ',
  ㅈ: 'ㅉ',
};

/** 鼻音化：ㄱㄷㅂ → ㅇㄴㅁ（비음화，在 ㄴ/ㅁ 前）。 */
const NASALIZE: Readonly<Record<string, string>> = {
  ㄱ: 'ㅇ',
  ㄷ: 'ㄴ',
  ㅂ: 'ㅁ',
};

/** 能触发鼻音化的韵尾（归约后）。 */
const OBSTRUENT_CODA: ReadonlySet<string> = new Set(['ㄱ', 'ㄷ', 'ㅂ']);
/** 能与 ㅎ 结合送气的音（归约后韵尾，或初声）。 */
const ASPIRATABLE: ReadonlySet<string> = new Set(['ㄱ', 'ㄷ', 'ㅂ', 'ㅈ']);
/** 触发紧音化的韵尾（归约后）。ㄹ 含动词词干（갈비[갈삐]）。 */
const TENSIFY_TRIGGER: ReadonlySet<string> = new Set(['ㄱ', 'ㄷ', 'ㅂ', 'ㄹ']);
/** 被紧音化的初声。 */
const TENSIFY_TARGET: ReadonlySet<string> = new Set(['ㄱ', 'ㄷ', 'ㅂ', 'ㅅ', 'ㅈ']);
/** 鼻音初声。 */
const NASAL_ONSET: ReadonlySet<string> = new Set(['ㄴ', 'ㅁ']);

/** 内部可变音节表示（规则会原地修改 onset/coda）。 */
interface Syl {
  onset: string;
  vowel: string;
  coda: string;
}

/**
 * 把韵尾归约成实际发音（7종성 대표소리 + 겹받침 取留音）。
 *
 * 用于「韵尾留下」的场合：词尾、辅音前、以及各同化规则的输入。
 * 连音（移到下一音节初声）时**不用**这个 —— 那时移的是原音（옷이[오시] 用 ㅅ）。
 */
export function resolveCoda(coda: string): string {
  if (coda === '') return '';
  const split = BATCHIM_SPLIT[coda];
  if (split !== undefined) {
    // ㄺ 在辅音前/词尾读 ㄱ（읽다[익따]、닭[닥]、맑다[막따]），覆盖绝大多数实测词。
    const kept = coda === 'ㄺ' ? 'ㄱ' : split[0];
    return CODA_NEUTRALIZE[kept] ?? kept;
  }
  return CODA_NEUTRALIZE[coda] ?? coda;
}

/**
 * 连音（연음）：下一音节是元音（初声 ㅇ）时，韵尾移过去做初声。
 *
 * 关键细节：
 * - 移的是**原音**不是 7종성 代表音：옷이[오시]（ㅅ 移，不是 ㄷ）。
 * - ㅎ 在元音前脱落：좋아[조아]、많이[마니]（ㄶ 的 ㅎ 脱落后 ㄴ 移）。
 * - 겹받침：留音留下、移音移过去（없어[업서]、닭이[달기]、앉아[안자]）；
 *   但若移音是 ㅎ，则 ㅎ 脱落、改由留音移（많이[마니]、잃어[이러]）。
 * - 구개음화：移过去的 ㄷ/ㅌ 遇 i/y 元音变 ㅈ/ㅊ（같이[가치]、굳이[구지]）。
 */
function processLiaison(cur: Syl, next: Syl): void {
  const coda = cur.coda;
  let moving: string | null;

  const split = BATCHIM_SPLIT[coda];
  if (split !== undefined) {
    const [kept, link] = split;
    if (link === 'ㅎ') {
      // ㅎ 脱落，留音移过去（많이[마니]、잃어[이러]）
      moving = kept;
      cur.coda = '';
    } else {
      // 留音留下做韵尾，移音移到下一音节初声（없어[업서]、닭이[달기]）
      cur.coda = kept;
      moving = link;
    }
  } else if (coda === 'ㅎ') {
    // 单 ㅎ 在元音前脱落（좋아[조아]）
    cur.coda = '';
    moving = null;
  } else {
    // 单韵尾：原音移过去
    cur.coda = '';
    moving = coda;
  }

  if (moving !== null) {
    // 구개음화：ㄷ/ㅌ + i/y 元音 → ㅈ/ㅊ
    if ((moving === 'ㄷ' || moving === 'ㅌ') && isIorYVowel(next.vowel)) {
      moving = moving === 'ㄷ' ? 'ㅈ' : 'ㅊ';
    }
    next.onset = moving;
  }
}

/**
 * 同化：下一音节是辅音时，韵尾与初声相互影响。
 *
 * 规则按固定顺序应用（顺序错了结果就错）：
 * 1. ㅎ 处理（送气/脱落/鼻音化）—— 最特殊，先做
 * 2. 初声 ㅎ 处理（韵尾送气后移过去，或 ㅎ 脱落）
 * 3. 비음화（鼻音化）
 * 4. 유음화（流音化）
 * 5. 경음화（紧音化）
 * 6. 韵尾归约成 7종성
 */
function processAssimilation(cur: Syl, next: Syl): void {
  let coda = cur.coda;
  let onset = next.onset;

  // ── 1. 韵尾含 ㅎ（单 ㅎ / ㄶ / ㅀ）──
  let codaHasH = false;
  let codaBase = coda; // 去掉 ㅎ 后的基底
  if (coda === 'ㅎ') {
    codaHasH = true;
    codaBase = '';
  } else if (coda === 'ㄶ') {
    codaHasH = true;
    codaBase = 'ㄴ';
  } else if (coda === 'ㅀ') {
    codaHasH = true;
    codaBase = 'ㄹ';
  }

  if (codaHasH) {
    if (ASPIRATABLE.has(onset)) {
      // ㅎ + ㄱㄷㅂㅈ → 送气，ㅎ 脱落（좋고[조코]、놓다[노타]）
      onset = ASPIRATE[onset]!;
      coda = codaBase;
    } else if (NASAL_ONSET.has(onset)) {
      // ㅎ + ㄴㅁ → ㅎ 鼻音化成 ㄴ（좋네요[존네요]、많네[만네]）
      coda = codaBase === '' ? 'ㄴ' : codaBase;
    } else {
      // ㅎ + ㄹ/其他 → ㅎ 脱落（놓려고[노려고]）
      coda = codaBase;
    }
  }

  // ── 2. 初声是 ㅎ ──
  if (onset === 'ㅎ') {
    const reduced = resolveCoda(coda);
    if (ASPIRATABLE.has(reduced)) {
      // ㄱㄷㅂㅈ + ㅎ → 韵尾送气并移到初声，ㅎ 脱落（입학[이팍]、축하[추카]）
      onset = ASPIRATE[reduced]!;
      coda = '';
    } else {
      // 鼻音/ㄹ + ㅎ → ㅎ 脱落，初声变 ㅇ（안하다[안아다] 类）
      onset = 'ㅇ';
    }
  }

  // ── 3. 비음화（鼻音化）──
  const reducedNasal = resolveCoda(coda);
  if (OBSTRUENT_CODA.has(reducedNasal) && NASAL_ONSET.has(onset)) {
    coda = NASALIZE[reducedNasal]!; // 학문[항문]、받는[반는]
  }

  // ── 4. 유음화（流音化）──
  const reducedLiquid = resolveCoda(coda);
  if (reducedLiquid === 'ㄴ' && onset === 'ㄹ') {
    coda = 'ㄹ'; // 신라[실라]
  } else if (reducedLiquid === 'ㄹ' && onset === 'ㄴ') {
    onset = 'ㄹ'; // 설날[설랄]
  }

  // ── 5. 경음화（紧音化）──
  const reducedTense = resolveCoda(coda);
  if (TENSIFY_TRIGGER.has(reducedTense) && TENSIFY_TARGET.has(onset)) {
    onset = TENSE[onset]!; // 학교[학꾜]、있다[읻따]、식당[식땅]
  }

  // ── 6. 收尾：韵尾归约，初声写回 ──
  cur.coda = resolveCoda(coda);
  next.onset = onset;
}

/**
 * 对一段谚文应用全部音变规则，返回实际读音（仍是谚文）。
 *
 * 处理单位是「谚文连续段」：空格、标点、非谚文字符会**打断**规则应用
 * （词边界处不跨词同化，避免过度应用）。每个连续段内部逐边界左到右处理。
 *
 * 非谚文字符原样保留。
 */
export function applyPhonology(text: string): string {
  const chars = [...text];
  // 先分解：谚文音节 → Syl，其他 → 透传标记
  const items: Array<{ kind: 'syl'; syl: Syl; ch: string } | { kind: 'raw'; ch: string }> = [];
  for (const ch of chars) {
    const dec = decomposeHangul(ch);
    if (dec !== null) {
      items.push({ kind: 'syl', syl: { onset: dec.onset, vowel: dec.vowel, coda: dec.coda }, ch });
    } else {
      items.push({ kind: 'raw', ch });
    }
  }

  // 逐边界处理：只有相邻两个都是谚文音节时才应用规则
  for (let i = 0; i < items.length; i++) {
    const cur = items[i];
    if (cur === undefined || cur.kind !== 'syl' || cur.syl.coda === '') continue;
    const nxt = items[i + 1];
    if (nxt === undefined || nxt.kind !== 'syl') {
      // 词尾：韵尾归约成 7종성
      cur.syl.coda = resolveCoda(cur.syl.coda);
      continue;
    }
    if (nxt.syl.onset === 'ㅇ') {
      processLiaison(cur.syl, nxt.syl);
    } else {
      processAssimilation(cur.syl, nxt.syl);
    }
  }

  // 重新合成
  let out = '';
  for (const it of items) {
    if (it.kind === 'raw') {
      out += it.ch;
      continue;
    }
    const composed = composeHangul(it.syl);
    out += composed ?? it.ch; // 合成失败（理论不应发生）则保留原字
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// RR 转写（国语罗马字表记法 · transcription 模式）
// ─────────────────────────────────────────────────────────────

/**
 * 初声 → RR。
 *
 * ⚠️ ㄹ 作初声时 RR 写 r（라→ra）。词首 두음법칙（ㄹ→ㄴ/脱落）是正字法层面，
 * 转写实际读音时不需要 —— 歌词里 ㄹ 初声就发 [r]。
 */
const RR_ONSET: Readonly<Record<string, string>> = {
  ㄱ: 'g',
  ㄲ: 'kk',
  ㄴ: 'n',
  ㄷ: 'd',
  ㄸ: 'tt',
  ㄹ: 'r',
  ㅁ: 'm',
  ㅂ: 'b',
  ㅃ: 'pp',
  ㅅ: 's',
  ㅆ: 'ss',
  ㅇ: '',
  ㅈ: 'j',
  ㅉ: 'jj',
  ㅊ: 'ch',
  ㅋ: 'k',
  ㅌ: 't',
  ㅍ: 'p',
  ㅎ: 'h',
};

/** 中声 → RR。 */
const RR_VOWEL: Readonly<Record<string, string>> = {
  ㅏ: 'a',
  ㅐ: 'ae',
  ㅑ: 'ya',
  ㅒ: 'yae',
  ㅓ: 'eo',
  ㅔ: 'e',
  ㅕ: 'yeo',
  ㅖ: 'ye',
  ㅗ: 'o',
  ㅘ: 'wa',
  ㅙ: 'wae',
  ㅚ: 'oe',
  ㅛ: 'yo',
  ㅜ: 'u',
  ㅝ: 'wo',
  ㅞ: 'we',
  ㅟ: 'wi',
  ㅠ: 'yu',
  ㅡ: 'eu',
  ㅢ: 'ui',
  ㅣ: 'i',
};

/**
 * 韵尾 → RR（7종성 대표소리）。
 *
 * ㄱ→k、ㄴ→n、ㄷ→t、ㄹ→l、ㅁ→m、ㅂ→p、ㅇ→ng。
 * 这是「韵尾留下」时的转写；连音移走后按初声表转写（所以 옷이 → o + si）。
 */
const RR_CODA: Readonly<Record<string, string>> = {
  ㄱ: 'k',
  ㄴ: 'n',
  ㄷ: 't',
  ㄹ: 'l',
  ㅁ: 'm',
  ㅂ: 'p',
  ㅇ: 'ng',
};

/**
 * 把一个（已应用音变的）音节块转成 RR 罗马音。
 *
 * 非谚文音节原样返回（拉丁字母、数字、标点等）。
 */
export function syllableToRomaji(ch: string): string {
  const dec = decomposeHangul(ch);
  if (dec === null) return ch;
  const onset = RR_ONSET[dec.onset] ?? '';
  const vowel = RR_VOWEL[dec.vowel] ?? dec.vowel;
  // 韵尾先归约成 7종성 再转写（applyPhonology 通常已归约，这里兜底）
  const codaResolved = resolveCoda(dec.coda);
  const coda = codaResolved === '' ? '' : (RR_CODA[codaResolved] ?? '');
  return onset + vowel + coda;
}

export function koreanToRomaji(text: string): string[] {
  const pronounced = applyPhonology(text);
  const out: string[] = [];
  for (const ch of pronounced) {
    if (isHangulSyllable(ch)) {
      out.push(syllableToRomaji(ch));
    } else {
      out.push(ch); // 非谚文原样（空格、标点、拉丁字母）
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 主入口
// ─────────────────────────────────────────────────────────────

/** 一次韩语音变 + 转写的完整结果。 */
export interface KoreanPhonologyResult {
  /** 实际读音（谚文），如 옷이 → 오시 */
  readonly pronounced: string;
  /** RR 罗马音音节序列，与 pronounced 里的谚文音节一一对应 */
  readonly romaji: readonly string[];
  /** 输入里的谚文音节数（= romaji 里谚文来源的 token 数） */
  readonly syllableCount: number;
  /** 输入是否含谚文（全非谚文时音变无意义） */
  readonly hasHangul: boolean;
}

export function koreanPhonology(text: string): KoreanPhonologyResult {
  const pronounced = applyPhonology(text);
  const romaji: string[] = [];
  let syllableCount = 0;
  let hasHangul = false;
  for (const ch of pronounced) {
    if (isHangulSyllable(ch)) {
      romaji.push(syllableToRomaji(ch));
      syllableCount++;
      hasHangul = true;
    } else {
      romaji.push(ch);
    }
  }
  // 输入里只要有谚文就算 hasHangul（pronounced 可能把某些谚文变成非谚文？不会，但保险）
  if (!hasHangul) {
    for (const ch of text) {
      if (isHangulSyllable(ch)) {
        hasHangul = true;
        break;
      }
    }
  }
  return { pronounced, romaji, syllableCount, hasHangul };
}
