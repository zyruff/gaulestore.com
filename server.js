import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.FROM_EMAIL || "RG DIGITAL STORE <onboarding@resend.dev>";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildOrderCompletedHtml({
  customerName,
  orderId,
  gameName,
  productName,
  paymentMethod,
}) {
  const safeName = escapeHtml(customerName || "Customer");
  const safeOrderId = escapeHtml(String(orderId).replace(/^#/, ""));
  const safeGame = escapeHtml(gameName || "Free Fire");
  const safeProduct = escapeHtml(productName || "Top Up");
  const safePayment = escapeHtml(paymentMethod || "Wallet Instant Pay");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:24px 12px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <div style="max-width:500px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 14px rgba(0,0,0,0.08);border:1px solid #e5e7eb;">
    <div style="background:#000000;color:#ffffff;text-align:center;padding:22px 16px;font-size:18px;font-weight:700;letter-spacing:1.2px;">
      RG DIGITAL STORE
    </div>
    <div style="padding:28px 22px;text-align:center;">
      <h2 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#111827;">Order Completed</h2>
      <p style="margin:0 0 24px;font-size:14px;color:#4b5563;line-height:1.5;">
        Hello <strong>${safeName}</strong>, your order has been successfully delivered.
      </p>

      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:8px;padding:12px 16px;text-align:left;font-size:14px;border-collapse:collapse;">
        <tr>
          <td colspan="2" style="padding:4px 0 12px;font-size:11px;font-weight:700;color:#6b7280;letter-spacing:0.8px;text-transform:uppercase;">
            ORDER DETAILS
          </td>
        </tr>
        <tr>
          <td style="padding:10px 0;color:#6b7280;border-bottom:1px solid #e5e7eb;">Order ID</td>
          <td style="padding:10px 0;color:#111827;font-weight:600;text-align:right;border-bottom:1px solid #e5e7eb;">#${safeOrderId}</td>
        </tr>
        <tr>
          <td style="padding:10px 0;color:#6b7280;border-bottom:1px solid #e5e7eb;">Game</td>
          <td style="padding:10px 0;color:#111827;font-weight:600;text-align:right;border-bottom:1px solid #e5e7eb;">${safeGame}</td>
        </tr>
        <tr>
          <td style="padding:10px 0;color:#6b7280;border-bottom:1px solid #e5e7eb;">Product</td>
          <td style="padding:10px 0;color:#111827;font-weight:600;text-align:right;border-bottom:1px solid #e5e7eb;">${safeProduct}</td>
        </tr>
        <tr>
          <td style="padding:10px 0;color:#6b7280;">Payment Method</td>
          <td style="padding:10px 0;color:#111827;font-weight:600;text-align:right;">${safePayment}</td>
        </tr>
      </table>
    </div>
  </div>
</body>
</html>`;
}

app.get("/", (_req, res) => {
  res.status(200).json({ status: "ok", service: "RG Digital Store Mail Server" });
});

app.post("/api/send-order-email", async (req, res) => {
  try {
    const {
      toEmail,
      customerName,
      orderId,
      gameName,
      productName,
      paymentMethod,
    } = req.body || {};

    const cleanEmail = String(toEmail || "").trim();
    const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

    if (!isValidEmail || !orderId || !productName) {
      return res.status(400).json({
        success: false,
        error: "Valid toEmail, orderId, and productName are required.",
      });
    }

    if (!RESEND_API_KEY) {
      return res.status(500).json({
        success: false,
        error: "RESEND_API_KEY is not configured.",
      });
    }

    const cleanOrderId = String(orderId).trim().replace(/^#/, "");
    const html = buildOrderCompletedHtml({
      customerName,
      orderId: cleanOrderId,
      gameName,
      productName,
      paymentMethod,
    });

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [cleanEmail],
        subject: `Order #${cleanOrderId} - Complete`,
        html,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("Resend API error:", data);
      return res.status(500).json({
        success: false,
        error: data?.message || "Failed to send email via Resend.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Order completion email sent.",
      id: data?.id,
    });
  } catch (err) {
    console.error("Failed to send order email:", err);
    return res.status(500).json({
      success: false,
      error: "Failed to send email.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`Mail server listening on port ${PORT}`);
});
