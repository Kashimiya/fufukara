# 构建与验证

## 一次完整的本地检查

需要 Node 22.13+、FFmpeg、ffprobe 和 Chrome。安卓另需 JDK 21、SDK 36。命令不访问个人歌曲或调用付费推理。

```sh
npm ci
npm run verify
npm run test:ui
npm run test:offline
npm run android
```

`verify` 会构建 Skill、生成两首样包并运行 TypeScript、Svelte、Node 回归、正式构建与单文件构建。`test:ui` 包含桌面 Chrome 的移动视口测试，以及单独的 Android 桥接模拟测试。若 Android 依赖均在本地，可用 `npm run android -- --offline`。

在 `android/` 中还可以运行以下命令。Windows 使用 `gradlew.bat`，其他平台使用 `./gradlew`。

```sh
./gradlew lintPersonal testDebugUnitTest assembleDebug assembleDebugAndroidTest
```

原生解包测试仅在自己的测试模拟器上执行。将下列 `SERIAL` 替换成该模拟器的序列号。第三条会短暂接管测试安装，测试文件在单独的私有临时目录中处理。

```sh
adb -s SERIAL install -r -t app/build/outputs/apk/debug/app-debug.apk
adb -s SERIAL install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -s SERIAL shell am instrument -w io.github.kashimiya.fufukara.test/io.github.kashimiya.fufukara.PackInstrumentation
```

## 关注哪些现象

| 场景 | 期望 |
| --- | --- |
| 进包房 | 手机不播放音频。点「这句起唱」后按单调时钟滚词，点击下一句或切段后，画面和时间一起重置 |
| 版本差异 | 练习模式切原唱与伴奏保持同一歌词位置，可只调词而不拖动音乐。临时换到包房后，换歌不突然出声 |
| 语境卡点 | 日语示例 4 秒白翼展开，22 秒光环破碎，跳回原句能复现。关闭动效仍能唱完整首 |
| 读音 | 促音槽不乱序，韩语连音与英文混唱分别处理，原文字轴不能按汉字数均分 |
| 修改 | 唱到一半能先标记，修改后可取消。更新相同录音时保留手改、收藏与歌单。遇到歧义或缺失已有媒体时，保留原曲 |
| 文件 | 重复导入跳过，损坏附件不替换原有文件。导出的修正文件能被 Skill 读取，只有明确的长期偏好进入私人词库 |
| 设备 | 入唱横屏，离开恢复方向并释放常亮。后台暂停，音频中断后由人主动续播。临时文件夹不充当曲库 |

## 已覆盖的范围与限制

- Node 测试包含实际双轨示例、旧版随机文件名、语境事件、备份修正与对齐提案。浏览器测试覆盖不同屏宽与五个主题，包括窄横屏、长句和多层显示。脚本保存的是浏览器画面。
- 原生测试读取两份真实示例包，调用 Android 的媒体和图片解码检查，验证重复包不会增加目录、坏包不会写入正式目录。脚本会将 APK 内的每个播放器资源与本地构建逐字节对比。
- Android 11 的无硬件加速模拟器能打开应用和横屏演唱，已通过系统选择器从下载目录实际导入。第一次测试遇到列表刷新延迟，修正后重新选包，回到曲库时由 3 首变为 4 首。随后在横屏换字、保存长期偏好并回到竖屏，修正记录仍在。更高版本的 x86_64 软件模拟环境里系统 WebView 示例也发生退出，不能据此推断真机兼容性。
- 音频模型测试采用原创器乐负例和公开语音测试样本。分离轨时长、候选对齐与异常拦截均可复现。没有拿私人歌库实测日韩语唱腔。字幕是否顺口、伴奏残留、耳机延迟与现场重锚手感需要用实际素材检验。
- `npm run bench` 用 1128×540 的软件 Canvas 隔离测量绘制开销，包含一次像素回读。`npm run film` 用受控时钟录制实际界面。两者均不代表手机上的帧率、耗电或端到端延迟。
