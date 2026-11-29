const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Nodemailer Gmail Transporter
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// Health Check Route
app.get('/', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'Gaule Store Backend' });
});

// Order Completed Email Endpoint
app.post('/api/send-order-email', async (req, res) => {
    try {
        const body = req.body || {};

        const recipientEmail = String(body.toEmail || body.email || '').trim();
        const customerName = String(body.customerName || body.customer_name || 'Customer').trim();
        const orderId = String(body.orderId || body.order_id || '').trim();
        const gameName = String(body.gameName || body.game_name || 'Free Fire').trim();
        const productName = String(body.productName || body.product_name || 'Top Up').trim();
        const uid = String(body.uid || body.player_id || '').trim();
        const amount = body.amount ?? body.amountDue ?? 0;
        const paymentMethod = String(body.paymentMethod || body.method || 'Wallet Instant Pay').trim();
        const voucherCode = String(body.voucherCode || body.voucher_code || '').trim();

        if (!recipientEmail || !orderId || !productName) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: email, orderId, or productName'
            });
        }

        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            return res.status(500).json({
                success: false,
                message: 'Email environment variables (EMAIL_USER / EMAIL_PASS) are not configured'
            });
        }

        const bottomBoxHtml = voucherCode
            ? `
            <div style="background: #fefce8; border: 1.5px dashed #ca8a04; padding: 14px; border-radius: 8px; margin-bottom: 20px; text-align: center;">
                <div style="font-size: 11px; font-weight: bold; color: #a16207; letter-spacing: 0.5px; margin-bottom: 6px;">YOUR VOUCHER CODE</div>
                <div style="font-family: monospace; font-size: 15px; font-weight: bold; color: #111827; word-break: break-all;">${voucherCode}</div>
            </div>`
            : `
            <div style="background: #eff6ff; border: 1.5px dashed #2563EB; padding: 14px; border-radius: 8px; margin-bottom: 20px; text-align: center;">
                <div style="font-size: 11px; font-weight: bold; color: #1d4ed8; letter-spacing: 0.5px; margin-bottom: 4px;">DELIVERED TO PLAYER UID</div>
                <div style="font-family: monospace; font-size: 16px; font-weight: bold; color: #111827;">${uid || 'N/A'}</div>
            </div>`;

        const htmlTemplate = `
        <div style="background-color: #f3f4f6; padding: 20px 10px; font-family: Arial, sans-serif;">
            <div style="max-width: 480px; margin: auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
                
                <div style="background: #111827; color: #ffffff; padding: 18px; text-align: center; font-weight: bold; font-size: 18px; letter-spacing: 1px;">
                    GAULE STORE
                </div>

                <div style="padding: 24px;">
                    <h2 style="margin: 0 0 8px; color: #111827; text-align: center; font-size: 20px;">Order Completed</h2>
                    <p style="margin: 0 0 22px; color: #4b5563; font-size: 13px; text-align: center; line-height: 1.5;">
                        Hello <strong>${customerName}</strong>, your order has been successfully delivered.
                    </p>

                    <div style="border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 16px;">
                        <div style="background: #f9fafb; padding: 10px 14px; font-size: 11px; font-weight: bold; color: #374151; letter-spacing: 0.5px;">
                            ORDER DETAILS
                        </div>
                        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                            <tr>
                                <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Order ID</td>
                                <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">#${orderId}</td>
                            </tr>
                            <tr>
                                <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Game</td>
                                <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${gameName}</td>
                            </tr>
                            <tr>
                                <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Product</td>
                                <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${productName}</td>
                            </tr>
                            <tr>
                                <td style="padding: 10px 14px; color: #6b7280;">Payment Method</td>
                                <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right;">${paymentMethod}</td>
                            </tr>
                        </table>
                    </div>

                    <table style="width: 100%; background: #111827; color: #ffffff; border-radius: 8px; margin-bottom: 18px;">
                        <tr>
                            <td style="padding: 14px 16px; font-size: 14px; font-weight: 600;">Total</td>
                            <td style="padding: 14px 16px; font-size: 18px; font-weight: bold; text-align: right;">Rs. ${amount}</td>
                        </tr>
                    </table>

                    ${bottomBoxHtml}

                    <div style="text-align: center; font-size: 11px; color: #9ca3af; line-height: 1.6; border-top: 1px solid #f3f4f6; padding-top: 14px;">
                        © 2026 GAULE STORE. All rights reserved.<br>
                        Fast • Secure • Trusted Gaming Recharge
                    </div>
                </div>
            </div>
        </div>
        `;

        await transporter.sendMail({
            from: `"GAULE STORE" <${process.env.EMAIL_USER}>`,
            to: recipientEmail,
            subject: `Order #${orderId} - Completed`,
            html: htmlTemplate
        });

        return res.status(200).json({
            success: true,
            message: 'Order completion email sent successfully'
        });
    } catch (error) {
        console.error('Error sending order email:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to send email'
        });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
