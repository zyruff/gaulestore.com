const http = require('http');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

let admin = null;
try {
    admin = require('firebase-admin');
} catch (err) {
    console.warn('firebase-admin not installed; DB auto-sync skipped.');
}

const PORT = process.env.PORT || 3000;

const VERTEX_BASE_URL = (process.env.VERTEX_BASE_URL || 'https://vertexbazaar.com').replace(/\/+$/, '');
const VERTEX_API_KEY = process.env.VERTEX_API_KEY || '';
const VERTEX_WEBHOOK_SECRET = process.env.VERTEX_WEBHOOK_SECRET || '';

const FIREBASE_DB_URL = (process.env.FIREBASE_DB_URL || 'https://rg-digital-store-default-rtdb.firebaseio.com').replace(/\/+$/, '');

if (admin && !admin.apps.length) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

    if (projectId && clientEmail && privateKey) {
        admin.initializeApp({
            credential: admin.credential.cert({
                projectId,
                clientEmail,
                privateKey
            }),
            databaseURL: FIREBASE_DB_URL
        });
        console.log('Firebase Admin initialized successfully');
    } else {
        console.warn('Firebase Admin env vars missing (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).');
    }
}

const smtpTransporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    requireTLS: true,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000
});

function setCorsHeaders(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Api-Key');
}

function sendJson(res, statusCode, payload) {
    setCorsHeaders(res);
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
}

function parseBodyWithRaw(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let totalBytes = 0;

        req.on('data', chunk => {
            totalBytes += chunk.length;
            if (totalBytes > 1e6) {
                reject(new Error('Request body too large'));
                req.destroy();
                return;
            }
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });

        req.on('end', () => {
            const rawBuffer = Buffer.concat(chunks);
            const rawText = rawBuffer.toString('utf8');

            if (!rawText) {
                resolve({ rawBuffer, data: {} });
                return;
            }

            try {
                resolve({ rawBuffer, data: JSON.parse(rawText) });
            } catch (err) {
                reject(new Error('Invalid JSON body'));
            }
        });

        req.on('error', reject);
    });
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatVoucherHtml(voucherCode) {
    const raw = String(voucherCode || '').trim();
    if (!raw) return '';
    return raw
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => escapeHtml(line))
        .join('<br>');
}

function buildReceiptHtml({
    customerName,
    username,
    orderId,
    gameName,
    productName,
    uid,
    amount,
    paymentMethod,
    voucherCode
}) {
    const safeName = escapeHtml(customerName || 'Customer');
    const safeUsername = escapeHtml(username || '');
    const safeOrderId = escapeHtml(orderId);
    const safeGame = escapeHtml(gameName || 'Free Fire');
    const safeProduct = escapeHtml(productName);
    const safeUid = escapeHtml(uid || '');
    const safeAmount = escapeHtml(amount ?? 0);
    const safeMethod = escapeHtml(paymentMethod || 'Wallet Instant Pay');
    const voucherHtml = formatVoucherHtml(voucherCode);

    const usernameRowHtml = safeUsername
        ? `
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Username</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${safeUsername}</td>
                        </tr>`
        : '';

    const uidRowHtml = safeUid
        ? `
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Player UID</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${safeUid}</td>
                        </tr>`
        : '';

    const bottomBoxHtml = voucherHtml
        ? `
        <div style="background: #fefce8; border: 1.5px dashed #ca8a04; padding: 14px; border-radius: 8px; margin-bottom: 20px; text-align: center;">
            <div style="font-size: 11px; font-weight: bold; color: #a16207; letter-spacing: 0.5px; margin-bottom: 6px;">YOUR VOUCHER CODE</div>
            <div style="font-family: monospace; font-size: 15px; font-weight: bold; color: #111827; word-break: break-all; line-height: 1.6;">${voucherHtml}</div>
        </div>`
        : '';

    return `
    <div style="background-color: #f3f4f6; padding: 20px 10px; font-family: Arial, sans-serif;">
        <div style="max-width: 480px; margin: auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
            <div style="background: #111827; color: #ffffff; padding: 18px; text-align: center; font-weight: bold; font-size: 18px; letter-spacing: 1px;">
                RG DIGITAL STORE
            </div>
            <div style="padding: 24px;">
                <h2 style="margin: 0 0 8px; color: #111827; text-align: center; font-size: 20px;">Order Completed</h2>
                <p style="margin: 0 0 22px; color: #4b5563; font-size: 13px; text-align: center; line-height: 1.5;">
                    Hello <strong>${safeName}</strong>, your order has been successfully delivered.
                </p>
                <div style="border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 16px;">
                    <div style="background: #f9fafb; padding: 10px 14px; font-size: 11px; font-weight: bold; color: #374151; letter-spacing: 0.5px;">
                        ORDER DETAILS
                    </div>
                    <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Order ID</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">#${safeOrderId}</td>
                        </tr>
                        ${usernameRowHtml}
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Game</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${safeGame}</td>
                        </tr>
                        ${uidRowHtml}
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Product</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${safeProduct}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280;">Payment Method</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right;">${safeMethod}</td>
                        </tr>
                    </table>
                </div>
                <table style="width: 100%; background: #111827; color: #ffffff; border-radius: 8px; margin-bottom: 18px;">
                    <tr>
                        <td style="padding: 14px 16px; font-size: 14px; font-weight: 600;">Total</td>
                        <td style="padding: 14px 16px; font-size: 18px; font-weight: bold; text-align: right;">Rs. ${safeAmount}</td>
                    </tr>
                </table>
                ${bottomBoxHtml}
                <div style="text-align: center; font-size: 11px; color: #9ca3af; line-height: 1.6; border-top: 1px solid #f3f4f6; padding-top: 14px;">
                    &copy; 2026 RG DIGITAL STORE. All rights reserved.<br>
                    Fast &bull; Secure &bull; Trusted Gaming Recharge
                </div>
            </div>
        </div>
    </div>
    `;
}

function buildDepositApprovedHtml({
    customerName,
    username,
    depositId,
    method,
    transactionId,
    amount,
    newBalance
}) {
    const safeName = escapeHtml(customerName || 'Customer');
    const safeUsername = escapeHtml(username || '');
    const safeDepositId = escapeHtml(depositId);
    const safeMethod = escapeHtml(method || 'Wallet Load');
    const safeTxnId = escapeHtml(transactionId || '');
    const safeAmount = escapeHtml(amount ?? 0);
    const safeNewBalance = newBalance !== undefined && newBalance !== null && newBalance !== ''
        ? escapeHtml(newBalance)
        : '';

    const usernameRowHtml = safeUsername
        ? `
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Username</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${safeUsername}</td>
                        </tr>`
        : '';

    const txnRowHtml = safeTxnId
        ? `
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Transaction ID</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6; font-family: monospace;">${safeTxnId}</td>
                        </tr>`
        : '';

    const balanceRowHtml = safeNewBalance
        ? `
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280;">Updated Wallet Balance</td>
                            <td style="padding: 10px 14px; color: #059669; font-weight: 700; text-align: right;">Rs. ${safeNewBalance}</td>
                        </tr>`
        : '';

    return `
    <div style="background-color: #f3f4f6; padding: 20px 10px; font-family: Arial, sans-serif;">
        <div style="max-width: 480px; margin: auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
            <div style="background: #111827; color: #ffffff; padding: 18px; text-align: center; font-weight: bold; font-size: 18px; letter-spacing: 1px;">
                RG DIGITAL STORE
            </div>
            <div style="padding: 24px;">
                <h2 style="margin: 0 0 8px; color: #059669; text-align: center; font-size: 20px;">Deposit Approved</h2>
                <p style="margin: 0 0 22px; color: #4b5563; font-size: 13px; text-align: center; line-height: 1.5;">
                    Hello <strong>${safeName}</strong>, your wallet deposit has been approved and credited to your account.
                </p>
                <div style="border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 16px;">
                    <div style="background: #f9fafb; padding: 10px 14px; font-size: 11px; font-weight: bold; color: #374151; letter-spacing: 0.5px;">
                        DEPOSIT DETAILS
                    </div>
                    <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Deposit ID</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">#${safeDepositId}</td>
                        </tr>
                        ${usernameRowHtml}
                        <tr>
                            <td style="padding: 10px 14px; color: #6b7280; border-bottom: 1px solid #f3f4f6;">Payment Method</td>
                            <td style="padding: 10px 14px; color: #111827; font-weight: 600; text-align: right; border-bottom: 1px solid #f3f4f6;">${safeMethod}</td>
                        </tr>
                        ${txnRowHtml}
                        ${balanceRowHtml}
                    </table>
                </div>
                <table style="width: 100%; background: #111827; color: #ffffff; border-radius: 8px; margin-bottom: 18px;">
                    <tr>
                        <td style="padding: 14px 16px; font-size: 14px; font-weight: 600;">Added Amount</td>
                        <td style="padding: 14px 16px; font-size: 18px; font-weight: bold; text-align: right;">Rs. ${safeAmount}</td>
                    </tr>
                </table>
                <div style="text-align: center; font-size: 11px; color: #9ca3af; line-height: 1.6; border-top: 1px solid #f3f4f6; padding-top: 14px;">
                    &copy; 2026 RG DIGITAL STORE. All rights reserved.<br>
                    Fast &bull; Secure &bull; Trusted Gaming Recharge
                </div>
            </div>
        </div>
    </div>
    `;
}

async function deliverEmail({ to, subject, html }) {
    if (process.env.RESEND_API_KEY) {
        const apiKey = process.env.RESEND_API_KEY;
        const fromEmail = process.env.RESEND_FROM || 'onboarding@resend.dev';

        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: `RG DIGITAL STORE <${fromEmail}>`,
                to: [to],
                subject,
                html
            })
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.message || data.error || `Resend HTTP ${response.status}`);
        }
        return data;
    }

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        throw new Error('Configure RESEND_API_KEY or EMAIL_USER / EMAIL_PASS in Render environment');
    }

    return smtpTransporter.sendMail({
        from: `"RG DIGITAL STORE" <${process.env.EMAIL_USER}>`,
        to,
        subject,
        html
    });
}

// --- Firebase Realtime Database Helper (via firebase-admin) ---
async function updateFirebaseOrderStatus({ clientRef, apiOrderId, finalStatus, voucherCode, errorReason }) {
    if (!admin || !admin.apps.length) {
        console.warn('Firebase Admin is not initialized; skipping automatic Firebase status update.');
        return;
    }

    const ordersRef = admin.database().ref('orders');
    let matchedKey = null;
    let matchedOrder = null;

    if (clientRef) {
        const snap = await ordersRef.orderByChild('clientOrderId').equalTo(String(clientRef)).once('value');
        if (snap.exists()) {
            snap.forEach(child => {
                matchedKey = child.key;
                matchedOrder = child.val();
            });
        }
    }

    if (!matchedKey && apiOrderId) {
        const snap = await ordersRef.orderByChild('apiOrderId').equalTo(String(apiOrderId)).once('value');
        if (snap.exists()) {
            snap.forEach(child => {
                matchedKey = child.key;
                matchedOrder = child.val();
            });
        }
    }

    if (!matchedKey) {
        console.warn('No matching Firebase order found for webhook:', { clientRef, apiOrderId });
        return;
    }

    const updates = {
        status: finalStatus,
        updatedAt: Date.now()
    };
    if (voucherCode) {
        updates.voucherCode = String(voucherCode);
    }
    if (finalStatus === 'failed' && errorReason) {
        updates.failReason = String(errorReason);
    }

    await ordersRef.child(matchedKey).update(updates);
    console.log(`Firebase order ${matchedKey} updated to status: ${finalStatus}`);

    if (
        finalStatus === 'failed' &&
        matchedOrder &&
        !matchedOrder.refunded &&
        matchedOrder.userId &&
        Number(matchedOrder.amountDue) > 0
    ) {
        const userBalRef = admin.database().ref(`users/${matchedOrder.userId}/balance`);
        await userBalRef.transaction(curr => (Number(curr) || 0) + Number(matchedOrder.amountDue));
        await ordersRef.child(matchedKey).update({ refunded: true });
        console.log(`Refunded Rs. ${matchedOrder.amountDue} to user ${matchedOrder.userId}`);
    }
}

function extractVoucherFromPayload(payload, orderObj) {
    const rawCodes = payload.codes || orderObj.codes || orderObj.voucher || orderObj.pin || null;
    if (!rawCodes) return '';

    if (Array.isArray(rawCodes)) {
        const extracted = [];
        for (const entry of rawCodes) {
            if (typeof entry === 'string') {
                extracted.push(entry);
            } else if (entry && typeof entry === 'object') {
                if (typeof entry.code === 'string') extracted.push(entry.code);
                if (Array.isArray(entry.codes)) {
                    for (const c of entry.codes) {
                        if (typeof c === 'string') extracted.push(c);
                        else if (c && c.code) extracted.push(String(c.code));
                    }
                }
            }
        }
        return extracted.filter(Boolean).join('\n');
    }

    if (typeof rawCodes === 'object' && rawCodes.code) {
        return String(rawCodes.code);
    }

    return String(rawCodes);
}

// --- VertexBazaar Reseller API Helper ---
async function vertexRequest(endpointPath, { method = 'GET', body = null } = {}) {
    if (!VERTEX_API_KEY) {
        throw new Error('VERTEX_API_KEY is not configured in Render environment');
    }

    const url = `${VERTEX_BASE_URL}${endpointPath}`;
    const headers = {
        'X-Api-Key': VERTEX_API_KEY,
        'Accept': 'application/json'
    };

    const options = { method, headers };
    if (body && method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    const rawText = await response.text();
    let parsed = {};
    try {
        parsed = rawText ? JSON.parse(rawText) : {};
    } catch (_) {
        parsed = { message: rawText };
    }

    console.log(`[Vertex ${method} ${endpointPath}] HTTP ${response.status}:`, rawText);

    if (!response.ok || parsed.ok === false) {
        const errCode = parsed?.error?.code || `HTTP_${response.status}`;
        const errMsg = parsed?.error?.message || parsed?.message || rawText || `VertexBazaar API failed with status ${response.status}`;
        const error = new Error(`${errCode}: ${errMsg}`);
        error.code = errCode;
        error.status = response.status;
        error.raw = parsed;
        throw error;
    }

    if (typeof parsed === 'object' && parsed !== null && !parsed.message && rawText) {
        parsed.raw_message = rawText;
    }

    return parsed;
}

function isValidVertexSignature(req, rawBuffer) {
    if (!VERTEX_WEBHOOK_SECRET) return true;

    const signature = req.headers['x-webhook-signature'] || '';
    if (!signature || !rawBuffer || !rawBuffer.length) return false;

    const expectedHex = crypto
        .createHmac('sha256', VERTEX_WEBHOOK_SECRET)
        .update(rawBuffer)
        .digest('hex');

    const cleanSig = String(signature).replace(/^sha256=/i, '').trim();
    const sigBuf = Buffer.from(cleanSig, 'utf8');
    const expBuf = Buffer.from(expectedHex, 'utf8');

    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
}

const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const urlPath = parsedUrl.pathname;

    if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
    }

    if (req.method === 'GET' && urlPath === '/') {
        return sendJson(res, 200, {
            status: 'ok',
            service: 'RG Digital Store Server (Email + VertexBazaar)'
        });
    }

    // 1. Categories: GET /api/vertex/categories
    if (req.method === 'GET' && urlPath === '/api/vertex/categories') {
        try {
            const result = await vertexRequest('/api/v1/reseller/categories');
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'VERTEX_ERROR', message: err.message }
            });
        }
    }

    // 2. Products List: GET /api/vertex/products?group=top_up&page=1&per_page=20
    if (req.method === 'GET' && urlPath === '/api/vertex/products') {
        try {
            const queryString = parsedUrl.search || '';
            const result = await vertexRequest(`/api/v1/reseller/products${queryString}`);
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'VERTEX_ERROR', message: err.message }
            });
        }
    }

    // 3. Single Product & Package IDs: GET /api/vertex/product?id=12
    if (req.method === 'GET' && urlPath === '/api/vertex/product') {
        try {
            const productId = parsedUrl.searchParams.get('id');
            if (!productId) {
                return sendJson(res, 400, {
                    ok: false,
                    error: { code: 'VALIDATION_FAILED', message: 'Missing query parameter: id' }
                });
            }
            const result = await vertexRequest(`/api/v1/reseller/products/${encodeURIComponent(productId)}`);
            const product = result?.data?.product || {};
            const packages = Array.isArray(product.variations)
                ? product.variations.map(v => ({
                    package_id: v.id,
                    label: v.label,
                    price_usdt: v.price_usdt ?? v.price,
                    reseller_price_usdt: v.reseller_price_usdt ?? v.reseller_price,
                    in_stock: v.in_stock
                }))
                : [];

            return sendJson(res, 200, {
                ok: true,
                product_id: product.id,
                product_name: product.name,
                usdt_rate: product.usdt_rate,
                packages,
                checkout_fields: product.checkout_fields || [],
                player_id_check: product.player_id_check || null
            });
        } catch (err) {
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'VERTEX_ERROR', message: err.message }
            });
        }
    }

    // 3.5 Search Products & Auto-Fetch Packages: GET /api/vertex/search?q=free
    if (req.method === 'GET' && urlPath === '/api/vertex/search') {
        try {
            const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
            if (!q) {
                return sendJson(res, 400, {
                    ok: false,
                    error: { code: 'VALIDATION_FAILED', message: 'Missing query parameter: q (e.g. ?q=free)' }
                });
            }

            let matched = [];
            for (let page = 1; page <= 8; page++) {
                const resPage = await vertexRequest(`/api/v1/reseller/products?page=${page}&per_page=100`);
                const list = resPage?.data?.products || [];
                if (!list.length) break;

                for (const item of list) {
                    if (
                        String(item.name || '').toLowerCase().includes(q) ||
                        String(item.slug || '').toLowerCase().includes(q)
                    ) {
                        matched.push(item);
                    }
                }
                if (list.length < 100) break;
            }

            const resultsWithPackages = [];
            for (const prod of matched.slice(0, 10)) {
                const detail = await vertexRequest(`/api/v1/reseller/products/${prod.id}`);
                const p = detail?.data?.product || {};
                resultsWithPackages.push({
                    product_id: p.id,
                    name: p.name,
                    slug: p.slug,
                    usdt_rate: p.usdt_rate,
                    checkout_fields: p.checkout_fields || [],
                    packages: (p.variations || []).map(v => ({
                        package_id: v.id,
                        label: v.label,
                        reseller_price_usdt: v.reseller_price_usdt ?? v.reseller_price,
                        in_stock: v.in_stock
                    }))
                });
            }

            return sendJson(res, 200, {
                ok: true,
                query: q,
                count: resultsWithPackages.length,
                results: resultsWithPackages
            });
        } catch (err) {
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'SEARCH_FAILED', message: err.message }
            });
        }
    }

    // 4. Player ID Check: POST /api/vertex/player-check
    if (req.method === 'POST' && urlPath === '/api/vertex/player-check') {
        try {
            const { data: body } = await parseBodyWithRaw(req);
            const result = await vertexRequest('/api/v1/reseller/player-id-check', {
                method: 'POST',
                body
            });
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'PLAYER_CHECK_FAILED', message: err.message }
            });
        }
    }

    // 5. Wallet Balance: GET /api/vertex/wallet?transactions=1&per_page=5
    if (req.method === 'GET' && urlPath === '/api/vertex/wallet') {
        try {
            const queryString = parsedUrl.search || '';
            const result = await vertexRequest(`/api/v1/reseller/wallet${queryString}`);
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'VERTEX_ERROR', message: err.message }
            });
        }
    }

    // 6. Create Order: POST /api/vertex/order
    if (req.method === 'POST' && urlPath === '/api/vertex/order') {
        try {
            const { data: body } = await parseBodyWithRaw(req);
            console.log('Incoming order request:', JSON.stringify(body));
            const result = await vertexRequest('/api/v1/reseller/orders', {
                method: 'POST',
                body
            });
            console.log('Vertex order result:', JSON.stringify(result));
            return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
            console.error('Vertex order error:', err.message);
            return sendJson(res, err.status || 500, {
                ok: false,
                error: { code: err.code || 'ORDER_FAILED', message: err.message }
            });
        }
    }

    // 7. Webhook: POST /api/auto-topup/webhook
    if (req.method === 'POST' && urlPath === '/api/auto-topup/webhook') {
        try {
            const { rawBuffer, data: payload } = await parseBodyWithRaw(req);

            if (!isValidVertexSignature(req, rawBuffer)) {
                return sendJson(res, 401, { ok: false, error: 'Invalid webhook signature' });
            }

            const eventName = String(payload.event || '').toLowerCase();
            const orderObj = payload.order || payload.data?.order || payload.data || {};
            const orderId = orderObj.id || orderObj.order_id || payload.order_id || null;
            const clientRef = orderObj.client_ref || payload.client_ref || '';
            const rawStatus = String(orderObj.status || payload.status || '').toLowerCase();
            const errorReason = orderObj.error_message || orderObj.message || payload.message || '';
            const voucherCode = extractVoucherFromPayload(payload, orderObj);

            console.log('VertexBazaar Webhook:', JSON.stringify({ eventName, orderId, clientRef, rawStatus, voucherCode }, null, 2));

            let finalStatus = null;
            if (
                ['completed', 'complete', 'success', 'delivered'].includes(rawStatus) ||
                eventName.includes('completed') ||
                eventName.includes('success') ||
                eventName.includes('delivered')
            ) {
                finalStatus = 'complete';
            } else if (
                ['failed', 'fail', 'error', 'cancelled', 'canceled', 'refunded'].includes(rawStatus) ||
                eventName.includes('failed') ||
                eventName.includes('error') ||
                eventName.includes('cancelled') ||
                eventName.includes('refunded')
            ) {
                finalStatus = 'failed';
            }

            if (finalStatus && (clientRef || orderId)) {
                await updateFirebaseOrderStatus({
                    clientRef,
                    apiOrderId: orderId,
                    finalStatus,
                    voucherCode,
                    errorReason
                });
            }

            return sendJson(res, 200, { ok: true, received: true });
        } catch (err) {
            console.error('Webhook handling error:', err);
            return sendJson(res, 500, { ok: false, error: err.message || 'Webhook error' });
        }
    }

    // 8. Order Completion Email
    if (req.method === 'POST' && urlPath === '/api/send-order-email') {
        try {
            const { data: body } = await parseBodyWithRaw(req);

            const recipientEmail = String(body.toEmail || body.email || '').trim();
            const customerName = String(body.customerName || body.customer_name || 'Customer').trim();
            const username = String(body.username || body.userName || body.user_name || '').trim();
            const orderId = String(body.orderId || body.order_id || '').trim();
            const gameName = String(body.gameName || body.game_name || 'Free Fire').trim();
            const productName = String(body.productName || body.product_name || 'Top Up').trim();
            const uid = String(body.uid || body.player_id || '').trim();
            const amount = body.amount ?? body.amountDue ?? 0;
            const paymentMethod = String(body.paymentMethod || body.method || 'Wallet Instant Pay').trim();
            const voucherCode = String(body.voucherCode || body.couponCode || body.voucher_code || '').trim();

            if (!recipientEmail || !orderId || !productName) {
                return sendJson(res, 400, {
                    success: false,
                    message: 'Missing required fields: email, orderId, or productName'
                });
            }

            const subject = `Order #${orderId} - Completed`;
            const html = buildReceiptHtml({
                customerName,
                username,
                orderId,
                gameName,
                productName,
                uid,
                amount,
                paymentMethod,
                voucherCode
            });

            await deliverEmail({
                to: recipientEmail,
                subject,
                html
            });

            return sendJson(res, 200, {
                success: true,
                message: 'Order completion email sent successfully'
            });
        } catch (err) {
            console.error('Error sending order email:', err);
            return sendJson(res, 500, {
                success: false,
                message: err.message || 'Failed to send email'
            });
        }
    }

    // 9. Deposit Approval Email
    if (req.method === 'POST' && urlPath === '/api/send-deposit-email') {
        try {
            const { data: body } = await parseBodyWithRaw(req);

            const recipientEmail = String(body.toEmail || body.email || '').trim();
            const customerName = String(body.customerName || body.customer_name || body.name || 'Customer').trim();
            const username = String(body.username || body.userName || body.user_name || '').trim();
            const depositId = String(body.depositId || body.deposit_id || '').trim();
            const method = String(body.method || body.paymentMethod || 'Wallet Load').trim();
            const transactionId = String(body.transactionId || body.txnId || body.transaction_id || '').trim();
            const amount = body.amount ?? 0;
            const newBalance = body.newBalance ?? body.balance ?? '';

            if (!recipientEmail || !depositId) {
                return sendJson(res, 400, {
                    success: false,
                    message: 'Missing required fields: email or depositId'
                });
            }

            const subject = `Deposit Approved - Rs. ${amount}`;
            const html = buildDepositApprovedHtml({
                customerName,
                username,
                depositId,
                method,
                transactionId,
                amount,
                newBalance
            });

            await deliverEmail({
                to: recipientEmail,
                subject,
                html
            });

            return sendJson(res, 200, {
                success: true,
                message: 'Deposit approval email sent successfully'
            });
        } catch (err) {
            console.error('Error sending deposit email:', err);
            return sendJson(res, 500, {
                success: false,
                message: err.message || 'Failed to send deposit email'
            });
        }
    }

    return sendJson(res, 404, { success: false, message: 'Route not found' });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});
