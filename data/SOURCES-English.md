# 英汉词库来源

- 中文释义、音标、原词性和常见词形来自 Skywind 的 ECDICT，按语料词频选取。[ECDICT](https://github.com/skywind3000/ECDICT) · [MIT 许可](LICENSE-ECDICT)
- 英文例句、词性与词义关联来自 Open English WordNet 2026。基于 Princeton WordNet，由 Open English WordNet 团队继续维护。按词头匹配，保留包含词头或已收录词形的用例，以及同一词义组的近义词、明确标注的反义词和其他参照词。英文例句保留源文中的措辞。[固定版本](https://github.com/globalwordnet/english-wordnet/releases/tag/2026-edition) · [WordNet 署名与许可](LICENSE-WordNet)
- A1–B2 来自 Yukio Tono 编制的 *The CEFR-J Wordlist Version 1.5*，东京外国语大学 Tono Laboratory 持有版权，在正确引用的条件下可用于研究和商业用途。C1–C2 来自 *Octanove Vocabulary Profile C1/C2 Version 1.0*，Octanove Labs，CC BY-SA 4.0。只按本地词头汇总等级，保留匹配到的各等级。[固定版本和使用条款](https://github.com/openlanguageprofiles/olp-en-cefrj/tree/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- `english-irregular.json` 为 Wohi 整理的补充词形，按原形合并到 ECDICT 或导入词条的词形列表中。
- `featured.json` 和 `english-study.json` 中的中英例句与补充关联词由 Wohi 编写。

## 重建公开参考数据

在项目根目录运行以下命令。脚本会核对下载文件的校验和，生成 `english-study.json.gz`。

```sh
curl -fL \
  https://github.com/globalwordnet/english-wordnet/releases/download/2026-edition/english-wordnet-2026.xml.gz \
  -o /tmp/wohi-wordnet.xml.gz
profile=https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f
curl -fL "$profile/cefrj-vocabulary-profile-1.5.csv" -o /tmp/cefrj-vocabulary-profile-1.5.csv
curl -fL "$profile/octanove-vocabulary-profile-c1c2-1.0.csv" -o /tmp/octanove-vocabulary-profile-c1c2-1.0.csv
python3 scripts/import-english-study.py \
  /tmp/wohi-wordnet.xml.gz /tmp/cefrj-vocabulary-profile-1.5.csv /tmp/octanove-vocabulary-profile-c1c2-1.0.csv
```

## 例句的中文译文

[`wordnet-zh.json`](../public/assets/wordnet-zh.json) 按英语原句存放简体中文译文。译文基于 Open English WordNet 原句，使用 [OPUS-MT en-zh](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) 离线翻译并对部分句子进行校订，可能存在误译。原句及译文的署名与许可见 [WordNet 许可](LICENSE-WordNet)。重建或更新词库时，请为新增的原句补充译文，并运行 `node --test test/examples.test.mjs` 检查覆盖情况。

## 英语语音

英语词头和例句由 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 在服务器上按需合成，使用 [Piper 美式英语 LJSpeech medium INT8](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-ljspeech-medium-int8.tar.bz2) 和随模型提供的 eSpeak NG 发音数据。原始训练语料来自公共领域的 [LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/)。[构建脚本](../scripts/prepare-voices.mjs) 校验模型包并保留其 MODEL_CARD。输出为 22,050 Hz 单声道 WAV。单独播放时，多音词和缩写读音可能因缺少上下文而有误。
