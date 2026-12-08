# RAG 学习项目与多场景实践路线

调研日期：2026-12-08。以 Python 教程和独立示例为主。

本次依据教程正文、目录和部分关键源码整理，尚未完成各项目的运行验证。章节与实现边界对应调研时可见的版本。

## 推荐结论

建议用 **Datawhale 的 all-in-rag 作为中文主线**，再按数据类型补专题。此次查到的材料中，没有一套对文档、表格、图片、音视频和商品推荐都提供同样深入的完整教学。

| 材料 | 主要用途 | 教学形式与边界 |
| --- | --- | --- |
| [all-in-rag](https://github.com/datawhalechina/all-in-rag) | RAG 全流程、检索优化、Text-to-SQL、评估、项目整合 | 中文章节与 Python 代码；复杂文件解析需要补充专题。 |
| [Docling 官方示例](https://docling-project.github.io/docling/examples/) | Word、Excel、PPT、PDF 的解析与结构化分块 | 解析器使用示例与 RAG 集成；适合按专题阅读。 |
| [hands-on-rag](https://github.com/ofermend/hands-on-rag) | 表格、图片和音频处理 | 书籍配套 Notebook；公开示例有步骤说明，音频示例止于转写分块。 |
| [LanceDB vectordb-recipes](https://github.com/lancedb/vectordb-recipes) | 图片搜索、视频片段检索等应用 | 独立案例与 Notebook，教学深度随案例不同；检索案例未必包含回答生成。 |

## 1. 中文主线：all-in-rag

[GitHub 仓库](https://github.com/datawhalechina/all-in-rag) · [在线中文教程](https://datawhalechina.github.io/all-in-rag/)

教程先解释各环节的作用和设计，再提供代码，最后将模块组成系统。

| 学习内容 | 对应章节 | 要掌握的问题 |
| --- | --- | --- |
| 数据加载与分块 | [第二章](https://github.com/datawhalechina/all-in-rag/tree/main/docs/chapter2) | 原始文件怎样变成带元数据的检索单元。 |
| 文本和图文嵌入 | [第三章](https://github.com/datawhalechina/all-in-rag/tree/main/docs/chapter3) | 文本、图片怎样进入可检索的向量空间。 |
| 混合检索与查询改写 | [第四章](https://github.com/datawhalechina/all-in-rag/tree/main/docs/chapter4) | 单纯相似度检索有哪些缺口，怎样改进召回。 |
| Text-to-SQL | [专门一节](https://github.com/datawhalechina/all-in-rag/blob/main/docs/chapter4/13_text2sql.md) | 怎样根据自然语言查询结构化数据。 |
| 系统评估 | [第六章](https://github.com/datawhalechina/all-in-rag/tree/main/docs/chapter6) | 怎样判断改动是否改善检索与回答。 |
| 完整项目 | [第八章](https://github.com/datawhalechina/all-in-rag/tree/main/docs/chapter8) | 数据准备、检索、路由与生成怎样连接起来。 |

整合项目采用食谱场景，区分推荐列表、详细制作方法和一般问题，并分别执行查询处理和生成策略，可以对照讲解与完整模块阅读。[整合章节](https://github.com/datawhalechina/all-in-rag/blob/main/docs/chapter8/04_generation_sys.md)、[对应源码](https://github.com/datawhalechina/all-in-rag/blob/main/code/C8/rag_modules/generation_integration.py)

需要注意的范围：

- [数据加载章节](https://github.com/datawhalechina/all-in-rag/blob/main/docs/chapter2/04_data_load.md)定位为简单引入，复杂 Excel、PPT、扫描件仍需解析专题。
- [Omni Embedding 扩展](https://github.com/datawhalechina/all-in-rag/tree/main/Extra-chapter/multimodal-embedding-omni-practice)只验证多模态嵌入与相似度，没有实现端到端 RAG。

## 2. Word、Excel、PPT、TXT：先保留内容结构

这类场景首先要解决解析与信息保真，再讨论嵌入和检索。重点检查标题、表头、段落、图片和来源位置在转换后是否仍有明确关联。

Docling 当前支持 DOCX、XLSX、PPTX、PDF、图片等格式；旧版 DOC、XLS、PPT 需要 LibreOffice。[支持格式与依赖](https://docling-project.github.io/docling/usage/supported_formats/)

优先学习两个示例：

- [Hybrid chunking](https://docling-project.github.io/docling/_generated/examples/hybrid_chunking/)：结构化分块、补充标题上下文、控制 token 长度，以及分块时重复表头。
- [RAG with LangChain](https://docling-project.github.io/docling/_generated/examples/rag_langchain/)：比较导出整份 Markdown 与直接导出结构化 chunks，再连接嵌入、向量库和生成。

TXT 可先沿文本 RAG 基线处理，重点保留编码、段落边界和来源；对于 Office 文件，不能仅以“能读出文字”作为解析成功的标准。例如，表格中的“299、4.5”丢掉商品名称、币种和列名后，生成向量也无法恢复原来的关系。

### Excel 按问题选择处理路线

| 用户问题 | 建议路线 |
| --- | --- |
| 这张表的折扣政策是什么？ | 保留表头与说明，进行内容检索。 |
| 上个月各地区销售额是多少？ | 进入数据库或 DataFrame，执行精确过滤和聚合。 |
| 销量最高的商品有什么特点？ | 先查询统计结果，再检索该商品的说明资料。 |

第三类可以参考 LlamaIndex 的 [SQL 与向量检索联合教程](https://developers.llamaindex.ai/python/examples/query_engine/sqlautovectorqueryengine/)，重点理解两条查询路径如何衔接。自然语言转 SQL、执行查询与检索文档分别承担不同职责。

## 3. 表格、图片与音频：hands-on-rag

[GitHub 仓库](https://github.com/ofermend/hands-on-rag)

这是《Hands-On RAG for Production》的配套代码。完整讲解主要配合书籍，以下公开 Notebook 本身也包含步骤与代码说明。

| 场景 | 推荐示例 | 重点内容 |
| --- | --- | --- |
| 表格 | [simple-table-chunking.ipynb](https://github.com/ofermend/hands-on-rag/blob/main/chapter8/simple-table-chunking.ipynb) | 将多级表头转换成 Markdown／JSON，观察普通文本切分怎样破坏表格关系。 |
| 图片与图文文档 | [image-rag-langchain.ipynb](https://github.com/ofermend/hands-on-rag/blob/main/chapter8/image-rag-langchain.ipynb) | 比较纯文本、图片摘要检索，以及检索后将原图交给视觉模型的三种方案。 |
| 音频 | [audio-transcribe.ipynb](https://github.com/ofermend/hands-on-rag/blob/main/chapter8/audio-transcribe.ipynb) | 转写、说话人区分、分块，并保留起止时间和说话人元数据。 |

图片示例适合观察两件事：图片转换成文字摘要会保留或丢失什么；哪些问题需要原图参与回答。

音频示例主要生成带时间戳和说话人信息的文本 chunks，没有继续完成向量入库与问答。可以把这些 chunks 接到文本 RAG 流程中。如果关注音乐、环境声等非语言音频，还需要音频特征检索；可对照 LanceDB 的 [Music Recommendation 示例](https://github.com/lancedb/vectordb-recipes/tree/main/applications/Music_Recommendation)。

## 4. 视频：学习片段索引、检索与时间定位

推荐 [LanceDB 的 multimodal_video_search 案例](https://github.com/lancedb/vectordb-recipes/tree/main/examples/multimodal_video_search)。

它演示定期抽取视频帧、用 CLIP 编码，并为记录保存 `video_id` 和 `start_time`；查询支持向量、关键词和 SQL，结果可以跳转到对应时间播放。[案例说明](https://github.com/lancedb/vectordb-recipes/blob/main/examples/multimodal_video_search/README.md)、[检索与定位源码](https://github.com/lancedb/vectordb-recipes/blob/main/examples/multimodal_video_search/main.py)

案例主要实现检索层，未完整演示召回片段后由视觉模型生成带证据回答。建议把视频系统拆成两条证据路径：

```mermaid
flowchart TD
    Video[视频] --> Audio[音轨转写]
    Video --> Visual[画面抽帧或切片]
    Audio --> TextIndex[带时间戳的文本索引]
    Visual --> VisualIndex[视觉索引]
    TextIndex --> Evidence[检索并合并相关片段与时间范围]
    VisualIndex --> Evidence
    Evidence --> Answer[模型回答并标注来源]
```

只检索字幕无法覆盖“哪一段出现了红色包装盒”这样的视觉问题。

选例时还要检查是否存在索引与检索过程。例如 `ai-engineering-hub/video-rag-gemini` 主要上传视频后直接调用 Gemini 问答，未演示自己的检索链路，因此本次不将其作为视频 RAG 主教程。[对应源码](https://github.com/patchy631/ai-engineering-hub/blob/main/video-rag-gemini/app.py)

## 5. 商品推荐：区分对话式搜索与个性化推荐

### 对话式商品搜索

例如“找一双预算以内、适合日常训练的跑鞋”。可以组合商品检索、条件过滤和推荐理由生成。

参考 [rag-and-retrieval-systems 的商品搜索案例](https://github.com/hasandeveloper/rag-and-retrieval-systems/tree/main/1.hybrid-search)。文档介绍商品字段、向量检索、BM25、RRF、价格过滤和购物助手，并提供查询输出。本次主要核对了说明文档，未能完整读取对应源码。

建议流程：用户需求 → 提取类别与预算等条件 → 检索与过滤 → 排序去重 → 查询当前价格和库存 → 基于候选生成推荐理由。

示例输出仍会召回无关商品，适合用来练习错误候选分析与过滤、重排，不能将演示结果当成成熟推荐效果。

### 基于用户行为的个性化推荐

例如“根据历史点击、购买和偏好推荐商品”。需要另外学习用户与物品建模、候选召回和排序。

TensorFlow Recommenders 的 [召回教程](https://www.tensorflow.org/recommenders/examples/basic_retrieval)与[排序教程](https://www.tensorflow.org/recommenders/examples/basic_ranking)使用 MovieLens 数据，提供逐步 Python 示例，配有 [GitHub Notebook](https://github.com/tensorflow/recommenders/blob/main/docs/examples/basic_retrieval.ipynb)。

RAG 可以承担商品知识检索和理由生成；用户偏好建模需要单独设计。

## 6. 手写机制补充：rag-from-zero

[MisterBooo/rag-from-zero](https://github.com/MisterBooo/rag-from-zero)

适合补充小段算法和模块之间的数据流。抽查的检索模块约 116 行，包含手写 BM25 与融合逻辑；主流程约 81 行，行数包括注释与空行。[检索源码](https://github.com/MisterBooo/rag-from-zero/blob/main/rag_project/src/retriever.py)、[主流程](https://github.com/MisterBooo/rag-from-zero/blob/main/rag_project/src/pipeline.py)

完整长篇讲解位于外站，本次未能完整读取；核实到的加载实现主要处理 PDF。适合做机制补课，不能据此认定已覆盖所有文件和模态。[加载源码](https://github.com/MisterBooo/rag-from-zero/blob/main/rag_project/src/loader.py)

## 建议学习路线与验收实验

1. 完成 all-in-rag 的文本主线，理解加载、分块、嵌入、检索、重排与评估。
2. 用同一份 Excel 测试事实查询、金额汇总与跨资料解释，观察不同路线的差异。
3. 比较纯文本、图片摘要和原图参与回答的效果。
4. 为音视频建立可定位的证据，要求答案返回来源和时间范围。
5. 构建商品助手，测试需求匹配、硬条件过滤与无合适候选时的行为。

| 场景 | 建议验收重点 |
| --- | --- |
| 文本／Office 文档 | 标题、段落和来源是否保留；回答能否定位到证据。 |
| 表格 | 表头与数据是否关联；精确计算是否覆盖全部符合条件的记录。 |
| 图片 | 图片摘要漏掉的信息，能否通过原图证据补充。 |
| 音频 | 检索结果的时间范围与说话人是否准确。 |
| 视频 | 语音与画面证据是否都可检索；能否定位具体片段。 |
| 商品搜索 | 是否满足预算、类别等硬条件；是否仍混入无关候选。 |

每个场景准备一组带标准答案与来源位置的问题。修改解析、分块或检索策略后，检查证据是否找对、计算是否正确、出处是否能定位，再判断改动是否有效。
