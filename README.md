# fufukara

<img src="mobile/public/singer.webp" width="112" alt="戴着薄荷绿耳机，手持珊瑚色麦克风的白猫">

一款给自己在 KTV 唱日韩歌用的离线提词器。AI 在进包房前做好歌曲包，手机负责让我看清下一句，跟上下一拍。

![湾岸夜行舞台，天使出现时白翼展开](docs/screens/wings.webp)

**同一个词可以有两种演出。** 内置练习曲《湾岸の天使》里，第一句的天使降临在站台上，白羽展开。唱到第五句的「堕ちた天使」时，光环断开，暗翼折落。

| 湾岸夜行 · 降临 | 深夜电台 · 坠落 |
| --- | --- |
| ![海面与晚霞](docs/screens/bay.webp) | ![唱片店雨夜中的暗翼](docs/screens/fallen.webp) |

编排见 [原始制包草稿](examples/bay.json)。效果写在具体的一次演唱位置，手机无需理解歌词、访问模型或监听现场音响。

**也可以只靠手翻讲一个小故事。** [屋上郵便局](skills/fufukara/assets/scene-study.json) 里，第一句没有动效。一封信折成纸飞机飞出去，回信是像素爱心。屋顶的水塔变成舞池镜球，最后给偷心贼盖下「有罪」章。这四个动作都能复用。完整动作表和参数见 [语境卡点](skills/fufukara/references/direction.md)。

| 纸飞机送信 · 千禧水族馆 | 像素回信 · 打歌现场 |
| --- | --- |
| ![纸飞机](docs/screens/rooftop-breeze.webp) | ![像素心跳](docs/screens/rooftop-hearts.webp) |
| 镜球点亮屋顶 · 湾岸夜行 | 给偷心贼的判决 · 打歌现场 |
| ![镜球](docs/screens/rooftop-disco.webp) | ![盖下判决章](docs/screens/rooftop-verdict.webp) |

## 直接试唱

安装自己构建的 Android 包，或用现代浏览器打开单文件版。首次启动会放入两首原创练习小样，分别为 36 秒日语和 30 秒韩语混英文。两条音轨是加了入音提示的**节拍引导**和**纯器乐**，均没有真人演唱。自己的包可放原唱和对应伴奏。

- **包房**　默认静音。点歌进横屏。第一句开始时点「这句起唱」，歌词随你的入拍开始走。跟丢了可以点击下一句，或点段落名跳到任一次副歌。只想手翻可切换到手动模式。
- **练习**　点曲库左下角切到在家练习。播放时切原唱与伴奏，或重复听当前句。点时间校准字幕，可单独记住该录音的偏移。
- **修正**　长按主行或点「微调」，可以换字、保留罗马音、调整空格和换气。点旗子先记下来，长按旗子回看。想在其他歌沿用才勾「以后这样念」。
- **歌单**　曲库加号加入今晚，能调整顺序。在家练习时，从已排好的歌单开始播放可连续播放。包房模式在歌尾等待确认，避免现场还没点下一首就抢跑。
- **舞台**　默认采用歌曲包推荐的舞台。从首页设置全局外观，从演唱页为该曲单独选择。关闭或减轻效果不改变歌词时间。点空白处可以找回工具栏。

| 打歌现场 | 磁带机 | 千禧水族馆 |
| --- | --- | --- |
| ![荧光唱片](docs/screens/press.webp) | ![机械按键和发光屏幕](docs/screens/deck.webp) | ![透明气泡和水波](docs/screens/aqua.webp) |

## 让 AI 做包

安装 [fufukara Skill](skills/fufukara/SKILL.md) 后，在能访问歌曲文件的 Codex 会话里可以这样交代任务。

> 用 $fufukara 处理我指定文件夹里的两首歌。优先使用现有伴奏，按我以前的读法处理谐音，结合整段歌词做几个卡点。生成可以直接导入的包，只告诉我需要处理的例外。

只给歌单也可以。Skill 会优先在指定的本地目录里找原唱与伴奏。明确指定其他来源时也能查询 Android 共享曲库和已连接的个人文件库。见 [音源查找与版本判断](skills/fufukara/references/finding.md)。可选的发行目录只查询元数据，不下载音频。找不到同版伴奏时，能从已有原唱本地分轨。已有可信时间轴时沿用，只有文本时可尝试本地强制对齐，结果不可靠就保留逐行或手动提词。用户自备的音乐与文字请按适用授权使用。

**常用素材目录只需指定一次。** 告诉 Skill “以后用这个文件夹”，然后把已有的录音或视频放进去。说“放好了，转成 MP3”时，Skill 递归处理本地视频，保留原件，生成的音频单独放在 `fufukara-MP3` 子目录。多轨文件会提示核对。设置保存在本机，按需运行，默认不访问网盘。

已有个人 Google Drive 曲库时，可直接把一个文件或专辑文件夹链接交给装有 Skill 且能读取原件的会话。[接收个人曲库文件](skills/fufukara/references/inbox.md) 说明了连接器和本地工具各自的职责。命令行只识别链接和接收已取得的本地原件。相同内容只留一份，同名不同录音分别保存。

个人曲库里的本地视频也能作制包素材。单音轨可直接使用，多音轨可以分别指定演唱与伴奏。只有选定的音轨会以 MP3 入包。详见 [本地视频选轨与音频核对](skills/fufukara/references/audio.md)。

编排时先用 `npm run pack -- story skills/fufukara/assets/scene-study.json` 只看歌词和译文，读出人物关系与转折。加上 `--detail` 能把每次动效和前后各两句放在一起检查。已有的 `.ktvpkg` 也能这样复核。工具只提供上下文，画面由制包时的 AI 根据整段意思选择。

手机在「设置 → 导出修正和歌单」生成 `.fufupatch`。将它交回 Skill，已确认偏好会写入个人版本化词库。手改保存在歌曲包之外，更新时需要录音、原句和读音能对应。重装前**保留原歌曲包和手改备份**。导出的修正没有整首音频。Android 和浏览器的存储独立，浏览器清站点数据会清掉本地曲库。

## 从源码运行

需要 Node.js 22.13 或更高版本、npm、FFmpeg 和 ffprobe。Node 24 为已测版本。FFmpeg 需要 MP3 编码和 WebP 支持。命令默认从 PATH 查找程序，也接受 `FFMPEG`、`FFPROBE` 两个绝对路径环境变量。Windows PowerShell 可以使用 `npm.cmd`。

```sh
npm ci
npm run verify
```

这会检查类型、运行测试、生成示例、构建可复制的 Skill 和离线播放器。可直接打开 `out/fufukara.html`。原始示例位于 `examples/`，成品为 `out/bay.ktvpkg` 和 `out/pulse.ktvpkg`。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 在回环地址预览移动端 |
| `npm run skill:install` | 安装到 `$CODEX_HOME/skills/fufukara`，缺省为 `~/.codex/skills/fufukara` |
| `npm run skill:zip` | 生成可在其他设备解压的自包含 Skill，不含本机设置和模型权重 |
| `npm run pack -- folder "Music"` | 记住本地素材目录。省略路径可查询，`--reset` 可清除设置 |
| `npm run pack -- extract-dir` | 从常用目录的本地视频批量提取 MP3，可临时在命令后加目录路径 |
| `npm run pack -- find songs.json --root Music --report matches.json` | 按清单核对录音、伴奏和不同版次 |
| `npm run pack -- --help` | 查看制包、反馈和升级命令 |
| `npm run test:ui` | 用 Chrome 检查构建版，含真实媒体播放、五种尺寸与修订保护 |
| `npm run test:offline` | 对单文件离线版重复主流程 |
| `npm run android` | 生成 Android 调试包与不可调试的个人侧载包，并逐文件核对资源 |
| `npm run film` | 从实际界面逐帧生成两首示例的演示视频，需要 Chrome、FFmpeg 和 libx264 |
| `npm run bench` | 测试每种动效的 Canvas 单帧开销，结果只代表当前机器 |

测试和录制默认使用已安装的 Chrome，可用 `PW_CHANNEL` 选择 Playwright 支持的通道。命令与实现详见 [制包格式和架构](docs/design.md) 及 [构建与验证](docs/verification.md)。

### 不装 Skill 也能验证格式

```sh
npm run pack -- build skills/fufukara/assets/mini.json out/mini.ktvpkg --base-only
npm run pack -- verify out/mini.ktvpkg --detail
npm run pack -- build skills/fufukara/assets/scene-study.json out/rooftop.ktvpkg --base-only
```

制包命令不会覆盖已有输出。要重做同一个录音请保留 ID、提高修订号并使用新文件名。升级原 gianfans 导出可运行 `npm run pack -- upgrade old.ktvpkg out/new.ktvpkg`。只迁移演唱所需的活动分组及其媒体，请保留原包。

### Android

安装 JDK 21、Android SDK Platform 36 及 Build Tools 35 / 36，设置 `JAVA_HOME` 和 `ANDROID_HOME`。Android Studio 打开 `android/` 即可。先从项目根目录构建 Web 资源。最低 API 26，需要可用的系统 WebView，建议保持更新。横屏、返回手势、常亮、原生播放和文件选择都交给 Android。没有网络、麦克风、媒体库或全盘存储权限。

个人侧载包位于 `android/app/build/outputs/apk/personal/app-personal.apk`。它沿用本机 Android 开发签名，关闭调试。后续覆盖安装必须用同一签名。仓库没有打包个人密钥。正式分发前请自行配置独立签名。

## 项目边界

这是个人开源项目，没有账号、服务端、自动上传、桌面编辑器或音源下载器。欢迎研究词库、时间轴和动效的实现。基础程序与配套源码按 [GPL-3.0-only](LICENSE) 发布，第三方组件、演示素材和可选模型见 [来源和许可](THIRD_PARTY.md)。
