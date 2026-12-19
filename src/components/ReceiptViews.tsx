import React from 'react';
import { DailyPurchaseReportInvoice, ReceiptData } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { translatePaymentMethod, translatePaymentStatus } from '../i18n';
import {
  formatNaira,
  isDebtReceiptData,
  normalizeCustomerPhone,
  resolveSynchronizedDebtReceipt,
} from '../utils/debtReceiptSync';
import {
  ParsedInvoiceItem,
  parseSaleProductDetailsLines,
  resolveSaleInvoiceTotals,
} from '../utils/saleReceiptBuilder';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';
import {
  Building2,
  Calendar,
  User,
  Phone,
  MapPin,
  CreditCard,
  ShieldCheck,
  CheckCircle,
  FileText,
  AlertCircle,
  Package,
  Layers,
  Truck
} from 'lucide-react';

/**
 * Converts numbers into English words for professional A4 financial vouchers.
 */
export function numberToWords(amount: number): string {
  if (!amount || isNaN(amount) || amount <= 0) return 'Zero Naira Only';

  const units = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertChunk(num: number): string {
    let str = '';
    if (num >= 100) {
      str += units[Math.floor(num / 100)] + ' Hundred ';
      num %= 100;
    }
    if (num >= 20) {
      str += tens[Math.floor(num / 10)] + (num % 10 !== 0 ? '-' + units[num % 10] : '') + ' ';
    } else if (num > 0) {
      str += units[num] + ' ';
    }
    return str;
  }

  const integerPart = Math.floor(amount);
  const kobo = Math.round((amount - integerPart) * 100);

  if (integerPart === 0 && kobo > 0) {
    return `${kobo}/100 Kobo Only`;
  }

  let words = '';
  const billion = Math.floor(integerPart / 1_000_000_000);
  const million = Math.floor((integerPart % 1_000_000_000) / 1_000_000);
  const thousand = Math.floor((integerPart % 1_000_000) / 1_000);
  const remainder = integerPart % 1_000;

  if (billion > 0) words += convertChunk(billion) + 'Billion ';
  if (million > 0) words += convertChunk(million) + 'Million ';
  if (thousand > 0) words += convertChunk(thousand) + 'Thousand ';
  if (remainder > 0) words += convertChunk(remainder);

  words = words.trim() + ' Naira';
  if (kobo > 0) {
    words += ` and ${kobo}/100 Kobo`;
  }
  return words + ' Only';
}

export type { ParsedInvoiceItem };
export const parseProductDetailsLines = parseSaleProductDetailsLines;

interface ReceiptViewProps {
  receipt: ReceiptData;
  shopAddress?: string;
  shopPhone?: string;
  shopEmail?: string;
  footerPolicy?: string;
}

/**
 * Inline SU & I MAIZARE Crown Emblem SVG (mirrors /public/icon.svg)
 * Self-contained SVG avoids external asset loading / CORS tainting during PDF export.
 */
const MaizareLogoEmblem: React.FC<{ className?: string; monochrome?: boolean }> = ({
  className = 'w-14 h-14',
  monochrome = false,
}) => {
  if (monochrome) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 120"
        className={className}
        aria-label="SU & I MAIZARE Logo"
      >
        <rect x="2" y="2" width="116" height="116" rx="22" fill="#000000" />
        <rect x="7" y="7" width="106" height="106" rx="18" fill="none" stroke="#ffffff" strokeWidth="2.5" />
        <path d="M 30 78 L 30 38 L 48 60 L 60 40 L 72 60 L 90 38 L 90 78 Z" fill="#ffffff" />
        <rect x="30" y="84" width="60" height="7" rx="3.5" fill="#ffffff" />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 120"
      className={className}
      aria-label="SU & I MAIZARE Logo"
    >
      <rect x="0" y="0" width="120" height="120" rx="26" fill="#0B132B" />
      <rect x="5" y="5" width="110" height="110" rx="22" fill="none" stroke="#D4AF37" strokeWidth="3" />
      <path d="M 32 76 L 32 38 L 49 60 L 60 40 L 71 60 L 88 38 L 88 76 Z" fill="#FBBF24" />
      <rect x="32" y="83" width="56" height="7" rx="3.5" fill="#F59E0B" />
      <text
        x="60"
        y="104"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="900"
        fontSize="10"
        fill="#FBBF24"
        textAnchor="middle"
        letterSpacing="1"
      >
        MAIZARE
      </text>
    </svg>
  );
};

const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', 'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw',
  'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn', 'F': 'nnwnwwnnn',
  'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww',
  'O': 'wnnnwnnwn', 'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn',
  'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn', 'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw',
  'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn', 'Z': 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn',
};

function buildCode39Barcode(rawId: string): { bars: { x: number; w: number }[]; totalWidth: number } {
  const sanitized = (rawId || '0000')
    .slice(0, 12)
    .toUpperCase()
    .replace(/[^0-9A-Z\-. $/+%]/g, '-');
  const encodedChars = `*${sanitized}*`.split('');
  const quietZone = 8;
  let cursorX = quietZone;
  const bars: { x: number; w: number }[] = [];

  encodedChars.forEach((ch, idx) => {
    const pattern = CODE39_MAP[ch] || CODE39_MAP['-'];
    for (let i = 0; i < pattern.length; i++) {
      const width = pattern[i] === 'w' ? 2.2 : 1;
      if (i % 2 === 0) {
        bars.push({ x: cursorX, w: width });
      }
      cursorX += width;
    }
    if (idx < encodedChars.length - 1) {
      cursorX += 1;
    }
  });

  return { bars, totalWidth: cursorX + quietZone };
}

function computePurchasePaymentBreakdown(
  invoices: DailyPurchaseReportInvoice[]
): { method: string; count: number; total: number }[] {
  const map = new Map<string, { method: string; count: number; total: number }>();
  invoices.forEach((inv) => {
    const method = (inv.paymentMethod || 'Bank Transfer').trim() || 'Bank Transfer';
    const existing = map.get(method);
    if (existing) {
      existing.count += 1;
      existing.total += inv.invoiceTotal || 0;
    } else {
      map.set(method, { method, count: 1, total: inv.invoiceTotal || 0 });
    }
  });
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

/**
 * True 58mm Thermal POS Receipt layout.
 * Designed specifically for 58mm thermal roll paper (48-54mm printable width)
 * with readable >= 10px pure-black typography, crisp dividers, and zero truncation.
 */
export const Thermal58mmReceipt: React.FC<ReceiptViewProps> = ({
  receipt,
  shopAddress = 'K/Arewa, Hadejia, Jigawa State.',
  shopPhone = '08063585078',
  footerPolicy,
}) => {
  const { t, dir } = useLanguage();
  const effectiveFooterPolicy = footerPolicy || t.receipts.thankYouFooter;
  const displayDate = receipt.date || getNigerianTodayDate();
  const displayTime = receipt.time || '10:00 AM';

  const isDebt = isDebtReceiptData(receipt);
  const isDailyPurchaseReport =
    !isDebt &&
    (receipt.receiptType === 'daily_purchase_report' ||
      (Array.isArray(receipt.purchaseInvoices) && receipt.purchaseInvoices.length > 0));

  const isPurchase =
    !isDebt &&
    !isDailyPurchaseReport &&
    (receipt.receiptType === 'purchase' ||
      receipt.description?.toLowerCase().includes('purchase') ||
      receipt.description?.toLowerCase().includes('restock') ||
      receipt.source?.toLowerCase().includes('purchase') ||
      receipt.source?.toLowerCase().includes('supplier'));

  // 1. DAILY PURCHASE AUDIT REPORT (ALL SEPARATE INVOICES ON 58MM THERMAL ROLL)
  if (isDailyPurchaseReport && Array.isArray(receipt.purchaseInvoices)) {
    const invoices = receipt.purchaseInvoices;
    const totalUnits =
      receipt.totalUnitsCount ??
      invoices.reduce((sum, inv) => sum + inv.items.reduce((s, it) => s + (it.quantity || 0), 0), 0);
    const grandTotal = invoices.reduce((sum, inv) => sum + (inv.invoiceTotal || 0), 0);
    const paymentBreakdown = computePurchasePaymentBreakdown(invoices);
    const { bars: reportBars, totalWidth: reportBarcodeWidth } = buildCode39Barcode(receipt.id);

    return (
      <div
        dir={dir}
        className="su-receipt-58mm-content su-receipt-58mm-daily-report w-[58mm] max-w-[58mm] mx-auto bg-white px-[2.5mm] py-[2.5mm] font-mono text-[10.5px] leading-[1.35] select-text box-border"
        style={{ color: '#000000', opacity: 1 }}
      >
        {/* Header */}
        <div className="su-58mm-block text-center pb-[5px] border-b-2 border-black space-y-[2px]">
          <div className="flex justify-center mb-[3px]">
            <MaizareLogoEmblem className="w-[28px] h-[28px]" monochrome />
          </div>
          <div className="font-black text-[13px] tracking-tight uppercase leading-[1.15] text-black">
            SU &amp; I MAIZARE
          </div>
          <div className="font-black text-[10px] uppercase tracking-wide text-black leading-[1.2]">
            SU &amp; I NIGERIA LIMITED
          </div>
          <div className="text-[9.5px] font-semibold text-black leading-[1.25] break-words">
            {shopAddress}
          </div>
          <div dir="ltr" className="text-[9.5px] font-bold text-black leading-[1.2]">
            Tel: {shopPhone}
          </div>
          <div className="mt-[4px] py-[3px] px-[6px] bg-black text-white font-black text-[10.5px] uppercase tracking-wider inline-block">
            {t.receipts.dailyPurchaseAudit}
          </div>
        </div>

        {/* Report Summary Meta */}
        <div className="su-58mm-block py-[5px] border-b-2 border-dashed border-black space-y-[3px] text-[10px] text-black">
          <div className="flex justify-between items-baseline gap-1.5">
            <span className="font-bold uppercase">{t.common.date}:</span>
            <span dir="ltr" className="font-black">{displayDate}</span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5">
            <span className="font-bold uppercase">{t.common.time}:</span>
            <span dir="ltr" className="font-bold">{displayTime}</span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5">
            <span className="font-bold uppercase">{t.nav.invoices}:</span>
            <span dir="ltr" className="font-black">{invoices.length}</span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5">
            <span className="font-bold uppercase">{t.common.units}:</span>
            <span dir="ltr" className="font-black">{totalUnits.toLocaleString()}</span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5 pt-[3px] border-t border-dashed border-black text-[11px] font-black">
            <span>{t.common.total}:</span>
            <span dir="ltr">{formatNaira(grandTotal)}</span>
          </div>
        </div>

        {/* All Separate Invoices (Preserved Unmerged) */}
        <div className="divide-y-2 divide-dashed divide-black">
          {invoices.map((inv, invIdx) => (
            <div key={inv.invoiceNumber || invIdx} className="py-[6px] space-y-[4px]">
              {/* Invoice Header */}
              <div className="su-58mm-block space-y-[2px] pb-[3px] border-b border-black">
                <div className="flex flex-wrap justify-between items-baseline gap-x-1.5 text-[10.5px] font-black">
                  <span className="bg-black text-white px-[4px] py-[1px] text-[9.5px]">
                    INV #{invIdx + 1}/{invoices.length}
                  </span>
                  <span className="break-all">PO #{inv.invoiceNumber}</span>
                </div>
                <div className="text-[10.5px] font-black uppercase text-black break-words leading-[1.25]">
                  SUP: {inv.supplierName}
                </div>
                <div className="flex flex-wrap justify-between items-baseline gap-x-2 text-[9.5px] font-bold text-black">
                  <span>TIME: {inv.time}</span>
                  <span>PAY: {inv.paymentMethod}</span>
                </div>
              </div>

              {/* Invoice Items */}
              <div className="space-y-[4px]">
                {inv.items.map((it, itemIdx) => (
                  <div key={itemIdx} className="su-58mm-block space-y-[1px]">
                    <div className="text-[10.5px] font-bold text-black break-words leading-[1.25]">
                      {itemIdx + 1}. {it.name}
                      {it.colour ? ` (${it.colour})` : ''}
                      {it.sku ? ` [${it.sku}]` : ''}
                    </div>
                    <div className="flex justify-between items-baseline gap-1.5 text-[10px] font-mono text-black pl-[8px]">
                      <span className="font-semibold">
                        {it.quantity} {it.unit} × {formatNaira(it.unitPrice)}
                      </span>
                      <span className="font-black shrink-0">{formatNaira(it.total)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {inv.note && (
                <div className="su-58mm-block text-[9.5px] font-semibold italic text-black break-words pt-[1px]">
                  Note: {inv.note}
                </div>
              )}

              {/* Per-Invoice Subtotal */}
              <div className="su-58mm-block flex justify-between items-baseline gap-1.5 pt-[3px] border-t border-dotted border-black text-[10.5px] font-black">
                <span>INVOICE #{invIdx + 1} TOTAL:</span>
                <span className="shrink-0">{formatNaira(inv.invoiceTotal)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Payment Method Breakdown & Grand Total */}
        <div className="su-58mm-block pt-[6px] pb-[5px] border-t-2 border-b-2 border-black space-y-[3px] text-[10px]">
          <div className="font-black uppercase text-[10px] tracking-wide pb-[2px] border-b border-dashed border-black">
            {t.receipts.paymentChannel} ({invoices.length})
          </div>
          {paymentBreakdown.map((pm) => (
            <div key={pm.method} className="flex justify-between items-baseline gap-1.5 font-bold">
              <span className="break-words">
                {translatePaymentMethod(t, pm.method)} ({pm.count}):
              </span>
              <span dir="ltr" className="font-black shrink-0">{formatNaira(pm.total)}</span>
            </div>
          ))}
          <div className="flex justify-between items-baseline gap-1.5 font-bold pt-[3px] border-t border-dashed border-black">
            <span>{t.common.units}:</span>
            <span dir="ltr" className="font-black shrink-0">{totalUnits.toLocaleString()}</span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5 text-[12px] font-black pt-[3px] border-t border-black">
            <span>{t.common.total}:</span>
            <span dir="ltr" className="shrink-0">{formatNaira(grandTotal)}</span>
          </div>
        </div>

        {/* Barcode */}
        <div className="su-58mm-block text-center py-[5px]">
          <svg
            viewBox={`0 0 ${reportBarcodeWidth} 30`}
            className="w-full max-w-[52mm] h-[30px] mx-auto block bg-white"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            aria-label={`Barcode ${receipt.id}`}
          >
            <rect x={0} y={0} width={reportBarcodeWidth} height={30} fill="#ffffff" />
            {reportBars.map((bar, idx) => (
              <rect key={idx} x={bar.x} y={0} width={bar.w} height={30} fill="#000000" />
            ))}
          </svg>
          <div dir="ltr" className="text-[9px] font-mono font-bold tracking-wide text-black mt-[2px] break-all">
            *{receipt.id}*
          </div>
        </div>

        {/* Footer */}
        <div className="su-58mm-block text-center text-[9.5px] font-semibold pt-[4px] border-t border-dashed border-black text-black leading-[1.3]">
          <p>SU &amp; I MAIZARE • {t.receipts.dailyPurchaseAudit}</p>
        </div>
      </div>
    );
  }

  // 2. DEBT & DEBT RECOVERY RECEIPT (58MM THERMAL)
  if (isDebt) {
    const model = resolveSynchronizedDebtReceipt(receipt);
    const showRecoveryInstallmentLines =
      model.kind === 'debt_recovery' &&
      (Math.abs(model.debtBeforePayment - model.originalDebt) > 0.009 ||
        Math.abs(model.amountReceived - model.paymentsMade) > 0.009);
    const { bars: debtBars, totalWidth: debtBarcodeWidth } = buildCode39Barcode(model.id);

    return (
      <div
        dir={dir}
        className="su-receipt-58mm-content su-receipt-58mm-debt w-[58mm] max-w-[58mm] mx-auto bg-white px-[2.5mm] py-[2.5mm] font-mono text-[10.5px] leading-[1.35] select-text box-border"
        style={{ color: '#000000', opacity: 1 }}
      >
        {/* Business Header */}
        <div className="su-58mm-block text-center pb-[5px] border-b-2 border-black">
          <div className="flex justify-center mb-[3px]">
            <MaizareLogoEmblem className="w-[28px] h-[28px]" monochrome />
          </div>
          <div className="su-debt-title font-black tracking-tight uppercase text-black">
            SU &amp; I MAIZARE
          </div>
          <div className="text-[10px] font-black uppercase tracking-wide text-black leading-[1.2]">
            SU &amp; I NIGERIA LIMITED
          </div>
          <div className="text-[9.5px] font-semibold text-black leading-[1.25] mt-[2px] break-words">
            {shopAddress}
          </div>
          <div dir="ltr" className="text-[9.5px] font-bold text-black leading-[1.25]">
            Tel: {shopPhone}
          </div>
          <div className="mt-[4px] py-[2.5px] px-[6px] bg-black text-white font-black text-[10.5px] uppercase tracking-wider inline-block">
            {model.kind === 'debt_recovery' ? t.receipts.debtRecoveryReceipt : t.receipts.debtReceipt}
          </div>
        </div>

        {/* Receipt Ref, Date & Customer Info */}
        <div className="su-58mm-block py-[5px] border-b border-dashed border-black space-y-[3.5px] text-black leading-[1.3]">
          <div className="flex flex-wrap justify-between items-baseline gap-x-2 text-[10px] font-bold">
            <span dir="ltr" className="text-black">{t.receipts.refNo}: #{model.shortRef}</span>
            <span dir="ltr" className="text-black text-end">{model.date}</span>
          </div>
          <div>
            <div className="font-bold text-[9.5px] uppercase text-black">{t.receipts.customerName}:</div>
            <div className="font-black uppercase text-[11px] text-black break-words leading-[1.2]">
              {model.customerName}
            </div>
          </div>
          <div className="flex flex-wrap justify-between items-baseline gap-x-1.5 text-[10px]">
            <span className="font-bold uppercase text-black shrink-0">{t.common.phone}:</span>
            <span dir="ltr" className="font-bold text-black text-end break-words">{model.customerPhone}</span>
          </div>
          {model.kind === 'debt_recovery' && (
            <div className="flex flex-wrap justify-between items-baseline gap-x-1.5 text-[10px]">
              <span className="font-bold uppercase text-black shrink-0">{t.receipts.paymentChannel}:</span>
              <span className="font-black uppercase text-black text-end">{translatePaymentMethod(t, model.paymentMethod)}</span>
            </div>
          )}
          <div>
            <div className="font-bold text-[9.5px] uppercase text-black">{t.receipts.itemDescription}:</div>
            <div className="font-bold text-[10px] text-black break-words leading-[1.3]">
              {model.descriptionText}
            </div>
            {model.noteText && (
              <div className="text-[9.5px] font-semibold text-black break-words leading-[1.25] mt-[2px]">
                {t.common.note}: {model.noteText}
              </div>
            )}
          </div>
        </div>

        {/* Items section ONLY when NOT recorded without items */}
        {!model.isWithoutItems && model.productDetails && (
          <div className="su-58mm-block py-[5px] border-b border-dashed border-black text-black leading-[1.3]">
            <div className="font-black text-[9.5px] uppercase tracking-wider text-black">
              {t.receipts.itemDescription}:
            </div>
            <div className="text-[10px] font-bold text-black break-words mt-[2px]">
              {model.productDetails}
            </div>
          </div>
        )}

        {/* Synchronized Financial Summary */}
        <div className="su-58mm-block py-[5px] border-b-2 border-black space-y-[3.5px] text-black font-bold">
          {showRecoveryInstallmentLines && (
            <>
              <div className="flex justify-between items-baseline gap-1.5 text-[10px] leading-[1.25]">
                <span className="text-start text-black">{t.receipts.originalDebt}:</span>
                <span dir="ltr" className="font-mono font-bold text-end text-black shrink-0 whitespace-nowrap">
                  {formatNaira(model.debtBeforePayment)}
                </span>
              </div>
              <div className="flex justify-between items-baseline gap-1.5 text-[10px] leading-[1.25] pb-[3px] border-b border-dashed border-black">
                <span className="text-start text-black">{t.receipts.amountReceivedNow}:</span>
                <span dir="ltr" className="font-mono font-black text-end text-black shrink-0 whitespace-nowrap">
                  {formatNaira(model.amountReceived)}
                </span>
              </div>
            </>
          )}

          <div className="flex justify-between items-baseline gap-1.5 text-[10.5px] leading-[1.3]">
            <span className="text-start text-black">{t.receipts.originalDebt}:</span>
            <span dir="ltr" className="font-black font-mono text-end text-black shrink-0 whitespace-nowrap">
              {formatNaira(model.originalDebt)}
            </span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5 text-[10.5px] leading-[1.3]">
            <span className="text-start text-black">{t.receipts.paymentsMade}:</span>
            <span dir="ltr" className="font-black font-mono text-end text-black shrink-0 whitespace-nowrap">
              {formatNaira(model.paymentsMade)}
            </span>
          </div>
          <div className="su-debt-total flex justify-between items-baseline gap-1.5 font-black border-t border-black pt-[4px] mt-[3px]">
            <span className="text-start text-black">{t.receipts.outstandingBalance}:</span>
            <span dir="ltr" className="font-mono text-end text-black shrink-0 whitespace-nowrap">
              {formatNaira(model.outstandingBalance)}
            </span>
          </div>
          <div className="flex justify-between items-baseline gap-1.5 text-[10px] pt-[2px]">
            <span className="text-start text-black">{t.stockHistory.paymentStatus}:</span>
            <span className="font-black text-end text-black uppercase">{translatePaymentStatus(t, model.paymentStatus)}</span>
          </div>
        </div>

        {/* Barcode */}
        <div className="su-58mm-block text-center py-[5px]">
          <svg
            viewBox={`0 0 ${debtBarcodeWidth} 32`}
            className="w-full max-w-[52mm] h-[32px] mx-auto block bg-white"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            aria-label={`Barcode ${model.id}`}
          >
            <rect x={0} y={0} width={debtBarcodeWidth} height={32} fill="#ffffff" />
            {debtBars.map((bar, idx) => (
              <rect
                key={idx}
                x={bar.x}
                y={0}
                width={bar.w}
                height={32}
                fill="#000000"
              />
            ))}
          </svg>
          <div dir="ltr" className="text-[9.5px] font-mono font-bold tracking-wide text-black mt-[2px] leading-[1.2]">
            *{model.shortRef}*
          </div>
        </div>

        {/* Footer */}
        <div className="su-58mm-block text-center text-[9.5px] font-semibold pt-[4px] border-t border-dashed border-black text-black leading-[1.3]">
          <p>{effectiveFooterPolicy}</p>
        </div>
      </div>
    );
  }

  // 3. STANDARD SALE OR SINGLE PURCHASE ORDER RECEIPT (58MM THERMAL)
  const saleTotals = resolveSaleInvoiceTotals(receipt);
  const { bars: receiptBars, totalWidth: receiptBarcodeWidth } = buildCode39Barcode(receipt.id);

  return (
    <div
      dir={dir}
      className="su-receipt-58mm-content w-[58mm] max-w-[58mm] mx-auto bg-white px-[2.5mm] py-[2.5mm] font-mono text-[10.5px] leading-[1.35] select-text box-border"
      style={{ color: '#000000', opacity: 1 }}
    >
      {/* Header */}
      <div className="su-58mm-block text-center pb-[5px] border-b-2 border-black space-y-[2px]">
        <div className="flex justify-center mb-[3px]">
          <MaizareLogoEmblem className="w-[26px] h-[26px]" monochrome />
        </div>
        <div className="font-black text-[13px] tracking-tight uppercase leading-[1.15] text-black">
          SU &amp; I NIGERIA LTD
        </div>
        <div className="font-black text-[10.5px] uppercase tracking-wide text-black leading-[1.2]">
          MAIZARE K_AREWA
        </div>
        <div className="text-[9.5px] font-semibold text-black leading-[1.25] break-words">
          {shopAddress}
        </div>
        <div dir="ltr" className="text-[9.5px] text-black font-bold leading-[1.25]">
          Tel: {shopPhone}
        </div>
        <div className="mt-[4px] py-[2.5px] px-[6px] bg-black text-white font-black text-[10.5px] uppercase tracking-wider inline-block">
          {isPurchase ? t.receipts.purchaseVoucher : t.receipts.officialReceipt}
        </div>
      </div>

      {/* Customer / Supplier & Transaction Info */}
      <div className="su-58mm-block py-[5px] border-b border-dashed border-black space-y-[3.5px] text-[10px] text-black">
        <div className="flex flex-wrap justify-between items-baseline gap-x-2">
          <span dir="ltr" className="font-black break-all">#{receipt.id}</span>
          <span dir="ltr" className="font-bold shrink-0">{displayDate} {displayTime}</span>
        </div>
        <div className="flex flex-col">
          <span className="font-bold text-[9.5px] text-black uppercase">
            {isPurchase ? `${t.suppliersPurchase.supplierName}:` : `${t.receipts.customerName}:`}
          </span>
          <span className="font-black uppercase text-[11px] text-black break-words leading-[1.2]">
            {receipt.customerName}
          </span>
        </div>
        <div className="flex flex-wrap justify-between items-baseline gap-x-1.5">
          <span className="font-bold text-[9.5px] text-black uppercase shrink-0">{t.common.phone}:</span>
          <span dir="ltr" className="font-bold text-black text-end break-words">
            {normalizeCustomerPhone(receipt.customerPhone)}
          </span>
        </div>
        <div className="flex flex-wrap justify-between items-baseline gap-x-1.5">
          <span className="font-bold text-[9.5px] text-black uppercase shrink-0">{t.receipts.paymentChannel}:</span>
          <span className="font-black uppercase text-black text-end">{translatePaymentMethod(t, receipt.paymentMethod)}</span>
        </div>
        {(receipt.description || receipt.note) && (
          <div className="flex flex-col">
            <span className="font-bold text-[9.5px] text-black uppercase">{t.receipts.itemDescription}:</span>
            <span className="font-bold text-black break-words leading-[1.25]">
              {receipt.description || receipt.note}
            </span>
          </div>
        )}
      </div>

      {/* Itemized Particulars */}
      <div className="py-[5px] border-b border-dashed border-black text-[10.5px] text-black">
        <div className="su-58mm-block font-black text-[10px] uppercase tracking-wider mb-[4px]">
          {t.receipts.itemDescription} ({saleTotals.items.length}):
        </div>
        <div className="space-y-[5px]">
          {saleTotals.items.map((item, idx) => (
            <div key={idx} className="su-58mm-block space-y-[1px]">
              <div className="font-bold text-[10.5px] text-black break-words leading-[1.25]">
                {idx + 1}. {item.name}
              </div>
              <div className="flex justify-between items-baseline gap-1.5 text-[10px] font-mono text-black ps-[8px]">
                <span dir="ltr" className="font-semibold">
                  {item.quantity} {item.unit} × ₦{item.unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span dir="ltr" className="font-black shrink-0">
                  ₦{item.subtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          ))}
          {saleTotals.items.length === 0 && (
            <div className="su-58mm-block break-words font-bold">{receipt.note || receipt.description}</div>
          )}
        </div>
      </div>

      {/* Financial Summary */}
      <div className="su-58mm-block py-[5px] border-b-2 border-black space-y-[3px] text-[10.5px] text-black font-bold">
        {saleTotals.discount > 0 && (
          <>
            <div className="flex justify-between items-baseline gap-1.5">
              <span>{t.common.subtotal}:</span>
              <span dir="ltr" className="font-mono shrink-0">₦{saleTotals.grossSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between items-baseline gap-1.5">
              <span>{t.common.discount}:</span>
              <span dir="ltr" className="font-mono shrink-0">-₦{saleTotals.discount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </>
        )}
        <div className="flex justify-between items-baseline gap-1.5">
          <span>{t.common.total}:</span>
          <span dir="ltr" className="font-black font-mono shrink-0">₦{saleTotals.netTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between items-baseline gap-1.5">
          <span>{t.common.amountPaid}:</span>
          <span dir="ltr" className="font-black font-mono shrink-0">₦{saleTotals.amountPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between items-baseline gap-1.5 text-[12px] font-black border-t border-black pt-[4px] mt-[3px]">
          <span>{t.common.balanceDue}:</span>
          <span dir="ltr" className="font-mono shrink-0">₦{saleTotals.balanceDue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        {saleTotals.previousCustomerDebt > 0 && (
          <div className="border-t border-dashed border-black pt-[3px] mt-[3px] space-y-[2px] text-[9.5px]">
            <div className="flex justify-between items-baseline gap-1.5">
              <span>{t.receipts.originalDebt}:</span>
              <span dir="ltr" className="font-mono shrink-0">₦{saleTotals.previousCustomerDebt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between items-baseline gap-1.5 font-black">
              <span>{t.receipts.outstandingBalance}:</span>
              <span dir="ltr" className="font-mono shrink-0">₦{saleTotals.updatedCustomerDebt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
        )}
      </div>

      {/* Account Status Badge */}
      <div className="su-58mm-block text-center py-[5px] text-[10px] font-black uppercase text-black border-b border-dashed border-black">
        {saleTotals.isCleared ? `>>> ${t.customersDebt.cleared} <<<` : `>>> ${t.customersDebt.owing} <<<`}
      </div>

      {/* Note (if any and distinct from description) */}
      {receipt.note && receipt.note !== receipt.description && (
        <div className="su-58mm-block py-[4px] text-[9.5px] font-semibold text-black border-b border-dashed border-black break-words">
          {t.common.note}: {receipt.note}
        </div>
      )}

      {/* Barcode */}
      <div className="su-58mm-block text-center py-[5px]">
        <svg
          viewBox={`0 0 ${receiptBarcodeWidth} 30`}
          className="w-full max-w-[52mm] h-[30px] mx-auto block bg-white"
          preserveAspectRatio="none"
          shapeRendering="crispEdges"
          aria-label={`Barcode ${receipt.id}`}
        >
          <rect x={0} y={0} width={receiptBarcodeWidth} height={30} fill="#ffffff" />
          {receiptBars.map((bar, idx) => (
            <rect key={idx} x={bar.x} y={0} width={bar.w} height={30} fill="#000000" />
          ))}
        </svg>
        <div dir="ltr" className="text-[9px] font-mono font-bold tracking-wide text-black mt-[2px] break-all">
          *{receipt.id}*
        </div>
      </div>

      {/* Footer */}
      <div className="su-58mm-block text-center text-[9.5px] font-semibold pt-[4px] border-t border-dashed border-black text-black leading-[1.3]">
        <p>{effectiveFooterPolicy}</p>
      </div>
    </div>
  );
};

/**
 * Professional A4 Invoice and Financial Voucher.
 * Formatted with solid dark black/navy body text (#111827), 100% opacity, generous font sizing,
 * rich Deep Navy & Royal Gold accents, and complete support for both Sales and Purchases.
 */
export const ProfessionalA4Receipt: React.FC<ReceiptViewProps> = ({
  receipt,
  shopAddress = 'K/Arewa, Hadejia, Jigawa State, Nigeria.',
  shopPhone = '08063585078, 07080020071',
  footerPolicy,
}) => {
  const { t, dir } = useLanguage();
  const effectiveFooterPolicy = footerPolicy || t.receipts.thankYouFooter;
  const displayDate = receipt.date || getNigerianTodayDate();
  const displayTime = receipt.time || '10:00 AM';

  const isDebt = isDebtReceiptData(receipt);
  const isDailyPurchaseReport =
    !isDebt &&
    (receipt.receiptType === 'daily_purchase_report' ||
      (Array.isArray(receipt.purchaseInvoices) && receipt.purchaseInvoices.length > 0));

  const isPurchase =
    !isDebt &&
    !isDailyPurchaseReport &&
    (receipt.receiptType === 'purchase' ||
      receipt.description?.toLowerCase().includes('purchase') ||
      receipt.description?.toLowerCase().includes('restock') ||
      receipt.source?.toLowerCase().includes('purchase') ||
      receipt.source?.toLowerCase().includes('inward') ||
      receipt.source?.toLowerCase().includes('supplier'));

  // 1. DAILY PURCHASE AUDIT REPORT (A4 PROFESSIONAL LETTERHEAD WITH ALL SEPARATE INVOICES)
  if (isDailyPurchaseReport && Array.isArray(receipt.purchaseInvoices)) {
    const invoices = receipt.purchaseInvoices;
    const totalUnits =
      receipt.totalUnitsCount ??
      invoices.reduce((sum, inv) => sum + inv.items.reduce((s, it) => s + (it.quantity || 0), 0), 0);
    const grandTotal = invoices.reduce((sum, inv) => sum + (inv.invoiceTotal || 0), 0);
    const paymentBreakdown = computePurchasePaymentBreakdown(invoices);

    return (
      <div
        dir={dir}
        className="su-receipt-a4-content su-a4-daily-purchase-report w-full max-w-[210mm] mx-auto bg-white p-5 sm:p-7 md:p-8 font-sans select-text border-2 border-slate-300 shadow-none print:border-none print:shadow-none print:p-0 box-border"
        style={{
          color: '#111827',
          backgroundColor: '#FFFFFF',
          opacity: 1,
          boxSizing: 'border-box',
          fontFamily: dir === 'rtl' ? "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif" : "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        }}
      >
        {/* Top Navy & Gold Accent Bar */}
        <div
          className="h-2.5 w-full rounded-t-sm mb-4"
          style={{
            background: 'linear-gradient(to right, #0B192C 0%, #1E3E62 55%, #D4AF37 100%)',
          }}
        />

        {/* Header */}
        <div className="su-a4-header-row su-a4-block flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b-2 border-slate-300">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <MaizareLogoEmblem className="w-14 h-14 sm:w-16 sm:h-16 shadow-sm rounded-2xl shrink-0" />
            <div className="min-w-0 space-y-0.5">
              <h1
                className="text-xl sm:text-2xl font-black tracking-tight leading-tight uppercase"
                style={{ color: '#0B192C' }}
              >
                SU &amp; I NIGERIA LIMITED
              </h1>
              <div className="text-xs font-black uppercase tracking-wider" style={{ color: '#B45309' }}>
                MAIZARE K_AREWA • {t.receipts.dailyPurchaseAudit}
              </div>
              <div className="text-[12.5px] font-bold pt-1 flex flex-wrap items-center gap-x-3 gap-y-1" style={{ color: '#111827' }}>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: '#B45309' }} />
                  <span>{shopAddress}</span>
                </span>
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: '#B45309' }} />
                  <span dir="ltr" className="font-mono font-black">Tel: {shopPhone}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="su-a4-header-meta flex flex-col md:items-end text-start md:text-end shrink-0 space-y-1.5">
            <div
              className="inline-block px-3.5 py-1.5 rounded-lg font-black text-xs uppercase tracking-wider shadow-sm self-start md:self-end"
              style={{
                backgroundColor: '#0B192C',
                color: '#FBBF24',
                border: '1.5px solid #D4AF37',
              }}
            >
              {t.receipts.dailyPurchaseAudit}
            </div>
            <div className="text-[13px] font-mono font-bold" style={{ color: '#111827' }}>
              <span>{t.receipts.refNo}: </span>
              <span
                dir="ltr"
                className="font-black px-2 py-0.5 rounded bg-slate-100 border border-slate-300"
                style={{ color: '#0B192C' }}
              >
                #{receipt.id}
              </span>
            </div>
            <div className="text-[12.5px] font-bold flex items-center md:justify-end gap-1.5" style={{ color: '#111827' }}>
              <Calendar className="w-4 h-4 shrink-0" style={{ color: '#B45309' }} />
              <span dir="ltr">{displayDate} • {displayTime}</span>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="su-a4-debt-metrics su-a4-block grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
          <div className="p-3.5 rounded-xl border-2 border-slate-300" style={{ backgroundColor: '#F8FAFC' }}>
            <span className="text-[11px] font-black uppercase tracking-wider block" style={{ color: '#111827' }}>
              {t.nav.invoices}
            </span>
            <span dir="ltr" className="text-lg font-black font-mono block mt-0.5" style={{ color: '#0B192C' }}>
              {invoices.length}
            </span>
          </div>
          <div className="p-3.5 rounded-xl border-2" style={{ backgroundColor: '#ECFDF5', borderColor: '#34D399' }}>
            <span className="text-[11px] font-black uppercase tracking-wider block" style={{ color: '#065F46' }}>
              {t.common.units}
            </span>
            <span dir="ltr" className="text-lg font-black font-mono block mt-0.5" style={{ color: '#065F46' }}>
              {totalUnits.toLocaleString()}
            </span>
          </div>
          <div className="p-3.5 rounded-xl border-2" style={{ backgroundColor: '#0B192C', borderColor: '#D4AF37' }}>
            <span className="text-[11px] font-black uppercase tracking-wider block" style={{ color: '#FBBF24' }}>
              {t.common.total}
            </span>
            <span dir="ltr" className="text-lg font-black font-mono block mt-0.5" style={{ color: '#FFFFFF' }}>
              {formatNaira(grandTotal)}
            </span>
          </div>
        </div>

        {/* All Separate Invoices (Preserved Unmerged) */}
        <div className="space-y-4">
          {invoices.map((inv, invIdx) => (
            <div
              key={inv.invoiceNumber || invIdx}
              className="border-2 border-slate-300 rounded-xl overflow-hidden print:overflow-visible shadow-xs"
            >
              {/* Invoice Header */}
              <div
                className="su-a4-block px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className="px-2 py-0.5 rounded text-[11px] font-mono font-black shrink-0"
                    style={{ backgroundColor: '#1E3E62', color: '#FBBF24', border: '1px solid #D4AF37' }}
                  >
                    INVOICE {invIdx + 1} / {invoices.length}
                  </span>
                  <span className="font-mono font-black text-xs text-white break-all">
                    PO #{inv.invoiceNumber}
                  </span>
                  <span className="text-xs font-bold text-slate-200">
                    • Supplier: <strong className="text-white">{inv.supplierName}</strong>
                  </span>
                  <span className="text-[11px] font-mono text-slate-300">
                    • {inv.time}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className="px-2 py-0.5 rounded text-[11px] font-black uppercase"
                    style={{ backgroundColor: '#1E3E62', color: '#FDE68A' }}
                  >
                    {inv.paymentMethod}
                  </span>
                  <span className="font-mono font-black text-sm" style={{ color: '#FBBF24' }}>
                    {formatNaira(inv.invoiceTotal)}
                  </span>
                </div>
              </div>

              {/* Invoice Line Items Table */}
              <div className="w-full overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[540px] sm:min-w-0 text-start text-[12.5px] border-collapse table-fixed">
                  <thead>
                    <tr
                      className="font-black uppercase tracking-wider border-b border-slate-300"
                      style={{ backgroundColor: '#1E3E62', color: '#FFFFFF' }}
                    >
                      <th className="py-2 px-2 text-center w-[6%] text-[11px]">#</th>
                      <th className="py-2 px-3 text-start w-[42%] text-[11px]">{t.receipts.itemDescription}</th>
                      <th className="py-2 px-2 text-end w-[11%] text-[11px]">{t.common.qty}</th>
                      <th className="py-2 px-2 text-center w-[11%] text-[11px]">{t.common.unit}</th>
                      <th className="py-2 px-2.5 text-end w-[15%] text-[11px]">{t.common.unitPrice}</th>
                      <th className="py-2 px-2.5 text-end w-[15%] text-[11px]">{t.common.total}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {inv.items.map((it, itemIdx) => (
                      <tr
                        key={itemIdx}
                        className={`${itemIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50'} break-inside-avoid`}
                        style={{ color: '#111827' }}
                      >
                        <td className="py-2 px-2 text-center font-bold">{itemIdx + 1}</td>
                        <td className="py-2 px-3 font-bold break-words" style={{ color: '#0B192C' }}>
                          {it.name}
                          {it.colour ? ` (${it.colour})` : ''}
                          {it.sku && (
                            <span dir="ltr" className="text-[10.5px] font-mono ms-1.5" style={{ color: '#475569' }}>
                              [SKU: {it.sku}]
                            </span>
                          )}
                        </td>
                        <td dir="ltr" className="py-2 px-2 text-end font-mono font-black whitespace-nowrap">
                          {it.quantity}
                        </td>
                        <td className="py-2 px-2 text-center font-bold uppercase text-[11px]">
                          {it.unit}
                        </td>
                        <td dir="ltr" className="py-2 px-2.5 text-end font-mono font-bold whitespace-nowrap">
                          {formatNaira(it.unitPrice)}
                        </td>
                        <td dir="ltr" className="py-2 px-2.5 text-end font-mono font-black whitespace-nowrap" style={{ color: '#0B192C' }}>
                          {formatNaira(it.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    {inv.note && (
                      <tr style={{ backgroundColor: '#FFFBEB' }}>
                        <td colSpan={6} className="py-1.5 px-3 text-[11.5px] font-semibold italic" style={{ color: '#78350F' }}>
                          {t.common.note}: {inv.note}
                        </td>
                      </tr>
                    )}
                    <tr className="border-t-2 border-slate-300" style={{ backgroundColor: '#F1F5F9' }}>
                      <td colSpan={5} className="py-2 px-3 text-end font-black uppercase text-xs" style={{ color: '#0B192C' }}>
                        #{invIdx + 1} ({inv.invoiceNumber}) {t.common.subtotal} ({translatePaymentMethod(t, inv.paymentMethod)})
                      </td>
                      <td dir="ltr" className="py-2 px-2.5 text-end font-mono font-black text-[13.5px] whitespace-nowrap" style={{ color: '#0B192C' }}>
                        {formatNaira(inv.invoiceTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ))}
        </div>

        {/* Daily Audit Grand Total & Payment Channel Breakdown */}
        <div className="su-a4-summary-grid su-a4-block grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch my-4 break-inside-avoid">
          <div className="su-a4-summary-left md:col-span-6 p-3.5 rounded-xl border-2 border-slate-300 space-y-2" style={{ backgroundColor: '#F8FAFC' }}>
            <div className="text-xs font-black uppercase tracking-wider" style={{ color: '#0B192C' }}>
              {t.profitLoss.paymentChannelBreakdown}
            </div>
            <div className="space-y-1.5 text-[12.5px]">
              {paymentBreakdown.map((pm) => (
                <div key={pm.method} className="flex justify-between items-baseline gap-2 border-b border-slate-200 pb-1 last:border-b-0 last:pb-0">
                  <span className="font-bold" style={{ color: '#111827' }}>
                    {translatePaymentMethod(t, pm.method)} ({pm.count})
                  </span>
                  <span dir="ltr" className="font-mono font-black whitespace-nowrap" style={{ color: '#0B192C' }}>
                    {formatNaira(pm.total)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="su-a4-summary-right md:col-span-6 p-4 rounded-xl border-2 flex flex-col justify-between space-y-2" style={{ backgroundColor: '#0B192C', borderColor: '#D4AF37' }}>
            <div className="space-y-1.5">
              <div className="flex justify-between items-baseline text-xs font-bold" style={{ color: '#E2E8F0' }}>
                <span>{t.nav.invoices}:</span>
                <span dir="ltr" className="font-mono font-black text-white">{invoices.length}</span>
              </div>
              <div className="flex justify-between items-baseline text-xs font-bold" style={{ color: '#E2E8F0' }}>
                <span>{t.common.units}:</span>
                <span dir="ltr" className="font-mono font-black text-white">{totalUnits.toLocaleString()}</span>
              </div>
            </div>
            <div className="flex justify-between items-baseline gap-2 pt-2 border-t border-amber-400/40">
              <span className="text-xs font-black uppercase tracking-wider" style={{ color: '#FBBF24' }}>
                {t.common.total}:
              </span>
              <span dir="ltr" className="text-xl font-mono font-black whitespace-nowrap" style={{ color: '#FFFFFF' }}>
                {formatNaira(grandTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* Audit Signatories & Stamp */}
        <div className="su-a4-sig-grid su-a4-block grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t-2 border-slate-300 items-end break-inside-avoid">
          <div>
            <div className="h-9 border-b-2 border-dashed border-slate-500 flex items-end pb-1 text-[12.5px] font-black" style={{ color: '#0B192C' }}>
              SU &amp; I MAIZARE
            </div>
            <div className="text-xs font-bold pt-1" style={{ color: '#111827' }}>
              {t.receipts.authorizedSignature}
            </div>
          </div>
          <div>
            <div className="h-9 border-b-2 border-dashed border-slate-500 flex items-end pb-1 text-[12.5px] font-black" style={{ color: '#0B192C' }}>
              SU &amp; I NIGERIA LIMITED
            </div>
            <div className="text-xs font-bold pt-1" style={{ color: '#111827' }}>
              {t.receipts.verifiedStamp}
            </div>
          </div>
          <div className="su-a4-sig-stamp flex flex-col items-start sm:items-end">
            <div
              className="w-44 h-16 rounded-xl flex flex-col items-center justify-center p-2 text-center"
              style={{ border: '2px dashed #B45309', backgroundColor: '#FFFBEB' }}
            >
              <span className="text-xs font-black uppercase" style={{ color: '#0B192C' }}>SU &amp; I MAIZARE</span>
              <span className="text-[10px] font-black uppercase mt-0.5" style={{ color: '#B45309' }}>★ {t.receipts.dailyPurchaseAudit} ★</span>
              <span dir="ltr" className="text-[10px] font-mono font-bold mt-0.5" style={{ color: '#111827' }}>{displayDate}</span>
            </div>
          </div>
        </div>

        <div className="su-a4-block mt-4 pt-2.5 border-t-2 border-slate-300 text-center text-xs font-mono font-bold" style={{ color: '#111827' }}>
          SU &amp; I NIGERIA LIMITED – MAIZARE K_AREWA • <span dir="ltr">#{receipt.id}</span>
        </div>
      </div>
    );
  }

  if (isDebt) {
    const model = resolveSynchronizedDebtReceipt(receipt);
    const showRecoveryInstallmentLines =
      model.kind === 'debt_recovery' &&
      (Math.abs(model.debtBeforePayment - model.originalDebt) > 0.009 ||
        Math.abs(model.amountReceived - model.paymentsMade) > 0.009);

    const statusBadgeStyle = model.isCleared
      ? { backgroundColor: '#D1FAE5', color: '#065F46', border: '1.5px solid #10B981' }
      : model.paymentsMade > 0.009
      ? { backgroundColor: '#DBEAFE', color: '#1E40AF', border: '1.5px solid #3B82F6' }
      : { backgroundColor: '#FEF3C7', color: '#92400E', border: '1.5px solid #F59E0B' };

    return (
      <div
        dir={dir}
        className="su-receipt-a4-content su-a4-debt-receipt w-full max-w-[210mm] mx-auto bg-white p-4 sm:p-6 font-sans select-text border-2 border-slate-300 shadow-none print:border-none print:shadow-none print:p-0 box-border"
        style={{
          color: '#111827',
          backgroundColor: '#FFFFFF',
          opacity: 1,
          boxSizing: 'border-box',
          fontFamily: dir === 'rtl' ? "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif" : "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        }}
      >
        {/* 1. Top Navy Blue & Royal Gold Accent Bar */}
        <div
          className="h-2.5 w-full rounded-t-sm mb-3.5"
          style={{
            background: 'linear-gradient(to right, #0B192C 0%, #1E3E62 55%, #D4AF37 100%)',
          }}
        />

        {/* 2. Header: Business Logo & Info on Left, Official Debt Receipt Meta on Right */}
        <div className="su-a4-header-row su-a4-block grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 pb-3.5 border-b-2 border-slate-300">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="shrink-0">
              <MaizareLogoEmblem className="w-14 h-14 sm:w-16 sm:h-16 shadow-sm rounded-2xl" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h1
                className="text-xl sm:text-[24px] font-black tracking-tight leading-tight uppercase break-words"
                style={{ color: '#0B192C' }}
              >
                SU &amp; I MAIZARE
              </h1>
              <div
                className="text-xs font-black uppercase tracking-wider leading-snug break-words"
                style={{ color: '#B45309' }}
              >
                SU &amp; I NIGERIA LIMITED • MAIZARE K_AREWA
              </div>
              <div
                className="text-[12.5px] font-bold pt-1 flex flex-col gap-1 leading-snug"
                style={{ color: '#111827' }}
              >
                <div className="flex items-start gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: '#B45309' }} />
                  <span className="font-bold break-words [overflow-wrap:anywhere]">{shopAddress}</span>
                </div>
                <div className="flex items-start gap-1.5 min-w-0">
                  <Phone className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: '#B45309' }} />
                  <span dir="ltr" className="font-mono font-black break-words">
                    {shopPhone.startsWith('Tel:') ? shopPhone : `Tel: ${shopPhone}`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Badge & Reference Meta */}
          <div className="su-a4-header-meta flex flex-col items-start sm:items-end text-start sm:text-end gap-1.5 min-w-0 w-full sm:w-auto">
            <div
              className="inline-block max-w-full px-3 py-1.5 rounded-lg font-black text-[11px] uppercase tracking-wider leading-tight shadow-xs break-words"
              style={{
                backgroundColor: '#0B192C',
                color: '#FBBF24',
                border: '1.5px solid #D4AF37',
              }}
            >
              {model.kind === 'debt_recovery' ? t.receipts.debtRecoveryReceipt : t.receipts.debtReceipt}
            </div>

            <div className="flex flex-wrap items-center sm:justify-end gap-1.5 text-[12.5px] font-mono font-bold leading-snug" style={{ color: '#111827' }}>
              <span>{t.receipts.refNo}:</span>
              <span
                dir="ltr"
                className="font-black px-2 py-0.5 rounded bg-slate-100 border border-slate-300 select-all break-all"
                style={{ color: '#0B192C' }}
              >
                #{model.shortRef}
              </span>
            </div>

            <div
              className="text-[12.5px] font-bold flex items-center sm:justify-end gap-1.5 leading-snug"
              style={{ color: '#111827' }}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: '#B45309' }} />
              <span>{t.common.date}: <span dir="ltr">{model.date}</span></span>
            </div>

            <div className="pt-0.5">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-black uppercase leading-tight"
                style={statusBadgeStyle}
              >
                {model.isCleared ? (
                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{t.common.status}: {translatePaymentStatus(t, model.paymentStatus)}</span>
              </span>
            </div>
          </div>
        </div>

        {/* 3. Customer Information & Debt Statement Details */}
        <div className="su-a4-info-grid su-a4-block grid grid-cols-1 sm:grid-cols-2 gap-3.5 my-3.5 items-stretch break-inside-avoid">
          {/* Customer Information */}
          <div className="border-2 border-slate-300 rounded-xl overflow-hidden shadow-xs flex flex-col min-w-0 box-border">
            <div
              className="px-3.5 py-2.5 text-xs font-black uppercase tracking-wider flex flex-wrap items-center justify-between gap-2"
              style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 shrink-0" style={{ color: '#FBBF24' }} />
                <span>{t.customersDebt.customerName}</span>
              </span>
              <span
                dir="ltr"
                className="text-[11px] font-mono font-bold px-2 py-0.5 rounded shrink-0"
                style={{ backgroundColor: '#1E3E62', color: '#FBBF24' }}
              >
                #{model.shortCustomerId}
              </span>
            </div>
            <div className="p-3.5 flex-1 space-y-2 text-[12.5px] leading-snug" style={{ backgroundColor: '#F8FAFC' }}>
              <div className="grid grid-cols-[minmax(96px,auto)_minmax(0,1fr)] items-start gap-x-3 border-b border-slate-300 pb-1.5">
                <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.receipts.customerName}:</span>
                <span className="font-black text-end break-words [overflow-wrap:anywhere] min-w-0" style={{ color: '#0B192C' }}>
                  {model.customerName}
                </span>
              </div>
              <div className="grid grid-cols-[minmax(96px,auto)_minmax(0,1fr)] items-start gap-x-3 border-b border-slate-300 pb-1.5">
                <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.common.phone}:</span>
                <span dir="ltr" className="font-mono font-black text-end break-words [overflow-wrap:anywhere] min-w-0" style={{ color: '#111827' }}>
                  {model.customerPhone}
                </span>
              </div>
              <div className="grid grid-cols-[minmax(96px,auto)_minmax(0,1fr)] items-start gap-x-3 pt-0.5">
                <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.common.address}:</span>
                <span className="font-bold text-end break-words [overflow-wrap:anywhere] min-w-0" style={{ color: '#111827' }}>
                  {model.customerAddress}
                </span>
              </div>
            </div>
          </div>

          {/* Debt Statement Details */}
          <div className="border-2 border-slate-300 rounded-xl overflow-hidden shadow-xs flex flex-col min-w-0 box-border">
            <div
              className="px-3.5 py-2.5 text-xs font-black uppercase tracking-wider flex flex-wrap items-center justify-between gap-2"
              style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 shrink-0" style={{ color: '#FBBF24' }} />
                <span>{t.customersDebt.debtTitle}</span>
              </span>
              <span
                className="text-[11px] font-mono font-bold px-2 py-0.5 rounded shrink-0"
                style={{ backgroundColor: '#1E3E62', color: '#FBBF24' }}
              >
                {t.receipts.verifiedStamp}
              </span>
            </div>
            <div className="p-3.5 flex-1 space-y-2 text-[12.5px] leading-snug" style={{ backgroundColor: '#F8FAFC' }}>
              <div className="grid grid-cols-[minmax(100px,auto)_minmax(0,1fr)] items-start gap-x-3 border-b border-slate-300 pb-1.5">
                <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.receipts.itemDescription}:</span>
                <span className="font-black text-end break-words [overflow-wrap:anywhere] min-w-0" style={{ color: '#0B192C' }}>
                  {model.descriptionText}
                </span>
              </div>
              <div className="grid grid-cols-[minmax(100px,auto)_minmax(0,1fr)] items-start gap-x-3 border-b border-slate-300 pb-1.5">
                <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.common.date}:</span>
                <span dir="ltr" className="font-mono font-black text-end break-words min-w-0" style={{ color: '#111827' }}>
                  {model.date}
                </span>
              </div>
              {model.kind === 'debt_recovery' && (
                <div className="grid grid-cols-[minmax(100px,auto)_minmax(0,1fr)] items-start gap-x-3 border-b border-slate-300 pb-1.5">
                  <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.receipts.paymentChannel}:</span>
                  <span className="font-black uppercase text-end break-words min-w-0" style={{ color: '#0B192C' }}>
                    {translatePaymentMethod(t, model.paymentMethod)}
                  </span>
                </div>
              )}
              <div className={`grid grid-cols-[minmax(100px,auto)_minmax(0,1fr)] items-center gap-x-3 ${model.noteText ? 'border-b border-slate-300 pb-1.5' : ''}`}>
                <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.stockHistory.paymentStatus}:</span>
                <div className="flex justify-end min-w-0">
                  <span
                    className="font-black uppercase px-2 py-0.5 rounded text-[11px] leading-tight"
                    style={statusBadgeStyle}
                  >
                    {translatePaymentStatus(t, model.paymentStatus)}
                  </span>
                </div>
              </div>
              {model.noteText && (
                <div className="grid grid-cols-[minmax(100px,auto)_minmax(0,1fr)] items-start gap-x-3 pt-0.5">
                  <span className="font-bold whitespace-nowrap" style={{ color: '#111827' }}>{t.common.note}:</span>
                  <span className="font-semibold text-end break-words [overflow-wrap:anywhere] min-w-0" style={{ color: '#111827' }}>
                    {model.noteText}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 4. Financial Summary (Separate Ledger Sub-heading Bar + 3 Metric Cards) */}
        <div className="su-a4-block border-2 border-slate-400 rounded-xl overflow-hidden mb-3.5 shadow-xs break-inside-avoid">
          {/* Primary Section Title */}
          <div
            className="px-4 py-2.5 text-xs font-black uppercase tracking-wider flex items-center gap-2"
            style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
          >
            <CreditCard className="w-4 h-4 shrink-0" style={{ color: '#FBBF24' }} />
            <span>{model.kind === 'debt_recovery' ? t.receipts.debtRecoveryReceipt : t.receipts.debtReceipt}</span>
          </div>

          {/* Dedicated Sub-heading Strip for Ledger Type (Never overlaps section title) */}
          <div
            className="px-4 py-1.5 text-[11px] font-black uppercase tracking-widest border-b border-amber-400/50 flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: '#1E3E62', color: '#FBBF24' }}
          >
            <span>
              {model.kind === 'debt_recovery' ? t.receipts.debtRecoveryReceipt : t.receipts.debtReceipt}
            </span>
            <span className="font-mono font-bold text-[10.5px]" style={{ color: '#FDE68A' }}>
              {t.receipts.verifiedStamp}
            </span>
          </div>

          <div className="p-3.5 space-y-3 bg-white">
            {/* Only display recorded item details if explicitly recorded WITH items */}
            {!model.isWithoutItems && model.productDetails && (
              <div
                className="p-3 rounded-xl border border-slate-300"
                style={{ backgroundColor: '#F8FAFC' }}
              >
                <div className="text-[11px] font-black uppercase tracking-wider" style={{ color: '#111827' }}>
                  {t.receipts.itemDescription}
                </div>
                <div className="text-[13px] font-bold mt-1 leading-snug break-words [overflow-wrap:anywhere]" style={{ color: '#0B192C' }}>
                  {model.productDetails}
                </div>
              </div>
            )}

            {/* Recovery Installment Strip when cumulative totals differ from this payment */}
            {showRecoveryInstallmentLines && (
              <div
                className="p-3 rounded-xl border border-amber-300 flex flex-wrap items-center justify-between gap-2.5 text-[12.5px] leading-snug"
                style={{ backgroundColor: '#FFFBEB' }}
              >
                <div className="min-w-0">
                  <span className="font-bold uppercase" style={{ color: '#92400E' }}>{t.receipts.originalDebt}: </span>
                  <span dir="ltr" className="font-mono font-black whitespace-nowrap" style={{ color: '#0B192C' }}>
                    {formatNaira(model.debtBeforePayment)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="font-bold uppercase" style={{ color: '#065F46' }}>{t.receipts.amountReceivedNow}: </span>
                  <span dir="ltr" className="font-mono font-black whitespace-nowrap" style={{ color: '#065F46' }}>
                    {formatNaira(model.amountReceived)}
                  </span>
                </div>
              </div>
            )}

            {/* Clear Synchronized Financial Grid */}
            <div className="su-a4-debt-metrics grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div
                className="p-3.5 rounded-xl border-2 border-slate-300 min-w-0 box-border flex flex-col justify-between gap-1"
                style={{ backgroundColor: '#F8FAFC' }}
              >
                <span className="text-[11px] font-black uppercase tracking-wider block leading-tight" style={{ color: '#111827' }}>
                  {t.receipts.originalDebt}
                </span>
                <span dir="ltr" className="text-base sm:text-lg font-black font-mono block leading-tight break-words [overflow-wrap:anywhere]" style={{ color: '#0B192C' }}>
                  {formatNaira(model.originalDebt)}
                </span>
              </div>

              <div
                className="p-3.5 rounded-xl border-2 min-w-0 box-border flex flex-col justify-between gap-1"
                style={{ backgroundColor: '#ECFDF5', borderColor: '#34D399' }}
              >
                <span className="text-[11px] font-black uppercase tracking-wider block leading-tight" style={{ color: '#065F46' }}>
                  {t.receipts.paymentsMade}
                </span>
                <span dir="ltr" className="text-base sm:text-lg font-black font-mono block leading-tight break-words [overflow-wrap:anywhere]" style={{ color: '#065F46' }}>
                  {formatNaira(model.paymentsMade)}
                </span>
              </div>

              <div
                className="p-3.5 rounded-xl border-2 min-w-0 box-border flex flex-col justify-between gap-1"
                style={{
                  backgroundColor: model.isCleared ? '#D1FAE5' : '#0B192C',
                  borderColor: model.isCleared ? '#10B981' : '#D4AF37',
                }}
              >
                <span
                  className="text-[11px] font-black uppercase tracking-wider block leading-tight"
                  style={{ color: model.isCleared ? '#065F46' : '#FBBF24' }}
                >
                  {t.receipts.outstandingBalance}
                </span>
                <span
                  dir="ltr"
                  className="text-base sm:text-lg font-black font-mono block leading-tight break-words [overflow-wrap:anywhere]"
                  style={{ color: model.isCleared ? '#065F46' : '#FFFFFF' }}
                >
                  {formatNaira(model.outstandingBalance)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 5. Amount in Words & Verified Ledger Statement */}
        <div className="su-a4-summary-grid su-a4-debt-summary-grid su-a4-block grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch mb-3.5 break-inside-avoid">
          <div
            className="su-a4-summary-left min-w-0 p-3.5 rounded-xl border-2 border-slate-300 box-border flex flex-col gap-1.5"
            style={{ backgroundColor: '#F8FAFC' }}
          >
            <span className="text-[11px] font-black uppercase tracking-wider block leading-tight" style={{ color: '#111827' }}>
              {t.receipts.amountInWords}:
            </span>
            <div dir="ltr" className="text-[13px] font-black italic leading-relaxed break-words [overflow-wrap:anywhere]" style={{ color: '#0B192C' }}>
              {numberToWords(model.isCleared ? model.originalDebt : model.outstandingBalance)}
            </div>
          </div>

          <div
            className="su-a4-summary-right min-w-0 p-3.5 rounded-xl border-2 border-amber-300 box-border flex flex-col gap-1.5"
            style={{ backgroundColor: '#FFFBEB', color: '#78350F' }}
          >
            <div className="font-black text-[12.5px] flex items-center gap-1.5 leading-snug" style={{ color: '#92400E' }}>
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: '#B45309' }} />
              <span>{t.receipts.verifiedStamp}</span>
            </div>
            <p className="text-[12.5px] font-bold leading-relaxed break-words [overflow-wrap:anywhere]" style={{ color: '#78350F' }}>
              SU &amp; I MAIZARE • <span dir="ltr">#{model.shortRef}</span>
            </p>
          </div>
        </div>

        {/* 6. Signatures & Official Stamp */}
        <div className="su-a4-sig-grid su-a4-block grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3.5 border-t-2 border-slate-300 items-end break-inside-avoid">
          <div className="min-w-0 flex flex-col">
            <div
              className="min-h-[38px] border-b-2 border-dashed border-slate-500 flex items-end pb-1.5 text-[12.5px] font-black leading-snug break-words [overflow-wrap:anywhere]"
              style={{ color: '#0B192C' }}
            >
              {model.customerName}
            </div>
            <div className="text-xs font-bold pt-1.5 leading-snug" style={{ color: '#111827' }}>
              {t.receipts.customerSignature}
            </div>
          </div>

          <div className="min-w-0 flex flex-col">
            <div
              className="min-h-[38px] border-b-2 border-dashed border-slate-500 flex items-end pb-1.5 text-[12.5px] font-black leading-snug break-words"
              style={{ color: '#0B192C' }}
            >
              SU &amp; I MAIZARE
            </div>
            <div className="text-xs font-bold pt-1.5 leading-snug" style={{ color: '#111827' }}>
              {t.receipts.authorizedSignature}
            </div>
          </div>

          <div className="su-a4-sig-stamp min-w-0 flex flex-col items-start sm:items-end">
            <div
              className="w-full max-w-[205px] rounded-xl flex flex-col items-center justify-center px-3 py-2 text-center shadow-xs gap-1 box-border"
              style={{
                border: '2px dashed #B45309',
                backgroundColor: '#FFFBEB',
              }}
            >
              <span className="text-[11.5px] font-black uppercase tracking-wider leading-tight break-words" style={{ color: '#0B192C' }}>
                SU &amp; I MAIZARE
              </span>
              <span className="text-[9.5px] font-black uppercase leading-tight break-words" style={{ color: '#B45309' }}>
                ★ {model.kind === 'debt_recovery' ? t.receipts.debtRecoveryReceipt : t.receipts.debtReceipt} ★
              </span>
              <span dir="ltr" className="text-[10px] font-mono font-bold leading-tight pt-0.5" style={{ color: '#111827' }}>
                {model.date}
              </span>
            </div>
          </div>
        </div>

        {/* 7. Footer */}
        <div className="su-a4-block mt-3.5 pt-2.5 border-t-2 border-slate-300 text-center space-y-1">
          <p className="text-xs font-bold leading-snug break-words" style={{ color: '#111827' }}>
            {effectiveFooterPolicy}
          </p>
          <p className="text-xs font-mono font-bold leading-snug break-words" style={{ color: '#111827' }}>
            SU &amp; I MAIZARE • SU &amp; I NIGERIA LIMITED • <span dir="ltr">#{model.shortRef}</span>
          </p>
        </div>
      </div>
    );
  }

  const saleTotals = resolveSaleInvoiceTotals(receipt);
  const {
    items: parsedItems,
    grossSubtotal,
    discount,
    netTotal,
    amountPaid,
    balanceDue,
    isCleared,
    previousCustomerDebt,
    updatedCustomerDebt,
  } = saleTotals;

  return (
    <div
      dir={dir}
      className="su-receipt-a4-content w-full max-w-[210mm] mx-auto bg-white p-5 sm:p-7 md:p-8 font-sans select-text border-2 border-slate-300 shadow-none print:border-none print:shadow-none print:p-0"
      style={{
        color: '#111827',
        backgroundColor: '#FFFFFF',
        opacity: 1,
        fontFamily: dir === 'rtl' ? "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif" : "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* 1. Top Navy & Gold Accent Stripe */}
      <div
        className="h-2.5 w-full rounded-t-sm mb-4"
        style={{
          background: 'linear-gradient(to right, #0B192C 0%, #1E3E62 50%, #D4AF37 100%)',
        }}
      />

      {/* 2. Header Letterhead */}
      <div className="su-a4-header-row su-a4-block flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b-2 border-slate-300">
        <div className="flex items-start gap-3.5 md:gap-4 min-w-0 flex-1">
          <div
            className="w-16 h-16 md:w-18 md:h-18 rounded-2xl flex items-center justify-center shrink-0 shadow-md"
            style={{
              backgroundColor: '#0B192C',
              color: '#D4AF37',
              border: '2.5px solid #D4AF37',
            }}
          >
            {isPurchase ? (
              <Package className="w-9 h-9 stroke-[2.2]" />
            ) : (
              <Building2 className="w-9 h-9 stroke-[2.2]" />
            )}
          </div>
          <div className="min-w-0">
            <h1
              className="text-2xl md:text-[26px] font-black tracking-tight leading-tight uppercase"
              style={{ color: '#0B192C' }}
            >
              SU &amp; I NIGERIA LIMITED
            </h1>
            <div
              className="text-xs md:text-[13px] font-black uppercase tracking-wider mt-0.5"
              style={{ color: '#B45309' }}
            >
              MAIZARE K_AREWA
            </div>
            <div
              className="text-[13px] md:text-[13.5px] font-bold mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"
              style={{ color: '#111827' }}
            >
              <span className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#B45309] shrink-0" />
                <span className="font-extrabold">{shopAddress}</span>
              </span>
              <span className="text-slate-400">•</span>
              <span className="flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-[#B45309] shrink-0" />
                <span dir="ltr" className="font-mono font-black">{shopPhone.startsWith('Tel:') ? shopPhone : `Tel: ${shopPhone}`}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right Header Metadata Banner */}
        <div className="su-a4-header-meta flex flex-col md:items-end text-start md:text-end shrink-0 space-y-1.5">
          <div
            className="inline-block px-3.5 py-1.5 rounded-lg font-black text-xs md:text-[13px] uppercase tracking-wider shadow-sm self-start md:self-end"
            style={{
              backgroundColor: '#0B192C',
              color: '#FBBF24',
              border: '1.5px solid #D4AF37',
            }}
          >
            {isPurchase ? t.receipts.purchaseVoucher : t.receipts.officialInvoice}
          </div>

          <div className="text-[13px] md:text-sm font-mono font-bold" style={{ color: '#111827' }}>
            <span>{t.stockHistory.invoiceNo}: </span>
            <span
              dir="ltr"
              className="font-black px-2.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-sm select-all"
              style={{ color: '#0B192C' }}
            >
              #{receipt.id}
            </span>
          </div>

          <div
            className="text-[13px] font-bold flex items-center md:justify-end gap-1.5"
            style={{ color: '#111827' }}
          >
            <Calendar className="w-4 h-4 text-[#B45309]" />
            <span dir="ltr">{displayDate} • {displayTime}</span>
          </div>

          <div className="pt-0.5">
            {isCleared ? (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-black uppercase shadow-xs"
                style={{
                  backgroundColor: '#D1FAE5',
                  color: '#065F46',
                  border: '1.5px solid #10B981',
                }}
              >
                <CheckCircle className="w-4 h-4 text-[#065F46]" />
                <span>{t.customersDebt.cleared}</span>
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-black uppercase shadow-xs"
                style={{
                  backgroundColor: '#FEF3C7',
                  color: '#92400E',
                  border: '1.5px solid #F59E0B',
                }}
              >
                <AlertCircle className="w-4 h-4 text-[#B45309]" />
                <span>{t.customersDebt.owing}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. Two-Column Structured Information Cards */}
      <div className="su-a4-info-grid su-a4-block grid grid-cols-1 md:grid-cols-2 gap-4 my-4 break-inside-avoid">
        {/* Left Information Card: Customer or Supplier Particulars */}
        <div className="border-2 border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div
            className="px-4 py-2.5 text-xs md:text-[13px] font-black uppercase tracking-wider flex items-center justify-between gap-2"
            style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
          >
            <span className="flex items-center gap-2 min-w-0">
              {isPurchase ? (
                <>
                  <Truck className="w-4 h-4 text-[#FBBF24] shrink-0" />
                  <span>{t.suppliersPurchase.supplierName}</span>
                </>
              ) : (
                <>
                  <User className="w-4 h-4 text-[#FBBF24] shrink-0" />
                  <span>{t.receipts.billedTo}</span>
                </>
              )}
            </span>
            <span
              dir="ltr"
              className="text-xs font-mono font-bold px-2 py-0.5 rounded shrink-0"
              style={{ backgroundColor: '#1E3E62', color: '#FBBF24' }}
            >
              #{(receipt.customerId || 'WALK-IN').slice(0, 10)}
            </span>
          </div>
          <div className="p-4 space-y-2 text-[13px]" style={{ backgroundColor: '#F8FAFC' }}>
            <div className="flex justify-between items-baseline gap-3 border-b border-slate-300 pb-1.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {isPurchase ? `${t.suppliersPurchase.supplierName}:` : `${t.receipts.customerName}:`}
              </span>
              <span
                className="font-black text-[13.5px] text-end break-words min-w-0"
                style={{ color: '#0B192C' }}
              >
                {receipt.customerName || t.common.walkInCustomer}
              </span>
            </div>

            <div className="flex justify-between items-baseline gap-3 border-b border-slate-300 pb-1.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.receipts.refNo}:
              </span>
              <span dir="ltr" className="font-mono font-black text-end break-all min-w-0 select-all" style={{ color: '#111827' }}>
                {receipt.customerId || 'WALK-IN'}
              </span>
            </div>

            <div className="flex justify-between items-baseline gap-3 border-b border-slate-300 pb-1.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.common.phone}:
              </span>
              <span dir="ltr" className="font-mono font-bold text-[13px] text-end break-words min-w-0" style={{ color: '#111827' }}>
                {normalizeCustomerPhone(receipt.customerPhone)}
              </span>
            </div>

            <div className="flex justify-between items-baseline gap-3 pt-0.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.common.address}:
              </span>
              <span
                className="font-extrabold text-end break-words min-w-0"
                style={{ color: '#111827' }}
              >
                {receipt.customerAddress || 'Hadejia, Jigawa State, Nigeria'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Information Card: Transaction & Settlement Details */}
        <div className="border-2 border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div
            className="px-4 py-2.5 text-xs md:text-[13px] font-black uppercase tracking-wider flex items-center justify-between gap-2"
            style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <CreditCard className="w-4 h-4 text-[#FBBF24] shrink-0" />
              <span>{t.receipts.paymentChannel}</span>
            </span>
            <span
              className="text-xs font-mono font-bold px-2 py-0.5 rounded shrink-0"
              style={{ backgroundColor: '#1E3E62', color: '#FBBF24' }}
            >
              {t.receipts.verifiedStamp}
            </span>
          </div>
          <div className="p-4 space-y-2 text-[13px]" style={{ backgroundColor: '#F8FAFC' }}>
            <div className="flex justify-between items-baseline gap-3 border-b border-slate-300 pb-1.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.receipts.itemDescription}:
              </span>
              <span className="font-black uppercase text-[13px] text-end break-words min-w-0" style={{ color: '#0B192C' }}>
                {receipt.description}
              </span>
            </div>

            <div className="flex justify-between items-center gap-3 border-b border-slate-300 pb-1.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.receipts.paymentChannel}:
              </span>
              <span
                className="font-black px-2.5 py-0.5 rounded uppercase border text-xs shrink-0"
                style={{
                  backgroundColor: '#D1FAE5',
                  color: '#065F46',
                  borderColor: '#10B981',
                }}
              >
                {translatePaymentMethod(t, receipt.paymentMethod)}
              </span>
            </div>

            <div className="flex justify-between items-baseline gap-3 border-b border-slate-300 pb-1.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.common.status}:
              </span>
              <span className="font-bold text-end break-words min-w-0" style={{ color: '#111827' }}>
                {receipt.source || (isPurchase ? t.nav.purchases : t.nav.salesHistory)}
              </span>
            </div>

            <div className="flex justify-between items-baseline gap-3 pt-0.5">
              <span className="font-bold shrink-0" style={{ color: '#111827' }}>
                {t.stockHistory.paymentStatus}:
              </span>
              <span className="font-black text-end break-words min-w-0" style={{ color: isCleared ? '#065F46' : '#B45309' }}>
                {isCleared ? t.customersDebt.cleared : t.customersDebt.owing}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Product Particulars & Itemized Table */}
      <div className="border-2 border-slate-400 rounded-xl overflow-hidden print:overflow-visible mb-4 shadow-xs">
        <div
          className="su-a4-block px-4 py-2.5 text-xs md:text-[13px] font-black uppercase tracking-wider flex items-center justify-between"
          style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
        >
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#FBBF24]" />
            <span>{t.receipts.itemDescription}</span>
          </div>
          <span className="text-xs md:text-[13px] font-extrabold text-[#FBBF24]">
            {parsedItems.length}
          </span>
        </div>

        <div className="w-full overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[540px] sm:min-w-0 text-start text-[13px] border-collapse table-fixed">
          <thead>
            <tr
              className="font-black uppercase tracking-wider border-b-2 border-slate-400"
              style={{ backgroundColor: '#1E3E62', color: '#FFFFFF' }}
            >
              <th className="py-2.5 px-2 text-center w-[5%] text-xs">#</th>
              <th className="py-2.5 px-3 text-start w-[39%] text-xs">{t.receipts.itemDescription}</th>
              <th className="py-2.5 px-2 text-end w-[10%] text-xs">{t.common.qty}</th>
              <th className="py-2.5 px-2 text-center w-[10%] text-xs">{t.common.unit}</th>
              <th className="py-2.5 px-2.5 text-end w-[18%] text-xs">{t.common.unitPrice}</th>
              <th className="py-2.5 px-2.5 text-end w-[18%] text-xs">{t.common.subtotal}</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-slate-300 bg-white">
            {parsedItems.map((item, index) => (
              <tr
                key={index}
                className={`${index % 2 === 0 ? 'bg-white' : 'bg-slate-50'} break-inside-avoid`}
                style={{ color: '#111827' }}
              >
                <td className="py-2.5 px-2 text-center font-black text-[13px]" style={{ color: '#111827' }}>
                  {index + 1}
                </td>
                <td className="py-2.5 px-3">
                  <div className="font-extrabold text-[13.5px] leading-snug break-words" style={{ color: '#0B192C' }}>
                    {item.name}
                  </div>
                </td>
                <td dir="ltr" className="py-2.5 px-2 text-end font-mono font-black text-[13px] whitespace-nowrap" style={{ color: '#111827' }}>
                  {item.quantity}
                </td>
                <td className="py-2.5 px-2 text-center font-bold text-xs uppercase break-words" style={{ color: '#111827' }}>
                  {item.unit}
                </td>
                <td dir="ltr" className="py-2.5 px-2.5 text-end font-mono font-black text-[13px] whitespace-nowrap" style={{ color: '#111827' }}>
                  ₦{item.unitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td dir="ltr" className="py-2.5 px-2.5 text-end font-mono font-black text-[13.5px] whitespace-nowrap" style={{ color: '#0B192C' }}>
                  ₦{item.subtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {/* Gross Subtotal Row */}
            <tr
              className="border-t-2 border-slate-400 break-inside-avoid"
              style={{ backgroundColor: '#F1F5F9', color: '#111827' }}
            >
              <td
                colSpan={5}
                className="py-2.5 px-3 text-end font-black uppercase text-[13px]"
                style={{ color: '#111827' }}
              >
                {t.common.subtotal}
              </td>
              <td
                dir="ltr"
                className="py-2.5 px-2.5 text-end font-mono font-black text-sm whitespace-nowrap"
                style={{ color: '#0B192C' }}
              >
                ₦{grossSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </td>
            </tr>

            {/* Discount Row (if any) */}
            {discount > 0 && (
              <tr className="break-inside-avoid" style={{ backgroundColor: '#FFFBEB', color: '#B45309' }}>
                <td
                  colSpan={5}
                  className="py-2 px-3 text-end font-black uppercase text-[13px]"
                  style={{ color: '#B45309' }}
                >
                  {t.common.discount}
                </td>
                <td
                  dir="ltr"
                  className="py-2 px-2.5 text-end font-mono font-black text-sm whitespace-nowrap"
                  style={{ color: '#B45309' }}
                >
                  -₦{discount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
              </tr>
            )}

            {/* Net Total Amount Row */}
            <tr
              className="border-t-2 border-slate-500 break-inside-avoid"
              style={{ backgroundColor: '#0B192C', color: '#FFFFFF' }}
            >
              <td
                colSpan={5}
                className="py-3 px-3 text-end font-black uppercase text-[13px] md:text-sm tracking-wider"
              >
                {t.common.total}
              </td>
              <td
                dir="ltr"
                className="py-3 px-2.5 text-end font-mono font-black text-base md:text-lg whitespace-nowrap"
                style={{ color: '#FBBF24' }}
              >
                ₦{netTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </td>
            </tr>
          </tfoot>
        </table>
        </div>
      </div>

      {/* 5. Amount in Words & Executive Ledger Box */}
      <div className="su-a4-summary-grid su-a4-block grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch mb-4 break-inside-avoid">
        {/* Left Column: Words & Audit Verification */}
        <div className="su-a4-summary-left md:col-span-6 space-y-3 flex flex-col justify-between">
          {/* Amount in Words Card */}
          <div
            className="p-3.5 rounded-xl border-2 border-slate-300"
            style={{ backgroundColor: '#F8FAFC' }}
          >
            <span
              className="text-xs font-black uppercase tracking-wider block"
              style={{ color: '#111827' }}
            >
              {t.receipts.amountInWords}:
            </span>
            <div
              dir="ltr"
              className="text-[13.5px] font-black italic mt-1 leading-snug break-words"
              style={{ color: '#0B192C' }}
            >
              {numberToWords(amountPaid)}
            </div>
          </div>

          {/* Audit Verification Note */}
          <div
            className="p-3.5 rounded-xl border-2 border-amber-300 text-[12.5px] space-y-1"
            style={{ backgroundColor: '#FFFBEB', color: '#78350F' }}
          >
            <div className="font-black flex items-center gap-1.5" style={{ color: '#92400E' }}>
              <ShieldCheck className="w-4 h-4 text-[#B45309] shrink-0" />
              <span>{t.receipts.verifiedStamp}</span>
            </div>
            <p className="text-[12.5px] font-bold leading-snug" style={{ color: '#78350F' }}>
              SU &amp; I NIGERIA LIMITED • <span dir="ltr">#{receipt.id}</span>
            </p>
          </div>
        </div>

        {/* Right Column: Financial Calculation Totals Box */}
        <div
          className="su-a4-summary-right md:col-span-6 border-2 border-slate-400 rounded-xl overflow-hidden p-4 space-y-2.5 shadow-sm flex flex-col justify-between"
          style={{ backgroundColor: '#FFFFFF' }}
        >
          <div className="space-y-2">
            <div className="flex justify-between items-baseline gap-3 text-[13px] font-bold" style={{ color: '#111827' }}>
              <span className="shrink-0">{t.common.subtotal}:</span>
              <span dir="ltr" className="font-mono font-black text-sm text-end whitespace-nowrap" style={{ color: '#0B192C' }}>
                ₦{grossSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            {discount > 0 && (
              <div className="flex justify-between items-baseline gap-3 text-[13px] font-bold" style={{ color: '#B45309' }}>
                <span className="shrink-0">{t.common.discount}:</span>
                <span dir="ltr" className="font-mono font-black text-sm text-end whitespace-nowrap" style={{ color: '#B45309' }}>
                  - ₦{discount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}

            <div className="flex justify-between items-baseline gap-3 text-[13px] font-black border-t border-slate-200 pt-1.5" style={{ color: '#0B192C' }}>
              <span className="shrink-0">{t.common.total}:</span>
              <span dir="ltr" className="font-mono font-black text-sm text-end whitespace-nowrap" style={{ color: '#0B192C' }}>
                ₦{netTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            <div
              className="flex justify-between items-baseline gap-3 text-[13px] font-black border-t-2 border-slate-300 pt-2"
              style={{ color: '#065F46' }}
            >
              <span className="shrink-0">{t.common.amountPaid}:</span>
              <span dir="ltr" className="font-mono text-[15px] font-black text-end whitespace-nowrap">
                - ₦{amountPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {balanceDue > 0 ? (
            <div
              className="flex justify-between items-center gap-2 text-xs font-black p-2.5 rounded-lg border-2"
              style={{
                backgroundColor: '#FEE2E2',
                color: '#991B1B',
                borderColor: '#F87171',
              }}
            >
              <span className="uppercase leading-tight">{t.common.balanceDue}:</span>
              <span dir="ltr" className="font-mono text-[15px] font-black text-end whitespace-nowrap">
                ₦{balanceDue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          ) : (
            <div
              className="flex justify-between items-center gap-2 text-xs font-black p-2.5 rounded-lg border-2"
              style={{
                backgroundColor: '#D1FAE5',
                color: '#065F46',
                borderColor: '#34D399',
              }}
            >
              <span className="uppercase shrink-0">{t.common.status}:</span>
              <span className="font-mono text-xs sm:text-[13px] font-black text-end">{t.customersDebt.cleared}</span>
            </div>
          )}

          {previousCustomerDebt > 0 && (
            <div
              className="pt-2 border-t border-dashed border-slate-300 space-y-1 text-[11.5px] font-bold"
              style={{ color: '#475569' }}
            >
              <div className="flex justify-between items-baseline gap-2">
                <span>{t.receipts.originalDebt}:</span>
                <span dir="ltr" className="font-mono font-bold text-end whitespace-nowrap">
                  ₦{previousCustomerDebt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-baseline gap-2 font-black" style={{ color: '#0B192C' }}>
                <span>{t.receipts.outstandingBalance}:</span>
                <span dir="ltr" className="font-mono font-black text-end whitespace-nowrap">
                  ₦{updatedCustomerDebt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 6. Official Signatures & Stamp Section */}
      <div className="su-a4-sig-grid su-a4-block grid grid-cols-2 md:grid-cols-3 gap-4 pt-4 border-t-2 border-slate-300 items-end break-inside-avoid">
        {/* Customer or Supplier Acknowledgement */}
        <div>
          <div
            className="h-10 border-b-2 border-dashed border-slate-500 flex items-end pb-1 text-[13px] font-black break-words"
            style={{ color: '#0B192C' }}
          >
            {receipt.customerName || t.common.walkInCustomer}
          </div>
          <div className="text-xs font-bold pt-1" style={{ color: '#111827' }}>
            {t.receipts.customerSignature}
          </div>
        </div>

        {/* Authorized Officer */}
        <div>
          <div
            className="h-10 border-b-2 border-dashed border-slate-500 flex items-end pb-1 text-[13px] font-black"
            style={{ color: '#0B192C' }}
          >
            SU &amp; I MAIZARE
          </div>
          <div className="text-xs font-bold pt-1" style={{ color: '#111827' }}>
            {t.receipts.authorizedSignature}
          </div>
        </div>

        {/* Official Seal / Electronic Stamp */}
        <div className="su-a4-sig-stamp col-span-2 md:col-span-1 flex flex-col items-center md:items-end">
          <div
            className="w-44 h-16 rounded-xl flex flex-col items-center justify-center p-2 text-center shadow-xs"
            style={{
              border: '2px dashed #B45309',
              backgroundColor: '#FFFBEB',
            }}
          >
            <span
              className="text-xs font-black uppercase tracking-wider leading-none"
              style={{ color: '#0B192C' }}
            >
              SU &amp; I NIGERIA LTD
            </span>
            <span
              className="text-[10px] font-black uppercase mt-1 leading-none"
              style={{ color: '#B45309' }}
            >
              ★ {isPurchase ? t.receipts.purchaseVoucher : t.receipts.officialReceipt} ★
            </span>
            <span
              dir="ltr"
              className="text-[10px] font-mono font-bold mt-1 leading-none"
              style={{ color: '#111827' }}
            >
              {displayDate}
            </span>
          </div>
          <span
            className="text-[11px] font-mono font-bold mt-1"
            style={{ color: '#111827' }}
          >
            {t.receipts.verifiedStamp}
          </span>
        </div>
      </div>

      {/* 7. Footer Legal Terms */}
      <div className="su-a4-block mt-4 pt-3 border-t-2 border-slate-300 text-center space-y-1">
        <p className="text-xs font-bold" style={{ color: '#111827' }}>
          {effectiveFooterPolicy}
        </p>
        <p className="text-xs font-mono font-bold" style={{ color: '#111827' }}>
          SU &amp; I NIGERIA LIMITED – MAIZARE K_AREWA • <span dir="ltr">#{receipt.id}</span>
        </p>
      </div>
    </div>
  );
};
