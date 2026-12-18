# Wohi 词典

首次打开默认使用英语，首页可以切换日语，浏览器会记住上次选择。英汉词库支持单词、短语、常见词形和中文反查。日汉词库支持日语汉字、假名、罗马字和中文反查。词条可存入本机浏览器的生词本。

在首页输入词语时可预览本地词库候选。可用方向键和回车选择，也可直接提交查询。电脑端结果页左侧显示搜索框和候选词，右侧显示当前词条。点击候选词或在列表中按上下方向键即可切换，左右两栏可分别滚动。选中的词条会同步到网址。窄屏使用单栏布局。

## 单词与例句发音

点击词头或例句右侧的喇叭播放原文。站内语音目录覆盖内置的 38,567 个日语词头、30,009 个英语词头，以及去重后的 14,310 条日语例句和 10,380 条英语例句。日语使用 [VOICEVOX Nemo](data/SOURCES-Japanese.md#日语语音)，英语使用 [Piper 美式女声](data/SOURCES-English.md#英语语音)。691 个日语核心词头已有预生成音频，其余内容首次点播时由服务器合成。冷启动时可能需要等待数秒。切换单词或播放其他例句会停止当前朗读。

点播时浏览器只向本站发送内容编号。站内语音目录仅包含内置词库及其日语动词变形。对于目录外的个人导入、管理员新增和 AI 生成内容，浏览器可使用本机语音。遇到网络或合成错误时会提示重试。

查「花／鼻」「橋／箸／端」「雨／飴」并展开假名，点击「加『が』听音调」旁的按钮，可比较接助词后的音高变化。

日语词条按读音显示东京式音调。点击假名可查看高低线、音调类型、其他可用音调和来源。⓪ 表示没有下降，① 表示第一拍后下降，② 表示第二拍后下降。例如「橋」はし ②、「箸」はし ①、「端」はし ⓪。拗音「きょ」算一拍，「っ」「ん」「ー」各算一拍。标有「推测」的读音仅供参考，自动合成的音调可能与标注不同。[来源和重建说明](data/SOURCES-Japanese.md#东京式音调)

## 词形与读音检索

日语动词可以直接查变形。输入「食べました」「走った」「書いて」会分别找到「食べる」「走る」「書く」。点击词条里的「变型」，电脑端会打开浮窗，手机端会从底部弹出抽屉。可切换读音、查看常用形式和假名、播放发音，查询命中的形式会高亮。支持一段、五段、サ变、カ变动词和部分特殊音变。多个词都有可能时，可在候选词中切换。

用假名或罗马字查询时，优先匹配读音，再参考 JMdict 常用标记和 JLPT 等级排序。例如「はな」优先显示「花」「鼻」。查「人」可分别查看和朗读「ひと」「じん」「にん」的释义。英语的 `are`、`were` 等词形会优先找到 `be`，像 `saw` 一样有独立释义的词仍可直接查到。

## 收藏单词与例句

在词条详情中选择「收藏」保存单词。点例句左侧的星标可以单独保存原文和中文译文。只有默认收藏夹时，再点一次即可取消收藏。有多个收藏夹时，点星标可选择保存位置或取消勾选。同一句原文在同一语言下只收藏一次。

电脑端打开生词本时，左栏显示当前收藏夹，右栏显示选中的单词或例句。点击列表项或用上下方向键切换，左右两栏可分别滚动。搜索框只筛选当前收藏夹，支持按原文、中文释义、假名、罗马字或例句来源词查找。按回车进入列表，按 Esc 清空搜索。刷新后会恢复筛选条件和选中项。窄屏保留单栏列表，点单词进入详情。

生词本中可以播放例句、点击来源词回到词条。同一收藏夹中有单词和例句时，可按「全部」「单词」「例句」筛选。删除收藏夹时，仅存在于该夹的内容会移到默认收藏夹。访客收藏保存在当前浏览器。登录后使用账号收藏，可在多台设备访问。在账号面板选择「合并本机收藏」可将访客收藏合并到账号。

在顶部「设置」中可选择黑白、松绿、海蓝、暖棕或深色。黑白是默认配色，选择会保存在当前浏览器。

## 收藏练习与文件

在生词本选中一个收藏夹，打开「管理」（手机端为「…」）下拉菜单，点击「卡片速记」翻面自评，点击「随机 100 词」无重复抽取至多 100 个单词，或点击「听音选词」听发音答题。这三种练习仅使用收藏的单词。练习和词条共用相同的语音。每轮结束可重练答错或还不熟的词。听音选词需要至少两个同语言的单词。

「导入」支持 Excel（.xlsx、.xls）、CSV、TSV、TXT 和 Wohi JSON 备份。Excel 读取第一个工作表。表格可使用「单词」「中文释义」列，也可以添加「语言」（en 或 ja）、「假名」「音标」「收藏夹」。无表头时，把单词放在第一列、释义放在第二列。可保留文件里的收藏夹或合并到当前夹。相同语言和词头会合并，保留已有释义。

「导出」可选择当前收藏夹或全部收藏夹，支持 Excel、CSV、TSV、JSON 和 PDF。包含单独收藏的例句时，表格使用「原文」列保存单词或句子，并增加「类型」「来源词」「例句来源」「例句编号」四列。JSON 保留完整的词条、例句及收藏夹归属，可用于迁移收藏。导出 PDF 时，在浏览器打印窗口选择「另存为 PDF」。导入文件上限为 5 MB 和 4,000 条记录。登录后的导入与收藏夹一样会同步到账号。

Excel 文件在浏览器中由 SheetJS CE 0.20.3 读写。[SheetJS 许可](public/vendor/LICENSE-SheetJS.txt)

## 启动

使用 Node.js 24.5 或以上版本。在本项目目录运行 `npm ci` 和 `npm start`。服务默认监听 3000 端口。运行 `npm test` 可验证本地检索、DeepSeek 接口和缓存。

两种站内语音服务使用 Linux x86-64（glibc 2.34 及以上）。首次启动或运行 `npm run build` 时，构建脚本从 GitHub 下载约 140 MB 的固定版本依赖，校验 SHA-256 后放在本地 `.voice-models/`。更新词库后请重新运行构建并重启服务器。模型文件不随 Git 提交或分发到浏览器。构建完成后可运行 `node scripts/check-voices.mjs` 检查两种语言的实际音频。

## 部署到 Vercel

从项目根目录运行 `npx vercel@69.1.0 deploy`。也可以在 Vercel 导入该项目的 Git 仓库。项目配置会从 `public/` 发布静态页面，并通过 Node.js Function 提供查词接口。使用 Node.js 24.x。保留默认的开发依赖安装和项目构建命令，确保构建环境可以访问 GitHub。两种语言分别使用独立函数打包语音模型。

没有登录 Vercel CLI 时，可用 `npx vercel@69.1.0 deploy --temporary --yes` 创建临时部署。本地构建完成后，CLI 会给出访问地址和认领链接。[Vercel 临时部署文档](https://vercel.com/docs/deployments/deploy-without-logging-in)

本地词库可直接使用。Vercel 使用 Runtime Cache，成功生成的词条最多缓存 30 天，查不到的结果缓存 12 小时。[Vercel Runtime Cache 文档](https://vercel.com/docs/runtime-cache)

## Cloudflare D1

Vercel 使用 Cloudflare D1 保存账号、收藏夹和导入词库。创建 D1 数据库，在 Cloudflare 控制台的 D1 Console 执行 [建表 SQL](migrations/0001_wohi.sql)。也可安装并登录 Wrangler 后执行以下命令，把 `wohi` 换成数据库名。

```sh
npx wrangler d1 execute wohi --remote --file migrations/0001_wohi.sql
```

在 Vercel 项目环境变量中填写 `CLOUDFLARE_ACCOUNT_ID`、`WOHI_D1_DATABASE_ID` 和 `CLOUDFLARE_API_TOKEN`，然后重新部署。API Token 需要该 Cloudflare 账号的 D1 Edit 权限，仅供服务端使用。本地开发未配置 D1 时，账号和导入词库使用本地 SQLite。

## 词库导入与导出

登录 `/admin` 后，可分别下载英汉、日汉词库为 `.json.gz`，也可以上传 `.json` 或 `.json.gz`。导出包含当前语言的内置词条和导入词条。导入按词头合并，覆盖同名释义并保留其余词条。压缩文件上限为 3 MB，单次最多 65,000 条。

以下是最小的日语词库文件。

```json
{
  "version": 1,
  "language": "ja",
  "entries": [
    { "word": "木漏れ日", "readings": ["こもれび"], "meanings": [{ "zh": "从树叶缝隙间洒下的阳光。" }] }
  ]
}
```

日语多音词可以在每个 `meanings` 对象中填写 `reading` 和 `pos`，例如 `{"reading":"ひと","pos":"名词","zh":"人，别人。"}`。词库和生词本的 JSON 备份会保留这些字段。

日语词库可以在词条中提供 `"pitchAccents":[{"reading":"ねこ","positions":[1]}]`。自定义音调优先，内置音调表在查询时按词头和读音补充。词库导出保留自定义标注，生词本 JSON 备份保留已保存的音调。

英语使用 `"language": "en"`，可用 `phonetic` 提供音标。两个语言都可提供 `aliases`（可检索别名）、`examples`（含 `en` 或 `ja` 及 `zh` 的对象数组）和 `related`（关联词字符串数组）。已有词库的来源与许可随导出记录保存于 `source` 字段所链接的页面。

## 日语查询 API

接口地址为 `https://wohi.applicat.cloud/api/ja`。

`GET /api/ja?word=猫` 查一个词。批量查询使用 `POST /api/ja`，请求体为 `{"words":["猫","食べる","neko"]}`，一次最多 25 个词。接口允许浏览器跨域访问，无需登录。它查找本地词库及已有缓存。

单查和批量查询均返回词性。`results[].pos` 为首个匹配词条的词性，`entries[].pos` 为各词条的词性，`meanings[].pos` 优先使用义项自己的词性，缺失时沿用词条词性。多个词性用 ` / ` 分隔，未知或未命中时返回空字符串。

查变形时，`entries[].word` 保留词头，`entries[].inflection` 给出匹配的形式。例如查「食べました」会返回 `"word":"食べる"` 和 `"inflection":{"label":"礼貌过去","word":"食べました","reading":"たべました"}`。名词加「する」构成的动词沿用名词词头，如「勉強した」对应「勉強」。

多音词的 `entries[].readings` 保留各读音，已区分释义的词还提供 `meanings[].reading`。用假名或罗马字命中时，相应的读音和义项排在前面，`reading`、`romaji` 和发音使用匹配的读音。

`entries[].pitchAccents` 按读音返回词头的东京式音调，变形查询也使用词头的音调。下例为「花」的标注。

```json
[{"reading":"はな","positions":[2],"source":"kanjium"}]
```

- `positions` 按来源给出的顺序列出可选的下降位置，数值范围为 0 到总拍数。多个位置表示同一读音的不同读法。
- 分段短语使用 `phrases` 数组，每段的 `length` 是拍数，`position` 是段内下降位置。
- `source` 为 `kanjium`、`unidic`、`openjtalk`、`estimated`（程序或 AI 推测）或 `imported`（管理员导入）。外部词条和旧缓存可能缺少标注。

日语例句使用 `entries[].examples[].ja` 和 `entries[].examples[].zh`，不再用 `en` 提供译文。没有可用的双语例句时返回空数组。来自 Tatoeba 的例句保留 `source` 和 `sourceId`。其中一条示例如下。

```json
{"ja":"富士山は日本で一番高い山です。","zh":"富士山是日本最高的山。","source":"tatoeba","sourceId":"84930"}
```

```js
const response = await fetch('https://wohi.applicat.cloud/api/ja', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ words: ['猫', '食べる', '木漏れ日'] })
});
if (!response.ok) throw new Error(`查词失败 (${response.status})`);
const { results } = await response.json();
for (const { query, status, pos, entries } of results) {
  console.log(query, status, pos, entries[0]?.reading, entries[0]?.meanings[0]?.zh);
}
```

返回 `{language, results}`。每个结果包含 `query`、`status`（`ok` 或 `not_found`）、`total`、`source` 和最多五个 `entries`，顺序与输入一致。词条提供 `word`、`reading`、`meanings[].zh` 等字段。输入格式错误返回 HTTP 400，单个词未命中仍返回 HTTP 200，可通过该词的 `status` 判断。

## 管理后台

在部署环境中设置 `WOJI_ADMIN_PASSWORD` 后，打开网站的 `/admin` 并登录。使用长随机密码。后台可以保存或更新 DeepSeek 密钥和模型，也可停用智能补词。密钥加密保存在服务端，后台读取配置时只显示配置状态。

本地后台使用 SQLite。Vercel 部署需要在项目中绑定 Upstash Redis，提供 `UPSTASH_REDIS_REST_URL` 与 `UPSTASH_REDIS_REST_TOKEN`，也支持集成提供的 `KV_REST_API_URL` 与 `KV_REST_API_TOKEN`。配置这些变量和后台密码后需重新部署一次，之后在后台保存的设置对后续查询生效。

可设置独立且长期保留的 `WOJI_CONFIG_SECRET`，这样更换管理员密码时仍能读取已有密钥。如果未设置此变量，更换管理员密码后需重新在后台填写 API 密钥。

## 配置 DeepSeek

在运行服务的环境中配置 `DEEPSEEK_API_KEY`。也可以将 [.env.example](.env.example) 复制为项目根目录的 `.env`，在其中填写自己的密钥。修改后重启服务。受限网络需要允许 HTTPS 请求访问 `api.deepseek.com`。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 空 | 服务端 API 密钥。留空时仍可查本地词库和已有缓存 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | API 的服务地址。应用会追加 `/chat/completions` |
| `DEEPSEEK_MODEL` | `deepseek-chat` | 使用的模型 |
| `DEEPSEEK_MAX_REQUESTS_PER_MINUTE` | `12` | 每个服务进程每分钟最多发起的 AI 查询数 |
| `CACHE_PATH` | `.runtime/lexicon.sqlite` | 本地 SQLite 缓存文件位置 |
| `HOST` / `PORT` | `0.0.0.0` / `3000` | 服务监听地址与端口 |

查询顺序是内置词库、缓存、DeepSeek。相同查询先做大小写、空格和全角字符归一化。使用 SQLite 时，成功生成的词条跨服务重启保留。同一实例中对同一查询的并发请求共用一次 API 调用。API 明确表示找不到词条时缓存 12 小时，网络或额度错误可以重试。

两种语言各自检索并缓存。日语输入还会做片假名与平假名的归一化。日语结果链接带有 `lang=ja`，旧版英汉结果链接可以继续使用。

## 词库

内置词库包含 30,000 条从 ECDICT 按语料词频选取的记录，以及附有双语例句的自制词条。扣除重合记录后共 30,009 条。本地释义不需要联网，音标和英文释义以来源词条的收录情况为准。[ECDICT](https://github.com/skywind3000/ECDICT) · [MIT 许可](data/LICENSE-ECDICT)

内置例句配有简体中文译文，其中部分由离线机器翻译生成，可能存在误译。英汉词条会补充 Open English WordNet 的词性、用法例句、近义词和反义词，以及 CEFR-J 和 Octanove 的 A1–C2 参考等级。等级按词头汇总，适用等级会随词义和用法变化。收藏 JSON 可保留例句、等级及关联类型。管理后台的词库包保存自带字段，查询时会从站内公共资料补充参考信息。[英语数据来源和重建说明](data/SOURCES-English.md)

自制词条保存在 [data/featured.json](data/featured.json)。如需重建 ECDICT 子集，下载固定版本的 CSV 后运行以下命令。脚本会核对文件校验和。

```sh
curl --fail --location \
  https://raw.githubusercontent.com/skywind3000/ECDICT/39cfb9672c0906b63569e0453c2e6abfb9ab182a/ecdict.csv \
  --output /tmp/lexicon-ecdict.csv
python3 scripts/import-ecdict.py /tmp/lexicon-ecdict.csv
```

日汉词库共 38,567 个词条，使用 zh-ja-dict 的中文译词与 JMdict 的假名、词性、关联词和例句。内置例句显示日语原文和简体中文译文。部分中文译文由离线机器翻译生成，可能存在误译。JLPT 等级来自 Tanos 社区词表，按词头和读音匹配，仅供备考参考。导入脚本排除了上游标记为存疑和没有译词的记录。新增的常用词示例单独保存在 [data/japanese-featured.json](data/japanese-featured.json)。[日语数据来源和许可](data/SOURCES-Japanese.md)

重建日汉数据时，下载下方固定版本的数据，再运行导入脚本。脚本会核对校验和。

```sh
curl --fail --location \
  https://raw.githubusercontent.com/inakaegg/zh-ja-dict/1c0898aa2519e333250bcdbdf90b18f3ebdfa26e/data/ja-zh/glosses.jsonl \
  --output /tmp/woji-ja-glosses.jsonl
curl --fail --location \
  'https://github.com/scriptin/jmdict-simplified/releases/download/3.6.2%2B20261208010459/jmdict-examples-eng-3.6.2%2B20261208010459.json.tgz' \
  --output /tmp/wohi-ja-examples.tgz
curl --fail --location \
  https://raw.githubusercontent.com/Bluskyo/JLPT_Vocabulary/4358f932937ad0232194a36e9f4f875094910c6b/data/vocab/results/JLPT_vocab_ALL.json \
  --output /tmp/wohi-jlpt.json
python3 scripts/import-japanese.py /tmp/woji-ja-glosses.jsonl /tmp/wohi-ja-examples.tgz /tmp/wohi-jlpt.json
```

界面使用 Source Serif 4 字体。[字体许可](public/assets/LICENSE-SourceSerif4.txt)
