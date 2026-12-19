import React, { useState, useEffect } from 'react';
import { OnlineOrder, ShoppingCartItem, FulfillmentType, PaymentPreference, CreateOnlineOrderInput } from '../../types';
import { formatWhatsAppUrl } from './ShoppingCartModal';
import {
  X,
  CheckCircle,
  Truck,
  Store,
  AlertCircle,
  Loader2,
  Building2,
  Copy,
  Check,
  MessageCircle,
} from 'lucide-react';

interface GuestCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: ShoppingCartItem[];
  cartTotal: number;
  onSubmitOrder: (input: CreateOnlineOrderInput) => Promise<OnlineOrder | void>;
  onOrderSuccess?: (orderNumber: string) => void;
  onOpenTracking?: (orderNumber: string) => void;
  isTestMode?: boolean;
  initialCustomerName?: string;
  initialCustomerPhone?: string;
  initialDeliveryAddress?: string;
  whatsappPhone?: string;
}

export const GuestCheckoutModal: React.FC<GuestCheckoutModalProps> = ({
  isOpen,
  onClose,
  cartItems,
  cartTotal,
  onSubmitOrder,
  onOrderSuccess,
  onOpenTracking,
  isTestMode = false,
  initialCustomerName = '',
  initialCustomerPhone = '',
  initialDeliveryAddress = '',
  whatsappPhone,
}) => {
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [customerPhone, setCustomerPhone] = useState(initialCustomerPhone);
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('delivery');
  const [deliveryAddress, setDeliveryAddress] = useState(initialDeliveryAddress);
  const [paymentPreference, setPaymentPreference] = useState<PaymentPreference>('pay_on_delivery');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmedOrder, setConfirmedOrder] = useState<OnlineOrder | null>(null);
  const [copiedOrderNum, setCopiedOrderNum] = useState(false);
  const [copiedBank, setCopiedBank] = useState(false);

  useEffect(() => {
    if (isOpen && !confirmedOrder) {
      if (initialCustomerName && !customerName) setCustomerName(initialCustomerName);
      if (initialCustomerPhone && !customerPhone) setCustomerPhone(initialCustomerPhone);
      if (initialDeliveryAddress && !deliveryAddress) setDeliveryAddress(initialDeliveryAddress);
    }
  }, [isOpen, initialCustomerName, initialCustomerPhone, initialDeliveryAddress]);

  if (!isOpen) return null;

  const handleResetAndClose = () => {
    setConfirmedOrder(null);
    setError(null);
    setNotes('');
    setIsSubmitting(false);
    onClose();
  };

  const handleCopyAccount = () => {
    navigator.clipboard?.writeText('1017483920');
    setCopiedBank(true);
    setTimeout(() => setCopiedBank(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddress = deliveryAddress.trim();

    if (!cleanName || cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!cleanPhone || cleanPhone.replace(/[^0-9]/g, '').length < 7) {
      setError('Please enter a valid phone number so we can confirm your order.');
      return;
    }
    if (fulfillmentType === 'delivery' && !cleanAddress) {
      setError('Please enter a delivery address for shop delivery.');
      return;
    }
    if (cartItems.length === 0) {
      setError('Your shopping cart is empty. Please add products before checking out.');
      return;
    }

    try {
      setIsSubmitting(true);
      try {
        localStorage.setItem(
          'su_customer_checkout_profile',
          JSON.stringify({ name: cleanName, phone: cleanPhone, address: cleanAddress })
        );
      } catch {}

      const input: CreateOnlineOrderInput = {
        customerName: cleanName,
        customerPhone: cleanPhone,
        fulfillmentType,
        deliveryAddress: fulfillmentType === 'delivery' && cleanAddress ? cleanAddress : undefined,
        paymentPreference,
        items: cartItems.map((item) => ({
          productId: item.product.id,
          productName: item.product.name,
          colour: item.product.colour && item.product.colour.trim() ? item.product.colour.trim() : undefined,
          sku: item.product.sku && item.product.sku.trim() ? item.product.sku.trim() : undefined,
          quantity: item.quantity,
          unit: item.product.unit || 'pcs',
          unitPrice: item.product.sellingPrice,
          totalPrice: item.quantity * item.product.sellingPrice,
        })),
        totalAmount: cartTotal,
        notes: notes.trim() ? notes.trim() : undefined,
        isTest: isTestMode,
        honeypot: honeypot.trim() || undefined,
      } as any;

      const result = await onSubmitOrder(input);
      if (result && typeof result === 'object' && 'orderNumber' in result) {
        setConfirmedOrder(result as OnlineOrder);
        if (onOrderSuccess) {
          onOrderSuccess((result as OnlineOrder).orderNumber);
        }
      }
    } catch (err: any) {
      let readableMsg = err?.message || 'Failed to submit order. Please check your network connection and try again.';
      try {
        const parsed = JSON.parse(readableMsg);
        if (parsed?.error) {
          readableMsg = parsed.error;
        }
      } catch {}
      setError(readableMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (confirmedOrder) {
    const whatsappConfirmedMsg = [
      `Hello SU & I MAIZARE! I just placed an online order.`,
      `Order Number: #${confirmedOrder.orderNumber}`,
      `Name: ${confirmedOrder.customerName}`,
      `Phone: ${confirmedOrder.customerPhone}`,
      `Fulfillment: ${confirmedOrder.fulfillmentType === 'delivery' ? `Delivery to ${confirmedOrder.deliveryAddress || ''}` : 'Showroom Pickup'}`,
      '',
      'Items:',
      ...confirmedOrder.items.map(
        (it, i) => `${i + 1}. ${it.productName} × ${it.quantity} ${it.unit || 'pcs'} (₦${it.totalPrice.toLocaleString()})`
      ),
      '',
      `Total: ₦${confirmedOrder.totalAmount.toLocaleString()}`,
    ].join('\n');

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) handleResetAndClose();
        }}
        className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-[#070B14]/90 backdrop-blur-sm overflow-y-auto"
      >
        <div className="relative w-full max-w-2xl bg-white dark:bg-[#0B132B] shadow-2xl rounded-2xl border border-amber-500/30 overflow-hidden my-auto animate-in fade-in zoom-in duration-200 max-h-[92vh] flex flex-col">
          {confirmedOrder.isTest && (
            <div className="bg-amber-500 text-[#070B14] px-6 py-2 font-extrabold text-xs text-center uppercase tracking-wider shrink-0">
              Sandbox Simulation Complete · No Real Records Affected
            </div>
          )}

          <div className="relative p-5 sm:p-8 text-center space-y-3 bg-[#070B14] text-white border-b border-amber-500/25 shrink-0">
            <button
              type="button"
              onClick={handleResetAndClose}
              className="absolute top-3.5 right-3.5 p-2 rounded-lg text-slate-300 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
              aria-label="Close confirmation dialog"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="w-14 h-14 mx-auto bg-emerald-500/15 text-emerald-400 rounded-full flex items-center justify-center border border-emerald-500/30">
              <CheckCircle className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-extrabold text-white">Order Confirmed!</h2>
              <p className="text-xs sm:text-sm font-medium text-slate-300 max-w-md mx-auto">
                Your order has been saved directly in SU &amp; I MAIZARE&apos;s store ledger. Keep your order number to track status anytime.
              </p>
            </div>
          </div>

          <div className="p-5 sm:p-8 space-y-5 overflow-y-auto">
            <div className="p-4 sm:p-5 bg-slate-50 dark:bg-[#070B14] rounded-xl border border-slate-200 dark:border-amber-500/25 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-center sm:text-left">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block">
                  Order Reference Number
                </span>
                <span className="text-2xl sm:text-3xl font-extrabold font-mono text-[#070B14] dark:text-amber-400 tracking-tight">
                  #{confirmedOrder.orderNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(confirmedOrder.orderNumber);
                  setCopiedOrderNum(true);
                  setTimeout(() => setCopiedOrderNum(false), 2000);
                }}
                className="px-4 py-2.5 bg-white dark:bg-[#0B132B] text-[#070B14] dark:text-white border border-slate-200 dark:border-navy-800 rounded-xl text-xs font-bold flex items-center gap-2 hover:border-amber-500 transition-all cursor-pointer"
              >
                {copiedOrderNum ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copiedOrderNum ? 'Copied' : 'Copy Order #'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Customer</span>
                <div className="font-bold text-[#070B14] dark:text-white">{confirmedOrder.customerName}</div>
                <div className="font-medium text-slate-500 dark:text-slate-400">{confirmedOrder.customerPhone}</div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Fulfillment &amp; Payment</span>
                <div className="font-bold text-[#070B14] dark:text-white">
                  {confirmedOrder.fulfillmentType === 'delivery' ? 'Shop Delivery' : 'Showroom Pickup'}
                </div>
                <div className="font-medium text-amber-600 dark:text-amber-400 capitalize">
                  {confirmedOrder.paymentPreference.replace(/_/g, ' ')}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Items ({confirmedOrder.items.length})</span>
                <span className="text-[#070B14] dark:text-white font-extrabold tabular-nums">
                  Total: ₦{confirmedOrder.totalAmount.toLocaleString()}
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-navy-800 border-y border-slate-200 dark:border-navy-800 no-scrollbar">
                {confirmedOrder.items.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex justify-between items-center gap-3 text-xs">
                    <span className="font-semibold text-[#070B14] dark:text-white truncate">{item.productName}</span>
                    <span className="font-bold text-[#070B14] dark:text-amber-400 tabular-nums shrink-0">
                      {item.quantity} {item.unit || 'pcs'} · ₦{item.totalPrice.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <a
                href={formatWhatsAppUrl(whatsappPhone, whatsappConfirmedMsg)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Send via WhatsApp</span>
              </a>
              {onOpenTracking && (
                <button
                  type="button"
                  onClick={() => {
                    const num = confirmedOrder.orderNumber;
                    handleResetAndClose();
                    onOpenTracking(num);
                  }}
                  className="flex-1 py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <Truck className="w-4 h-4" />
                  <span>Track Order</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetAndClose}
                className="py-3.5 px-5 bg-slate-100 dark:bg-[#070B14] text-[#070B14] dark:text-slate-300 border border-slate-200 dark:border-navy-800 text-xs font-bold rounded-xl hover:border-amber-500/40 cursor-pointer transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-[#070B14]/90 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl bg-white dark:bg-[#0B132B] shadow-2xl rounded-2xl border border-amber-500/25 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 sm:py-5 bg-[#070B14] text-white border-b border-amber-500/25 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              {isTestMode ? 'Sandbox Guest Checkout' : 'Fast Guest Checkout'}
            </h2>
            <p className="sf-meta font-medium text-amber-400 mt-0.5">
              No login required · Instant order confirmation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
            aria-label="Close checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-8 space-y-5 overflow-y-auto flex-1">
          <input
            type="text"
            name="b_field_honey"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />

          {error && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl flex items-start gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              {/* Contact Details */}
              <div className="space-y-3.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  1. Contact Information
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Aminu Bello"
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-semibold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Phone / WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 08012345678"
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-semibold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Fulfillment */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  2. Delivery or Pickup
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFulfillmentType('delivery');
                      if (paymentPreference === 'cash_on_pickup') {
                        setPaymentPreference('pay_on_delivery');
                      }
                    }}
                    className={`sf-btn-compact p-3 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                      fulfillmentType === 'delivery'
                        ? 'bg-[#070B14] dark:bg-amber-500 text-white dark:text-[#070B14] border-[#070B14] dark:border-amber-500 font-bold'
                        : 'bg-slate-50 dark:bg-[#070B14] border-slate-200 dark:border-navy-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Truck className="w-4 h-4 shrink-0" />
                    <span className="font-bold">Delivery</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFulfillmentType('pickup');
                      if (paymentPreference === 'pay_on_delivery') {
                        setPaymentPreference('cash_on_pickup');
                      }
                    }}
                    className={`sf-btn-compact p-3 sm:p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                      fulfillmentType === 'pickup'
                        ? 'bg-[#070B14] dark:bg-amber-500 text-white dark:text-[#070B14] border-[#070B14] dark:border-amber-500 font-bold'
                        : 'bg-slate-50 dark:bg-[#070B14] border-slate-200 dark:border-navy-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Store className="w-4 h-4 shrink-0" />
                    <span className="font-bold">Shop Pickup</span>
                  </button>
                </div>

                {fulfillmentType === 'delivery' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Delivery Address
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Street, area, and city..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-semibold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500 resize-none"
                    />
                  </div>
                )}
              </div>

              {/* Payment */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  3. Payment Option
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentPreference(fulfillmentType === 'delivery' ? 'pay_on_delivery' : 'cash_on_pickup')}
                    className={`sf-btn-compact p-3 sm:p-3.5 rounded-xl border font-bold text-left transition-all cursor-pointer ${
                      paymentPreference !== 'bank_transfer'
                        ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-50 dark:bg-[#070B14] border-slate-200 dark:border-navy-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {fulfillmentType === 'delivery' ? 'Pay on Delivery' : 'Pay at Shop'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentPreference('bank_transfer')}
                    className={`sf-btn-compact p-3 sm:p-3.5 rounded-xl border font-bold text-left transition-all cursor-pointer ${
                      paymentPreference === 'bank_transfer'
                        ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-50 dark:bg-[#070B14] border-slate-200 dark:border-navy-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Bank Transfer
                  </button>
                </div>

                {paymentPreference === 'bank_transfer' && (
                  <div className="p-4 bg-slate-50 dark:bg-[#070B14] rounded-xl border border-amber-500/30 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-amber-500" />
                        Zenith Bank PLC
                      </span>
                      <span className="font-bold text-amber-600 dark:text-amber-400">SU &amp; I MAIZARE</span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-navy-800">
                      <span className="font-mono font-extrabold text-base text-[#070B14] dark:text-white tracking-wider">
                        1017483920
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyAccount}
                        className="px-3 py-1.5 text-xs font-bold bg-amber-500 text-[#070B14] rounded-lg cursor-pointer"
                      >
                        {copiedBank ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Order Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Preferred colours, yard cuts, or delivery instructions..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-xs font-semibold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Order Summary */}
            <div className="lg:col-span-5 bg-slate-50 dark:bg-[#070B14] p-5 rounded-2xl border border-slate-200 dark:border-navy-800 space-y-4 h-fit">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#070B14] dark:text-white">
                Order Summary ({cartItems.length})
              </h3>

              <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-navy-800 no-scrollbar">
                {cartItems.map((item) => (
                  <div key={item.product.id} className="py-2 flex justify-between items-center gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                      {item.quantity}× {item.product.name}
                    </span>
                    <span className="font-bold text-[#070B14] dark:text-white tabular-nums shrink-0">
                      ₦{(item.product.sellingPrice * item.quantity).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-navy-800">
                <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Shipping</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {fulfillmentType === 'pickup' ? 'Free Pickup' : 'Confirmed by Store'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-sm font-extrabold text-[#070B14] dark:text-white">Total</span>
                  <span className="text-xl font-extrabold text-[#070B14] dark:text-amber-400 tabular-nums">
                    ₦{cartTotal.toLocaleString()}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold uppercase tracking-wider rounded-xl shadow-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Order...</span>
                  </>
                ) : (
                  <span>Place Order Now</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
