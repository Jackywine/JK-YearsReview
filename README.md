# JK-YearsReview

把 flomo 导出的 ZIP 做成一本能翻、能听、能回到原文的年度回顾。每个光点代表一条笔记。点开某一天，可以看到那天写下的文字和留下的照片。

[下载 Skill](https://github.com/Jackywine/JK-YearsReview/releases/latest/download/JK-YearsReview.zip) · [下载 60 秒交互演示](https://github.com/Jackywine/JK-YearsReview/releases/latest/download/JK-YearsReview-demo.html) · [选片与回链](skills/jk-yearsreview/references/selection.md)

| 深空 · 沿着一年的轨道看照片 | 纸上年鉴 · 红黑套印与折页 |
| :--- | :--- |
| ![深空](preview/original.jpg) | ![纸上年鉴](preview/press.jpg) |
| **雨夜放映 · 街灯下的胶片** | **蓝图档案 · 按季度展开的四层图纸** |
| ![雨夜放映](preview/jade.jpg) | ![蓝图档案](preview/blueprint.jpg) |

截图和离线演示来自虚构的工作室手记。下载 HTML，用桌面浏览器打开，点左下角播放。右上角可以切换风格。四个版本都能浏览星轨、星系、矩阵和 3D 日历。无图时用真实日期、记录量和获选摘句排版。

## 在 Codex 里使用

第一步，发给 Codex 这句话。

```text
请从 https://github.com/Jackywine/JK-YearsReview/tree/main/skills/jk-yearsreview 安装 JK-YearsReview。
```

第二步，从 flomo 导出含 HTML 的 ZIP，保存在电脑上，无须解压。在下一轮对话中给出本地文件路径。

```text
用 $jk-yearsreview 把「这里换成 ZIP 的本地路径」做成年度回顾。
```

如果 ZIP 跨年，默认使用有记录的最新一年。也可以在指令里指定年份、署名或首选风格。生成过程在本机完成，脚本不需要 flomo 登录信息或 API 密钥。

## 哪一份可以发给朋友

| 文件 | 内容 |
| --- | --- |
| `private/index.html` | 当年笔记库、搜索、原文、原附件与自动精选。移动时保留同目录的 `media/`。 |
| `private/choose.html` | 在本机挑选照片和摘句，下载选片清单。照片和文字可分别选择。 |
| `public/index.html` | **只分享这一个文件**。默认展示日期、每天的记录数量和署名，署名默认为 flomo。 |

要分享照片或文字，把清单和同一份 ZIP 的本地路径交给技能，再生成一份。每次最多选 36 条笔记，每条最多 8 张图和 60 字摘句。分享前请检查图片里的人脸、地址和截图内容。私人目录未加密，请把它和原始 ZIP、选片清单一起留在本机。

有些 flomo 导出缺少原笔记网址。这时可以在私人版阅读、复制和搜索原文。只有导出中带有可识别的原笔记链接，或另有[核验过的本地链接清单](skills/jk-yearsreview/references/selection.md)，才会显示对应的回链。

## 直接运行

也可以在本地终端运行，无需安装 Codex。使用 Python 3.9 或更新版本。解压下载的安装包，进入 `jk-yearsreview` 目录。如果是克隆仓库，则进入 `skills/jk-yearsreview`。建议在虚拟环境中安装 Pillow。

```sh
python3 -m pip install "Pillow>=10"
python3 -B scripts/review.py "/path/to/flomo.zip" --out "$HOME/my-review"
```

输出目录必须是新目录。再次生成时，可指定选片清单。清单会记住年份和风格，署名需要重新指定。

```sh
python3 -B scripts/review.py "/path/to/flomo.zip" --selection "/path/to/selection.json" --out "$HOME/my-review-selected"
```

可选参数有 `--year 2024`、`--name "Paper study"` 和 `--theme press`。风格依次为 `original`、`press`、`jade`、`blueprint`。缺少 Pillow 仍能阅读私人笔记和保留附件，公开照片需要 Pillow。3D 视图需要支持 WebGL 2 的浏览器。配乐随播放启动，播放时长由精选条数决定。

## 开发

技能内已包含构建好的网页、Geist 字体和 100 BPM 配乐。只在修改网页模板时需要 Node.js 22.13 或更新版本。在仓库根目录运行以下命令。

```sh
python3 -B -m unittest discover -s tests
cd template
npm ci
npm run build
```

用 `npm run dev` 预览合成数据。根目录的 `tests/demo.py` 可生成测试 ZIP。请勿把自己的笔记或生成目录提交到仓库。

本项目独立于 flomo。交互页面使用 Three.js、React 和 Remotion，相关许可随[第三方声明](skills/jk-yearsreview/assets/NOTICES.txt)提供。
