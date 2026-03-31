# OfferFast

一个面向求职场景的赚钱实验仓库。

## 目标

- 先用零依赖版本验证用户是否愿意提交真实简历和 JD
- 通过留资判断是否值得继续接入 AI 与支付能力
- 如果简历方向转化差，复用当前骨架快速切换到其他文案/分析类产品

## 本地运行

```bash
npm start
```

默认监听 `3000` 端口。

## 当前能力

- `POST /api/analyze`
  - 输入：`resume`、`jd`、`wantPremium`
  - 输出：匹配度、关键词覆盖、关键词缺口、改写建议、面试题、可选 AI 深度优化结果
- `POST /api/lead`
  - 输入：`name`、`contact`、`need`
  - 输出：留资确认
- `POST /api/checkout`
  - 输入：`planId`、`contact`、`note`
  - 输出：订单号、订单页地址、支付链接或人工收款说明
- `GET /api/order?orderId=...`
  - 输出：订单详情、收款方式
- `POST /api/payment-proof`
  - 输入：`orderId`、`payer`、`proof`
  - 输出：付款说明提交结果
- `GET /api/admin/orders`
  - Header：`x-admin-token`
  - 输出：订单列表
- `POST /api/admin/order-status`
  - Header：`x-admin-token`
  - 输入：`orderId`、`status`
  - 输出：更新后的订单

## 数据落盘

- [`data/leads.jsonl`](/root/code/money/data/leads.jsonl)
- [`data/events.jsonl`](/root/code/money/data/events.jsonl)
- [`data/orders.jsonl`](/root/code/money/data/orders.jsonl)
- [`data/usage.json`](/root/code/money/data/usage.json)

服务启动后自动创建。

## 环境变量

- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `OPENAI_MODEL`
- `PAYMENT_LINK`
- `PAYMENT_NOTE`
- `FREE_DAILY_LIMIT`
- `ADMIN_TOKEN`
- `COLLECTION_WECHAT`
- `COLLECTION_ALIPAY`
- `COLLECTION_BANK`
- `COLLECTION_CONTACT`

## 赚钱路径

1. 免费开放基础分析，观察访问到提交的转化率
2. 对“深度改写、导出 PDF、模拟面试答案”做付费增强
3. 如果求职方向数据差，直接换壳到：
   - 电商商品标题/卖点生成
   - 自媒体选题/脚本改写
   - 销售话术整理

## 下一步建议

- 接入真实模型 API，把规则建议升级成高质量改写
- 接入支付页和配额体系
- 增加埋点看首屏到提交、提交到留资的漏斗
