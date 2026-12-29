# 数据字典与统计口径说明

`data/dashboard.json` 由 `scripts/sync-from-vault.mjs` 从本地 Obsidian + Google Drive 数据中心（`G:\My Drive\异彩空间-数据中心`）自动提取生成。

## 隐私与脱敏策略
- 不包含任何本地绝对路径、账号凭证、Token 或隐私信息；
- 不包含完整未发布/长文正文内容，仅保留标题、封面文案、摘要片段、标签、思想坐标、公开链接及统计数据。

## 核心顶层字段
- `meta`：品牌信息、数据生成时间、统计起止日期、平台启用状态、创作者成长等级与勋章。
- `kpis`：去重后的核心指标汇总、`formatComparison`（微头条 vs 长文）、`abComparison`（v3.x vs v4.0）、三大标杆作品（评论王/展现王/最高CTR）。
- `trackedWorks`：按 `publishDate + 作品类型` 去重后的今日头条核心作品最新快照（自动排除历史手动回复同步的零阅读短句）。
- `dailyTrend`：按复盘文档统计日期聚合的近 72h 窗口口径走势序列。
- `calendar`：每日打卡热力矩阵数据源。
- `posts`：`02-发布终稿库` 全部平台发布档案（关联最新指标、压缩缩略图路径与 v4.0 总编把关改造点）。
- `materials`：`01-素材与灵感库` 素材储备与自动识别的哲学坐标/情绪标签。
- `reviews`：`03-互动与复盘库` 全部巡检结论与优化动作列表。
- `emotions` / `philosophers` / `quotes` / `milestones`：标签热力、思想防撞车雷达、文风宪法金句库与战略里程碑。
