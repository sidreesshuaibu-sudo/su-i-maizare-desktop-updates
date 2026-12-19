import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ReceiptData } from '../types';
import { useAppSettings } from '../context/TypographyContext';
import { useLanguage } from '../context/LanguageContext';
import { translatePaymentStatus } from '../i18n';
import { downloadReceiptAsPdf, generateReceiptPdfFile, triggerBlobDownload } from '../utils/pdfReceiptGenerator';
import { formatNaira, isDebtReceiptData, normalizeCustomerPhone, resolveSynchronizedDebtReceipt } from '../utils/debtReceiptSync';
import { resolveSaleInvoiceTotals } from '../utils/saleReceiptBuilder';
import { Thermal58mmReceipt, ProfessionalA4Receipt } from './ReceiptViews';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  X,
  Printer,
  FileText,
  Copy,
  Check,
  Download,
  AlertCircle,
  ExternalLink,
  Loader2,
  MessageCircle
} from 'lucide-react';

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
  defaultFormat?: '58mm' | 'a4';
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt,
  onClose,
  defaultFormat = '58mm',
}) => {
  const { settings } = useAppSettings();
  const { t, dir } = useLanguage();
  const [selectedFormat, setSelectedFormat] = useState<'58mm' | 'a4'>(defaultFormat);
  const [copiedId, setCopiedId] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSharingWhatsApp, setIsSharingWhatsApp] = useState(false);
  const [pdfStatusMessage, setPdfStatusMessage] = useState<string | null>(null);
  const [whatsAppFallback, setWhatsAppFallback] = useState<{ url: string; filename: string } | null>(null);

  useEffect(() => {
    if (receipt) {
      setSelectedFormat(defaultFormat);
      setPrintError(null);
      setPdfStatusMessage(null);
      setWhatsAppFallback(null);
    }
  }, [receipt?.id, defaultFormat]);

  // Helper to apply dynamic @page paper size synchronously (true 58mm thermal vs A4 portrait)
  const applyPrintPageStyle = useCallback((format: '58mm' | 'a4') => {
    try {
      let pageStyleTag = document.getElementById('su-dynamic-page-style') as HTMLStyleElement | null;
      if (!pageStyleTag) {
        pageStyleTag = document.createElement('style');
        pageStyleTag.id = 'su-dynamic-page-style';
        document.head.appendChild(pageStyleTag);
      }

      if (format === '58mm') {
        const thermalEl = document.querySelector(
          '#su-active-printable-receipt .su-receipt-58mm-content'
        ) as HTMLElement | null;
        const measuredPx = thermalEl ? Math.max(thermalEl.scrollHeight || 0, thermalEl.offsetHeight || 0) : 0;
        const estimatedHeightMm = measuredPx > 0 ? Math.ceil((measuredPx * 25.4) / 96) + 10 : 180;
        // CSS Paged Media rejects "58mm auto"; use exact calculated roll height up to 290mm,
        // or 58mm x 297mm strips so multi-invoice thermal reports paginate cleanly without clipping.
        const pageHeightMm = estimatedHeightMm <= 290 ? Math.max(85, estimatedHeightMm) : 297;

        pageStyleTag.textContent = `
          @page {
            size: 58mm ${pageHeightMm}mm !important;
            margin: 0mm !important;
          }
        `;
      } else {
        pageStyleTag.textContent = `
          @page {
            size: A4 portrait !important;
            margin: 10mm !important;
          }
        `;
      }
    } catch (err) {
      console.warn('Could not inject print page style:', err);
    }
  }, []);

  // Sync format & portal flags on document.body, document.documentElement, and beforeprint hook
  useEffect(() => {
    if (!receipt) {
      document.body.removeAttribute('data-print-format');
      document.body.removeAttribute('data-receipt-modal-open');
      document.documentElement.removeAttribute('data-print-format');
      const styleTag = document.getElementById('su-dynamic-page-style');
      if (styleTag) styleTag.remove();
      return;
    }

    document.body.setAttribute('data-receipt-modal-open', 'true');
    document.body.setAttribute('data-print-format', selectedFormat);
    document.documentElement.setAttribute('data-print-format', selectedFormat);
    applyPrintPageStyle(selectedFormat);

    const handleBeforePrint = () => {
      document.body.setAttribute('data-receipt-modal-open', 'true');
      document.body.setAttribute('data-print-format', selectedFormat);
      document.documentElement.setAttribute('data-print-format', selectedFormat);
      applyPrintPageStyle(selectedFormat);
    };

    window.addEventListener('beforeprint', handleBeforePrint);

    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      document.body.removeAttribute('data-print-format');
      document.body.removeAttribute('data-receipt-modal-open');
      document.documentElement.removeAttribute('data-print-format');
      const styleTag = document.getElementById('su-dynamic-page-style');
      if (styleTag) styleTag.remove();
    };
  }, [receipt, selectedFormat, applyPrintPageStyle]);

  if (!receipt) return null;

  const shortCompany = 'SU & I MAIZARE';
  const shopAddress =
    settings.businessProfile?.address &&
    !settings.businessProfile.address.includes('Kano') &&
    !settings.businessProfile.address.includes('Abuja')
      ? settings.businessProfile.address
      : 'K/Arewa, Hadejia, Jigawa State, Nigeria.';
  const shopPhone =
    settings.businessProfile?.phoneNumber &&
    !settings.businessProfile.phoneNumber.includes('803 000') &&
    settings.businessProfile.phoneNumber.includes('08063585078')
      ? settings.businessProfile.phoneNumber
      : '08063585078, 07080020071';
  const shopEmail = settings.businessProfile?.email || 'info@sumaizare.com';
  const footerPolicy =
    settings.receipt?.receiptFooterNote ||
    'Goods sold in good condition are non-refundable. Thank you for your patronage!';

  const handleCopyReceiptId = () => {
    if (receipt?.id) {
      navigator.clipboard?.writeText(receipt.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  /**
   * Executes printing for the active format.
   * CRITICAL: window.print() is called SYNCHRONOUSLY directly within the user click gesture.
   * No setTimeout is used, preserving browser user-activation tokens and iframe print permissions.
   */
  const handlePrint = (format: '58mm' | 'a4') => {
    setPrintError(null);

    // 1. Synchronously set format in DOM & state
    if (format !== selectedFormat) {
      setSelectedFormat(format);
    }
    document.body.setAttribute('data-receipt-modal-open', 'true');
    document.body.setAttribute('data-print-format', format);
    document.documentElement.setAttribute('data-print-format', format);
    applyPrintPageStyle(format);

    // 2. Validate window.print
    if (typeof window === 'undefined' || typeof window.print !== 'function') {
      setPrintError('Printing is not supported in this browser environment. Please use a standard mobile or desktop browser.');
      return;
    }

    // 3. Directly invoke browser print dialog synchronously within user gesture
    try {
      try {
        window.focus();
      } catch (_) {
        // window.focus may throw in sandboxed frames; safe to ignore
      }
      window.print();
    } catch (err: any) {
      console.error('Direct window.print() failed:', err);
      setPrintError(
        err?.message
          ? `Print error: ${err.message}. If printing is restricted by your browser or frame, please use browser menu (Share > Print or Ctrl+P).`
          : 'Could not open print dialog. If printing is restricted in this window, please use browser menu (Share > Print).'
      );
    }
  };

  /**
   * Opens the receipt in a clean standalone browser tab/page.
   * Completely bypasses any iframe sandboxing on mobile iOS/Android Chrome, granting
   * native access to the OS Print Manager spooler.
   */
  const handleOpenInNewTab = () => {
    setPrintError(null);
    try {
      // 1. Cache to localStorage for cross-tab sharing (essential for large multi-invoice reports)
      try {
        localStorage.setItem(
          'su_standalone_receipt',
          JSON.stringify({ receipt, format: selectedFormat, timestamp: Date.now() })
        );
      } catch (e) {
        console.warn('localStorage error:', e);
      }

      // 2. Build URL with query parameter & direct hash payload when within safe URL size
      const encodedPayload = encodeURIComponent(JSON.stringify(receipt));
      const baseStandaloneUrl = `${window.location.origin}${window.location.pathname}?receipt_mode=standalone&format=${selectedFormat}`;
      const targetUrl =
        encodedPayload.length <= 14000
          ? `${baseStandaloneUrl}#receipt=${encodedPayload}`
          : `${baseStandaloneUrl}#source=local`;

      // 3. Open in new tab via anchor fallback cleanly (works well across mobile & desktop)
      const newWin = window.open(targetUrl, '_blank', 'noopener,noreferrer');
      if (!newWin) {
        const a = document.createElement('a');
        a.href = targetUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (err: any) {
      console.error('Failed to open standalone receipt tab:', err);
      setPrintError('Could not open new tab. Please allow popups or use "DOWNLOAD PDF".');
    }
  };

  /**
   * Generates and downloads a crisp PDF file directly to the device.
   * Works on all mobile and desktop devices without requiring print spooler access.
   */
  const handleDownloadPdf = async () => {
    setPrintError(null);
    setWhatsAppFallback(null);
    setIsDownloadingPdf(true);
    setPdfStatusMessage(t.receipts.generatingPdf);

    try {
      await downloadReceiptAsPdf({
        format: selectedFormat,
        receipt,
        elementId: 'su-active-printable-receipt',
        onProgress: (status) => setPdfStatusMessage(status),
      });

      setPdfStatusMessage(t.receipts.pdfDownloaded);
      setTimeout(() => setPdfStatusMessage(null), 3500);
    } catch (err: any) {
      console.error('PDF generation error:', err);
      setPrintError(err?.message || t.errors.unexpected);
      setPdfStatusMessage(null);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const formatPhoneForWhatsApp = (phone?: string): string => {
    const normalized = normalizeCustomerPhone(phone);
    if (normalized === 'N/A' || normalized.toLowerCase() === 'nil') return '';
    const digits = normalized.replace(/\D/g, '');
    if (digits.length < 7) return '';
    if (digits.startsWith('0') && digits.length === 11) {
      return `234${digits.slice(1)}`;
    }
    return digits;
  };

  const buildWhatsAppSummaryText = (): string => {
    if (receipt.receiptType === 'daily_purchase_report' && receipt.purchaseInvoices?.length) {
      const invCount = receipt.purchaseInvoices.length;
      const lines = [
        `*${shortCompany} — ${t.receipts.dailyPurchaseAudit}*`,
        `${t.common.date}: ${receipt.date || getNigerianTodayDate()}`,
        `${t.stockHistory.invoiceNo}: ${invCount}`,
        `${t.common.total}: ${formatNaira(receipt.amount)}`,
        '',
        `${shortCompany} (${shopAddress})`,
      ];
      return lines.join('\n');
    }

    if (isDebtReceiptData(receipt)) {
      const model = resolveSynchronizedDebtReceipt(receipt);
      const headerLabel =
        model.kind === 'debt_recovery'
          ? `*${shortCompany} — ${t.receipts.debtRecoveryReceipt}*`
          : `*${shortCompany} — ${t.receipts.debtReceipt}*`;
      const lines = [
        headerLabel,
        `${t.receipts.refNo}: #${model.shortRef}`,
        `${t.common.date}: ${model.date}`,
        `${t.receipts.customerName}: ${model.customerName}`,
        `${t.common.phone}: ${model.customerPhone}`,
        `${t.receipts.itemDescription}: ${model.descriptionText}`,
        `${t.receipts.originalDebt}: ${formatNaira(model.originalDebt)}`,
        `${t.receipts.paymentsMade}: ${formatNaira(model.paymentsMade)}`,
        `${t.receipts.outstandingBalance}: ${formatNaira(model.outstandingBalance)}`,
        `${t.stockHistory.paymentStatus}: ${translatePaymentStatus(t, model.paymentStatus)}`,
      ];
      if (model.kind === 'debt_recovery' && Math.abs(model.amountReceived - model.paymentsMade) > 0.009) {
        lines.splice(6, 0, `${t.receipts.amountReceivedNow}: ${formatNaira(model.amountReceived)}`);
      }
      lines.push('', `${shortCompany} (${shopAddress})`);
      return lines.join('\n');
    }

    const totals = resolveSaleInvoiceTotals(receipt);
    const lines = [
      `*${shortCompany} — ${t.receipts.officialReceipt}*`,
      `${t.receipts.receiptNo}: #${receipt.id.slice(0, 14)}`,
      `${t.common.date}: ${receipt.date || getNigerianTodayDate()}`,
      `${t.receipts.customerName}: ${receipt.customerName}`,
      `${t.common.phone}: ${normalizeCustomerPhone(receipt.customerPhone)}`,
    ];
    if (totals.discount > 0) {
      lines.push(`${t.common.subtotal}: ${formatNaira(totals.grossSubtotal)}`);
      lines.push(`${t.common.discount}: -${formatNaira(totals.discount)}`);
    }
    lines.push(
      `${t.common.total}: ${formatNaira(totals.netTotal)}`,
      `${t.common.amountPaid}: ${formatNaira(totals.amountPaid)}`,
      `${t.common.balanceDue}: ${formatNaira(totals.balanceDue)}`,
      '',
      `${shortCompany} (${shopAddress})`
    );
    return lines.join('\n');
  };

  const handleShareViaWhatsApp = async () => {
    setPrintError(null);
    setWhatsAppFallback(null);
    setIsSharingWhatsApp(true);
    setPdfStatusMessage('Preparing PDF receipt for WhatsApp...');

    try {
      const { blob, file, filename } = await generateReceiptPdfFile({
        format: selectedFormat,
        receipt,
        elementId: 'su-active-printable-receipt',
        onProgress: (status) => setPdfStatusMessage(status),
      });

      const summaryText = buildWhatsAppSummaryText();
      const shareTitle = `${shortCompany} Receipt - ${receipt.customerName}`;

      // Try native Web Share API with PDF file attachment (Android/iOS WhatsApp direct attachment)
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({
            title: shareTitle,
            text: summaryText,
            files: [file],
          });
          setPdfStatusMessage('Receipt PDF shared successfully!');
          setTimeout(() => setPdfStatusMessage(null), 3500);
          return;
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            setPdfStatusMessage(null);
            return;
          }
          // Fall through cleanly to PDF download + WhatsApp chat link if frame blocks navigator.share
          console.warn('navigator.share fell back to WhatsApp link + PDF download:', shareErr);
        }
      }

      // Desktop / fallback flow: download PDF and open customer's WhatsApp chat with summary
      triggerBlobDownload(blob, filename);

      const waPhone = formatPhoneForWhatsApp(receipt.customerPhone);
      const encodedText = encodeURIComponent(summaryText);
      const waUrl = waPhone
        ? `https://wa.me/${waPhone}?text=${encodedText}`
        : `https://wa.me/?text=${encodedText}`;

      setWhatsAppFallback({ url: waUrl, filename });
      setPdfStatusMessage(`PDF saved (${filename}). Opening WhatsApp to send...`);

      const link = document.createElement('a');
      link.href = waUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      console.error('WhatsApp share error:', err);
      setPrintError(err?.message || 'Could not prepare receipt PDF for WhatsApp.');
      setPdfStatusMessage(null);
    } finally {
      setIsSharingWhatsApp(false);
    }
  };

  const modalContent = (
    <div dir={dir} className="su-receipt-modal-root fixed inset-0 z-[70] bg-[#070B14]/88 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200 print:static print:inset-auto print:p-0 print:m-0 print:bg-white print:backdrop-blur-none print:block print:w-full print:h-auto print:overflow-visible">
      <div className="bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-4xl w-full h-[96dvh] sm:h-auto sm:max-h-[92vh] flex flex-col border border-amber-500/35 overflow-hidden animate-in fade-in zoom-in-95 duration-300 print:static print:max-w-none print:w-full print:max-h-none print:h-auto print:border-none print:shadow-none print:rounded-none print:overflow-visible print:bg-white print:text-black">
        {/* Modal Header & Navigation Bar */}
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-[#070B14] text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0 border-b border-amber-500/25 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold border border-amber-500/30 shrink-0">
              <Printer className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-xs sm:text-sm uppercase tracking-wide flex flex-wrap items-center gap-1.5">
                <span className="truncate">{t.common.appName} — {t.nav.receipts}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-amber-400/20 text-amber-300 rounded border border-amber-400/30 shrink-0">
                  58mm / A4
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                {t.stockHistory.receiptsSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 ms-auto">
            <button
              type="button"
              onClick={handleCopyReceiptId}
              className="px-2 py-1.5 text-[11px] sm:text-xs text-slate-300 hover:text-white hover:bg-[#111B38] rounded-lg transition-colors flex items-center gap-1 cursor-pointer font-mono border border-slate-700/60"
              title={t.receipts.copyReceiptId}
            >
              {copiedId ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-bold">{t.common.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span dir="ltr">#{receipt.id.slice(0, 8)}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-black text-[#070B14] bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-lg transition-all cursor-pointer shadow-md flex items-center gap-1"
              title={t.common.back}
            >
              <span>{t.common.back}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-[#111B38] flex items-center justify-center transition-colors cursor-pointer"
              title={t.common.close}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Format Switcher Tabs */}
        <div className="px-3 sm:px-5 py-2 bg-[#0B132B] border-b border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 bg-[#070B14] rounded-xl border border-amber-500/20 w-full sm:w-auto">
            {/* Option 1: 58MM POS THERMAL */}
            <button
              type="button"
              onClick={() => {
                setPrintError(null);
                setSelectedFormat('58mm');
              }}
              className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedFormat === '58mm'
                  ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-[#070B14] font-black shadow-md ring-1 ring-amber-300'
                  : 'text-slate-300 hover:text-white hover:bg-[#111B38]'
              }`}
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.receipts.format58mm}</span>
              {selectedFormat === '58mm' && (
                <Check className="w-3.5 h-3.5 text-[#070B14] stroke-[3] shrink-0" />
              )}
            </button>

            {/* Option 2: A4 PROFESSIONAL */}
            <button
              type="button"
              onClick={() => {
                setPrintError(null);
                setSelectedFormat('a4');
              }}
              className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                selectedFormat === 'a4'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black shadow-md ring-1 ring-amber-400/60'
                  : 'text-slate-300 hover:text-white hover:bg-[#111B38]'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.receipts.formatA4}</span>
              {selectedFormat === 'a4' && (
                <Check className="w-3.5 h-3.5 text-amber-300 stroke-[3] shrink-0" />
              )}
            </button>
          </div>

          <div className="text-[11px] text-slate-300 font-medium hidden md:block">
            {selectedFormat === '58mm' ? (
              <span className="flex items-center gap-1.5 text-amber-400 font-semibold">
                <Printer className="w-3.5 h-3.5" /> {t.receipts.modalTitle58mm}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-blue-300 font-semibold">
                <FileText className="w-3.5 h-3.5 text-amber-400" /> {t.receipts.modalTitleA4}
              </span>
            )}
          </div>
        </div>

        {/* Preview & Active Printable Document Area */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6 bg-slate-200/80 dark:bg-[#070B14]/85 print:p-0 print:m-0 print:overflow-visible print:bg-white">
          <div
            id="su-active-printable-receipt"
            className="su-active-printable-receipt flex flex-col items-center print:block print:w-full print:m-0 print:p-0"
          >
            {/* 58MM Format Content */}
            <div
              className={`w-full flex flex-col items-center ${
                selectedFormat === '58mm' ? 'block' : 'hidden print:hidden'
              }`}
            >
              <div className="mb-2 text-[11px] font-mono font-bold text-slate-600 dark:text-amber-300/90 uppercase tracking-wider print:hidden text-center">
                {t.receipts.modalTitle58mm}
              </div>
              <div className="max-w-full overflow-x-auto shadow-2xl rounded-sm border border-slate-300 bg-white print:overflow-visible print:border-none print:shadow-none print:m-0 print:p-0">
                <Thermal58mmReceipt
                  receipt={receipt}
                  shopAddress={shopAddress}
                  shopPhone={shopPhone}
                  shopEmail={shopEmail}
                  footerPolicy={footerPolicy}
                />
              </div>
            </div>

            {/* A4 Format Content */}
            <div
              className={`w-full flex flex-col items-center ${
                selectedFormat === 'a4' ? 'block' : 'hidden print:hidden'
              }`}
            >
              <div className="mb-2 text-[11px] font-mono font-bold text-slate-600 dark:text-amber-300/90 uppercase tracking-wider print:hidden text-center">
                {t.receipts.modalTitleA4}
              </div>
              <div className="w-full max-w-4xl overflow-x-auto shadow-2xl rounded-lg bg-white print:overflow-visible print:max-w-none print:border-none print:shadow-none print:m-0 print:p-0">
                <ProfessionalA4Receipt
                  receipt={receipt}
                  shopAddress={shopAddress}
                  shopPhone={shopPhone}
                  shopEmail={shopEmail}
                  footerPolicy={footerPolicy}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Error Notification Banner */}
        {printError && (
          <div className="mx-3 sm:mx-4 mt-2 mb-1 p-2.5 sm:p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs flex items-center justify-between gap-2 animate-in fade-in shrink-0 print:hidden">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{printError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintError(null)}
              className="text-slate-400 hover:text-white p-1 cursor-pointer"
              title={t.common.dismiss}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* PDF Status Message Banner */}
        {pdfStatusMessage && (
          <div className="mx-3 sm:mx-4 mt-2 mb-1 p-2.5 sm:p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs flex flex-wrap items-center justify-between gap-2 animate-in fade-in shrink-0 print:hidden">
            <div className="flex items-center gap-2">
              {isDownloadingPdf || isSharingWhatsApp ? (
                <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
              ) : (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span>{pdfStatusMessage}</span>
            </div>
            <div className="flex items-center gap-2">
              {whatsAppFallback && (
                <a
                  href={whatsAppFallback.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{t.receipts.shareWhatsApp}</span>
                </a>
              )}
              {!isDownloadingPdf && !isSharingWhatsApp && (
                <button
                  type="button"
                  onClick={() => {
                    setPdfStatusMessage(null);
                    setWhatsAppFallback(null);
                  }}
                  className="text-slate-400 hover:text-white p-1 cursor-pointer"
                  title={t.common.dismiss}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Action Footer Toolbar with Standalone, PDF, WhatsApp & Direct Print Options */}
        <div className="px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 bg-[#070B14] border-t border-amber-500/25 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 shrink-0 print:hidden">
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-black text-[#070B14] bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl transition-all cursor-pointer shadow-lg shadow-amber-500/25 flex items-center gap-1.5"
              title={t.common.back}
            >
              <span>{t.common.back}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-[#111B38] rounded-xl transition-colors cursor-pointer border border-slate-700"
            >
              {t.common.close}
            </button>
          </div>

          {/* ACTION BUTTONS GROUP - Clean 2-column grid on iPhone/Android, flex row on desktop */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* Button A: PRINT 58MM POS RECEIPT */}
            <button
              type="button"
              id="btn-print-58mm-receipt"
              disabled={selectedFormat !== '58mm'}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handlePrint('58mm');
              }}
              className={`px-3 sm:px-4 py-2.5 min-h-[42px] text-[11px] sm:text-xs font-black rounded-xl flex items-center justify-center gap-1.5 transition-all select-none sm:order-4 ${
                selectedFormat === '58mm'
                  ? 'text-[#070B14] bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-lg shadow-amber-500/25 ring-2 ring-amber-300/80 cursor-pointer active:scale-95'
                  : 'text-slate-500 bg-[#0B132B]/70 border border-slate-700/50 opacity-35 cursor-not-allowed shadow-none'
              }`}
            >
              <Printer className={`w-4 h-4 shrink-0 ${selectedFormat === '58mm' ? 'text-[#070B14]' : 'text-slate-600'}`} />
              <span>{t.receipts.printBtn} 58mm</span>
              {selectedFormat === '58mm' && (
                <span className="w-2 h-2 rounded-full bg-emerald-700 animate-pulse shrink-0" />
              )}
            </button>

            {/* Button B: PRINT A4 RECEIPT */}
            <button
              type="button"
              id="btn-print-a4-receipt"
              disabled={selectedFormat !== 'a4'}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handlePrint('a4');
              }}
              className={`px-3 sm:px-4 py-2.5 min-h-[42px] text-[11px] sm:text-xs font-black rounded-xl flex items-center justify-center gap-1.5 transition-all select-none sm:order-5 ${
                selectedFormat === 'a4'
                  ? 'text-white bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 shadow-lg shadow-blue-900/35 ring-2 ring-blue-400/80 cursor-pointer active:scale-95 border border-blue-400/30'
                  : 'text-slate-500 bg-[#0B132B]/70 border border-slate-700/50 opacity-35 cursor-not-allowed shadow-none'
              }`}
            >
              <FileText className={`w-4 h-4 shrink-0 ${selectedFormat === 'a4' ? 'text-amber-300' : 'text-slate-600'}`} />
              <span>{t.receipts.printBtn} A4</span>
              {selectedFormat === 'a4' && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              )}
            </button>

            {/* Button 2: DOWNLOAD PDF */}
            <button
              type="button"
              id="btn-download-receipt-pdf"
              disabled={isDownloadingPdf || isSharingWhatsApp}
              onClick={handleDownloadPdf}
              className="px-3 sm:px-3.5 py-2.5 min-h-[42px] text-[11px] sm:text-xs font-black text-white bg-[#111B38] hover:bg-[#1B284D] border border-amber-500/40 hover:border-amber-400 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed sm:order-2"
              title={t.receipts.downloadPdf}
            >
              {isDownloadingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                  <span>{t.receipts.generatingPdf}</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{t.receipts.downloadPdf}</span>
                </>
              )}
            </button>

            {/* Button 3: SHARE VIA WHATSAPP */}
            <button
              type="button"
              id="btn-share-receipt-whatsapp"
              disabled={isSharingWhatsApp || isDownloadingPdf}
              onClick={handleShareViaWhatsApp}
              className="px-3 sm:px-3.5 py-2.5 min-h-[42px] text-[11px] sm:text-xs font-black text-slate-950 bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed sm:order-3"
              title={t.receipts.shareWhatsApp}
            >
              {isSharingWhatsApp ? (
                <>
                  <Loader2 className="w-4 h-4 text-slate-950 animate-spin shrink-0" />
                  <span>{t.common.loading}</span>
                </>
              ) : (
                <>
                  <MessageCircle className="w-4 h-4 text-slate-950 shrink-0" />
                  <span>{t.receipts.shareWhatsApp}</span>
                </>
              )}
            </button>

            {/* Button 1: OPEN RECEIPT IN NEW TAB */}
            <button
              type="button"
              id="btn-open-receipt-new-tab"
              onClick={handleOpenInNewTab}
              className="col-span-2 sm:col-span-1 px-3 sm:px-3.5 py-2.5 min-h-[40px] text-[11px] sm:text-xs font-bold text-amber-300 bg-[#111B38] hover:bg-[#1B284D] hover:text-amber-200 border border-amber-500/30 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 sm:order-1"
              title={t.receipts.openNewTab}
            >
              <ExternalLink className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{t.receipts.openNewTab}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};
