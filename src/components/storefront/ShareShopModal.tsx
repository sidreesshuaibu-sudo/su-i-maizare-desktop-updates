import React, { useState, useEffect } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  MessageCircle,
  MessageSquare,
  Globe,
  Instagram,
  ExternalLink,
} from 'lucide-react';

export const PRODUCTION_SHOP_ORIGIN = 'https://su-i-maizare-3fc63.web.app';

/**
 * Resolves the permanent, HTTPS customer storefront link (`/shop`).
 * Never emits localhost or 127.0.0.1 URLs when sharing externally.
 */
export function getPublicShopShareUrl(): string {
  if (typeof window === 'undefined') {
    return `${PRODUCTION_SHOP_ORIGIN}/shop`;
  }
  const { hostname, origin } = window.location;
  if (!hostname || hostname === 'localhost' || hostname === '127.0.0.1' || hostname.startsWith('192.168.')) {
    return `${PRODUCTION_SHOP_ORIGIN}/shop`;
  }
  return `${origin}/shop`;
}

interface ShareShopModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShareShopModal: React.FC<ShareShopModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [instagramCopied, setInstagramCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const shopUrl = getPublicShopShareUrl();
  const shareText = `Shop quality sewing materials at SU & I MAIZARE (Zare thread, Toyobo fabrics, Lace, Zippers, Beads & Accessories). Order online without login:\n${shopUrl}`;

  const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const facebookShareHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shopUrl)}&quote=${encodeURIComponent('SU & I MAIZARE · Online Sewing Materials Store')}`;
  const smsShareHref = `sms:?body=${encodeURIComponent(`Shop SU & I MAIZARE sewing materials online: ${shopUrl}`)}`;

  const handleCopy = async (isIg = false) => {
    try {
      await navigator.clipboard.writeText(shopUrl);
      if (isIg) {
        setInstagramCopied(true);
        setTimeout(() => setInstagramCopied(false), 3000);
      } else {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // Fallback ignored if clipboard restricted
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'SU & I MAIZARE · Online Shop',
          text: 'Shop Zare thread, Toyobo fabrics, Lace, Zippers, Beads & Sewing Accessories directly online.',
          url: shopUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported; fallback to copy
      }
    }
    await handleCopy(false);
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-[#070B14]/90 backdrop-blur-sm overflow-y-auto cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-white dark:bg-[#0B132B] rounded-2xl border border-amber-500/35 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col cursor-default animate-in fade-in zoom-in duration-150"
      >
        <div className="flex items-center justify-between px-5 py-4 bg-[#070B14] text-white border-b border-amber-500/25 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                Share SU &amp; I MAIZARE Shop
              </h2>
              <p className="text-[11px] font-medium text-amber-400 truncate">
                Direct customer link · No login required
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-[#131C38] cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Copyable HTTPS Customer Link */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-[#070B14] dark:text-slate-200">
              Public Customer Shop Link
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shopUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-xs font-mono font-bold text-[#070B14] dark:text-amber-300 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopy(false)}
                className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Channel Share Grid: WhatsApp, Facebook, Instagram, SMS */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={whatsappShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </a>

            <a
              href={facebookShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <Globe className="w-4 h-4 shrink-0" />
              <span>Facebook</span>
            </a>

            <button
              type="button"
              onClick={() => handleCopy(true)}
              className="p-3 rounded-xl bg-gradient-to-r from-[#833AB4] via-[#FD1D1D] to-[#F77737] text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-95"
            >
              <Instagram className="w-4 h-4 shrink-0" />
              <span>{instagramCopied ? 'Copied for IG!' : 'Instagram Bio/DM'}</span>
            </button>

            <a
              href={smsShareHref}
              className="p-3 rounded-xl bg-[#070B14] dark:bg-[#131C38] hover:bg-[#1C2541] text-amber-300 border border-amber-500/35 text-xs font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>Send via SMS</span>
            </a>
          </div>

          {instagramCopied && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-500/40 text-xs font-bold text-amber-800 dark:text-amber-300 text-center">
              Shop link copied! Open Instagram to paste it in your Bio, Story Link, or DM.
            </div>
          )}

          {/* Native Share & Open Link */}
          <div className="flex items-center gap-2 pt-1 border-t border-slate-200 dark:border-navy-800">
            <button
              type="button"
              onClick={handleNativeShare}
              className="flex-1 py-2.5 px-3 bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] text-[#070B14] dark:text-white border border-slate-200 dark:border-navy-800 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-amber-500" />
              <span>More Apps</span>
            </button>
            <a
              href={shopUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3.5 bg-slate-100 dark:bg-[#070B14] hover:bg-slate-200 dark:hover:bg-[#131C38] text-[#070B14] dark:text-amber-300 border border-slate-200 dark:border-navy-800 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              <span>Open Link</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
