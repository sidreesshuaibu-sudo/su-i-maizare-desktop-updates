import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { doc, getDoc, setDoc, collection } from 'firebase/firestore';
import { db } from './src/firebase.js';
import { sanitizeForFirestore } from './src/utils/firestoreSanitizer.js';
import {
  testMoniepointSandboxAuth,
  initiatePosPushPayment,
  verifyPosPaymentStatus,
  simulateSandboxTerminalAction,
  updateMoniepointRuntimeConfig,
  getMoniepointCredentialsStatus,
} from './src/server/moniepointClient.js';
import { sendPushNotificationToUser } from './src/server/pushNotifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Body parser with 20kb limit
app.use(express.json({ limit: '20kb' }));

// In-Memory Sliding Window Rate Limiter
// Max 5 orders per 10 minutes per IP
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ORDERS_PER_WINDOW = 5;
const ipSubmissions = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = ipSubmissions.get(ip) || [];
  // Prune timestamps older than window
  const activeTimestamps = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (activeTimestamps.length >= MAX_ORDERS_PER_WINDOW) {
    ipSubmissions.set(ip, activeTimestamps);
    return true;
  }
  activeTimestamps.push(now);
  ipSubmissions.set(ip, activeTimestamps);
  return false;
}

// Helper to generate unique order number
function generateOrderNumber(isTest: boolean): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return isTest ? `TEST-ORD-${num}` : `ORD-${num}`;
}

/**
 * Trusted Backend Guest Order Validation & Intake API
 * POST /api/orders
 */
app.post('/api/orders', async (req: Request, res: Response): Promise<void> => {
  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || 'unknown';

  // 1. Rate Limiting Check
  if (isRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Too many order submissions. Please wait 10 minutes before placing another order.',
    });
    return;
  }

  const {
    merchantId,
    customerName,
    customerPhone,
    fulfillmentType,
    deliveryAddress,
    paymentPreference,
    items,
    notes,
    isTest,
    honeypot,
  } = req.body;

  // 2. Honeypot Abuse Protection
  if (honeypot && String(honeypot).trim().length > 0) {
    res.status(400).json({ error: 'Automated submission rejected.' });
    return;
  }

  // 3. Input Validation
  if (!merchantId || typeof merchantId !== 'string') {
    res.status(400).json({ error: 'Merchant identifier is required.' });
    return;
  }

  const cleanName = (customerName || '').toString().trim();
  if (cleanName.length < 2 || cleanName.length > 120) {
    res.status(400).json({ error: 'Please enter a valid customer name (2–120 characters).' });
    return;
  }

  const cleanPhone = (customerPhone || '').toString().replace(/[^0-9+]/g, '');
  if (cleanPhone.length < 7 || cleanPhone.length > 20) {
    res.status(400).json({ error: 'Please enter a valid contact phone number.' });
    return;
  }

  const cleanFulfillment = fulfillmentType === 'delivery' ? 'delivery' : 'pickup';
  const cleanAddress = (deliveryAddress || '').toString().trim();
  if (cleanFulfillment === 'delivery' && !cleanAddress) {
    res.status(400).json({ error: 'Delivery address is required for shop delivery.' });
    return;
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    res.status(400).json({ error: 'Order must contain between 1 and 50 items.' });
    return;
  }

  const isTestMode = Boolean(isTest);
  const targetCol = isTestMode ? 'test_online_orders' : 'online_orders';
  const productSourceCol = isTestMode ? 'test_public_products' : 'public_products';

  try {
    // 4. Authoritative Database Price & Stock Verification from public catalogs
    const validatedItems: any[] = [];
    let authoritativeTotal = 0;

    for (const item of items) {
      const productId = String(item.productId || '').trim();
      const requestedQty = Math.max(1, Math.min(500, Math.round(Number(item.quantity) || 1)));

      if (!productId) {
        res.status(400).json({ error: 'Invalid product item in cart.' });
        return;
      }

      // Read authoritative product record from public catalog in Firestore
      let productRef = doc(db, 'users', merchantId, productSourceCol, productId);
      let productSnap = await getDoc(productRef);

      // If test mode and test_public_products has not been seeded yet, fallback to public_products
      if (isTestMode && !productSnap.exists()) {
        productRef = doc(db, 'users', merchantId, 'public_products', productId);
        productSnap = await getDoc(productRef);
      }

      // Fallback to primary products collection if public_products projection has not been created yet
      if (!productSnap.exists()) {
        const internalCol = isTestMode ? 'test_products' : 'products';
        productRef = doc(db, 'users', merchantId, internalCol, productId);
        productSnap = await getDoc(productRef);
        if (isTestMode && !productSnap.exists()) {
          productRef = doc(db, 'users', merchantId, 'products', productId);
          productSnap = await getDoc(productRef);
        }
      }

      if (!productSnap.exists()) {
        res.status(400).json({ error: `Product "${item.productName || productId}" is no longer available in store.` });
        return;
      }

      const prodData = productSnap.data();
      const availableQty = typeof prodData.quantity === 'number' ? prodData.quantity : 0;

      // Validate stock availability
      if (availableQty < requestedQty) {
        res.status(400).json({
          error: `Insufficient stock for "${prodData.name}". Available: ${availableQty} ${prodData.unit || 'units'}, Requested: ${requestedQty}.`,
        });
        return;
      }

      // Authoritative selling price from database (client-submitted price is completely ignored)
      const authoritativeUnitPrice = typeof prodData.sellingPrice === 'number' && prodData.sellingPrice >= 0
        ? prodData.sellingPrice
        : 0;

      const lineTotal = requestedQty * authoritativeUnitPrice;
      authoritativeTotal += lineTotal;

      const lineItem: Record<string, any> = {
        productId,
        productName: String(prodData.name || 'Product').slice(0, 150),
        quantity: requestedQty,
        unit: String(prodData.unit || 'pcs').slice(0, 30),
        unitPrice: authoritativeUnitPrice,
        totalPrice: lineTotal,
      };

      if (prodData.colour) lineItem.colour = String(prodData.colour).slice(0, 50);
      if (prodData.sku) lineItem.sku = String(prodData.sku).slice(0, 80);

      validatedItems.push(lineItem);
    }

    // 5. Build and Sanitize Order Document
    const newOrderRef = doc(collection(db, 'users', merchantId, targetCol));
    const now = new Date().toISOString();
    const orderNumber = generateOrderNumber(isTestMode);

    const orderPayload: Record<string, any> = {
      id: newOrderRef.id,
      userId: merchantId,
      orderNumber,
      customerName: cleanName.slice(0, 120),
      customerPhone: cleanPhone.slice(0, 30),
      fulfillmentType: cleanFulfillment,
      paymentPreference: paymentPreference || 'pay_on_delivery',
      items: validatedItems,
      totalAmount: authoritativeTotal,
      status: 'Received',
      stockDeducted: false,
      isTest: isTestMode,
      createdAt: now,
      updatedAt: now,
    };

    if (cleanFulfillment === 'delivery' && cleanAddress) {
      orderPayload.deliveryAddress = cleanAddress.slice(0, 300);
    }
    if (notes && String(notes).trim()) {
      orderPayload.notes = String(notes).trim().slice(0, 500);
    }

    const sanitizedPayload = sanitizeForFirestore(orderPayload);

    // 6. Write Order to Firestore
    await setDoc(newOrderRef, sanitizedPayload);

    res.status(201).json({
      success: true,
      orderNumber,
      order: sanitizedPayload,
    });
  } catch (err: any) {
    console.error('Server order processing error:', err);
    res.status(500).json({
      error: 'An unexpected error occurred while processing your order. Please try again.',
      details: err?.message || String(err),
    });
  }
});

/**
 * Moniepoint POS Sandbox API Endpoints
 * All authentication, token issuance, and secret management are handled strictly server-side.
 */

// GET /api/moniepoint/credentials - Secure Status Query Route
app.get('/api/moniepoint/credentials', (_req: Request, res: Response): void => {
  try {
    const status = getMoniepointCredentialsStatus();
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to query credential status.' });
  }
});

// Secure Server-Side Moniepoint Credentials Update Route
app.post('/api/moniepoint/credentials', async (req: Request, res: Response): Promise<void> => {
  try {
    const { clientId, clientSecret, environment, baseUrl, terminalSerial } = req.body;

    if (!clientId || !clientSecret || typeof clientId !== 'string' || typeof clientSecret !== 'string') {
      res.status(400).json({
        success: false,
        error: 'Both Client ID / API Key and Client Secret are required.',
      });
      return;
    }

    const selectedEnv = (environment === 'PRODUCTION' ? 'PRODUCTION' : 'SANDBOX') as 'SANDBOX' | 'PRODUCTION';
    const defaultBaseUrl = selectedEnv === 'PRODUCTION' ? 'https://channel.moniepoint.com' : 'https://sandbox-channel.moniepoint.com';

    updateMoniepointRuntimeConfig({
      clientId,
      clientSecret,
      environment: selectedEnv,
      baseUrl: baseUrl || defaultBaseUrl,
      terminalSerial: terminalSerial || 'C59p008do6632976',
    });

    const testResult = await testMoniepointSandboxAuth();

    res.json({
      success: true,
      message: testResult.success
        ? 'Moniepoint credentials saved and authenticated successfully!'
        : `Moniepoint credentials updated (${selectedEnv} Mode). Status: ${testResult.message}`,
      authResult: testResult,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to update Moniepoint credentials.',
    });
  }
});

// 1. Moniepoint Sandbox Authentication Test
app.post('/api/moniepoint/auth-test', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await testMoniepointSandboxAuth();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      status: 'FAILED',
      message: err?.message || 'Unexpected error during Moniepoint authentication test.',
    });
  }
});

// 2. Moniepoint POS Push Payment Initiation
app.post('/api/moniepoint/pos/request', async (req: Request, res: Response): Promise<void> => {
  try {
    const { amount, terminalSerialNumber, customerId, customerName, narration, idempotencyKey } = req.body;

    if (!amount || typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({
        success: false,
        error: 'Invalid payment amount. Amount must be a positive number.',
      });
      return;
    }

    const result = await initiatePosPushPayment({
      amount,
      terminalSerialNumber,
      customerId,
      customerName,
      narration,
      idempotencyKey,
    });

    res.status(201).json(result);
  } catch (err: any) {
    console.error('POS Push payment error:', err);
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to initiate POS payment request.',
    });
  }
});

// 3. Moniepoint POS Payment Status Verification
app.get('/api/moniepoint/pos/status/:merchantReference', async (req: Request, res: Response): Promise<void> => {
  try {
    const merchantReference = req.params.merchantReference;
    if (!merchantReference || !merchantReference.trim()) {
      res.status(400).json({ success: false, error: 'Merchant reference is required.' });
      return;
    }

    const result = await verifyPosPaymentStatus(merchantReference);
    res.json(result);
  } catch (err: any) {
    res.status(404).json({
      success: false,
      error: err?.message || 'Transaction not found or status check failed.',
    });
  }
});

// 4. Sandbox Terminal Action Simulator (For development & testing in Sandbox)
app.post('/api/moniepoint/pos/simulate-status', async (req: Request, res: Response): Promise<void> => {
  try {
    const { merchantReference, targetStatus } = req.body;
    if (!merchantReference || !targetStatus) {
      res.status(400).json({ success: false, error: 'merchantReference and targetStatus are required.' });
      return;
    }

    if (!['PROCESSED', 'DECLINED', 'FAILED'].includes(targetStatus)) {
      res.status(400).json({ success: false, error: 'targetStatus must be PROCESSED, DECLINED, or FAILED.' });
      return;
    }

    const result = simulateSandboxTerminalAction(merchantReference, targetStatus);
    res.json(result);
  } catch (err: any) {
    res.status(404).json({
      success: false,
      error: err?.message || 'Failed to simulate terminal status.',
    });
  }
});

app.get('/api/health', (_req: Request, res: Response): void => {
  res.json({ status: 'ok' });
});

// POST /api/notifications/send - Secure server-side push notification dispatch route
app.post('/api/notifications/send', async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId, title, body, targetPath, metadata } = req.body;
    if (!userId || !title || !body) {
      res.status(400).json({ success: false, error: 'userId, title, and body are required.' });
      return;
    }
    const result = await sendPushNotificationToUser(userId, title, body, targetPath, metadata);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to dispatch push notification.' });
  }
});

// Vite Middleware Integration
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const server = http.createServer(app);
  const listenPort = Number(process.env.PORT) || PORT;

  server.on('error', (err) => {
    console.error('Server listen error:', err);
    process.exit(1);
  });

  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReadyPromise = createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    })
      .then((vite) => {
        viteMiddleware = vite.middlewares as unknown as express.RequestHandler;
        console.log('Vite dev middleware ready.');
      })
      .catch((err) => {
        console.error('Failed to initialize Vite dev server:', err);
        process.exit(1);
      });

    app.use(async (req, res, next) => {
      const isNoStoreAsset =
        req.path === '/app-version.json' ||
        req.path === '/sw.js' ||
        req.path === '/registerSW.js' ||
        req.path.endsWith('.webmanifest');
      const isHtmlRequest = Boolean(req.headers.accept?.includes('text/html'));
      const origSetHeader = res.setHeader.bind(res);
      res.setHeader = ((name: string, value: number | string | readonly string[]) => {
        if (name.toLowerCase() === 'cache-control' && (isHtmlRequest || isNoStoreAsset)) {
          return origSetHeader(name, 'no-store, no-cache, must-revalidate, proxy-revalidate');
        }
        return origSetHeader(name, value);
      }) as typeof res.setHeader;

      if (isHtmlRequest || isNoStoreAsset) {
        origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        origSetHeader('Pragma', 'no-cache');
        origSetHeader('Expires', '0');
      }
      if (!viteMiddleware) {
        await viteReadyPromise;
      }
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      next();
    });
  } else {
    app.use(
      express.static(path.resolve(__dirname, 'dist'), {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
          if (filePath.endsWith('app-version.json')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Access-Control-Allow-Origin', '*');
          }
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('app-version.json') ||
            filePath.endsWith('.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  server.listen(listenPort, '0.0.0.0', () => {
    console.log(`SU & I MAIZARE full-stack server running on http://0.0.0.0:${listenPort}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting SU & I MAIZARE server:', err);
  process.exit(1);
});
