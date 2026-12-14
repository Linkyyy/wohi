# 日汉词库来源

日汉数据集 `japanese.json.gz` 与补充示例 `japanese-featured.json` 以 CC BY-SA 4.0 发布。许可证全文随数据附带。[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [许可证全文](LICENSE-Japanese)

- 中文释义来自 inakaegg 的 zh-ja-dict 日汉部分。导入时排除了标记为存疑或缺少释义的记录，并合并了重复词头。[原始数据](https://github.com/inakaegg/zh-ja-dict/blob/1c0898aa2519e333250bcdbdf90b18f3ebdfa26e/data/ja-zh/glosses.jsonl)
- 假名与词性来自 JMdict，由 Electronic Dictionary Research and Development Group（EDRDG）持有版权。使用固定的 jmdict-simplified 转换版本，按日语词头匹配，常用读法优先。[JMdict 许可](https://www.edrdg.org/edrdg/licence.html) · [转换版本](https://github.com/scriptin/jmdict-simplified/releases/tag/3.6.2%2B20261208010459)
- 上游 zh-ja-dict 的部分数据源于 MDBG 发布的 CC-CEDICT，版权归属 CC-CEDICT 编辑者及原作者 Paul Andrew Denisowski。[CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict)

补充示例为 woji 整理的常用词释义和双语例句。开源数据中的中文释义为简短译词，可结合语境使用。
