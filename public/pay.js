const orderSummary = document.querySelector("#order-summary");
const methodsNode = document.querySelector("#methods");
const paymentNote = document.querySelector("#payment-note");
const proofForm = document.querySelector("#proof-form");
const proofStatus = document.querySelector("#proof-status");
const orderId = new URLSearchParams(window.location.search).get("orderId");

function createMethodCard(method) {
  const article = document.createElement("article");
  article.className = "rewrite-card";
  article.innerHTML = `<p><strong>${method.label}</strong></p><p>${method.value}</p>`;
  return article;
}

async function loadOrder() {
  if (!orderId) {
    proofStatus.textContent = "缺少订单号。";
    return;
  }
  const response = await fetch(`/api/order?orderId=${encodeURIComponent(orderId)}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "读取订单失败");
  }

  const order = data.order;
  orderSummary.innerHTML = `
    <p><strong>订单号：</strong>${order.orderId}</p>
    <p><strong>套餐：</strong>${order.planName}</p>
    <p><strong>金额：</strong>${order.amount} 元</p>
    <p><strong>状态：</strong>${order.status}</p>
    <p><strong>联系：</strong>${order.contact}</p>
  `;
  orderSummary.classList.remove("hidden");
  methodsNode.replaceChildren(...data.collectionMethods.map(createMethodCard));
  paymentNote.textContent = data.paymentNote || "";
}

proofForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  proofStatus.textContent = "提交中...";

  try {
    const response = await fetch("/api/payment-proof", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId,
        payer: document.querySelector("#payer").value,
        proof: document.querySelector("#proof").value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "提交失败");
    proofStatus.textContent = data.message;
    proofForm.reset();
  } catch (error) {
    proofStatus.textContent = error.message;
  }
});

loadOrder().catch((error) => {
  proofStatus.textContent = error.message;
});
