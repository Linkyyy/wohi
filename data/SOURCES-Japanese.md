# 日汉词库来源

日汉数据集 `japanese.json.gz` 与补充示例 `japanese-featured.json` 以 CC BY-SA 4.0 发布。许可证全文随数据附带。[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [许可证全文](LICENSE-Japanese)

- 中文释义来自 inakaegg 的 zh-ja-dict 日汉部分。导入时排除了标记为存疑或缺少释义的记录，并合并了重复词头。[原始数据](https://github.com/inakaegg/zh-ja-dict/blob/1c0898aa2519e333250bcdbdf90b18f3ebdfa26e/data/ja-zh/glosses.jsonl)
- 假名与词性来自 JMdict，由 Electronic Dictionary Research and Development Group（EDRDG）持有版权。使用固定的 jmdict-simplified 转换版本，按日语词头匹配，常用读法优先。[JMdict 许可](https://www.edrdg.org/edrdg/licence.html) · [转换版本](https://github.com/scriptin/jmdict-simplified/releases/tag/3.6.2%2B20261208010459)
- 上游 zh-ja-dict 的部分数据源于 MDBG 发布的 CC-CEDICT，版权归属 CC-CEDICT 编辑者及原作者 Paul Andrew Denisowski。[CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict)

补充示例为 woji 整理的常用词释义和双语例句。开源数据中的中文释义为简短译词，可结合语境使用。


- 词性、参照词、反义词和异体写法按 JMdict 的词头与读音收录。中文释义和词性来自不同来源。没有逐义项标注的词使用词头的词性。
- `japanese-senses.json` 按词头保存 Wohi 整理的读音、词性和中文释义，每项为 `[假名, 词性, 中文释义]`，遵循 CC BY-SA 4.0。导入脚本会跨同形词记录保留 JMdict 的常用读音标记与按读音划分的 JLPT 等级。更新词库后可运行 `node --test test/wohi.test.mjs`，检查导出的词条是否覆盖所有写法和读音均标为常用的组合。
- 日英例句来自 JMdict Examples 中链接的 Tatoeba 例句。保留上游句子 ID 和原文，单条例句的贡献者及许可见链接中的来源页。[JMdict Examples](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) · [Tatoeba 许可说明](https://tatoeba.org/en/terms_of_use)
- JLPT 备考等级来自 Jonathan Waller 的 Tanos 社区词表（Creative Commons Attribution），使用 Bluskyo 整理的定版 JSON。仅匹配同词头且读音一致的记录，保留匹配到的等级。[Tanos JLPT 词表](https://www.tanos.co.uk/jlpt/) · [固定数据版本](https://github.com/Bluskyo/JLPT_Vocabulary/tree/4358f932937ad0232194a36e9f4f875094910c6b)
- `japanese-study.json` 提供 Wohi 编写的常用词中日例句与关联词，遵循 CC BY-SA 4.0。

## 例句的中文译文

[`tatoeba-zh.json`](../public/assets/tatoeba-zh.json) 按日语原句存放简体中文译文。译文基于 JMdict Examples 所附的 Tatoeba 英文对译，使用 [OPUS-MT en-zh](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) 离线翻译并对部分句子进行校订，可能存在误译。译文作为日汉数据集的一部分按 CC BY-SA 4.0 发布。重建或更新词库时，请为新增的原句补充译文，并运行 `node --test test/examples.test.mjs` 检查覆盖情况。

## 东京式音调

[音调表](../public/assets/japanese-pitch.json) 和 [补充假名](japanese-readings.json) 随日汉数据集以 [CC BY-SA 4.0](LICENSE-Japanese) 发布。Wohi 为原先缺少读音的 48 个词头补充假名，按词头和读音匹配、校验并转换下列音调资料。总计覆盖 38,567 个词头、41,392 个读音。

- [Kanjium](https://github.com/mifunetoshiro/kanjium) 的音调标注由 Uros O. 通过其免费数据库提供，许可为 CC BY-SA 4.0。匹配 29,662 个读音。
- [UniDic](https://github.com/polm/unidic-lite) 由 The UniDic Consortium 提供。使用 unidic-lite 中的 UniDic 2.1.2 补充 3,372 个读音。[版权及许可](LICENSE-UniDic)
- [Open JTalk](https://open-jtalk.sourceforge.net/) 的词典由日本奈良先端科学技术大学院大学提供。使用 [pyopenjtalk-plus](https://github.com/tsukumijima/pyopenjtalk-plus) 随附的词典补充 617 个读音。[版权及许可](LICENSE-OpenJTalk)
- 其余 7,741 个读音由 Open JTalk 离线估算，统一标记为 `estimated`。程序核对读音和拍数，保留分段结果。罕见读法、复合词和短语的推测可能有误。

重建时先更新日语基础词库，再从仓库根目录执行以下命令。生成脚本已在 Python 3.12 上验证，会校验三份词典的 SHA-256。网站运行时直接读取生成的 JSON。

```sh
python3.12 -m venv /tmp/wohi-pitch-venv
/tmp/wohi-pitch-venv/bin/python -m pip install unidic-lite==1.0.8 pyopenjtalk-plus==0.4.1.post11
curl -fL https://raw.githubusercontent.com/mifunetoshiro/kanjium/9ebca4589565c696e7c39e089e2e928ad65f678c/data/source_files/raw/accents.txt -o /tmp/wohi-accents.txt
/tmp/wohi-pitch-venv/bin/python scripts/import-pitch.py /tmp/wohi-accents.txt
node --test test/pitch.test.mjs
```

## 日语语音

内置日语词条、动词变形和例句使用 **VOICEVOX Nemo** 女声 1（样式 10005）。除下列预生成片段外，站内服务按需生成 24 kHz 单声道 WAV。多音词使用当前选择的假名，整句由 Open JTalk 分析。自动分词、读音和音高可能有误。两种方式均受本节所列音频条款约束。

[构建脚本](../scripts/prepare-voices.mjs) 使用 [VOICEVOX Core 0.17.1](https://github.com/VOICEVOX/voicevox_core/releases/tag/0.17.1)、[VOICEVOX ONNX Runtime 1.17.3](https://github.com/VOICEVOX/onnxruntime-builder/releases/tag/voicevox_onnxruntime-1.17.3)、[Open JTalk 1.11 词典](https://github.com/r9y9/open_jtalk/releases/tag/v1.11.1) 及 VOICEVOX Nemo 的 n0.vvm，保留随附的授权说明。[Open JTalk 许可](LICENSE-OpenJTalk)

### 核心词预生成音频

音频由 **VOICEVOX Nemo**（女声 1，样式 10005）合成。Wohi 按词头和假名选择读音，用东京式音调表中的第一个下降位置调整各拍音高，放慢短词语速，保留匹配读音中的元音清化，并统一峰值。音频为单声道 24 kHz MP3，文件名取内容 SHA-256 的前 16 位。[索引](../public/ja-voice.js) 将每个词头和假名映射到对应文件，部分同音词附带助词「が」的示范。

首批包括本地词库标有 N5 的 596 个词头与 95 个补充词头。只为有词典音调的读音生成，推测读音不在此批次中。单独发音时，尾高型和平板型可能很相似，比较「花が」「鼻が」可听出助词音高的差别。

音频的使用须遵循 [VOICEVOX Nemo 利用条款](https://voicevox.hiroshiba.jp/nemo/term/) 和 [VOICEVOX 音声模型条款](https://github.com/VOICEVOX/voicevox_vvm/blob/2c47eb0db00acf5a6dbcc3a6e887d726f9b04d5d/README.md)。使用时须标注「VOICEVOX Nemo」，禁止用于机器学习。再授权使用时须要求接收方继续遵守音声模型条款中许可内容的第 3、4 项。上述音频采用独立许可。

在已安装 Node.js 项目依赖、FFmpeg（含 libmp3lame）的 Linux x86-64 上，可从仓库根目录运行以下命令重建。生成使用 CPU 和临时目录中的模型，网站只需发布生成的索引及 MP3。更换模型或词表后，核对音频和索引，移除已废弃的音频文件，再运行测试。

```sh
workdir=$(mktemp -d)
python3.12 -m venv "$workdir/venv"
python_bin="$workdir/venv/bin/python"
"$python_bin" -m pip install pyopenjtalk-plus==0.4.1.post11 https://github.com/VOICEVOX/voicevox_core/releases/download/0.17.1/voicevox_core-0.17.1-cp310-abi3-manylinux_2_34_x86_64.whl
curl -fL https://github.com/VOICEVOX/onnxruntime-builder/releases/download/voicevox_onnxruntime-1.17.3/voicevox_onnxruntime-linux-x64-1.17.3.tgz -o "$workdir/ort.tgz"
tar -C "$workdir" -xzf "$workdir/ort.tgz"
curl -fL https://raw.githubusercontent.com/VOICEVOX/voicevox_vvm/2c47eb0db00acf5a6dbcc3a6e887d726f9b04d5d/vvms/n0.vvm -o "$workdir/n0.vvm"
dictionary=$("$python_bin" -c 'import pathlib, pyopenjtalk; print(pathlib.Path(pyopenjtalk.__file__).parent / "dictionary")')
"$python_bin" scripts/generate-voice.py "$workdir/voicevox_onnxruntime-linux-x64-1.17.3/lib/libvoicevox_onnxruntime.so.1.17.3" "$dictionary" "$workdir/n0.vvm"
node --test test/voice.test.mjs
```
