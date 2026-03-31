const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const DATA_DIR = path.join(ROOT_DIR, "data");
const LEADS_FILE = path.join(DATA_DIR, "leads.jsonl");
const EVENTS_FILE = path.join(DATA_DIR, "events.jsonl");
const ORDERS_FILE = path.join(DATA_DIR, "orders.jsonl");
const USAGE_FILE = path.join(DATA_DIR, "usage.json");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const PAYMENT_LINK = process.env.PAYMENT_LINK || "";
const PAYMENT_NOTE = process.env.PAYMENT_NOTE || "提交订单后请按下方方式付款，付款成功后联系人工确认开通。";
const FREE_DAILY_LIMIT = Number(process.env.FREE_DAILY_LIMIT || 5);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "change-me";

const PRODUCT_CONFIG = {
  name: "OfferFast",
  headline: "把岗位描述变成面试机会",
  subheadline:
    "上传简历内容与岗位描述，立即得到关键词差距、匹配亮点、项目改写建议和面试题。首版先验证转化，后续可平滑切到其他赚钱方向。",
  priceAnchor: "9.9 元/次，49 元/周无限次",
  contactHint: "提交手机号或微信，后续上线支付和 AI 增强版后通知你。",
  paymentLink: PAYMENT_LINK,
  paymentNote: PAYMENT_NOTE,
  aiEnabled: Boolean(OPENAI_API_KEY),
  freeDailyLimit: FREE_DAILY_LIMIT,
  plans: [
    { id: "single", name: "单次深度优化", price: 9.9, description: "适合一次性投递前修改" },
    { id: "weekly", name: "7 天无限次", price: 49, description: "适合密集投递和多岗位切换" }
  ]
};

const STOP_WORDS = new Set([
  "我们",
  "负责",
  "相关",
  "以及",
  "进行",
  "能够",
  "具备",
  "以上",
  "优先",
  "工作",
  "经验",
  "能力",
  "熟悉",
  "掌握",
  "具有",
  "良好",
  "团队",
  "沟通",
  "本科",
  "以上学历",
  "岗位",
  "简历",
  "职位"
]);

const LEADING_PHRASES = [/^负责/, /^参与/, /^熟悉/, /^要求/, /^能够/, /^具备/, /^建设/, /^优化/, /^完成/, /^主导/, /^优先/];

const SKILL_ALIASES = new Map([
  ["mysql", "sql"],
  ["postgresql", "sql"],
  ["postgres", "sql"],
  ["mariadb", "sql"],
  ["redis", "缓存"],
  ["node", "node.js"]
]);

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USAGE_FILE)) {
  fs.writeFileSync(USAGE_FILE, "{}\n", "utf8");
}
if (!fs.existsSync(SETTINGS_FILE)) {
  fs.writeFileSync(
    SETTINGS_FILE,
    JSON.stringify(
      {
        collectionMethods: [],
        paymentNote: PAYMENT_NOTE
      },
      null,
      2
    ),
    "utf8"
  );
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function sendText(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(payload);
}

function readJsonFile(filePath, fallbackValue) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return fallbackValue;
  }
}

function writeJsonFile(filePath, payload) {
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf8");
}

function readSettings() {
  const settings = readJsonFile(SETTINGS_FILE, {
    collectionMethods: [],
    paymentNote: PAYMENT_NOTE
  });
  return {
    collectionMethods: Array.isArray(settings.collectionMethods) ? settings.collectionMethods : [],
    paymentNote: String(settings.paymentNote || PAYMENT_NOTE).trim() || PAYMENT_NOTE
  };
}

function readJsonl(filePath) {
  try {
    return fs
      .readFileSync(filePath, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch (error) {
    return [];
  }
}

function rewriteJsonl(filePath, rows) {
  const content = rows.map((row) => JSON.stringify(row)).join("\n");
  fs.writeFileSync(filePath, content ? `${content}\n` : "", "utf8");
}

function appendJsonl(filePath, payload) {
  fs.appendFileSync(filePath, `${JSON.stringify(payload)}\n`, "utf8");
}

function getMimeType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".js")) return "application/javascript; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json; charset=utf-8";
  return "application/octet-stream";
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendText(res, 404, "Not Found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": getMimeType(filePath),
      "Cache-Control": filePath.endsWith(".html") ? "no-store" : "public, max-age=3600"
    });
    res.end(content);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error("请求体过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(new Error("JSON 解析失败"));
      }
    });
    req.on("error", reject);
  });
}

function tokenize(text) {
  const normalized = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return [];

  const asciiTokens = normalized
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  const chineseTokens = normalized.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  return [...asciiTokens, ...chineseTokens];
}

function normalizeToken(token) {
  let normalized = String(token || "").toLowerCase().trim();
  if (!normalized) return "";
  for (const pattern of LEADING_PHRASES) {
    normalized = normalized.replace(pattern, "").trim();
  }
  normalized = normalized.replace(/^(的|和|及|与)/, "").replace(/(能力|经验|系统设计)$/g, "").trim();
  normalized = SKILL_ALIASES.get(normalized) || normalized;
  if (normalized.length < 2 || STOP_WORDS.has(normalized)) return "";
  return normalized;
}

function extractPriorityKeywords(text) {
  const clauses = String(text || "")
    .split(/[，,。；;\n]/)
    .map((item) => normalizeToken(item))
    .filter(Boolean);
  const explicitSkills =
    String(text || "")
      .toLowerCase()
      .match(/[a-z][a-z0-9.+#-]{1,}/g)
      ?.map((item) => normalizeToken(item)) || [];
  const keywords = [...clauses, ...explicitSkills].filter(Boolean);
  const unique = [];
  const seen = new Set();
  for (const keyword of keywords) {
    if (!seen.has(keyword)) {
      seen.add(keyword);
      unique.push(keyword);
    }
  }
  return unique.slice(0, 15);
}

function topKeywords(tokens, limit = 12) {
  const counter = new Map();
  for (const token of tokens) {
    counter.set(token, (counter.get(token) || 0) + 1);
  }
  return [...counter.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "zh-Hans-CN"))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

function splitSentences(text) {
  return String(text || "")
    .split(/[\n。；;!！?？]/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function trimSentence(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length <= 48 ? clean : `${clean.slice(0, 48)}...`;
}

function buildAnalysis(resume, jd) {
  const resumeTokens = tokenize(resume);
  const jdTokens = tokenize(jd);
  const resumeSet = new Set(resumeTokens);
  const jdKeywords = extractPriorityKeywords(jd).map((word) => ({ word, count: 1 }));
  if (!jdKeywords.length) {
    jdKeywords.push(...topKeywords(jdTokens, 12));
  }

  const matchedKeywords = [];
  const missingKeywords = [];
  for (const item of jdKeywords) {
    if (resumeSet.has(item.word) || resume.toLowerCase().includes(item.word)) {
      matchedKeywords.push(item.word);
    } else {
      missingKeywords.push(item.word);
    }
  }

  const overlap = matchedKeywords.length;
  const total = Math.max(jdKeywords.length, 1);
  const score = Math.max(28, Math.min(96, Math.round((overlap / total) * 100)));
  const resumeSentences = splitSentences(resume);
  const jdSentences = splitSentences(jd);

  const highlightBullets = matchedKeywords.slice(0, 4).map((keyword) => {
    const line = resumeSentences.find((sentence) => sentence.toLowerCase().includes(keyword)) || "补充与你的真实项目最接近的成果数据";
    return `围绕「${keyword}」重写为结果导向表达：${trimSentence(line)}`;
  });

  const rewriteSuggestions = missingKeywords.slice(0, 5).map((keyword, index) => {
    const jdLine = jdSentences.find((sentence) => sentence.toLowerCase().includes(keyword)) || `补充 ${keyword} 的真实实践`;
    return {
      before: `项目经历 ${index + 1}：仅描述职责，没有结果指标`,
      after: `项目经历 ${index + 1}：补充与「${keyword}」相关的动作、指标和业务结果。参考岗位要求：${trimSentence(jdLine)}`
    };
  });

  const interviewQuestions = jdKeywords.slice(0, 6).map((item, index) => ({
    title: `问题 ${index + 1}`,
    question: `请结合你的真实经历，说明你如何在项目中落地「${item.word}」并量化结果？`,
    intent: `考察候选人是否真正具备 ${item.word} 对应的交付能力，而不是只会堆关键词。`
  }));

  const pitch = missingKeywords.length
    ? `当前最值得补的关键词是：${missingKeywords.slice(0, 3).join("、")}。先补这几个，比整体重写更划算。`
    : "你的关键词覆盖已经不错，下一步重点是把项目成果写成可量化、可追问的表达。";

  return {
    score,
    summary: pitch,
    matchedKeywords,
    missingKeywords,
    highlightBullets,
    rewriteSuggestions,
    interviewQuestions
  };
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getClientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.socket.remoteAddress || "unknown";
}

function getUsageSnapshot(ip) {
  const usage = readJsonFile(USAGE_FILE, {});
  const todayKey = getTodayKey();
  const record = usage[todayKey]?.[ip] || { analyzeCount: 0 };
  return { usage, todayKey, record };
}

function incrementAnalyzeUsage(ip) {
  const snapshot = getUsageSnapshot(ip);
  if (!snapshot.usage[snapshot.todayKey]) {
    snapshot.usage[snapshot.todayKey] = {};
  }
  const nextCount = (snapshot.usage[snapshot.todayKey][ip]?.analyzeCount || 0) + 1;
  snapshot.usage[snapshot.todayKey][ip] = { analyzeCount: nextCount };
  writeJsonFile(USAGE_FILE, snapshot.usage);
  return nextCount;
}

function buildEnhancedPrompt(resume, jd, analysis) {
  return [
    "你是收费的中文求职顾问，输出必须可直接交付给付费用户。",
    "请基于简历和 JD 生成 JSON，不要输出额外说明。",
    "字段要求：summary, premiumRewrite, premiumQuestions, closingPitch。",
    "summary: 一段不超过 80 字的中文总结。",
    "premiumRewrite: 3 条数组，每条为完整中文句子，要求具体、量化、可执行。",
    "premiumQuestions: 4 条数组，每条为面试官可能会追问的问题。",
    "closingPitch: 一段不超过 60 字的付费引导语。",
    `基础分析：${JSON.stringify(analysis)}`,
    `岗位描述：${jd}`,
    `简历内容：${resume}`
  ].join("\n");
}

async function requestEnhancedAnalysis(resume, jd, analysis) {
  if (!OPENAI_API_KEY) return null;
  const response = await fetch(`${OPENAI_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: buildEnhancedPrompt(resume, jd, analysis) }]
    })
  });

  if (!response.ok) {
    throw new Error(`AI 接口调用失败：${response.status}`);
  }

  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content || "{}";
  const parsed = JSON.parse(content);
  return {
    summary: String(parsed.summary || "").trim(),
    premiumRewrite: Array.isArray(parsed.premiumRewrite) ? parsed.premiumRewrite.slice(0, 3) : [],
    premiumQuestions: Array.isArray(parsed.premiumQuestions) ? parsed.premiumQuestions.slice(0, 4) : [],
    closingPitch: String(parsed.closingPitch || "").trim()
  };
}

function getCollectionMethods() {
  return readSettings().collectionMethods;
}

function getPaymentNote() {
  return readSettings().paymentNote;
}

function findOrderById(orderId) {
  return readJsonl(ORDERS_FILE).find((item) => item.orderId === orderId) || null;
}

function sanitizeOrder(order) {
  if (!order) return null;
  return {
    orderId: order.orderId,
    planId: order.planId,
    planName: order.planName,
    amount: order.amount,
    contact: order.contact,
    note: order.note,
    status: order.status,
    createdAt: order.createdAt,
    paidAt: order.paidAt || "",
    confirmedAt: order.confirmedAt || ""
  };
}

function verifyAdmin(req) {
  const headerToken = String(req.headers["x-admin-token"] || "").trim();
  return headerToken && headerToken === ADMIN_TOKEN;
}

async function handleAnalyze(req, res) {
  try {
    const body = await readJsonBody(req);
    const resume = String(body.resume || "").trim();
    const jd = String(body.jd || "").trim();
    const wantPremium = Boolean(body.wantPremium);
    if (resume.length < 30 || jd.length < 30) {
      sendJson(res, 400, { error: "简历内容和岗位描述都至少需要 30 个字符。" });
      return;
    }

    const ip = getClientIp(req);
    const usageSnapshot = getUsageSnapshot(ip);
    if (usageSnapshot.record.analyzeCount >= FREE_DAILY_LIMIT) {
      sendJson(res, 429, {
        error: `今日免费次数已用完。免费额度为 ${FREE_DAILY_LIMIT} 次，请下单深度优化版。`,
        quota: { used: usageSnapshot.record.analyzeCount, limit: FREE_DAILY_LIMIT }
      });
      return;
    }

    const analysis = buildAnalysis(resume, jd);
    let premium = null;
    let engine = "rules";
    if (wantPremium) {
      try {
        premium = await requestEnhancedAnalysis(resume, jd, analysis);
        engine = premium ? `ai:${OPENAI_MODEL}` : "rules:no-api-key";
      } catch (error) {
        premium = {
          summary: "AI 增强暂时不可用，当前先返回规则增强结果。",
          premiumRewrite: [],
          premiumQuestions: [],
          closingPitch: "先通过订单和人工收款验证成交，再决定是否补齐模型成本。"
        };
        engine = "rules:fallback";
      }
    }

    const used = incrementAnalyzeUsage(ip);
    appendJsonl(EVENTS_FILE, {
      type: "analysis",
      createdAt: new Date().toISOString(),
      score: analysis.score,
      resumeLength: resume.length,
      jdLength: jd.length,
      premiumRequested: wantPremium,
      engine,
      ip
    });

    sendJson(res, 200, {
      product: PRODUCT_CONFIG,
      analysis: { ...analysis, premium, engine },
      quota: { used, limit: FREE_DAILY_LIMIT, remaining: Math.max(FREE_DAILY_LIMIT - used, 0) }
    });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "请求失败" });
  }
}

async function handleLead(req, res) {
  try {
    const body = await readJsonBody(req);
    const name = String(body.name || "").trim();
    const contact = String(body.contact || "").trim();
    const need = String(body.need || "").trim();
    if (!contact || !need) {
      sendJson(res, 400, { error: "联系方式和需求不能为空。" });
      return;
    }

    appendJsonl(LEADS_FILE, {
      type: "lead",
      createdAt: new Date().toISOString(),
      name,
      contact,
      need
    });

    sendJson(res, 200, { ok: true, message: "已记录，后续可直接用这批线索验证付费转化。" });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "提交失败" });
  }
}

async function handleCheckout(req, res) {
  try {
    const body = await readJsonBody(req);
    const planId = String(body.planId || "").trim();
    const contact = String(body.contact || "").trim();
    const note = String(body.note || "").trim();
    const plan = PRODUCT_CONFIG.plans.find((item) => item.id === planId);
    if (!plan || !contact) {
      sendJson(res, 400, { error: "套餐和联系方式不能为空。" });
      return;
    }

    const orderId = `OF${Date.now()}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    appendJsonl(ORDERS_FILE, {
      type: "order",
      createdAt: new Date().toISOString(),
      orderId,
      planId: plan.id,
      planName: plan.name,
      amount: plan.price,
      contact,
      note,
      status: "pending"
    });

    sendJson(res, 200, {
      ok: true,
      orderId,
      paymentLink: PAYMENT_LINK,
      paymentNote: getPaymentNote(),
      orderLookupUrl: `/pay.html?orderId=${encodeURIComponent(orderId)}`,
      collectionMethods: getCollectionMethods(),
      message: PAYMENT_LINK
        ? "订单已创建，请打开支付链接完成支付。"
        : "订单已创建。当前使用手动收款，请按订单页说明付款。"
    });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "创建订单失败" });
  }
}

function handleOrderLookup(req, res, url) {
  const orderId = String(url.searchParams.get("orderId") || "").trim();
  if (!orderId) {
    sendJson(res, 400, { error: "缺少订单号。" });
    return;
  }
  const order = findOrderById(orderId);
  if (!order) {
    sendJson(res, 404, { error: "订单不存在。" });
    return;
  }
  sendJson(res, 200, {
    order: sanitizeOrder(order),
    paymentLink: PAYMENT_LINK,
    paymentNote: getPaymentNote(),
    collectionMethods: getCollectionMethods()
  });
}

async function handlePaymentProof(req, res) {
  try {
    const body = await readJsonBody(req);
    const orderId = String(body.orderId || "").trim();
    const payer = String(body.payer || "").trim();
    const proof = String(body.proof || "").trim();
    if (!orderId || !proof) {
      sendJson(res, 400, { error: "订单号和付款说明不能为空。" });
      return;
    }

    const rows = readJsonl(ORDERS_FILE);
    const index = rows.findIndex((item) => item.orderId === orderId);
    if (index < 0) {
      sendJson(res, 404, { error: "订单不存在。" });
      return;
    }

    rows[index] = {
      ...rows[index],
      payer,
      proof,
      status: rows[index].status === "confirmed" ? "confirmed" : "paid_pending_confirm",
      paidAt: new Date().toISOString()
    };
    rewriteJsonl(ORDERS_FILE, rows);

    sendJson(res, 200, { ok: true, message: "付款信息已提交，请到管理台确认到账。" });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "提交付款信息失败" });
  }
}

function handleAdminOrders(req, res) {
  if (!verifyAdmin(req)) {
    sendJson(res, 401, { error: "管理口令无效。" });
    return;
  }
  const orders = readJsonl(ORDERS_FILE).reverse().map(sanitizeOrder);
  sendJson(res, 200, { orders });
}

function handleAdminSettings(req, res) {
  if (!verifyAdmin(req)) {
    sendJson(res, 401, { error: "管理口令无效。" });
    return;
  }
  sendJson(res, 200, readSettings());
}

async function handleAdminSettingsUpdate(req, res) {
  if (!verifyAdmin(req)) {
    sendJson(res, 401, { error: "管理口令无效。" });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const paymentNote = String(body.paymentNote || "").trim() || PAYMENT_NOTE;
    const collectionMethods = Array.isArray(body.collectionMethods)
      ? body.collectionMethods
          .map((item) => ({
            type: String(item.type || "").trim(),
            label: String(item.label || "").trim(),
            value: String(item.value || "").trim()
          }))
          .filter((item) => item.type && item.label && item.value)
      : [];
    writeJsonFile(SETTINGS_FILE, { paymentNote, collectionMethods });
    sendJson(res, 200, { ok: true, settings: readSettings() });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "更新收款设置失败" });
  }
}

async function handleAdminOrderUpdate(req, res) {
  if (!verifyAdmin(req)) {
    sendJson(res, 401, { error: "管理口令无效。" });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const orderId = String(body.orderId || "").trim();
    const status = String(body.status || "").trim();
    const adminNote = String(body.adminNote || "").trim();
    const validStatuses = new Set(["pending", "paid_pending_confirm", "confirmed", "rejected"]);
    if (!orderId || !validStatuses.has(status)) {
      sendJson(res, 400, { error: "订单号或状态非法。" });
      return;
    }

    const rows = readJsonl(ORDERS_FILE);
    const index = rows.findIndex((item) => item.orderId === orderId);
    if (index < 0) {
      sendJson(res, 404, { error: "订单不存在。" });
      return;
    }

    rows[index] = {
      ...rows[index],
      status,
      adminNote,
      confirmedAt: status === "confirmed" ? new Date().toISOString() : rows[index].confirmedAt || ""
    };
    rewriteJsonl(ORDERS_FILE, rows);
    sendJson(res, 200, { ok: true, order: sanitizeOrder(rows[index]) });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "更新订单失败" });
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/config") {
    sendJson(res, 200, {
      product: {
        ...PRODUCT_CONFIG,
        paymentNote: getPaymentNote()
      },
      collectionMethods: getCollectionMethods()
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/order") {
    handleOrderLookup(req, res, url);
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/admin/orders") {
    handleAdminOrders(req, res);
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/admin/settings") {
    handleAdminSettings(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/analyze") {
    handleAnalyze(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/lead") {
    handleLead(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/checkout") {
    handleCheckout(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/payment-proof") {
    handlePaymentProof(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/admin/order-status") {
    handleAdminOrderUpdate(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/admin/settings") {
    handleAdminSettingsUpdate(req, res);
    return;
  }
  if (req.method === "GET") {
    serveStatic(req, res, url.pathname);
    return;
  }

  sendText(res, 405, "Method Not Allowed");
});

server.listen(PORT, HOST, () => {
  console.log(`OfferFast running on http://${HOST}:${PORT}`);
});
