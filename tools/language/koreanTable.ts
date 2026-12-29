/** 韩语 RR 音节候选。优先使用韩语专有读音，再查共享读音或简化韵尾。中文近似字仅用于唤起记忆。
 * Adapted from gianfans (GPL-3.0-only). See THIRD_PARTY.md.
 */

import type { HomophoneTableEntry } from './table.js';
import { JA_ROMAJI_TABLE, normalizeRomaji } from './table.js';

// ─────────────────────────────────────────────────────────────
// 实测音节表
// ─────────────────────────────────────────────────────────────

/**
 * 韩语 RR 音节 → 中文候选字。
 *
 * 只收**日语表覆盖不到**的音节；能复用 JA_ROMAJI_TABLE 的（ga/go/ji/ra/do/ba/
 * da/nu/si/so/cha/ha/mu/na/pi/ri/su/to/a/gi/ja/ma/mi/po/ro/ru/ryo/u/yu，实测 31 种）
 * 不重复收录，由 lookupKoSyllable 兜到日语表。
 *
 * 键是归一化后的 RR 音节（小写、无空格）。
 */
export const KO_SYLLABLE_TABLE: Readonly<Record<string, HomophoneTableEntry>> = {
  // ── 无韵尾：韩语特有元音 ────────────────────────────────
  //
  // eo[ʌ] 与 eu[ɯ] 是中文完全没有的两个元音，也是实测最高频的特有音
  // （eu 23 次、eo 13 次）。取舍见文件头。

  // ㅓ [ʌ]：比中文 o 更央、更开。「哦」是现有字里最接近的。
  eo: { candidates: ['哦', '噢'], note: 'ㅓ [ʌ]，中文无此元音，用 o 类字近似' },
  beo: { candidates: ['波', '伯'] },
  seo: { candidates: ['所', '索'] },
  meo: { candidates: ['摸', '莫'] },
  gyeo: { candidates: [], alts: ['觉'], note: '[kjʌ]，中文无 g+io 音节' },
  ryeo: { candidates: [], alts: ['略'], note: '[ɾjʌ]，略 是复韵母 üe' },
  yeo: { candidates: ['哟', '约'], note: 'ㅕ [jʌ]' },
  jeol: { candidates: [], alts: ['绝'], note: '见 -l 韵尾组' },

  // ㅡ [ɯ]：实测最高频的特有元音（23 次）。
  // 关键洞察：中文 si/zi/ci 的韵母 [ɿ] 是舌尖前元音，听感上最接近 [ɯ]，
  // 所以 s/j 之后用「斯/资」；其他声母退到 [ɤ] 类（额/德/格）。
  eu: { candidates: ['额', '厄'], note: 'ㅡ [ɯ] 单独出现，中文无对应，用 [ɤ] 类近似' },
  seu: { candidates: ['斯', '思'], note: '[sɯ]，中文 sī 的 [ɿ] 最接近' },
  jeu: { candidates: ['资', '兹'], note: '[tsɯ]，同上' },
  deu: { candidates: ['德'], note: '[tɯ]。得 有 dé/de/děi 三读，在黑名单里，故只留「德」' },
  geu: { candidates: ['格', '哥'] },
  gui: { candidates: ['基', '归'], note: '긔/의 在词中实际读 [i]，实测来源 속의→sogui' },
  ui: { candidates: ['衣', '意'], note: 'ㅢ 词中读 [i]，词首读 [ɯi]' },
  twi: { candidates: ['推'], note: '[tʰwi]，中文 tuī 接近' },

  // ㅐ[ɛ] / ㅔ[e] / ㅚ[we] / ㅞ[we] / ㅙ[wɛ]：

  ae: { candidates: [], alts: ['哎', '哀'], note: 'ㅐ [ɛ] 是单元音，中文 ai 是复韵母会滑音' },
  hae: { candidates: [], alts: ['嗨', '黑'], note: '实测 4 次，高频但无好字' },
  nae: { candidates: [], alts: ['奈', '耐'] },
  dae: { candidates: [], alts: ['代', '大'] },
  gae: { candidates: [], alts: ['盖', '该'] },
  e: { candidates: [], alts: ['诶'], note: 'ㅔ [e]，诶/欸 都是高歧义多音字' },
  ye: { candidates: [], alts: ['耶'], note: 'ㅖ [je]' },
  yae: { candidates: [], alts: ['耶'], note: 'ㅒ [jɛ]' },
  we: { candidates: [], alts: ['威'], note: 'ㅞ [we]；日语表 we 同处理' },
  oe: { candidates: [], alts: ['威'], note: 'ㅚ 现代韩语读 [we]' },
  wae: { candidates: [], alts: ['歪'], note: 'ㅙ [wɛ]' },

  // 复合元音里中文有对应的
  wa: { candidates: ['哇', '娃', '瓦'], note: 'ㅘ [wa]，与日语 wa 同' },
  wo: { candidates: ['沃', '我'], note: 'ㅝ [wʌ]' },
  wi: { candidates: ['威', '维'], note: 'ㅟ [wi]' },
  mwo: { candidates: ['摸', '莫'], note: '뭐 [mwo]，实测 2 次' },
  nwa: { candidates: ['努哇'], note: '[nwa]，中文无单字，用双字（同日语表 nya→尼亚 的处理）' },
  bwa: { candidates: ['布哇'], note: '[pwa]，同上' },

  //
  // 这是韩语相对日语的优势：안→安、강→康 的鼻音韵尾中文直接有。

  // -n
  an: { candidates: ['安', '岸'] },
  in: { candidates: ['因', '音'] },
  geun: { candidates: ['根'], note: '[kɯn]' },
  deun: { candidates: ['敦'], note: '[tɯn]，敦 的 [un] 接近' },
  rin: { candidates: ['林', '因'], note: 'ㄹ 初声用 l 近似（中文无闪音）' },
  on: { candidates: [], alts: ['温'], note: '中文无 on；且与英文 on 高度歧义，见歧义组' },
  kan: { candidates: ['看', '坎'] },
  nen: { candidates: ['嫩'], note: '[nɛn]' },
  neun: { candidates: ['嫩'], note: '[nɯn]，与 nen 同字（元音差异中文无法表达）' },
  seun: { candidates: ['孙'], note: '[sɯn]' },
  teun: { candidates: ['吞'], note: '[tʰɯn]' },
  eun: { candidates: ['恩'], note: '[ɯn]，은/읕 的高频读音' },
  un: { candidates: ['温'], note: '[un]' },
  man: { candidates: ['曼', '慢'] },
  san: { candidates: ['三', '山'] },
  han: { candidates: ['汉', '韩'] },
  nan: { candidates: ['南'], note: '难 有 nán/nàn 两读，在 POLYPHONIC_BLOCKLIST 里' },
  dan: { candidates: ['单', '但'] },
  ban: { candidates: ['班', '半'] },
  gan: { candidates: ['甘'], note: '干 有 gān/gàn 两读，在黑名单里' },
  tan: { candidates: ['坦', '叹'] },
  pan: { candidates: ['潘', '判'] },
  mun: { candidates: ['门', '问'] },
  bun: { candidates: ['本'], note: '[pun]。分 在黑名单里（fēn/fèn），不放候选' },
  sun: { candidates: ['孙', '顺'] },
  gun: { candidates: ['军', '滚'] },
  hun: { candidates: ['昏', '魂'] },
  jun: { candidates: ['俊', '准'] },
  chun: { candidates: ['春', '村'] },
  min: { candidates: ['民', '敏'] },
  sin: { candidates: ['新', '信'] },
  jin: { candidates: ['金', '真'], note: '金 是 -m 收，但中文 jīn 的听感比「基恩」更接近' },
  bin: { candidates: ['宾', '彬'] },
  pin: { candidates: ['品', '拼'] },
  gin: { candidates: ['基恩'], note: '中文无 gin 音节，用双字' },
  don: { candidates: ['东'], note: '中文无 don；东 是 -ng，但听感比「多恩」顺' },
  son: { candidates: ['孙'], note: '中文无 son' },
  non: { candidates: ['弄'], note: '中文无 non' },
  jon: { candidates: [], alts: ['尊'], note: '中文无 jon' },
  con: { candidates: [], alts: ['聪'], note: '中文无 con' },
  ton: { candidates: ['通'], note: '中文无 ton' },
  hon: { candidates: ['红'], note: '中文无 hon' },
  won: { candidates: ['温'], note: '[won]，원' },
  yon: { candidates: ['永'], note: '[jon]' },
  yan: { candidates: ['燕', '烟'] },
  yun: { candidates: ['云', '允'] },
  myeon: { candidates: ['面'], note: '[mjʌn]，中文 miàn 的听感接近' },
  reun: { candidates: ['伦'], note: '[ɾɯn]，中文无 r+ɯ+n，用 l 声母近似' },

  // -ng
  bang: { candidates: ['邦', '帮'] },
  haeng: { candidates: ['恒', '亨'], note: '行 有 xíng/háng 两读，在黑名单里' },
  nyang: { candidates: ['娘'] },
  chung: { candidates: ['冲', '充'] },
  gang: { candidates: ['刚', '江'] },
  gong: { candidates: ['工', '公'] },
  sang: { candidates: ['桑', '上'] },
  jang: { candidates: ['张', '章'] },
  cheong: { candidates: ['清', '青'] },
  seong: { candidates: ['成', '城'] },
  yeong: { candidates: ['英', '永'] },
  eung: { candidates: ['英'], note: '[ɯŋ]。应 在黑名单里（yīng/yìng），故只留「英」' },
  ung: { candidates: ['翁'], note: '[uŋ]' },
  ang: { candidates: ['昂', '盎'] },
  mang: { candidates: ['芒', '忙'] },
  nang: { candidates: ['囊'] },
  tang: { candidates: ['汤', '唐'] },
  pang: { candidates: ['旁', '庞'] },
  song: { candidates: ['松', '宋'] },
  dong: { candidates: ['东', '冬'] },
  nong: { candidates: ['农', '弄'] },
  jong: { candidates: ['宗'], note: '[tɕoŋ]。中 在黑名单里（zhōng/zhòng），故只留「宗」' },
  chong: { candidates: ['聪'] },
  hong: { candidates: ['红', '宏'] },
  bung: { candidates: ['崩'] },
  ping: { candidates: ['平', '评'] },
  ting: { candidates: ['听', '廷'] },
  ging: { candidates: [], alts: ['京'], note: '中文无 ging' },
  ring: { candidates: [], alts: ['零'], note: '中文无 ring' },
  sing: { candidates: [], alts: ['星'], note: '中文无 sing（中文是 xing）' },
  yung: { candidates: ['永'], note: '[juŋ]' },

  // ── -k / -t / -p / -l / -m 韵尾：中文无对应 ──────────────
  //
  // **这里刻意只收 -m，不收 -k/-t/-p/-l。**
  //

  // 「忽略韵尾，取声母+元音近似」。而这条规则已经由 lookupKoSyllable 的
  // coda-stripping fallback 实现了 —— `bok`→剥 k→`bo`→['波','伯']，
  // `bal`→剥 l→`ba`→['巴','八']，`deut`→剥 t→`deu`→['德']。
  //
  // 逐个建条目（gak/gat/gal/gam/gan/gang × 19 onset × 21 vowel）会有上千条，
  // 且 -k/-t/-p/-l 四组的候选字完全相同（都等于无韵尾版本），纯属冗余。
  //
  // **-m 是例外**：中文的 -n 韵尾字听感上比「完全忽略韵尾」更接近 [m]
  // （都是鼻音收尾）。감[kam]→「甘」[kan] 比 →「嘎」[ka] 更像。
  // 所以 -m 单独建条目，映射到中文 -n/-ng 字。
  //
  // 未在表中的 -m 音节仍会 fallback 到无韵尾版本，只是丢了鼻音感。

  // -m（映射到中文 -n / -ng）
  gam: { candidates: ['甘', '感'], note: '[kam]，用 -n 韵尾近似' },
  geum: { candidates: ['根'], note: '[kɯm]' },
  um: { candidates: ['姆'], note: '[um]，姆 是 m+u，听感接近' },
  meom: { candidates: ['蒙'], note: '[mʌm]' },
  meum: { candidates: ['姆'], note: '[mɯm]' },
  nam: { candidates: ['南', '男'], note: '[nam]，남 高频' },
  sam: { candidates: ['三'], note: '[sam]。参 在黑名单里（cān/shēn/cēn），故只留「三」' },
  dam: { candidates: ['单', '担'] },
  tam: { candidates: ['坦', '探'] },
  ham: { candidates: ['汉', '含'] },
  jam: { candidates: ['站', '展'], note: '[tɕam]，中文无 jam 音节，用 -n 韵尾近似' },
  im: { candidates: ['音', '因'], note: '[im]' },
  sim: { candidates: ['心', '新'], note: '[sim]' },
  gim: { candidates: ['金', '今'], note: '[kim]，김 是韩语最高频音节之一' },
  rim: { candidates: ['林'], note: '[ɾim]' },
  pim: { candidates: ['品', '拼'] },
  eum: { candidates: ['恩'], note: '[ɯm]，음' },
  yeom: { candidates: ['严', '言'] },
  beom: { candidates: ['本', '奔'] },
  heum: { candidates: ['昏', '魂'] },
  seum: { candidates: ['孙'], note: '[sɯm]' },
  neom: { candidates: ['嫩'] },
  deum: { candidates: ['敦'] },

  // ── 补漏：剥掉 coda 后仍查不到的 onset+vowel 组合 ─────────
  //
  // fallback 剥掉韵尾后要能命中，前提是「无韵尾版本」在表里。
  // 下面这些是实测遇到、但 KO 表和 JA 表都没有的核。
  jeo: { candidates: [], alts: ['借'], note: '[tɕʌ]，中文 j 后只接 i/ü，无 je 音节；借 是复韵母' },
  myeo: { candidates: [], alts: ['谬'], note: '[mjʌ]，中文无对应' },
  reu: { candidates: [], alts: ['勒'], note: '[ɾɯ]，中文无 r+ɯ；勒 有 lè/lēi 两读' },
  jyeo: { candidates: [], alts: ['觉'] },
  kyeo: { candidates: [], alts: ['觉'] },
  tyeo: { candidates: [], alts: ['觉'] },
  pyeo: { candidates: [], alts: ['标'] },
  byeo: { candidates: [], alts: ['标'] },
  hyeo: { candidates: [], alts: ['消'] },
  kko: { candidates: ['果', '国'], note: 'ㄲ 紧音，中文无对立，归并到 ko' },
  kka: { candidates: ['嘎', '噶'] },
  kku: { candidates: ['古', '顾'], note: 'ㄲ 是紧音（不送气），归并到中文 g 声母而非 k' },
  tta: { candidates: ['大', '打'], note: '[实测来源 dda win]' },
  ttu: { candidates: ['度', '杜'] },
  ppa: { candidates: ['巴', '吧'] },
  ppo: { candidates: ['波', '伯'] },
  ssu: { candidates: ['苏', '速'] },
  ssa: { candidates: ['撒', '仨'] },
  jja: { candidates: ['加', '家'] },
  jji: { candidates: ['基', '机', '几'], note: '[实测 2 次 jjil]，剥 l 后落到这里' },
  jjo: { candidates: [], alts: ['硕'], note: '[t͈ɕo]，中文无 jo 音节；硕 的声母是 sh，差得远' },
  ddwi: { candidates: ['堆', '推'], note: 'ㄸ+ㅟ [t͈wi]，紧音不送气故「堆」在前' },
  ggo: { candidates: ['果', '国'], note: '[实测来源 ggo yeo beo rin]' },

  // ── 英文 / 韩文歧义片段：一律保留罗马音 ─────────────────
  //
  // 实测发现短英文词与合法 RR 音节**真实重叠**：it(5) up(4) at(1) win(1) tin(1)
  // 既是英文词，也能由谚文拼出（있→it、업→up、앗→at、윈→win、틴→tin）。
  //
  // 统一处置为「保留罗马音」，因为两种情况下这都是对的：

  //

  it: { candidates: [], note: '英文 it / 韩语 있 歧义，两者都该保留原文' },
  up: { candidates: [], note: '英文 up / 韩语 업 歧义' },
  at: { candidates: [], note: '英文 at / 韩语 앗 歧义' },
  win: { candidates: [], note: '英文 win / 韩语 윈 歧义' },
  tin: { candidates: [], note: '英文 tin / 韩语 틴 歧义；且中文无 tin 音节' },

  // ── ㄹ 的 l- 变体（QQ roma 罗马化不统一）─────────────────
  //

  // `ri`(2) 与 `lin`(2) 并存 —— 它按实际发音写：词首 [ɾ]→r，词中 [l]→l。
  // 所以 r- 与 l- 两种拼写都要收，指向同一组候选（同日语表 shi/si 的处理）。
  //
  // 附带好处：中文 l 声母音节比 r 声母丰富得多（la/li/lu/lan/lang/ling…），
  // 而中文 r 是卷舌擦音 [ʐ]，跟韩语 ㄹ 的 [l] 其实不像。所以 l- 变体的谐音
  // 质量普遍**高于** r- 变体。
  la: { candidates: ['拉', '啦'] },
  li: { candidates: ['里', '理', '离'] },
  lu: { candidates: ['路', '鲁', '陆'] },
  le: { candidates: [], alts: ['勒'], note: '勒 有 lè/lēi 两读' },
  lo: { candidates: [], alts: ['咯'], note: '中文无 lo 音节' },
  leo: { candidates: [], alts: ['勒哦'], note: '[lʌ]，中文无对应' },
  lyeo: { candidates: [], alts: ['略'] },
  lyo: { candidates: ['辽'], note: '[ljo]' },
  lya: { candidates: ['利亚'], note: '[lja]，中文无单字' },
  lyu: { candidates: ['流', '留'] },
  lin: { candidates: ['林', '临'], note: '来自 찔린，QQ 写 l 不写 r' },
  lam: { candidates: ['蓝', '兰'] },
  lang: { candidates: ['浪', '郎'] },
  ling: { candidates: ['零', '令'] },
  lan: { candidates: ['兰', '蓝'] },
  lung: { candidates: ['龙', '隆'] },
  // lip / lit / lil / lak / lap / lat / lal / lok / luk / lul 刻意不建条目：
  // 剥掉韵尾后与 li / la / lo / lu 完全同音，由 coda-stripping fallback 统一处理。
  // 建了反而会让候选数不一致（表里给 1 个，fallback 给 3 个）。
};

// ─────────────────────────────────────────────────────────────
// 查表
// ─────────────────────────────────────────────────────────────

/** RR 的 7종성 韵尾（长者优先，避免 ng 被 n 截断）。 */
const RR_CODAS = ['ng', 'k', 'n', 't', 'l', 'm', 'p'] as const;

/** 剥掉 RR 音节的韵尾，返回 [核, 韵尾]。无韵尾时韵尾为 ''。 */
export function splitRrCoda(rr: string): readonly [string, string] {
  for (const c of RR_CODAS) {
    if (rr.length > c.length && rr.endsWith(c)) {
      return [rr.slice(0, -c.length), c] as const;
    }
  }
  return [rr, ''] as const;
}

/** 紧音 onset → 对应的不送气音。 */
const TENSE_TO_PLAIN: Readonly<Record<string, string>> = {
  kk: 'g',
  tt: 'd',
  pp: 'b',
  ss: 's',
  jj: 'j',
};

export function mergeTenseOnset(rr: string): string {
  for (const tense of Object.keys(TENSE_TO_PLAIN)) {
    if (rr.startsWith(tense)) return TENSE_TO_PLAIN[tense]! + rr.slice(tense.length);
  }
  return rr;
}

/**
 * ㄹ 的 l- / r- 归并（统一成 r-）。
 *
 * 标准 RR 里 ㄹ 作初声写 r，但实测 QQ roma 按实际发音写（词首 [ɾ]→r、
 * 词中 [l]→l），同一首歌里 `ri` 与 `lin` 并存。归并到 r- 是因为
 * JA_ROMAJI_TABLE 有完整的 ra/ri/ru/re/ro 系列，且其候选字本来就是 l 近似
 * （日语表 ra 的 note：「中文无闪音，用 l 近似」）。
 */
export function mergeLR(rr: string): string {
  return rr.startsWith('l') ? 'r' + rr.slice(1) : rr;
}

/** 在两张表里直接查（不做任何归并）。 */
function lookupDirect(key: string): HomophoneTableEntry | null {
  return KO_SYLLABLE_TABLE[key] ?? JA_ROMAJI_TABLE[key] ?? null;
}

/** 对一个键尝试全部归并变体（紧音、l→r、两者叠加）。 */
function lookupVariants(key: string): HomophoneTableEntry | null {
  const direct = lookupDirect(key);
  if (direct !== null) return direct;

  const tense = mergeTenseOnset(key);
  if (tense !== key) {
    const hit = lookupDirect(tense);
    if (hit !== null) return hit;
  }

  const lr = mergeLR(key);
  if (lr !== key) {
    const hit = lookupDirect(lr);
    if (hit !== null) return hit;
  }

  const both = mergeLR(tense);
  if (both !== key && both !== tense && both !== lr) {
    const hit = lookupDirect(both);
    if (hit !== null) return hit;
  }

  return null;
}

export function lookupKoSyllable(romaji: string): HomophoneTableEntry | null {
  const key = normalizeRomaji(romaji);
  if (key === '') return null;

  const withCoda = lookupVariants(key);
  if (withCoda !== null) return withCoda;

  const [core, coda] = splitRrCoda(key);
  if (coda === '') return null;

  return lookupVariants(core);
}

export function isCodaDropped(romaji: string): boolean {
  const key = normalizeRomaji(romaji);
  if (key === '') return false;
  if (lookupVariants(key) !== null) return false; // 带韵尾就命中，没丢
  const [, coda] = splitRrCoda(key);
  return coda !== '' && lookupKoSyllable(key) !== null;
}
