import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import { ReceiptData } from '../types';
import { isDebtReceiptData } from './debtReceiptSync';

export interface GeneratePdfOptions {
  format: '58mm' | 'a4';
  receipt: ReceiptData;
  elementId?: string;
  onProgress?: (status: string) => void;
}

/**
 * Loads an image data URL to calculate true rendered pixel dimensions.
 */
function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 800,
        height: img.naturalHeight || img.height || 1000,
      });
    };
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

export interface GeneratedPdfResult {
  blob: Blob;
  file: File;
  filename: string;
}

function sanitizeFilenamePart(value: string): string {
  return (value || 'Customer')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'Customer';
}

function buildPdfFilename(receipt: ReceiptData, format: '58mm' | 'a4'): string {
  if (
    receipt.receiptType === 'daily_purchase_report' ||
    (Array.isArray(receipt.purchaseInvoices) && receipt.purchaseInvoices.length > 0)
  ) {
    const datePart = sanitizeFilenamePart(receipt.date || receipt.id);
    return `SU_MAIZARE_${format.toUpperCase()}_Daily_Purchase_Report_${datePart}.pdf`;
  }
  if (isDebtReceiptData(receipt)) {
    const custPart = sanitizeFilenamePart(receipt.customerName);
    const idPart = sanitizeFilenamePart(receipt.id.slice(0, 12));
    return `SU_MAIZARE_${format.toUpperCase()}_Debt_Receipt_${custPart}_${idPart}.pdf`;
  }
  return format === '58mm'
    ? `SU_MAIZARE_58mm_Receipt_${receipt.id}.pdf`
    : `SU_MAIZARE_A4_Receipt_${receipt.id}.pdf`;
}

/**
 * Prevents exceeding mobile Safari / Android Chrome canvas pixel limits (~16.7M px)
 * on tall multi-invoice daily reports while keeping sharp 1.5x–2.5x resolution.
 */
function computeSafePixelRatio(domWidth: number, domHeight: number, desiredRatio = 2.5): number {
  const safeArea = Math.max(1, domWidth * domHeight);
  const maxCanvasPixels = 10_500_000;
  const maxSafeRatio = Math.sqrt(maxCanvasPixels / safeArea);
  const clamped = Math.min(desiredRatio, maxSafeRatio);
  return Math.max(1.25, Math.floor(clamped * 100) / 100);
}

interface DomBlockBounds {
  top: number;
  bottom: number;
}

interface PageSlice {
  startDomY: number;
  endDomY: number;
}

function computeSmartA4Slices(
  totalDomHeight: number,
  domPageHeightPx: number,
  atomicBlocks: DomBlockBounds[]
): PageSlice[] {
  const safeTotalHeight = Math.max(1, totalDomHeight);
  const slices: PageSlice[] = [];
  let cursorY = 0;
  const minAdvancePx = 48;

  while (cursorY < safeTotalHeight - 1) {
    const maxEndY = cursorY + domPageHeightPx;
    if (maxEndY >= safeTotalHeight - 1) {
      slices.push({ startDomY: cursorY, endDomY: safeTotalHeight });
      break;
    }

    let cutY = maxEndY;
    let adjusted = true;
    let guard = 0;

    while (adjusted && guard < 10) {
      adjusted = false;
      guard++;
      for (const block of atomicBlocks) {
        if (block.top < cutY && block.bottom > cutY && block.top > cursorY + minAdvancePx) {
          cutY = Math.max(cursorY + minAdvancePx, block.top - 2);
          adjusted = true;
        }
      }
    }

    if (cutY <= cursorY + minAdvancePx) {
      cutY = Math.min(safeTotalHeight, maxEndY);
    }

    slices.push({ startDomY: cursorY, endDomY: cutY });
    cursorY = cutY;
  }

  return slices.length > 0 ? slices : [{ startDomY: 0, endDomY: safeTotalHeight }];
}

/**
 * Generates a high-fidelity PDF receipt Blob & File without triggering download.
 * Uses html-to-image (native browser SVG foreignObject rendering), which natively
 * supports Tailwind v4 OKLCH colors without parser errors.
 */
export async function generateReceiptPdfFile({
  format,
  receipt,
  elementId = 'su-active-printable-receipt',
  onProgress,
}: GeneratePdfOptions): Promise<GeneratedPdfResult> {
  let offscreenHost: HTMLDivElement | null = null;

  try {
    onProgress?.('Preparing receipt layout...');

    // Locate the receipt container in the active DOM tree
    const targetElement =
      document.getElementById(elementId) ||
      document.querySelector('.su-active-printable-receipt') ||
      document.querySelector('#su-active-printable-receipt');

    if (!targetElement) {
      throw new Error('Receipt content container was not found in the document.');
    }

    // Target the specific format element (58mm thermal or A4 professional)
    const specificElement =
      (format === '58mm'
        ? targetElement.querySelector('.su-receipt-58mm-content')
        : targetElement.querySelector('.su-receipt-a4-content')) || targetElement;

    const filename = buildPdfFilename(receipt, format);
    let pdf: jsPDF;

    if (format === '58mm') {
      // Canonical 58mm width @ 96 DPI = ~220px
      const canonical58mmWidthPx = 220;

      offscreenHost = document.createElement('div');
      offscreenHost.style.position = 'fixed';
      offscreenHost.style.left = '-10000px';
      offscreenHost.style.top = '0';
      offscreenHost.style.width = `${canonical58mmWidthPx}px`;
      offscreenHost.style.boxSizing = 'border-box';
      offscreenHost.style.backgroundColor = '#ffffff';
      offscreenHost.style.color = '#000000';
      offscreenHost.style.margin = '0';
      offscreenHost.style.padding = '0';
      offscreenHost.style.zIndex = '-1';
      offscreenHost.style.pointerEvents = 'none';

      const clone = (specificElement as HTMLElement).cloneNode(true) as HTMLElement;
      clone.classList.add('su-58mm-pdf-export');
      clone.classList.remove('hidden', 'print:hidden');
      offscreenHost.appendChild(clone);
      document.body.appendChild(offscreenHost);

      if (document.fonts && typeof document.fonts.ready?.then === 'function') {
        await Promise.race([
          document.fonts.ready.catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 250)),
        ]);
      }
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const cloneRect = clone.getBoundingClientRect();
      const domWidth = Math.max(canonical58mmWidthPx, cloneRect.width || canonical58mmWidthPx);
      const domHeight = Math.max(1, cloneRect.height || clone.scrollHeight || 400);
      const safePixelRatio = computeSafePixelRatio(domWidth, domHeight, 2.5);

      onProgress?.('Rendering 58mm thermal receipt...');

      let imgData: string;
      try {
        imgData = await toPng(clone, {
          width: Math.round(domWidth),
          height: Math.ceil(domHeight),
          pixelRatio: safePixelRatio,
          backgroundColor: '#ffffff',
          skipFonts: true,
          fontEmbedCSS: '',
        });
      } catch (renderError) {
        console.warn('Initial 58mm render failed, retrying lower pixelRatio:', renderError);
        imgData = await toPng(clone, {
          width: Math.round(domWidth),
          height: Math.ceil(domHeight),
          pixelRatio: Math.min(1.5, safePixelRatio),
          backgroundColor: '#ffffff',
          skipFonts: true,
          fontEmbedCSS: '',
        });
      }

      onProgress?.('Building 58mm PDF document...');
      const { width: imgWidth, height: imgHeight } = await getImageDimensions(imgData);
      const aspectRatio = imgHeight / Math.max(1, imgWidth);

      // 58mm continuous thermal roll format
      const pdfWidthMm = 58;
      const pdfHeightMm = Math.max(70, pdfWidthMm * aspectRatio);

      pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [pdfWidthMm, pdfHeightMm + 4],
      });

      pdf.addImage(imgData, 'PNG', 0, 2, pdfWidthMm, pdfHeightMm, undefined, 'FAST');
    } else {
      // Standard A4 Portrait: 210mm x 297mm with balanced 10mm margins -> 190mm printable width (~718px at 96 DPI)
      const a4WidthMm = 210;
      const a4HeightMm = 297;
      const marginMm = 10;
      const printWidthMm = a4WidthMm - marginMm * 2; // 190mm
      const pageUsableHeightMm = a4HeightMm - marginMm * 2; // 277mm
      const canonicalA4WidthPx = 718;

      // Mount an off-screen canonical 718px clone so A4 PDF width, typography, and multi-column grids
      // render at true 100% A4 scale regardless of whether the user is on a phone or wide desktop.
      offscreenHost = document.createElement('div');
      offscreenHost.style.position = 'fixed';
      offscreenHost.style.left = '-10000px';
      offscreenHost.style.top = '0';
      offscreenHost.style.width = `${canonicalA4WidthPx}px`;
      offscreenHost.style.boxSizing = 'border-box';
      offscreenHost.style.backgroundColor = '#ffffff';
      offscreenHost.style.color = '#111827';
      offscreenHost.style.margin = '0';
      offscreenHost.style.padding = '0';
      offscreenHost.style.zIndex = '-1';
      offscreenHost.style.pointerEvents = 'none';

      const clone = (specificElement as HTMLElement).cloneNode(true) as HTMLElement;
      clone.classList.add('su-a4-pdf-export');
      clone.classList.remove('hidden', 'print:hidden');
      offscreenHost.appendChild(clone);
      document.body.appendChild(offscreenHost);

      // Let fonts and browser compute final layout at 718px width before measuring height
      if (document.fonts && typeof document.fonts.ready?.then === 'function') {
        await Promise.race([
          document.fonts.ready.catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 250)),
        ]);
      }
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const cloneRect = clone.getBoundingClientRect();
      const domWidth = Math.max(canonicalA4WidthPx, cloneRect.width || canonicalA4WidthPx);
      const domHeight = Math.max(1, cloneRect.height || clone.scrollHeight || 1000);
      const domPageHeightPx = domWidth * (pageUsableHeightMm / printWidthMm);
      const safePixelRatio = computeSafePixelRatio(domWidth, domHeight, 2.5);

      // Collect atomic blocks and table rows so multi-page breaks never slice through text or rows
      const atomicElements = clone.querySelectorAll('tbody tr, tfoot tr, .su-a4-block');
      const atomicBlocks: DomBlockBounds[] = [];
      atomicElements.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.height > 0) {
          atomicBlocks.push({
            top: rect.top - cloneRect.top,
            bottom: rect.bottom - cloneRect.top,
          });
        }
      });
      atomicBlocks.sort((a, b) => a.top - b.top);

      onProgress?.('Rendering high-resolution A4 invoice...');

      let imgData: string;
      try {
        imgData = await toPng(clone, {
          width: Math.round(domWidth),
          height: Math.ceil(domHeight),
          pixelRatio: safePixelRatio,
          backgroundColor: '#ffffff',
          skipFonts: true,
          fontEmbedCSS: '',
        });
      } catch (renderError) {
        console.warn('Initial A4 render failed, retrying fallback pixel ratio:', renderError);
        imgData = await toPng(clone, {
          width: Math.round(domWidth),
          height: Math.ceil(domHeight),
          pixelRatio: Math.min(1.5, safePixelRatio),
          backgroundColor: '#ffffff',
          skipFonts: true,
          fontEmbedCSS: '',
        });
      }

      onProgress?.('Building A4 PDF document...');

      pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = imgData;
      });

      const canvasWidth = img.naturalWidth || img.width || 1795;
      const canvasHeight = img.naturalHeight || img.height || 2500;
      const totalPrintHeightMm = printWidthMm * (canvasHeight / Math.max(1, canvasWidth));

      const slices = computeSmartA4Slices(domHeight, domPageHeightPx, atomicBlocks);

      if (slices.length <= 1 && totalPrintHeightMm <= pageUsableHeightMm + 1) {
        // Fits cleanly on a single A4 page at 100% scale
        pdf.addImage(
          imgData,
          'PNG',
          marginMm,
          marginMm,
          printWidthMm,
          totalPrintHeightMm,
          undefined,
          'SLOW'
        );
      } else {
        onProgress?.('Paginating multi-page A4 invoice...');
        const scaleY = canvasHeight / domHeight;

        for (let p = 0; p < slices.length; p++) {
          if (p > 0) {
            pdf.addPage('a4', 'portrait');
          }

          const slice = slices[p];
          const sourceY = Math.max(0, Math.floor(slice.startDomY * scaleY));
          const sourceEndY = Math.min(canvasHeight, Math.ceil(slice.endDomY * scaleY));
          const sourceH = Math.max(1, sourceEndY - sourceY);

          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvasWidth;
          sliceCanvas.height = sourceH;
          const ctx = sliceCanvas.getContext('2d');

          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(
              img,
              0,
              sourceY,
              canvasWidth,
              sourceH,
              0,
              0,
              canvasWidth,
              sourceH
            );

            const sliceDataUrl = sliceCanvas.toDataURL('image/png');
            const slicePrintHeightMm = Math.min(
              pageUsableHeightMm,
              (sourceH / canvasHeight) * totalPrintHeightMm
            );

            pdf.addImage(
              sliceDataUrl,
              'PNG',
              marginMm,
              marginMm,
              printWidthMm,
              slicePrintHeightMm,
              undefined,
              'SLOW'
            );

            if (slices.length > 1) {
              pdf.setFont('helvetica', 'bold');
              pdf.setFontSize(8);
              pdf.setTextColor(71, 85, 105);
              pdf.text(
                `SU & I NIGERIA LIMITED • Page ${p + 1} of ${slices.length}`,
                a4WidthMm - marginMm,
                a4HeightMm - 4.5,
                { align: 'right' }
              );
            }
          }
        }
      }
    }

    const blob = pdf.output('blob');
    const file = new File([blob], filename, { type: 'application/pdf' });
    return { blob, file, filename };
  } catch (error: any) {
    console.error('Error generating receipt PDF:', error);
    throw new Error(error?.message || 'Could not generate PDF receipt.');
  } finally {
    if (offscreenHost && offscreenHost.parentNode) {
      offscreenHost.parentNode.removeChild(offscreenHost);
    }
  }
}

/**
 * Triggers a clean browser download for an already-generated PDF Blob.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generates and triggers download of a high-fidelity PDF receipt.
 */
export async function downloadReceiptAsPdf(options: GeneratePdfOptions): Promise<boolean> {
  const { blob, filename } = await generateReceiptPdfFile(options);
  triggerBlobDownload(blob, filename);
  options.onProgress?.('PDF downloaded successfully!');
  return true;
}
