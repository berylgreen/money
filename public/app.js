const analyzeForm = document.querySelector("#analyze-form");
const leadForm = document.querySelector("#lead-form");
const checkoutForm = document.querySelector("#checkout-form");
const formStatus = document.querySelector("#form-status");
const leadStatus = document.querySelector("#lead-status");
const checkoutStatus = document.querySelector("#checkout-status");
const checkoutResult = document.querySelector("#checkout-result");
const orderLink = document.querySelector("#order-link");
const resultBlock = document.querySelector("#result");
const emptyState = document.querySelector("#empty-state");
const scoreNode = document.querySelector("#score");
const summaryNode = document.querySelector("#summary");
const engineNode = document.querySelector("#engine");
const quotaNode = document.querySelector("#quota-status");
const quotaPill = document.querySelector("#quota-pill");
const matchedList = document.querySelector("#matched-list");
const missingList = document.querySelector("#missing-list");
const rewriteList = document.querySelector("#rewrite-list");
const questionList = document.querySelector("#question-list");
const premiumSection = document.querySelector("#premium-section");
const premiumSummary = document.querySelector("#premium-summary");
const premiumRewriteList = document.querySelector("#premium-rewrite-list");
const premiumQuestionList = document.querySelector("#premium-question-list");
const closingPitchNode = document.querySelector("#closing-pitch");

function createChip(text) {
  const li = document.createElement("li");
  li.textContent = text;
  return li;
}

function createParagraphCard(text, className = "rewrite-card") {
  const article = document.createElement("article");
  article.className = className;
  article.innerHTML = `<p>${text}</p>`;
  return article;
}

function renderAnalysis(analysis, quota) {
  scoreNode.textContent = `${analysis.score}%`;
  summaryNode.textContent = analysis.summary;
  engineNode.textContent = `分析引擎：${analysis.engine}`;
  quotaNode.textContent = `今日免费额度剩余 ${quota.remaining} / ${quota.limit}`;
  quotaPill.textContent = `免费 ${quota.limit} 次/日`;

  matchedList.replaceChildren(...analysis.matchedKeywords.map(createChip));
  missingList.replaceChildren(...analysis.missingKeywords.map(createChip));
  rewriteList.replaceChildren(
    ...analysis.rewriteSuggestions.map((item) => {
      const article = document.createElement("article");
      article.className = "rewrite-card";
      article.innerHTML = `<p><strong>原写法：</strong>${item.before}</p><p><strong>建议改成：</strong>${item.after}</p>`;
      return article;
    })
  );
  questionList.replaceChildren(
    ...analysis.interviewQuestions.map((item) => {
      const article = document.createElement("article");
      article.className = "question-card";
      article.innerHTML = `<h4>${item.title}</h4><p>${item.question}</p><small>${item.intent}</small>`;
      return article;
    })
  );

  if (analysis.premium && (analysis.premium.summary || analysis.premium.premiumRewrite.length || analysis.premium.premiumQuestions.length)) {
    premiumSummary.textContent = analysis.premium.summary || "已生成深度优化结果。";
    premiumRewriteList.replaceChildren(
      ...analysis.premium.premiumRewrite.map((item) => createParagraphCard(item, "rewrite-card premium-card"))
    );
    premiumQuestionList.replaceChildren(
      ...analysis.premium.premiumQuestions.map((item) => createParagraphCard(item, "question-card premium-card"))
    );
    closingPitchNode.textContent = analysis.premium.closingPitch || "";
    premiumSection.classList.remove("hidden");
  } else {
    premiumSummary.textContent = "";
    premiumRewriteList.replaceChildren();
    premiumQuestionList.replaceChildren();
    closingPitchNode.textContent = "";
    premiumSection.classList.add("hidden");
  }

  emptyState.classList.add("hidden");
  resultBlock.classList.remove("hidden");
}

async function loadConfig() {
  const response = await fetch("/api/config");
  const data = await response.json();
  quotaPill.textContent = `免费 ${data.product.freeDailyLimit} 次/日`;
}

analyzeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  formStatus.textContent = "分析中...";
  const payload = {
    jd: document.querySelector("#jd").value,
    resume: document.querySelector("#resume").value,
    wantPremium: document.querySelector("#want-premium").checked
  };

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "分析失败");
    renderAnalysis(data.analysis, data.quota);
    formStatus.textContent = "分析完成。觉得有价值就直接创建订单去收款。";
  } catch (error) {
    formStatus.textContent = error.message;
  }
});

leadForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  leadStatus.textContent = "提交中...";
  const payload = {
    name: document.querySelector("#lead-name").value,
    contact: document.querySelector("#lead-contact").value,
    need: document.querySelector("#lead-need").value
  };

  try {
    const response = await fetch("/api/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "提交失败");
    leadStatus.textContent = data.message;
    leadForm.reset();
  } catch (error) {
    leadStatus.textContent = error.message;
  }
});

checkoutForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  checkoutResult.classList.remove("hidden");
  checkoutStatus.textContent = "创建订单中...";
  orderLink.classList.add("hidden");

  const payload = {
    planId: document.querySelector("#plan-id").value,
    contact: document.querySelector("#checkout-contact").value,
    note: document.querySelector("#checkout-note").value
  };

  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "创建订单失败");

    checkoutStatus.textContent = `订单 ${data.orderId} 已创建。把订单页发给买家即可付款。`;
    orderLink.href = data.orderLookupUrl;
    orderLink.textContent = `打开订单页：${data.orderId}`;
    orderLink.classList.remove("hidden");
    checkoutForm.reset();
  } catch (error) {
    checkoutStatus.textContent = error.message;
  }
});

loadConfig().catch(() => {
  quotaPill.textContent = "免费额度读取失败";
});
