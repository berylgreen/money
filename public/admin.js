const adminForm = document.querySelector("#admin-form");
const adminStatus = document.querySelector("#admin-status");
const ordersNode = document.querySelector("#orders");
const settingsForm = document.querySelector("#settings-form");
let adminToken = "";

function createOrderCard(order) {
  const article = document.createElement("article");
  article.className = "rewrite-card";
  article.innerHTML = `
    <p><strong>${order.orderId}</strong> / ${order.planName} / ${order.amount} 元</p>
    <p>状态：${order.status}</p>
    <p>联系方式：${order.contact}</p>
    <p>备注：${order.note || "-"}</p>
    <div class="admin-actions">
      <button data-order="${order.orderId}" data-status="confirmed">确认到账</button>
      <button data-order="${order.orderId}" data-status="rejected">驳回</button>
      <button data-order="${order.orderId}" data-status="paid_pending_confirm">标记待确认</button>
    </div>
  `;
  return article;
}

async function loadOrders() {
  const response = await fetch("/api/admin/orders", {
    headers: { "x-admin-token": adminToken }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "读取订单失败");
  ordersNode.replaceChildren(...data.orders.map(createOrderCard));
}

async function loadSettings() {
  const response = await fetch("/api/admin/settings", {
    headers: { "x-admin-token": adminToken }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "读取设置失败");
  document.querySelector("#payment-note").value = data.paymentNote || "";
  const map = new Map(data.collectionMethods.map((item) => [item.type, item.value]));
  document.querySelector("#wechat-value").value = map.get("wechat") || "";
  document.querySelector("#alipay-value").value = map.get("alipay") || "";
  document.querySelector("#bank-value").value = map.get("bank") || "";
  document.querySelector("#contact-value").value = map.get("contact") || "";
}

adminForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  adminToken = document.querySelector("#admin-token").value;
  adminStatus.textContent = "加载中...";
  try {
    await loadOrders();
    await loadSettings();
    adminStatus.textContent = "订单已加载。";
  } catch (error) {
    adminStatus.textContent = error.message;
  }
});

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  adminStatus.textContent = "保存收款设置中...";
  try {
    const collectionMethods = [
      { type: "wechat", label: "微信收款", value: document.querySelector("#wechat-value").value },
      { type: "alipay", label: "支付宝收款", value: document.querySelector("#alipay-value").value },
      { type: "bank", label: "银行卡转账", value: document.querySelector("#bank-value").value },
      { type: "contact", label: "人工联系", value: document.querySelector("#contact-value").value }
    ].filter((item) => item.value.trim());

    const response = await fetch("/api/admin/settings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": adminToken
      },
      body: JSON.stringify({
        paymentNote: document.querySelector("#payment-note").value,
        collectionMethods
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "保存失败");
    adminStatus.textContent = "收款设置已保存。";
  } catch (error) {
    adminStatus.textContent = error.message;
  }
});

ordersNode.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-order]");
  if (!button) return;
  adminStatus.textContent = "更新中...";
  try {
    const response = await fetch("/api/admin/order-status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": adminToken
      },
      body: JSON.stringify({
        orderId: button.dataset.order,
        status: button.dataset.status
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "更新失败");
    await loadOrders();
    adminStatus.textContent = `订单 ${data.order.orderId} 已更新为 ${data.order.status}`;
  } catch (error) {
    adminStatus.textContent = error.message;
  }
});
