/** 日语罗马音到中文提示候选。先排除容易误读的多音字，允许没有好候选的音保留拉丁字母。单曲手改与私人词库在外层合并。
 * Adapted from gianfans (GPL-3.0-only). See THIRD_PARTY.md.
 */

// ─────────────────────────────────────────────────────────────
// 归一化
// ─────────────────────────────────────────────────────────────

export function normalizeRomaji(token: string): string {
  return token.trim().toLowerCase();
}

export function isPlaceholderToken(token: string): boolean {
  return token.trim() === '';
}

export function isSokuonToken(token: string): boolean {
  const t = normalizeRomaji(token);
  return t.startsWith("'") && t.length <= 3;
}

// ─────────────────────────────────────────────────────────────
// 多音字黑名单
// ─────────────────────────────────────────────────────────────

export const POLYPHONIC_BLOCKLIST: ReadonlySet<string> = new Set([
  // 结构助词：读音完全由语法位置决定，单看必错
  '的',
  '得',
  '地',
  '了',
  '着',
  // 两个读音都是高频实词
  '和',
  '都',
  '还',
  '会',
  '说',
  '重',
  '少',
  '好',
  '行',
  '长',
  '为',
  '中',
  '空',
  '数',
  '乐',
  '发',
  '教',
  '传',
  '弹',
  '曲',
  '差',
  '强',
  '便',
  '参',
  '相',
  '当',
  '只',
  '觉',
  '落',
  '藏',
  '血',
  '薄',
  '模',
  '难',
  '处',
  '系',
  '干',
  '朝',
  '曾',
  '更',
  '假',
  '种',
  '应',
  '间',
  '分',
  '切',
  '折',
  '载',
  '降',
  '量',
  '尽',
  '要',
  // 语气词：轻声 + 本音两读
  '呢',
  '吗',
]);

// ─────────────────────────────────────────────────────────────
// 默认表
// ─────────────────────────────────────────────────────────────

export interface HomophoneTableEntry {
  readonly candidates: readonly string[];
  /** 被硬排除规则挡掉的次优字，仅供校对界面手动挑选 */
  readonly alts?: readonly string[];
  /** 为什么没有好的对应音。仅用于文档/调试，不参与逻辑 */
  readonly note?: string;
}

/**
 * 日语罗马音 → 中文候选字。
 *
 * 键是**归一化后**的音节（小写、无空格）。黑本式与训令式两种拼写都收，
 * 指向同一组候选（实测同一首歌里 shi/si、ji/zi 并存）。
 */
export const JA_ROMAJI_TABLE: Readonly<Record<string, HomophoneTableEntry>> = {
  // ── 元音 ────────────────────────────────────────────────
  a: { candidates: ['啊', '阿'] },
  i: { candidates: [], alts: ['一', '衣', '伊'], note: '中文 i 一律写作 yi-，带 j 介音；可保留罗马音' },
  u: { candidates: ['乌', '呜'] },
  e: { candidates: [], alts: ['诶', '欸'], note: '诶/欸 都是高歧义多音字（ê/ē/é/ě/è），按规则排除' },
  o: { candidates: ['哦', '噢'] },

  // ── か行 ────────────────────────────────────────────────
  ka: { candidates: ['卡', '咖'] },
  ki: { candidates: ['基', '机', '奇'] },
  ku: { candidates: ['库', '苦', '酷'] },
  ke: { candidates: ['科', '克', '可'] },
  ko: { candidates: ['阔', '扣', '果'], note: '中文无 ko，阔/扣 带 u 介音，果 带 g 声母差异' },

  // ── さ行（し = shi / si 两种拼写）─────────────────────────
  sa: { candidates: ['撒', '仨'] },
  shi: { candidates: ['西', '诗', '师'] },
  si: { candidates: ['西', '诗', '师'] },
  su: { candidates: ['苏', '速', '素'] },
  se: { candidates: ['色', '瑟'] },
  so: { candidates: ['索', '所'] },

  // ── た行（ち = chi / ti，つ = tsu）────────────────────────
  ta: { candidates: ['塔', '他', '踏'] },
  chi: { candidates: ['七', '奇', '起'] },
  ti: { candidates: ['七', '奇', '起'] },
  tsu: { candidates: ['次', '促', '粗'] },
  tu: { candidates: ['次', '促', '粗'] },
  te: { candidates: ['特', '忑'] },
  to: { candidates: ['托', '拖', '妥'] },

  // ── な行 ────────────────────────────────────────────────
  na: { candidates: ['纳', '娜'], alts: ['那'], note: '那 有 nà/nèi/nuó 三读，降级为 alt' },
  ni: { candidates: ['你', '尼', '泥'] },
  nu: { candidates: ['努', '怒'] },
  ne: { candidates: [], alts: ['呢', '讷'], note: '呢 有 ne/ní 两读；讷 太生僻' },
  no: { candidates: ['诺', '挪'] },

  // ── は行（ふ = fu）───────────────────────────────────────
  ha: { candidates: ['哈', '蛤'] },
  hi: { candidates: ['希', '西'] },
  fu: { candidates: ['夫', '福', '弗'] },
  hu: { candidates: ['夫', '福', '弗'] },
  he: { candidates: ['赫', '贺'], alts: ['黑'], note: '黑 hēi 是 ei 复韵母，会滑音，降级为 alt' },
  ho: { candidates: ['火', '活'], note: '中文无 ho，火/活 带 u 介音' },

  // ── ま行 ────────────────────────────────────────────────
  ma: { candidates: ['马', '妈', '麻'] },
  mi: { candidates: ['米', '密', '咪'] },
  mu: { candidates: ['木', '母', '目'] },
  me: { candidates: ['么'], note: '中文只有 么 读 me（什么的轻声），其余 mei 都是复韵母' },
  mo: { candidates: ['摸', '莫', '末'] },

  // ── や行 ────────────────────────────────────────────────
  ya: { candidates: ['呀', '压', '牙'] },
  yu: { candidates: ['于', '与', '雨'] },
  yo: { candidates: ['哟', '约'] },

  // ── ら行 ────────────────────────────────────────────────
  ra: { candidates: ['拉', '啦'], note: '日语 ra 是闪音 [ɾa]，中文无此声母，用 l 近似' },
  ri: { candidates: ['日', '里'] },
  ru: {
    candidates: ['鲁', '如', '路'],
    note: '词库示例 · ha ru ka → 哈鲁卡。る 是闪音 [ɾɯ]，中文 l/r 都不完全对应',
  },
  re: { candidates: [], alts: ['勒'], note: '词库示例 · ma ka re → 马卡re，保留罗马音' },
  ro: { candidates: ['罗', '洛'] },

  // ── わ行 + 撥音 ─────────────────────────────────────────
  wa: { candidates: ['哇', '娃', '瓦'] },
  wo: { candidates: ['我', '沃'] },
  n: { candidates: ['恩', '嗯'], note: '拨音可借中文鼻韵尾提示' },
  "n'": { candidates: ['恩', '嗯'] },

  // ── が行 ────────────────────────────────────────────────
  ga: { candidates: ['嘎', '噶'] },
  gi: { candidates: ['基', '其'], note: '中文无 gi，与 ki 合流（同音字，靠上下文区分）' },
  gu: { candidates: ['古', '顾', '骨'] },
  ge: { candidates: ['格', '哥', '各'] },
  go: { candidates: ['果', '国', '过'] },

  // ── ざ行（じ = ji / zi）──────────────────────────────────
  za: { candidates: ['杂', '咱'] },
  ji: { candidates: ['基', '机', '几'] },
  zi: { candidates: ['基', '机', '几'] },
  zu: { candidates: ['租', '组', '足'] },
  ze: { candidates: ['则', '责'] },
  zo: { candidates: ['左', '做'] },

  // ── だ行 ────────────────────────────────────────────────
  da: { candidates: ['大', '打', '达'] },
  di: { candidates: ['低', '弟'], alts: ['地'], note: '地 有 dì/de 两读，降级为 alt' },
  du: { candidates: ['度', '杜'], alts: ['都'], note: '都 有 dōu/dū 两读' },
  de: { candidates: ['德'], alts: ['的', '得'], note: '的/得 是最高危多音字，只能当 alt' },
  do: { candidates: ['多', '朵', '度'] },

  // ── ば行 ────────────────────────────────────────────────
  ba: { candidates: ['巴', '吧', '八'] },
  bi: { candidates: ['比', '必', '笔'] },
  bu: { candidates: ['布', '步', '部'] },
  be: { candidates: [], alts: ['北', '贝'], note: '中文 bei 全是 ei 复韵母，会滑音' },
  bo: { candidates: ['波', '伯', '博'] },

  // ── ぱ行 ────────────────────────────────────────────────
  pa: { candidates: ['趴', '啪'] },
  pi: { candidates: ['皮', '匹', '批'] },
  pu: { candidates: ['扑', '普'] },
  pe: { candidates: [], alts: ['配'], note: '同 be，中文无纯 e 的 pe' },
  po: { candidates: ['坡', '破', '婆'] },

  // ── 拗音（きゃ行 … ぴゃ行）───────────────────────────────
  kya: { candidates: ['加', '家'] },
  kyu: { candidates: ['居', '举'] },
  kyo: { candidates: [], alts: ['觉'], note: '中文无 kyo，觉 jué 带 e 尾' },
  sha: { candidates: ['沙', '纱', '厦'] },
  shu: { candidates: ['书', '树'], alts: ['数'], note: '数 有 shù/shǔ 两读，降级为 alt' },
  sho: { candidates: ['硕', '朔'] },
  sya: { candidates: ['沙', '纱'] },
  syu: { candidates: ['书', '树'] },
  syo: { candidates: ['硕', '朔'] },
  cha: { candidates: ['查', '茶'] },
  chu: { candidates: ['出', '初'] },
  cho: { candidates: ['戳', '绰'] },
  tya: { candidates: ['查', '茶'] },
  tyu: { candidates: ['出', '初'] },
  tyo: { candidates: ['戳', '绰'] },
  nya: { candidates: ['尼亚'], note: '中文无单字 nia，用双字' },
  nyu: { candidates: ['女'] },
  nyo: { candidates: [], alts: ['袅'] },
  hya: { candidates: ['虾', '瞎'], note: '中文无 hia，用 x 声母近似' },
  hyu: { candidates: ['需', '许'] },
  hyo: { candidates: ['标', '表'], note: '中文无 hio，用 b 声母近似' },
  mya: { candidates: ['米亚'] },
  myu: { candidates: ['谬'] },
  myo: { candidates: ['秒', '妙'] },
  rya: { candidates: ['利亚'] },
  ryu: { candidates: ['流', '留'] },
  ryo: { candidates: ['辽'], alts: ['了'], note: '了 有 le/liǎo 两读，降级为 alt' },
  gya: { candidates: ['加', '家'], note: '与 kya 合流' },
  gyu: { candidates: ['居', '举'] },
  gyo: { candidates: [], alts: ['觉'] },
  ja: { candidates: ['加', '家', '贾'] },
  ju: { candidates: ['居', '举', '主'] },
  jo: { candidates: ['硕', '朔'] },
  jya: { candidates: ['加', '家'] },
  jyu: { candidates: ['居', '举'] },
  jyo: { candidates: ['硕', '朔'] },
  bya: { candidates: ['比亚'] },
  byu: { candidates: ['标'], note: '中文无 biu' },
  byo: { candidates: ['标', '表'] },
  pya: { candidates: ['皮亚'] },
  pyu: { candidates: [], alts: ['谬'] },
  pyo: { candidates: ['票', '飘'] },

  // ── 外来音节（ティ / ディ / ファ / ヴァ 等）────────────────
  // 注意：te / di 已在 た行・だ行 收录，此处不重复（对象字面量重复键会静默覆盖）
  fa: { candidates: ['法'], alts: ['发'], note: '发 有 fā/fà 两读，降级为 alt' },
  fi: { candidates: ['菲', '飞'] },
  fe: { candidates: [], alts: ['费'] },
  fo: { candidates: ['佛', '否'] },
  wi: { candidates: ['威', '维'] },
  we: { candidates: [], alts: ['威'] },
  she: { candidates: [], alts: ['谢'] },
  je: { candidates: [], alts: ['谢'] },
  che: { candidates: [], alts: ['切'] },
  dha: { candidates: ['大'] },
  tha: { candidates: ['塔'] },
  va: { candidates: ['瓦', '娃'] },
  vi: { candidates: ['维', '威'] },
  vu: { candidates: ['乌', '呜'] },
  ve: { candidates: [], alts: ['威'] },
  vo: { candidates: ['沃', '我'] },
};

/**
 * 查表。返回 null 表示这个 token 不是日语罗马音音节（占位符 / 促音 / 英文词 /
 * 粤语音译 / 韩语音译），调用方应走对应的特殊处理，而不是当"没找到谐音"。
 */
export function lookupJaSyllable(romaji: string): HomophoneTableEntry | null {
  return JA_ROMAJI_TABLE[normalizeRomaji(romaji)] ?? null;
}
