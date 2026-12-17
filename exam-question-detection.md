# 学生作业与试卷切题指南

手机拍下一页已作答的练习册，矫正后按题裁图。拿到其中一张裁图的人，应该能看清题目、配图和学生的完整解题过程，也不会把相邻题的答案算进来。

**第一版建议用一个目标检测模型，在整页上直接框出完整题块。** 单栏和双栏共用一套模型。先用单一类别 `question` 验证能否切全、切准，再按实际错误决定是否增加题型分类、题号识别和手写区域检测。

## 1. 先定好一道题的边界

标注前先决定产品要保留多少答题空间。这里按作业批改场景设计，保留明确分配给本题的作答区，包括尚未写满的部分。这样同一张卷子分别由学生交白卷、写两行或写满时，基础边界应保持一致。

| 版面情况 | 标注规则 | 容易出错的地方 |
| --- | --- | --- |
| 选择题 | 题号、题干、所有选项、选项配图和圈选痕迹放在同一框 | 漏掉换行后的 D 选项，或将整组选择题框成一题 |
| 填空题 | 保留全部空格、单位和手写答案 | 答案写在横线上方，笔画超出印刷文本行 |
| 解答题 | 包含题干、图表、各小问、答题框和手写推导 | 只框到题干末尾，或裁掉最后一行结论 |
| 多小问共用题干 | 默认以主问题号为单位，保留公共材料及所属小问 | 把（1）（2）误当成两道独立大题 |
| 跨栏续题 | 每个连续区域分别画框，用同一个 `question_id` 关联 | 用一个大框包住两栏，把中间的其他题一起裁入 |

**没有明确答题框时**，先看同栏下一道同级题号、分隔线和页脚，再结合笔迹确定下边界。下一题的起点只能作为参考。若学生把解答写进邻题区域，保留可判断归属的内容，无法判断时标记复核。

## 2. 从矫正图到四点坐标

1. **预处理。** 平整纸张斜拍时，用 OpenCV 检测或接收纸张四角，通过 `getPerspectiveTransform` 和 `warpPerspective` 拉正。截图或已矫正图片可以直接进入检测。保留彩色原图，避免强二值化擦掉浅色铅笔字。
2. **整页检测。** 在矫正图上预测每个题块的边界和置信度。保留整页结果，便于识别跨栏的公共材料和通栏题。
3. **局部补检。** 对双栏密集页或边界可疑的区域，用高分辨率矫正图分块复查。若检测框已处于局部裁图的像素坐标系，给每个点加上裁图左上角的偏移量，即可还原到整页坐标，再与整页结果去重。
4. **归组和排序。** 先用通栏标题或分隔线划分版面，再在各区域内按栏目和题号排序。检查重复题号、跨栏续写和不合理的题框重叠。
5. **输出与裁剪。** 按题返回有序题块，每块四个点。裁图时可在不侵入邻题的前提下增加少量边距。保留未扩边的坐标，便于复查。

### 双栏为什么容易漏题

一张宽 3000、高 4000 像素的试卷按长边缩到 1280 像素，有效图像约为 960 × 1280，每栏只剩约 480 像素宽。若只裁左右两栏，高度仍是 4000，按同样的长边缩放后，每栏依然只有约 480 像素宽。

可以对照测试更大的输入尺寸，或把每栏沿纵向切成有重叠的短片段。后者需要处理被窗口截断的长题。若整页框覆盖完整解答，而局部框只包含半题，不能单凭更高的置信度就用局部框替换整页框。

### 四点坐标如何返回

约定以**矫正图左上角**为原点，横轴向右，纵轴向下，单位为像素。四点依次为左上、右上、右下、左下。水平框 `[x1, y1, x2, y2]` 可以直接展开为这四个角。裁剪使用左闭右开、上闭下开的范围 `image[y1:y2, x1:x2]`。

例如第 10 题从左栏底部开始，学生在右栏顶部写完最后两步。以下示例中，`blocks` 的数组顺序就是拼接顺序，普通题只需放入一个题块。

```json
{
  "coordinate_space": "rectified_image_px",
  "width": 2400,
  "height": 3200,
  "questions": [
    {
      "question_id": "q10",
      "question_number": "10",
      "question_type": "solution",
      "blocks": [
        {"points": [[100, 2480], [1150, 2480], [1150, 3050], [100, 3050]], "confidence": 0.97},
        {"points": [[1250, 140], [2300, 140], [2300, 520], [1250, 520]], "confidence": 0.91}
      ],
      "needs_review": false
    }
  ]
}
```

`question_id` 是系统分配的标识。题号、题型未知时可以填 `null`。每个框的置信度只描述检测结果，不能证明跨栏归组正确。若前端要在原始照片上画框，透视矫正可用逆矩阵将四角映射回原图。弯曲书页采用非线性展平时，需要额外保存坐标映射，四角只能近似表示弯曲的边缘。

## 3. 先跑通一次检测

可以用 [YOLO26s 题目检测权重](https://huggingface.co/erayyapagci/yolo26s-question-segmentation-v2) 建立基线。该模型只预测 `question` 类别。先检查它在本地中文作业上是否会漏掉作答区，模型卡里的成绩不能替代这一步。

将矫正图命名为 `exam.jpg`，在 Python 环境中安装依赖。

```bash
python -m pip install ultralytics huggingface_hub pillow
```

以下示例导出候选题块的四点坐标、单题裁图和整页叠框图。`block_id` 只是本次推理的序号。上节示例中的题号、题型、阅读顺序和跨栏关联还需要后续处理。

```python
import json
from math import ceil, floor
from pathlib import Path
from tempfile import mkdtemp

from huggingface_hub import hf_hub_download
from PIL import Image, ImageDraw, ImageOps
from ultralytics import YOLO

weights = hf_hub_download(
    repo_id="erayyapagci/yolo26s-question-segmentation-v2",
    filename="best.pt",
)
page = ImageOps.exif_transpose(Image.open("exam.jpg")).convert("RGB")
width, height = page.size
result = YOLO(weights).predict(page, imgsz=1280, conf=0.25, verbose=False)[0]
output = Path(mkdtemp(prefix="output-", dir="."))
preview = page.copy()
draw = ImageDraw.Draw(preview)
blocks = []

for i, box in enumerate(result.boxes):
    left, top, right, bottom = box.xyxy[0].tolist()
    x1, y1 = max(0, floor(left)), max(0, floor(top))
    x2, y2 = min(width, ceil(right)), min(height, ceil(bottom))
    if x2 <= x1 or y2 <= y1:
        continue
    points = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    blocks.append({"block_id": i, "points": points, "confidence": float(box.conf[0])})
    page.crop((x1, y1, x2, y2)).save(output / f"block_{i}.png")
    draw.rectangle((x1, y1, x2 - 1, y2 - 1), outline="red", width=3)

preview.save(output / "preview.jpg")
payload = {
    "coordinate_space": "rectified_image_px",
    "width": width,
    "height": height,
    "blocks": blocks,
}
(output / "blocks.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
print(output.resolve())
```

先看 `preview.jpg` 找漏题、合题，再逐张检查裁图，尤其关注最后一行算式、图形边缘和选择题最后一个选项。`conf=0.25` 和 `imgsz=1280` 是实验起点，实际取值在验证集上确定。

## 4. 训练和迭代

### 如何选择模型

| 需要解决的问题 | 候选方案 | 要验证的效果 |
| --- | --- | --- |
| 直接定位完整题块 | YOLO26s 起步，和 YOLO26m、RT-DETRv2-L 对比 | 在同一批未见过的版式上比较完整率、串题率和耗时 |
| 双栏顺序错误，无法判断续题 | 版面分区、题号检测，按需用 PaddleOCR 识别题号 | 阅读顺序是否正确，能否识别同一题的多个片段 |
| 学生写出答题框 | 增加手写区域检测，结合位置和题号判断归属 | 扩框后是否找回遗漏笔迹，同时避免吞入邻题 |
| 需要单独提取手写笔迹 | U-Net、SegFormer 等语义分割模型 | 能否分离印刷体与笔迹，题目归属还需单独判断 |
| 两题交错，矩形无法隔开 | YOLO-Seg、Mask R-CNN 等实例分割模型 | 是否需要保留每题独立掩码或多个题块，避免矩形化后再次串题 |

### 如何准备数据

- **先试标。** 用 CVAT 选取同一版式的空白卷、部分作答卷和完整作答卷，核对标注者能否一致判断答题区边界。采集时遮盖姓名、学号等无关信息。
- **再扩充。** 可从 300～500 页多种版式开始验证，按错误分布补充双栏、跨栏、几何图、浅笔迹、红笔批改、折痕和阴影。这是试验预算，实际数据量取决于测试结果。
- **保留关联。** 用 `question` 框训练检测器，另存 JSON 记录题目归属、题型、片段顺序及需复核的情况。CVAT 同页分组可辅助建立关联，导出普通 YOLO 检测标签时要单独保留这些信息。
- **按模板划分。** 同一套卷子的不同学生版本、同页翻拍和增强样本放入同一个数据分区。验证集用于调参，测试集保留未见过的试卷模板。

### 可以复用的公开资源

| 资源 | 用途与限制 |
| --- | --- |
| [Chinese Exam Question Regions](https://huggingface.co/datasets/ccace/chinese-exam-question-regions) | 9 科、2,360 页、12,431 个题框，含题号与续题关系。其标注排除了长空白答题区，适合学习题面定位，微调时需统一作答区规则。标注许可与原卷图片权利分开处理。 |
| [ExamOCRBench](https://huggingface.co/datasets/jiangxuhao/ExamOCRBench) | 参考 Task 2 的题目、配图和作答位置结构，以及 Task 3 的手写答案定位。使用前核对数据许可。 |
| [HG-Bench](https://hg-bench.github.io/) | 参考完整手写答案与分步解题区域的两级评测，排查漏掉中间步骤或最终答案的情况。 |

## 5. 怎样验收高精度切题

假设真实题框高 1000 像素，预测框宽度、上边界都正确，只少了底部 50 像素，交并比（IoU）仍有 0.95。如果这 50 像素恰好是最终答案，该题就应判为裁剪失败。

| 指标 | 统计方法 |
| --- | --- |
| 检测精确率、召回率、mAP | 按物理题块一对一匹配，报告匹配阈值、mAP@0.5 和 mAP@0.5:0.95 |
| 作答完整率 | 所有有效作答均被保留且归属正确的题数 ÷ 已作答题总数，漏检计为失败 |
| 串题率 | 包含其他题有效内容的输出题数 ÷ 输出题总数 |
| 整页成功率 | 无漏题、重复、错误拆合、串题、答案截断和顺序错误的页数 ÷ 测试总页数 |

评测时按单栏、双栏、跨栏及题型分别报告结果。对已作答的解答题，额外标注作答范围或逐张人工核验裁图。对未作答题，单独检查预留答题区是否完整。

若每页有 20 题，假设每题独立且成功率均为 99%，整页全对的概率约为 `0.99²⁰ ≈ 81.8%`。实际错误常受同一版式影响，应直接在测试集上统计整页结果。

**建议的开发顺序**是先保存整页检测基线和失败样本，再用自有标注微调。每轮只改变一个关键因素，记录各类错误数量、整页成功率和单页耗时。效果稳定后，再用 FastAPI 封装接口，按部署环境评估 ONNX Runtime 或 TensorRT。

## 实现参考

- [Ultralytics 目标检测与输出格式](https://docs.ultralytics.com/tasks/detect/)
- [RT-DETRv2 官方 PyTorch 实现](https://github.com/lyuwenyu/RT-DETR/tree/main/rtdetrv2_pytorch)
- [CVAT 标注对象分组](https://docs.cvat.ai/docs/annotation/manual-annotation/shapes/shape-grouping/)
- [OpenCV 透视变换](https://docs.opencv.org/3.4.3/da/d6e/tutorial_py_geometric_transformations.html)
