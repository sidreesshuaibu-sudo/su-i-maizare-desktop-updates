import React, { useState, useEffect, useCallback } from 'react';
import { ReceiptData } from '../types';
import { useAppSettings } from '../context/TypographyContext';
import { useLanguage } from '../context/LanguageContext';
import { Thermal58mmReceipt, ProfessionalA4Receipt } from './ReceiptViews';
import { downloadReceiptAsPdf } from '../utils/pdfReceiptGenerator';
import { LanguageSelector } from './LanguageSelector';
import {
  Printer,
  FileText,
  Download,
  ArrowLeft,
  Check,
  AlertCircle,
  Copy,
  Store,
  RefreshCw
} from 'lucide-react';

interface StandaloneReceiptPageProps {
  receipt: ReceiptData;
  initialFormat?: '58mm' | 'a4';
  onBack?: () => void;
}

export const StandaloneReceiptPage: React.FC<StandaloneReceiptPageProps> = ({
  receipt,
  initialFormat = '58mm',
  onBack,
}) => {
  const { settings } = useAppSettings();
  const { t, dir } = useLanguage();
  const [format, setFormat] = useState<'58mm' | 'a4'>(initialFormat);
  const [copiedId, setCopiedId] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const applyPrintPageStyle = useCallback((activeFormat: '58mm' | 'a4') => {
    try {
      let styleTag = document.getElementById('su-dynamic-page-style') as HTMLStyleElement | null;
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'su-dynamic-page-style';
        document.head.appendChild(styleTag);
      }

      if (activeFormat === '58mm') {
        const thermalEl = document.querySelector(
          '#su-active-printable-receipt .su-receipt-58mm-content'
        ) as HTMLElement | null;
        const measuredPx = thermalEl ? Math.max(thermalEl.scrollHeight || 0, thermalEl.offsetHeight || 0) : 0;
        const estimatedHeightMm = measuredPx > 0 ? Math.ceil((measuredPx * 25.4) / 96) + 10 : 180;
        const pageHeightMm = estimatedHeightMm <= 290 ? Math.max(85, estimatedHeightMm) : 297;

        styleTag.textContent = `
          @page {
            size: 58mm ${pageHeightMm}mm !important;
            margin: 0mm !important;
          }
        `;
      } else {
        styleTag.textContent = `
          @page {
            size: A4 portrait !important;
            margin: 10mm !important;
          }
        `;
      }
    } catch (err) {
      console.warn('Could not inject standalone @page style:', err);
    }
  }, []);

  // Synchronize document title, body print attribute, dynamic @page sizing, and beforeprint hook
  useEffect(() => {
    document.title = `SU & I MAIZARE Receipt #${receipt.id} (${format.toUpperCase()})`;
    document.body.setAttribute('data-print-format', format);
    document.documentElement.setAttribute('data-print-format', format);
    applyPrintPageStyle(format);

    const handleBeforePrint = () => {
      document.body.setAttribute('data-print-format', format);
      document.documentElement.setAttribute('data-print-format', format);
      applyPrintPageStyle(format);
    };

    window.addEventListener('beforeprint', handleBeforePrint);

    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      document.body.removeAttribute('data-print-format');
      document.documentElement.removeAttribute('data-print-format');
      const styleTag = document.getElementById('su-dynamic-page-style');
      if (styleTag) styleTag.remove();
    };
  }, [receipt.id, format, applyPrintPageStyle]);

  const handleCopyId = () => {
    if (receipt.id) {
      navigator.clipboard?.writeText(receipt.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  /**
   * Executes printing synchronously from user click.
   * Running in a standalone top-level tab grants native OS Print Manager access on iOS & Android.
   */
  const handlePrint = () => {
    setErrorMessage(null);
    document.body.setAttribute('data-print-format', format);
    document.documentElement.setAttribute('data-print-format', format);
    applyPrintPageStyle(format);

    if (typeof window === 'undefined' || typeof window.print !== 'function') {
      setErrorMessage('Printing is not supported in this browser. Please tap "Archive PDF".');
      return;
    }

    try {
      try {
        window.focus();
      } catch (_) {}
      window.print();
    } catch (err: any) {
      console.error('Standalone window.print() failed:', err);
      setErrorMessage(
        err?.message
          ? `Print failed: ${err.message}. Please use "Archive PDF" below.`
          : 'Could not open print spooler. Please tap "Archive PDF" to save or print directly.'
      );
    }
  };

  /**
   * Generates a high-resolution PDF download using jsPDF and html-to-image.
   */
  const handleDownloadPdf = async () => {
    setErrorMessage(null);
    setIsDownloadingPdf(true);
    setPdfStatus(t.receipts.generatingPdf);

    try {
      await downloadReceiptAsPdf({
        format,
        receipt,
        elementId: 'su-active-printable-receipt',
        onProgress: (msg) => setPdfStatus(msg),
      });

      setPdfStatus(t.receipts.pdfDownloaded);
      setTimeout(() => setPdfStatus(null), 3500);
    } catch (err: any) {
      console.error('PDF generation error:', err);
      setErrorMessage(err?.message || t.errors.unexpected);
      setPdfStatus(null);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleReturn = () => {
    if (onBack) {
      onBack();
    } else if (window.opener && !window.opener.closed) {
      window.close();
    } else {
      window.location.href = window.location.origin + window.location.pathname;
    }
  };

  return (
    <div dir={dir} className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-[#070B14]">
      {/* 1. Top Control Bar (Hidden when printing via print:hidden) */}
      <header className="sticky top-0 z-50 bg-[#070B14]/95 border-b border-amber-500/25 backdrop-blur-md px-3 sm:px-6 py-3 sm:py-4 print:hidden shadow-2xl">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-5">
          {/* Brand & Receipt Identifier */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={handleReturn}
              className="p-2 sm:p-2.5 rounded-xl bg-[#0B132B] text-amber-400 hover:text-amber-300 hover:bg-[#111B38] transition-all cursor-pointer border border-amber-500/30 shrink-0"
              title={t.common.back}
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 rtl:rotate-180" />
            </button>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0B132B] text-amber-400 flex items-center justify-center font-bold shrink-0 border border-amber-500/30 shadow-inner">
              <Store className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-black text-sm sm:text-base tracking-tight text-white uppercase truncate">
                  {t.common.appName} — {t.receipts.printBtn}
                </h1>
                <span className="px-2 py-0.5 rounded text-[9px] font-black bg-amber-400 text-[#070B14] uppercase tracking-widest shrink-0">
                  {t.receipts.officialReceipt}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5 font-bold uppercase tracking-wider truncate">
                <span>{t.receipts.refNo}:</span>
                <span dir="ltr" className="text-amber-400 font-mono tracking-normal">#{receipt.id}</span>
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                  title={t.receipts.copyReceiptId}
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </p>
            </div>
          </div>

          {/* Format Switcher - responsive 2 columns on mobile */}
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 bg-[#0B132B] rounded-xl border border-amber-500/25 w-full md:w-auto shadow-inner">
            <button
              type="button"
              onClick={() => setFormat('58mm')}
              className={`px-3 sm:px-4 py-2 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                format === '58mm'
                  ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-[#070B14] shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>{t.receipts.format58mm}</span>
            </button>

            <button
              type="button"
              onClick={() => setFormat('a4')}
              className={`px-3 sm:px-4 py-2 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                format === 'a4'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm ring-1 ring-amber-400/50'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>{t.receipts.formatA4}</span>
            </button>
          </div>

          {/* Desktop Primary Action Buttons */}
          <div className="hidden sm:flex items-center gap-3">
            <LanguageSelector variant="compact" align="end" />
            <button
              type="button"
              onClick={handlePrint}
              className={`px-6 py-2.5 font-black text-xs uppercase tracking-wider rounded-xl shadow-xl transition-all active:scale-95 flex items-center gap-2 cursor-pointer ${
                format === '58mm'
                  ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-[#070B14] hover:from-amber-300 hover:to-amber-400'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border border-amber-400/40 hover:from-blue-500 hover:to-indigo-500'
              }`}
            >
              {format === '58mm' ? <Printer className="w-4 h-4" /> : <FileText className="w-4 h-4 text-amber-300" />}
              <span>{t.receipts.printBtn} ({format === '58mm' ? '58mm' : 'A4'})</span>
            </button>

            <button
              type="button"
              disabled={isDownloadingPdf}
              onClick={handleDownloadPdf}
              className="px-6 py-2.5 bg-[#0B132B] text-white font-black text-xs uppercase tracking-wider rounded-xl border border-amber-500/40 shadow-xl hover:bg-[#111B38] transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isDownloadingPdf ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
              ) : (
                <Download className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>{t.receipts.downloadPdf}</span>
            </button>
          </div>
        </div>

        {/* Status / Error Toast */}
        <div className="max-w-7xl mx-auto">
          {(pdfStatus || errorMessage) && (
            <div
              className={`mt-3 p-3 rounded-xl text-xs font-bold flex items-center gap-2 animate-in slide-in-from-top duration-300 ${
                errorMessage
                  ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              }`}
            >
              {errorMessage ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
              <span>{errorMessage || pdfStatus}</span>
            </div>
          )}
        </div>
      </header>

      {/* 2. Main Printable Container */}
      <main className="flex-1 p-3 sm:p-8 flex flex-col items-center justify-start print:p-0 print:m-0 print:block overflow-y-auto">
        <div
          id="su-active-printable-receipt"
          className="su-active-printable-receipt w-full flex flex-col items-center print:block print:w-full print:m-0 print:p-0"
        >
          {format === '58mm' ? (
            <div className="w-full flex flex-col items-center print:block">
              <div className="mb-3 text-[10px] font-bold text-amber-300/90 uppercase tracking-[0.2em] print:hidden text-center">
                {t.receipts.modalTitle58mm}
              </div>
              <div className="max-w-full overflow-x-auto shadow-2xl bg-white rounded-sm border border-slate-300 print:overflow-visible print:border-none print:shadow-none print:p-0">
                <Thermal58mmReceipt
                  receipt={receipt}
                  shopAddress={shopAddress}
                  shopPhone={shopPhone}
                  shopEmail={shopEmail}
                  footerPolicy={footerPolicy}
                />
              </div>
            </div>
          ) : (
            <div className="w-full flex flex-col items-center print:block">
              <div className="mb-3 text-[10px] font-bold text-amber-300/90 uppercase tracking-[0.2em] print:hidden text-center">
                {t.receipts.modalTitleA4}
              </div>
              <div className="w-full max-w-4xl overflow-x-auto shadow-2xl bg-white rounded-lg print:overflow-visible print:max-w-none print:shadow-none print:rounded-none">
                <ProfessionalA4Receipt
                  receipt={receipt}
                  shopAddress={shopAddress}
                  shopPhone={shopPhone}
                  shopEmail={shopEmail}
                  footerPolicy={footerPolicy}
                />
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 3. Mobile Sticky Footer (iPhone & Android responsive with safe area bottom padding) */}
      <footer className="sticky bottom-0 z-40 bg-[#070B14]/95 border-t border-amber-500/25 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden flex items-center gap-2 print:hidden backdrop-blur-md">
        <button
          type="button"
          onClick={handlePrint}
          className={`flex-1 py-3 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg flex items-center justify-center gap-1.5 ${
            format === '58mm'
              ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-[#070B14]'
              : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border border-amber-400/40'
          }`}
        >
          {format === '58mm' ? <Printer className="w-4 h-4" /> : <FileText className="w-4 h-4 text-amber-300" />}
          <span>{t.receipts.printBtn} ({format === '58mm' ? '58mm' : 'A4'})</span>
        </button>
        <button
          type="button"
          disabled={isDownloadingPdf}
          onClick={handleDownloadPdf}
          className="flex-1 py-3 bg-[#0B132B] text-white font-black text-xs uppercase tracking-wider rounded-xl border border-amber-500/40 flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {isDownloadingPdf ? (
            <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
          ) : (
            <Download className="w-4 h-4 text-amber-400" />
          )}
          <span>{t.receipts.downloadPdf}</span>
        </button>
      </footer>
    </div>
  );
};
