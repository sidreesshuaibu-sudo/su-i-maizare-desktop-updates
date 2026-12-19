/**
 * Client-Side Moniepoint POS Service
 * Communicates exclusively with server-side proxy routes to ensure credentials
 * and OAuth tokens are NEVER exposed in the client browser.
 */

export interface MoniepointAuthStatus {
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

export interface PosPaymentInitiateResponse {
  success: boolean;
  merchantReference: string;
  amount: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  terminalSerialNumber?: string;
  narration?: string;
  message: string;
  isSimulated?: boolean;
}

export interface PosPaymentStatusResponse {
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

export async function getMoniepointCredentialsStatus(): Promise<{
  success: boolean;
  isConfigured: boolean;
  environment: 'SANDBOX' | 'PRODUCTION';
  baseUrl: string;
  clientIdMasked?: string;
  terminalSerial?: string;
}> {
  const response = await fetch('/api/moniepoint/credentials');

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || `HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Tests Moniepoint POS Sandbox Client Credentials OAuth Authentication via server proxy
 */
export async function testMoniepointAuth(): Promise<MoniepointAuthStatus> {
  const response = await fetch('/api/moniepoint/auth-test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || errorData.error || `HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Securely updates Moniepoint Sandbox credentials on the server
 */
export async function saveMoniepointCredentials(params: {
  clientId: string;
  clientSecret: string;
  environment?: 'SANDBOX' | 'PRODUCTION';
  baseUrl?: string;
  terminalSerial?: string;
}): Promise<{ success: boolean; message: string; authResult: MoniepointAuthStatus }> {
  const response = await fetch('/api/moniepoint/credentials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || `HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Initiates a POS Push Payment request to a Moniepoint terminal
 */
export async function requestPosPayment(params: {
  amount: number;
  terminalSerialNumber?: string;
  customerId?: string;
  customerName?: string;
  narration?: string;
}): Promise<PosPaymentInitiateResponse> {
  // Generate client-side idempotency key for network resilience
  const idempotencyKey = `SUM-IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  const response = await fetch('/api/moniepoint/pos/request', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...params,
      idempotencyKey,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || `HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Queries transaction status from Moniepoint.
 * Strictly verifies processingStatus === 'PROCESSED' and amount match.
 */
export async function checkPosPaymentStatus(merchantReference: string): Promise<PosPaymentStatusResponse> {
  const response = await fetch(`/api/moniepoint/pos/status/${encodeURIComponent(merchantReference)}`);

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || `HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Simulates a Sandbox terminal interaction (PROCESSED, DECLINED, FAILED) for development & testing.
 */
export async function simulateTerminalStatus(
  merchantReference: string,
  targetStatus: 'PROCESSED' | 'DECLINED' | 'FAILED'
): Promise<PosPaymentStatusResponse> {
  const response = await fetch('/api/moniepoint/pos/simulate-status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      merchantReference,
      targetStatus,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || `HTTP ${response.status}`);
  }

  return response.json();
}
