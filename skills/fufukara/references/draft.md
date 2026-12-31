# 草稿格式

以下是可编译的最小示例，保存为 UTF-8。可以直接使用 [可运行的短例](../assets/mini.json)。字段名严格匹配，所有时间为毫秒整数。

```json
{
  "song":{"id":"rehearsal-01","revision":1,"title":"空の色","artists":["練習室"],"lang":"ja","duration":4500,"timing":"word","theme":"bay"},
  "lines":[
    {"id":"sky-a","at":500,"end":3900,"section":"主歌","text":"空の色","reading":"そらの いろ","translation":"天空的颜色","times":[500,1000,1500,2100,2650]}
  ],
  "events":[{"line":"sky-a","unit":"u4","effect":"aurora","duration":1900,"power":0.68,"meaning":"颜色慢慢显现"}]
}
```

## 歌曲与附件

`song.id` 是录音版本的稳定标识，用 1–96 个 ASCII 字母、数字、短横线、下划线，首字符为字母或数字。更新同一录音维持 ID，`revision` 从 1 开始递增。`demo-bay`、`demo-pulse` 供内置演示使用。新编曲或不同录音另用 ID。保存原始草稿供下一次使用。

`lang` 用 `ja`、`ko`、`mixed` 或 `en`。可补 `album`、`edition`、`aliases` 字符串数组和 `color` 六位井号色。主题可用 `bay` 湾岸夜行、`press` 打歌现场、`deck` 磁带机、`aqua` 千禧水族馆、`midnight` 深夜电台。本机可覆盖推荐。`duration` 参考主时间轴的实际长度，最长 120 分钟。

在根对象追加 `files`。路径相对草稿目录或为绝对本机文件路径，程序只把文件内容放入成品。

```json
{
  "cover":"cover.jpg",
  "original":{"path":"mix.mp3","origin":"supplied","offset":0},
  "instrumental":{"path":"instrumental.mp3","origin":"separated","offset":0}
}
```

正偏移表示对应音轨多了一段前奏。某个事件在歌曲时间 5000、实际出现在伴奏时间 5300，则 `instrumental.offset` 写 300。直接提供的音轨用 `supplied`，从录音中分出的伴奏用 `separated`。省略缺少的角色。封面统一转 WebP，直接提供的受支持音频保留编码和字节。用户的本地视频可作为输入，支持在文件项中用 `audioTrack` 选择从 1 开始的音轨序号。仅选定的音轨以 MP3 入包，详见 [视频选轨](audio.md)。优先用 MP3，其他格式要核实目标设备能解码。

## 歌词

一条 `line` 对应一次出现的演唱句。保留唯一稳定的行 `id`。副歌两遍请分别用 `chorus1-a`、`chorus2-a`。主歌、间奏之后第一句、每次副歌第一句都可以用 `section` 标注，手机会提供跳转。行按时间顺序排列，前行结束不得超过下一行开始。非演唱间奏留空，不创建空白行。

- `text` 保留原文。`translation` 存简洁译文。`reading` 写实际发音的假名或谚文，空格作为读句分组。汉字原文必须补读音，日语助词按演唱写法处理。
- `timing=word` 要求每句 `times` 与读音单元数完全一致，单元起点严格递增，处于本句半开区间内。`K read ja "そらの いろ"` 先确认单元数。`breathBefore:[3]` 指从零计数的第 4 个发音之前放换气标记。
- `timing=line` 只写行 `at` 和 `end`，不传 `times`。`timing=manual` 用 `init` 生成按句排序用的虚拟位置，仅供手翻。遇到已有原文多音节时间锚点，先检查发音到时间的对应，不能把几个音节压成一个错误的逐字槽。
- 希望定制时用 `units` 代替 `reading`。可先取 `K units` 的结果，摘取目标行，改动相关位置。`id` 默认为 `u1` 依次递增。已编辑的句重新切分时，应沿用原单元 ID 并核对读音。逐字时间既可放在各单元 `at`，也可统一使用行 `times`，两种只选其一。
- `units` 示例为 `[{"id":"a","lang":"ja","read":"ma","cue":"马"},{"id":"b","lang":"ja","read":"re","cue":"re","gap":"space","options":["re","勒"]}]`。`gap` 可选 `join`、`space`、`breath`。促音或合并读音的第二个槽允许空提示，保留该时间，不删槽。整句必须有可见内容。
- `K init` 可以读取行级 LRC 和纯文本。增强 LRC 的字时间单独报告在 `sourceWordTimes`，由 AI 对齐后显式填入 `times`。不要把同一时刻的译文和原文当成两句连续歌词。
- 逐字原文可用 `writing`。每个发音槽对应一段原文，连起来必须和 `text` 完全相同。一个汉字跨多拍时把它写在第一个槽，后续槽用空字符串。比如原文「空の色」的五个槽是 `["空","","の","色",""]`。只有在对应关系明确时填写，否则原文按句显示。
