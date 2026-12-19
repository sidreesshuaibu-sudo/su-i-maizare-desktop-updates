import { ref, uploadBytes, deleteObject } from 'firebase/storage';
import { storage } from '../firebase';

export interface StorageDiagnosticResult {
  success: boolean;
  bucket: string;
  testPath: string;
  errorCode: string | null;
  errorMessage: string | null;
  serverResponse: string | null;
  diagnosticSummary: string;
  durationMs: number;
}

// 1x1 transparent PNG blob (67 bytes)
const TRANSPARENT_1X1_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

/**
 * Diagnostic utility to verify Firebase Storage connectivity.
 * Attempts to upload a 1x1 transparent PNG pixel to the configured bucket
 * and logs the exact Firebase Error code (e.g. storage/unauthorized vs storage/bucket-not-found)
 * to isolate whether the issue is related to Security Rules or Bucket Configuration.
 *
 * @param timeoutMs Maximum time to wait before timing out (default: 12000ms)
 */
export async function verifyStorageConnectivity(timeoutMs: number = 12000): Promise<StorageDiagnosticResult> {
  const startTime = Date.now();
  const configuredBucket = storage.app.options.storageBucket || 'su-i-maizare-3fc63.firebasestorage.app';
  const testPath = `_diagnostics/ping_1x1_${Date.now()}.png`;
  const testRef = ref(storage, testPath);

  console.group('🔍 [Firebase Storage Diagnostic Test]');
  console.log('Timestamp:', new Date().toISOString());
  console.log('Target Bucket (storageBucket):', configuredBucket);
  console.log('Target gs:// URI:', `gs://${configuredBucket}/${testPath}`);
  console.log('Payload: 1x1 transparent PNG (67 bytes)');

  const pixelBlob = new Blob([TRANSPARENT_1X1_PNG_BYTES], { type: 'image/png' });

  // Guard against SDK indefinite retry loop with a controllable timeout
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      const timeoutErr: any = new Error(
        `Storage upload timed out after ${timeoutMs}ms. The SDK is likely retrying against an unprovisioned or unreachable bucket.`
      );
      timeoutErr.code = 'storage/timeout-retry-limit';
      reject(timeoutErr);
    }, timeoutMs);
  });

  try {
    const uploadPromise = uploadBytes(testRef, pixelBlob, {
      contentType: 'image/png',
      customMetadata: {
        purpose: 'connectivity_diagnostic',
        timestamp: new Date().toISOString(),
      },
    });

    await Promise.race([uploadPromise, timeoutPromise]);
    if (timeoutId) clearTimeout(timeoutId);

    const duration = Date.now() - startTime;
    console.log('✅ Upload Succeeded in', duration, 'ms');
    console.log('Diagnosis: Storage bucket is provisioned, accessible, and write rules allow this path.');

    // Cleanup test blob
    try {
      await deleteObject(testRef);
      console.log('🧹 Cleanup: Test pixel removed successfully.');
    } catch (cleanupErr) {
      console.warn('Note: Could not delete diagnostic test pixel:', cleanupErr);
    }

    console.groupEnd();
    return {
      success: true,
      bucket: configuredBucket,
      testPath,
      errorCode: null,
      errorMessage: null,
      serverResponse: null,
      diagnosticSummary: 'Storage bucket is accessible and writable.',
      durationMs: duration,
    };
  } catch (err: any) {
    if (timeoutId) clearTimeout(timeoutId);
    const duration = Date.now() - startTime;

    const errorCode = err?.code || 'UNKNOWN_ERROR';
    const errorMessage = err?.message || String(err);
    const serverResponse = err?.serverResponse || err?.customData?.serverResponse || null;

    const httpStatus = err?.status_ || err?.customData?.status_ || null;
    console.error('❌ Firebase Error Code:', errorCode);
    console.error('HTTP Status Code:', httpStatus);
    console.error('Firebase Error Message:', errorMessage);
    if (serverResponse) {
      console.error('Server Response Details:', serverResponse);
    }

    let summary = '';
    if (errorCode === 'storage/unauthorized' || httpStatus === 403) {
      summary = 'SECURITY RULES ISSUE (HTTP 403 Forbidden): The bucket exists, but Firebase Storage Security Rules rejected the write permission.';
      console.warn('💡 Diagnosis:', summary);
    } else if (
      httpStatus === 404 ||
      errorCode === 'storage/bucket-not-found' ||
      errorMessage.toLowerCase().includes('not found')
    ) {
      summary = 'BUCKET CONFIGURATION ISSUE (HTTP 404 Not Found): The bucket "su-i-maizare-3fc63.firebasestorage.app" does not exist or has not been initialized in Firebase Console.';
      console.warn('💡 Diagnosis:', summary);
    } else if (errorCode === 'storage/retry-limit-exceeded' || errorCode === 'storage/timeout-retry-limit') {
      summary = 'BUCKET CONFIGURATION / TIMEOUT: Connection timed out because the bucket endpoint cannot be reached or does not exist.';
      console.warn('💡 Diagnosis:', summary);
    } else if (errorCode === 'storage/quota-exceeded') {
      summary = 'QUOTA ISSUE: Storage quota exceeded for this Firebase project.';
      console.warn('💡 Diagnosis:', summary);
    } else {
      summary = `ERROR OCCURRED: [${errorCode}] (HTTP ${httpStatus}) ${errorMessage}`;
      console.warn('💡 Diagnosis:', summary);
    }

    console.groupEnd();

    return {
      success: false,
      bucket: configuredBucket,
      testPath,
      errorCode,
      errorMessage,
      serverResponse: typeof serverResponse === 'string' ? serverResponse : JSON.stringify(serverResponse),
      diagnosticSummary: summary,
      durationMs: duration,
    };
  }
}

// Attach to window object for convenient browser DevTools testing
if (typeof window !== 'undefined') {
  (window as any).verifyStorageConnectivity = verifyStorageConnectivity;
  (window as any).diagnoseFirebaseStorage = verifyStorageConnectivity;
}
