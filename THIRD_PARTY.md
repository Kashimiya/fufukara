# Sources and licensing

fufukara is distributed under GPL-3.0-only. See [LICENSE](LICENSE). The license covers the program, authoring tools and accompanying project code. It does not grant rights to media, lyrics, or other content supplied by an individual.

## Adapted components

The Japanese mora and homophone tables, Korean sound changes and candidate lookup in `tools/language` and the phrasing heuristics in `tools/phrasing.ts` are adapted from the author's earlier gianfans project, GPL-3.0-only. They run in the authoring tools. The mobile build rejects imports from that directory. No external decryption component or third-party lyric corpus is included.

## Runtime libraries

The complete notices for Svelte, esm-env and fflate appear below. This project explicitly initializes optional Svelte template masks to zero at build time for old Android WebViews on software emulators. This adjustment is made by fufukara. Source dependencies and their versions are recorded in package-lock.json. Build and development tools retain their respective licenses.

Gradle wrapper files and launcher scripts are distributed by the Gradle project under the Apache License, Version 2.0. See [Gradle license and notices](licenses/gradle). Android SDK and JDK are separate installations.

## Audio and artwork

The two practice arrangements, names and stage cues in examples are original demonstrations for this project. Instrumental backing was generated with OpenAI Sound. The guide tracks add non-pitched timing clicks to the instrumentals. They contain no recorded singer. Album illustrations and the midnight record-shop background were generated with OpenAI image generation. The remaining stage graphics and effects are original vector and procedural rendering code. The project author makes the included examples available with the source under GPL-3.0-only to the extent applicable. No real performer, logo or commercial recording is included.

FFmpeg and ffprobe are separately installed programs. The optional studio script uses separately installed PyTorch and torchaudio. It can use [HDemucs High](https://docs.pytorch.org/audio/stable/generated/torchaudio.pipelines.HDEMUCS_HIGH_MUSDB_PLUS.html) and [MMS forced alignment](https://docs.pytorch.org/audio/stable/generated/torchaudio.pipelines.MMS_FA.html). Model weights are not included in this repository, skill archive or APK. Review each model's terms before use. Meta's MMS models are provided for non-commercial use under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). All multimedia input for personal projects remains the responsibility of its owner.

## Svelte

Copyright (c) 2016-2026 [Svelte Contributors](https://github.com/sveltejs/svelte/graphs/contributors)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


## esm-env

Copyright 2022 Benjamin McCann

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


## fflate

MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
