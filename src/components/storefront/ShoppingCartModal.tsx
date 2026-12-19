import React from 'react';
import { ShoppingCartItem } from '../../types';
import { X, Trash2, Plus, Minus, ShoppingBag, ArrowRight, MessageCircle, ShieldCheck } from 'lucide-react';
import { ProductImageFrame } from './ProductImageFrame';

interface ShoppingCartModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: ShoppingCartItem[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onProceedToCheckout: () => void;
  onClearCart: () => void;
  whatsappPhone?: string;
}

export function formatWhatsAppUrl(phoneRaw: string | undefined, message: string): string {
  const firstNumber = (phoneRaw || '08063585078').split(/[,/]/)[0].replace(/[^0-9]/g, '');
  let normalized = firstNumber || '08063585078';
  if (normalized.startsWith('0') && normalized.length === 11) {
    normalized = `234${normalized.slice(1)}`;
  } else if (!normalized.startsWith('234') && normalized.length === 10) {
    normalized = `234${normalized}`;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export const ShoppingCartModal: React.FC<ShoppingCartModalProps> = ({
  isOpen,
  onClose,
  cartItems,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
  onClearCart,
  whatsappPhone,
}) => {
  if (!isOpen) return null;

  const totalAmount = cartItems.reduce(
    (sum, item) => sum + item.product.sellingPrice * item.quantity,
    0
  );
  const totalItemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const whatsappSummary = [
    'Hello SU & I MAIZARE, I would like to place an order:',
    '',
    ...cartItems.map(
      (item, idx) =>
        `${idx + 1}. ${item.product.name}${item.product.colour ? ` (${item.product.colour})` : ''} — ${item.quantity} ${item.product.unit || 'pcs'} × ₦${item.product.sellingPrice.toLocaleString()} = ₦${(item.product.sellingPrice * item.quantity).toLocaleString()}`
    ),
    '',
    `Total: ₦${totalAmount.toLocaleString()}`,
    'Please confirm availability and delivery details.',
  ].join('\n');

  const whatsappHref = formatWhatsAppUrl(whatsappPhone, whatsappSummary);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-end bg-[#070B14]/85 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-md h-full bg-white dark:bg-[#0B132B] shadow-2xl flex flex-col border-l border-amber-500/25 animate-in slide-in-from-right duration-300 ease-out">
        {/* Navy Blue & Royal Gold Header */}
        <div className="flex items-center justify-between px-6 py-5 bg-[#070B14] border-b border-amber-500/25 text-white shrink-0">
          <div className="space-y-0.5">
            <h2 className="text-base font-extrabold text-white uppercase tracking-wide">
              Shopping Cart
            </h2>
            <p className="text-xs font-semibold text-amber-400">
              {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} selected · SU &amp; I MAIZARE
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
            aria-label="Close shopping cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart items list */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 no-scrollbar">
          {cartItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-5 py-12">
              <div className="w-20 h-20 bg-slate-100 dark:bg-[#070B14] rounded-full flex items-center justify-center border border-slate-200 dark:border-amber-500/20">
                <ShoppingBag className="w-9 h-9 text-amber-500" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-extrabold text-[#070B14] dark:text-white">
                  Your Cart is Empty
                </h3>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 max-w-[240px] mx-auto leading-relaxed">
                  Browse Zare thread, Toyobo fabrics, Lace, Stones, Beads, and Tailoring accessories.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold uppercase tracking-wider rounded-xl shadow-md transition-all cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex justify-between items-center border-b border-slate-200 dark:border-navy-800 pb-3">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Items in Bag ({cartItems.length})
                </span>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Clear Cart
                </button>
              </div>

              <div className="space-y-3.5">
                {cartItems.map((item) => (
                  <div
                    key={item.product.id}
                    className="flex gap-3.5 p-3 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800"
                  >
                    {/* Thumbnail */}
                    <div className="relative w-20 h-20 bg-white dark:bg-[#0B132B] overflow-hidden rounded-lg border border-slate-200 dark:border-navy-800 p-1 shrink-0">
                      <ProductImageFrame src={item.product.imageUrl} alt={item.product.name} fit="contain" priority />
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-[#070B14] dark:text-white line-clamp-2 leading-snug">
                            {item.product.name}
                          </h4>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            ₦{item.product.sellingPrice.toLocaleString()} / {item.product.unit || 'pcs'}
                            {item.product.colour ? ` · ${item.product.colour}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.product.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0 cursor-pointer"
                          aria-label={`Remove ${item.product.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between mt-2.5">
                        <div className="flex items-center border border-slate-200 dark:border-navy-800 rounded-lg bg-white dark:bg-[#0B132B]">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.product.id, item.quantity - 1)}
                            className="w-8 h-8 text-slate-600 dark:text-slate-300 hover:text-[#070B14] dark:hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-extrabold tabular-nums text-[#070B14] dark:text-white">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1)}
                            disabled={item.quantity >= item.product.quantity}
                            className="w-8 h-8 text-slate-600 dark:text-slate-300 hover:text-[#070B14] dark:hover:text-white disabled:opacity-30 transition-colors cursor-pointer flex items-center justify-center"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-sm font-extrabold text-[#070B14] dark:text-amber-400 tabular-nums">
                          ₦{(item.product.sellingPrice * item.quantity).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Summary */}
        {cartItems.length > 0 && (
          <div className="p-5 sm:p-6 bg-slate-50 dark:bg-[#070B14] border-t border-slate-200 dark:border-amber-500/20 space-y-3.5 shrink-0">
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Delivery</span>
                <span>Calculated at checkout</span>
              </div>
              <div className="flex justify-between items-center text-base font-extrabold text-[#070B14] dark:text-white pt-1">
                <span>Subtotal</span>
                <span className="tabular-nums text-lg text-[#070B14] dark:text-amber-400">
                  ₦{totalAmount.toLocaleString()}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="sf-btn-compact w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold uppercase tracking-wider rounded-xl shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="truncate">Proceed to Checkout (No Login)</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="sf-meta w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Order Directly via WhatsApp</span>
            </a>

            <div className="flex items-center justify-center gap-1.5 sf-badge font-medium text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Pay on Delivery, Bank Transfer, or Store Pickup</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
