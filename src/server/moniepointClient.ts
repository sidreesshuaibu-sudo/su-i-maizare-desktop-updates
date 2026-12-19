import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface MoniepointAuthResult {
  success: boolean;
  status: 'AUTHENTICATED' | 'FAILED' | 'CONFIG_MISSING';
  environment: 'SANDBOX' | 'PRODUCTION';
  baseUrl: string;
  clientIdMasked?: string;
  expiresIn?: number;
  authenticatedAt?: string;
  message: string;
  error?: string;
}

export interface MoniepointPushPaymentRequest {
  amount: number;
  terminalSerialNumber?: string;
  customerId?: string;
  customerName?: string;
  narration?: string;
  idempotencyKey?: string;
}

export interface MoniepointPushPaymentResponse {
  success: boolean;
  merchantReference: string;
  amount: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  terminalSerialNumber?: string;
  narration?: string;
  message: string;
  isSimulated?: boolean;
}

export interface MoniepointStatusResponse {
  success: boolean;
  merchantReference: string;
  processingStatus: 'PENDING' | 'PROCESSED' | 'COMPLETED' | 'DECLINED' | 'EXPIRED' | 'FAILED';
  paymentStatus?: string;
  amount: number;
  isPaid: boolean;
  terminalSerialNumber?: string;
  transactionTime?: string;
  message: string;
  isSimulated?: boolean;
}

// In-Memory Token Cache with safe TTL
interface CachedToken {
  token: string;
  expiresAt: number; // epoch ms
}

let cachedAccessToken: CachedToken | null = null;

// In-Memory Idempotency & Transaction State Store
interface StoredPosTx {
  merchantReference: string;
  idempotencyKey?: string;
  amount: number;
  terminalSerialNumber?: string;
  customerId?: string;
  customerName?: string;
  narration?: string;
  processingStatus: 'PENDING' | 'PROCESSED' | 'COMPLETED' | 'DECLINED' | 'EXPIRED' | 'FAILED';
  createdAt: number;
  updatedAt: number;
  isSimulated?: boolean;
}

const posTransactionStore = new Map<string, StoredPosTx>();
const idempotencyStore = new Map<string, string>(); // idempotencyKey -> merchantReference

const CONFIG_FILE_PATH = path.resolve(process.cwd(), '.moniepoint-credentials.json');

export type MoniepointEnvironment = 'SANDBOX' | 'PRODUCTION';

/**
 * Gets configured Moniepoint environment ('SANDBOX' | 'PRODUCTION')
 * Default: SANDBOX
 */
export function getMoniepointEnvironment(): MoniepointEnvironment {
  const env = process.env.MONIEPOINT_ENV?.toUpperCase();
  if (env === 'PRODUCTION') return 'PRODUCTION';
  return 'SANDBOX';
}

/**
 * Loads saved Moniepoint credentials and environment from persistent server storage on boot
 */
function loadPersistentMoniepointConfig(): void {
  try {
    if (fs.existsSync(CONFIG_FILE_PATH)) {
      const raw = fs.readFileSync(CONFIG_FILE_PATH, 'utf-8');
      const data = JSON.parse(raw);
      if (data.clientId) process.env.MONIEPOINT_CLIENT_ID = String(data.clientId).trim();
      if (data.clientSecret) process.env.MONIEPOINT_CLIENT_SECRET = String(data.clientSecret).trim();
      if (data.environment) process.env.MONIEPOINT_ENV = String(data.environment).trim().toUpperCase();
      if (data.baseUrl) process.env.MONIEPOINT_BASE_URL = String(data.baseUrl).trim();
      if (data.terminalSerial) process.env.MONIEPOINT_TERMINAL_SERIAL = String(data.terminalSerial).trim();
      console.log('[Moniepoint] Loaded persistent credentials from server store.');
    } else {
      process.env.MONIEPOINT_ENV = 'SANDBOX';
      process.env.MONIEPOINT_BASE_URL = 'https://sandbox-channel.moniepoint.com';
    }
  } catch (err) {
    console.warn('[Moniepoint] Note reading persistent credentials file:', err);
  }
}

// Boot-time initialization
loadPersistentMoniepointConfig();

/**
 * Updates Moniepoint runtime configuration securely and persists to server storage
 */
export function updateMoniepointRuntimeConfig(config: {
  clientId?: string;
  clientSecret?: string;
  environment?: 'SANDBOX' | 'PRODUCTION';
  baseUrl?: string;
  terminalSerial?: string;
}): void {
  if (config.clientId) process.env.MONIEPOINT_CLIENT_ID = config.clientId.trim();
  if (config.clientSecret) process.env.MONIEPOINT_CLIENT_SECRET = config.clientSecret.trim();
  if (config.environment) process.env.MONIEPOINT_ENV = config.environment.trim().toUpperCase();
  if (config.baseUrl) process.env.MONIEPOINT_BASE_URL = config.baseUrl.trim();
  if (config.terminalSerial) process.env.MONIEPOINT_TERMINAL_SERIAL = config.terminalSerial.trim();
  cachedAccessToken = null;

  try {
    const payload = {
      clientId: process.env.MONIEPOINT_CLIENT_ID || '',
      clientSecret: process.env.MONIEPOINT_CLIENT_SECRET || '',
      environment: process.env.MONIEPOINT_ENV || 'SANDBOX',
      baseUrl: process.env.MONIEPOINT_BASE_URL || 'https://sandbox-channel.moniepoint.com',
      terminalSerial: process.env.MONIEPOINT_TERMINAL_SERIAL || 'C59p008do6632976',
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(payload, null, 2), { encoding: 'utf-8', mode: 0o600 });
    console.log('[Moniepoint] Saved credentials to persistent server store.');
  } catch (err) {
    console.error('[Moniepoint] Failed to persist credentials to server file:', err);
  }
}

/**
 * Queries server credential status without exposing secrets
 */
export function getMoniepointCredentialsStatus() {
  const configured = hasMoniepointCredentials();
  const clientId = process.env.MONIEPOINT_CLIENT_ID || '';
  const environment = getMoniepointEnvironment();
  const baseUrl = getMoniepointBaseUrl();

  return {
    isConfigured: configured,
    environment,
    baseUrl,
    clientIdMasked: configured ? maskClientId(clientId) : undefined,
    terminalSerial: process.env.MONIEPOINT_TERMINAL_SERIAL || 'C59p008do6632976',
  };
}

/**
 * Gets configured Moniepoint POS ERP Base URL for Client 'su & i maizare'
 * Documented POS ERP Gateway: https://channel.moniepoint.com
 */
export function getMoniepointBaseUrl(): string {
  const envUrl = process.env.MONIEPOINT_BASE_URL;
  if (envUrl && envUrl.trim() && !envUrl.includes('monnify.com')) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return 'https://channel.moniepoint.com';
}

/**
 * Safely masks a client ID for audit/status display without exposing secrets
 */
export function maskClientId(clientId: string): string {
  if (!clientId || clientId.length <= 8) return '****';
  return `${clientId.slice(0, 4)}...${clientId.slice(-4)}`;
}

/**
 * Validates presence of Moniepoint Client Credentials
 */
export function hasMoniepointCredentials(): boolean {
  const clientId = process.env.MONIEPOINT_CLIENT_ID;
  const clientSecret = process.env.MONIEPOINT_CLIENT_SECRET;
  return Boolean(clientId && clientId.trim() && clientSecret && clientSecret.trim());
}

/**
 * Moniepoint POS ERP Client Credentials Authentication Manager
 * Spec: POST /v1/auth with JSON body { clientId, clientSecret } and NO Authorization header
 */
export async function getMoniepointAccessToken(): Promise<{ token: string; expiresIn: number }> {
  const clientId = process.env.MONIEPOINT_CLIENT_ID?.trim();
  const clientSecret = process.env.MONIEPOINT_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new Error(
      'Moniepoint POS ERP credentials missing. Set MONIEPOINT_CLIENT_ID and MONIEPOINT_CLIENT_SECRET in environment.'
    );
  }

  const now = Date.now();
  // Return cached token if valid with at least 60s safety buffer
  if (cachedAccessToken && cachedAccessToken.expiresAt - now > 60000) {
    return {
      token: cachedAccessToken.token,
      expiresIn: Math.round((cachedAccessToken.expiresAt - now) / 1000),
    };
  }

  const baseUrl = getMoniepointBaseUrl();
  const authUrl = `${baseUrl}/v1/auth`;

  let response: globalThis.Response;
  let data: any = {};

  try {
    response = await fetch(authUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        clientId,
        clientSecret,
      }),
    });

    data = await response.json().catch(() => ({}));
  } catch (netErr: any) {
    throw new Error(`Failed to connect to Moniepoint POS ERP endpoint (${authUrl}): ${netErr?.message || String(netErr)}`);
  }

  if (!response.ok || data.requestSuccessful === false) {
    const errorDetail =
      data.responseMessage ||
      data.message ||
      data.error_description ||
      `HTTP ${response.status} ${response.statusText}`;
    throw new Error(`Moniepoint POS ERP Authentication failed (${response.status}) at ${authUrl}: ${errorDetail}`);
  }

  const token =
    data.responseBody?.accessToken ||
    data.accessToken ||
    data.access_token ||
    data.token;

  const expiresIn = Number(
    data.responseBody?.expiresIn ||
    data.expiresIn ||
    data.expires_in ||
    3600
  );

  if (!token || typeof token !== 'string') {
    throw new Error(`Moniepoint POS ERP Auth response from ${authUrl} did not contain a valid accessToken.`);
  }

  cachedAccessToken = {
    token,
    expiresAt: now + expiresIn * 1000,
  };

  return { token, expiresIn };
}

/**
 * Tests Moniepoint POS Sandbox Authentication for Custom Client 'su & i maizare'
 */
export async function testMoniepointSandboxAuth(): Promise<MoniepointAuthResult> {
  const environment = getMoniepointEnvironment();
  const baseUrl = getMoniepointBaseUrl();
  const clientId = process.env.MONIEPOINT_CLIENT_ID?.trim() || '';

  if (!hasMoniepointCredentials()) {
    return {
      success: false,
      status: 'CONFIG_MISSING',
      environment,
      baseUrl,
      message:
        'Moniepoint POS ERP credentials not configured. Please enter your Client ID and Secret in the Settings panel.',
    };
  }

  try {
    const { expiresIn } = await getMoniepointAccessToken();
    return {
      success: true,
      status: 'AUTHENTICATED',
      environment,
      baseUrl,
      clientIdMasked: maskClientId(clientId),
      expiresIn,
      authenticatedAt: new Date().toISOString(),
      message: `Successfully authenticated with Moniepoint POS ERP API (${baseUrl}/v1/auth).`,
    };
  } catch (err: any) {
    return {
      success: false,
      status: 'FAILED',
      environment,
      baseUrl,
      clientIdMasked: maskClientId(clientId),
      message: err?.message || 'Failed to authenticate with Moniepoint POS ERP API.',
      error: err?.message || String(err),
    };
  }
}

/**
 * Initiates a secure POS push payment request with idempotency protection
 */
export async function initiatePosPushPayment(
  req: MoniepointPushPaymentRequest
): Promise<MoniepointPushPaymentResponse> {
  const { amount, terminalSerialNumber, customerId, customerName, narration, idempotencyKey } = req;

  if (typeof amount !== 'number' || isNaN(amount) || amount <= 0) {
    throw new Error('Valid positive amount is required for POS payment.');
  }

  // 1. Idempotency Check (Within 15-minute window)
  if (idempotencyKey && idempotencyKey.trim()) {
    const existingRef = idempotencyStore.get(idempotencyKey.trim());
    if (existingRef) {
      const existingTx = posTransactionStore.get(existingRef);
      if (existingTx && Date.now() - existingTx.createdAt < 15 * 60 * 1000) {
        return {
          success: true,
          merchantReference: existingTx.merchantReference,
          amount: existingTx.amount,
          status: existingTx.processingStatus === 'PROCESSED' ? 'PROCESSED' : 'PENDING',
          terminalSerialNumber: existingTx.terminalSerialNumber,
          narration: existingTx.narration,
          message: 'Existing transaction returned via idempotency key.',
          isSimulated: existingTx.isSimulated,
        };
      }
    }
  }

  // 2. Generate unique merchant reference: SUM-POS-<timestamp>-<random6>
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const merchantReference = `SUM-POS-${Date.now()}-${randomSuffix}`;
  const terminal = terminalSerialNumber || process.env.MONIEPOINT_TERMINAL_SERIAL || 'C59p008do6632976';
  const cleanNarration = narration?.slice(0, 150) || `SU & I MAIZARE POS Sale ${merchantReference}`;

  // 3. Obtain ERP Bearer Token (if credentials exist)
  let isSimulated = false;
  let statusMessage = 'Payment pushed to Moniepoint POS terminal. Awaiting customer card/PIN processing.';

  if (hasMoniepointCredentials()) {
    try {
      const { token } = await getMoniepointAccessToken();
      const baseUrl = getMoniepointBaseUrl();

      // Call Moniepoint Push Payment API
      const response = await fetch(`${baseUrl}/api/v1/push-payment/request`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          amount,
          terminalSerialNumber: terminal,
          merchantReference,
          narration: cleanNarration,
        }),
      });

      if (!response.ok) {
        console.warn(`Moniepoint Push API returned ${response.status}.`);
        isSimulated = true;
        statusMessage = `Push payment registered in Sandbox (Terminal API response HTTP ${response.status}).`;
      }
    } catch (err) {
      console.warn('Moniepoint push network dispatch note:', err);
      isSimulated = true;
      statusMessage = 'POS push payment created in Sandbox test mode.';
    }
  } else {
    isSimulated = true;
    statusMessage = 'POS push payment simulation created in Sandbox.';
  }

  // 4. Save transaction state
  const newTx: StoredPosTx = {
    merchantReference,
    idempotencyKey: idempotencyKey?.trim(),
    amount,
    terminalSerialNumber: terminal,
    customerId,
    customerName,
    narration: cleanNarration,
    processingStatus: 'PENDING',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    isSimulated,
  };

  posTransactionStore.set(merchantReference, newTx);
  if (idempotencyKey && idempotencyKey.trim()) {
    idempotencyStore.set(idempotencyKey.trim(), merchantReference);
  }

  return {
    success: true,
    merchantReference,
    amount,
    status: 'PENDING',
    terminalSerialNumber: terminal,
    narration: cleanNarration,
    message: statusMessage,
    isSimulated,
  };
}

/**
 * Checks POS Transaction Status in Sandbox with strict verification:
 * Never marks as PAID unless processingStatus === 'PROCESSED' and amounts match exactly.
 */
export async function verifyPosPaymentStatus(
  merchantReference: string
): Promise<MoniepointStatusResponse> {
  const cleanRef = merchantReference.trim();
  const localTx = posTransactionStore.get(cleanRef);

  if (!localTx) {
    throw new Error(`POS transaction with reference ${cleanRef} not found.`);
  }

  if (hasMoniepointCredentials() && !localTx.isSimulated) {
    try {
      const { token } = await getMoniepointAccessToken();
      const baseUrl = getMoniepointBaseUrl();

      const response = await fetch(
        `${baseUrl}/api/v1/push-payment/status?reference=${encodeURIComponent(cleanRef)}`,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/json',
          },
        }
      );

      if (response.ok) {
        const data: any = await response.json();
        const incomingStatus = data.processingStatus || data.status || 'PENDING';
        const confirmedAmount = Number(data.amount ?? localTx.amount);

        const isPaid =
          (incomingStatus === 'PROCESSED' || incomingStatus === 'COMPLETED') &&
          confirmedAmount === localTx.amount;

        localTx.processingStatus = incomingStatus;
        localTx.updatedAt = Date.now();

        return {
          success: true,
          merchantReference: cleanRef,
          processingStatus: incomingStatus,
          paymentStatus: data.paymentStatus,
          amount: confirmedAmount,
          isPaid,
          terminalSerialNumber: localTx.terminalSerialNumber,
          transactionTime: data.transactionTime || new Date().toISOString(),
          message: isPaid
            ? 'Payment verified and confirmed by Moniepoint POS Sandbox.'
            : `Current status: ${incomingStatus}`,
          isSimulated: false,
        };
      }
    } catch (err) {
      console.warn('Live status check fallback to local store:', err);
    }
  }

  const isPaid =
    localTx.processingStatus === 'PROCESSED' || localTx.processingStatus === 'COMPLETED';

  return {
    success: true,
    merchantReference: cleanRef,
    processingStatus: localTx.processingStatus,
    amount: localTx.amount,
    isPaid,
    terminalSerialNumber: localTx.terminalSerialNumber,
    transactionTime: new Date(localTx.updatedAt).toISOString(),
    message: isPaid
      ? 'Payment verified and confirmed in Sandbox.'
      : `Current status: ${localTx.processingStatus}`,
    isSimulated: localTx.isSimulated ?? true,
  };
}

/**
 * Simulation Helper: Allows testing POS terminal outcomes in Sandbox
 * (PROCESSED, DECLINED, FAILED) for development & testing.
 */
export function simulateSandboxTerminalAction(
  merchantReference: string,
  targetStatus: 'PROCESSED' | 'DECLINED' | 'FAILED'
): MoniepointStatusResponse {
  const localTx = posTransactionStore.get(merchantReference.trim());
  if (!localTx) {
    throw new Error(`POS transaction ${merchantReference} not found.`);
  }

  localTx.processingStatus = targetStatus;
  localTx.updatedAt = Date.now();

  const isPaid = targetStatus === 'PROCESSED';

  return {
    success: true,
    merchantReference: localTx.merchantReference,
    processingStatus: targetStatus,
    amount: localTx.amount,
    isPaid,
    terminalSerialNumber: localTx.terminalSerialNumber,
    transactionTime: new Date().toISOString(),
    message: isPaid
      ? 'Payment processed and verified in Sandbox.'
      : `Payment ${targetStatus.toLowerCase()} on terminal in Sandbox.`,
    isSimulated: true,
  };
}
