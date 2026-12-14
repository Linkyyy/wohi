# woji 词典

在首页切换英语或日语。英汉词库支持单词、短语、常见词形和中文反查。日汉词库支持日语汉字、假名、罗马字和中文反查。词条可存入本机浏览器的生词本；发音使用浏览器可用的英语或日语语音。

在首页输入词语时可预览本地词库候选。可用方向键和回车选择，也可直接提交查询。结果页有独立地址，找到多个词条时可在候选框中切换。

在词条详情选择「收藏」，可把单词添加到一个或多个收藏夹。生词本支持新建、重命名和删除收藏夹。删除收藏夹时，仅存在于该夹的词条会移到默认收藏夹。旧版收藏会出现在默认收藏夹。收藏保存在当前浏览器中。

在顶部「设置」中可选择黑白、松绿、海蓝、暖棕或深色。黑白是默认配色，选择会保存在当前浏览器。

## 启动

使用 Node.js 24.5 或以上版本。在本项目目录运行 `npm ci` 和 `npm start`。服务默认监听 3000 端口。运行 `npm test` 可验证本地检索、DeepSeek 接口和缓存。

## 部署到 Vercel

从项目根目录运行 `npx vercel@69.1.0 deploy`。也可以在 Vercel 导入该项目的 Git 仓库。项目配置会从 `public/` 发布静态页面，并通过 Node.js Function 提供查词接口。使用 Node.js 24.x。

没有登录 Vercel CLI 时，可用 `npx vercel@69.1.0 deploy --temporary --yes` 创建临时部署。本地构建完成后，CLI 会给出访问地址和认领链接。[Vercel 临时部署文档](https://vercel.com/docs/deployments/deploy-without-logging-in)

本地词库可直接使用。Vercel 使用 Runtime Cache，成功生成的词条最多缓存 30 天，查不到的结果缓存 12 小时。[Vercel Runtime Cache 文档](https://vercel.com/docs/runtime-cache)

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

自制词条保存在 [data/featured.json](data/featured.json)。如需重建 ECDICT 子集，下载固定版本的 CSV 后运行以下命令。脚本会核对文件校验和。

```sh
curl --fail --location \
  https://raw.githubusercontent.com/skywind3000/ECDICT/39cfb9672c0906b63569e0453c2e6abfb9ab182a/ecdict.csv \
  --output /tmp/lexicon-ecdict.csv
python3 scripts/import-ecdict.py /tmp/lexicon-ecdict.csv
```

日汉词库共 38,567 个词条，使用 zh-ja-dict 的中文译词与 JMdict 的假名和词性。导入脚本排除了上游标记为存疑和没有译词的记录。新增的常用词示例单独保存在 [data/japanese-featured.json](data/japanese-featured.json)。[日语数据来源和许可](data/SOURCES-Japanese.md)

重建日汉数据时，下载固定版本的两份来源，再运行导入脚本。脚本会核对校验和。

```sh
curl --fail --location \
  https://raw.githubusercontent.com/inakaegg/zh-ja-dict/1c0898aa2519e333250bcdbdf90b18f3ebdfa26e/data/ja-zh/glosses.jsonl \
  --output /tmp/woji-ja-glosses.jsonl
curl --fail --location \
  'https://github.com/scriptin/jmdict-simplified/releases/download/3.6.2%2B20261208010459/jmdict-eng-3.6.2+20261208010459.json.tgz' \
  --output /tmp/woji-jmdict-eng.tgz
python3 scripts/import-japanese.py /tmp/woji-ja-glosses.jsonl /tmp/woji-jmdict-eng.tgz
```

界面使用 Source Serif 4 字体。[字体许可](public/assets/LICENSE-SourceSerif4.txt)
