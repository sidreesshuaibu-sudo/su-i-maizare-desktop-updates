import React, { useState, useEffect, useCallback } from 'react';
import { OnlineOrder, OnlineOrderStatus } from '../../types';
import { trackOnlineOrder } from '../../services/onlineOrderService';
import { X, Search, Truck, AlertCircle, Loader2 } from 'lucide-react';

interface OrderTrackingModalProps {
  isOpen: boolean;
  onClose: () => void;
  merchantId: string;
  initialOrderNumber?: string;
  initialPhone?: string;
}

export const OrderTrackingModal: React.FC<OrderTrackingModalProps> = ({
  isOpen,
  onClose,
  merchantId,
  initialOrderNumber = '',
  initialPhone = '',
}) => {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [phone, setPhone] = useState(initialPhone);
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<OnlineOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const performLookup = useCallback(
    async (ordNum: string, ordPhone: string) => {
      if (!ordNum.trim() || !ordPhone.trim()) return;
      try {
        setLoading(true);
        setError(null);
        const result = await trackOnlineOrder(merchantId, ordNum, ordPhone);
        if (result) {
          setOrder(result);
        } else {
          setOrder(null);
          setError('No matching order found. Please check your Order Number and Phone Number.');
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to look up order. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [merchantId]
  );

  // Sync initial props whenever modal opens and auto-load if both orderNumber and phone are provided
  useEffect(() => {
    if (isOpen) {
      if (initialOrderNumber) setOrderNumber(initialOrderNumber);
      if (initialPhone) setPhone(initialPhone);
      setError(null);

      if (initialOrderNumber.trim() && initialPhone.trim()) {
        performLookup(initialOrderNumber, initialPhone);
      }
    }
  }, [isOpen, initialOrderNumber, initialPhone, performLookup]);

  const handleClose = useCallback(() => {
    setError(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        handleClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOrder(null);

    if (!orderNumber.trim()) {
      setError('Please enter your Order Number (e.g., ORD-8842).');
      return;
    }
    if (!phone.trim()) {
      setError('Please enter the phone number used during checkout.');
      return;
    }

    await performLookup(orderNumber, phone);
  };

  const getStatusSteps = (status: OnlineOrderStatus, fulfillmentType: string) => {
    const isPickup = fulfillmentType === 'pickup';
    const isCancelled = status === 'Cancelled';

    const steps: { label: OnlineOrderStatus; title: string; desc: string }[] = [
      { label: 'Received', title: 'Received', desc: 'Order received by store' },
      { label: 'Processing', title: 'Processing', desc: 'Packing your items' },
      {
        label: isPickup ? 'Ready for Pickup' : 'Out for Delivery',
        title: isPickup ? 'Ready for Pickup' : 'Out for Delivery',
        desc: isPickup ? 'Ready at showroom' : 'Dispatched to you',
      },
      { label: 'Completed', title: 'Completed', desc: 'Order fulfilled' },
    ];

    if (isCancelled) {
      return { steps, activeIndex: -1, isCancelled: true };
    }

    let activeIndex = 0;
    if (status === 'Received') activeIndex = 0;
    else if (status === 'Processing') activeIndex = 1;
    else if (status === 'Ready for Pickup' || status === 'Out for Delivery') activeIndex = 2;
    else if (status === 'Completed') activeIndex = 3;

    return { steps, activeIndex, isCancelled: false };
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-[#070B14]/90 backdrop-blur-sm overflow-y-auto cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl bg-white dark:bg-[#0B132B] shadow-2xl rounded-2xl border border-amber-500/30 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in duration-200 cursor-default"
      >
        {/* Navy Blue & Royal Gold Header */}
        <div className="flex items-center justify-between px-4 sm:px-7 py-4 sm:py-5 bg-[#070B14] text-white border-b border-amber-500/25 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">Track Your Order</h2>
              <p className="sf-meta font-medium text-amber-400">
                Live order status from SU &amp; I MAIZARE
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
            aria-label="Close tracking window"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-7 space-y-6 overflow-y-auto flex-1">
          {/* Lookup Form */}
          <form onSubmit={handleTrack} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Order Number
                </label>
                <input
                  type="text"
                  required
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="e.g. ORD-4821"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-bold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500 uppercase font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="080XXXXXXXX"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl text-sm font-bold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold uppercase tracking-wider rounded-xl shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking Order Status...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Check Order Status</span>
                </>
              )}
            </button>
          </form>

          {error && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl flex items-start gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {/* Order Details Result */}
          {order && (() => {
            const { steps, activeIndex, isCancelled } = getStatusSteps(order.status, order.fulfillmentType);

            return (
              <div className="space-y-5 pt-2 border-t border-slate-200 dark:border-navy-800 animate-in fade-in duration-200">
                {/* Status Summary */}
                <div className="flex flex-wrap justify-between items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-amber-500/20">
                  <div>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                      Order Number
                    </span>
                    <span className="text-xl font-black text-[#070B14] dark:text-amber-400 font-mono">
                      #{order.orderNumber}
                    </span>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                      Current Status
                    </span>
                    <span
                      className={`inline-block px-2.5 py-1 rounded-lg text-xs font-extrabold mt-0.5 ${
                        isCancelled
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : order.status === 'Completed'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>

                {/* Timeline Visualizer */}
                {isCancelled ? (
                  <div className="p-4 bg-rose-50 dark:bg-rose-500/10 rounded-xl border border-rose-200 dark:border-rose-500/30 text-center space-y-1">
                    <div className="text-xs font-extrabold text-rose-600 dark:text-rose-400">
                      Order Cancelled
                    </div>
                    <p className="text-xs text-rose-700 dark:text-rose-300">
                      This order was cancelled. Please contact the store on WhatsApp if you need assistance.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {steps.map((step, idx) => {
                      const isDone = idx <= activeIndex;

                      return (
                        <div key={step.label} className="space-y-2">
                          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-navy-800 overflow-hidden">
                            {isDone && <div className="h-full w-full bg-amber-500" />}
                          </div>
                          <div>
                            <div
                              className={`text-xs font-extrabold ${
                                isDone ? 'text-[#070B14] dark:text-amber-400' : 'text-slate-400'
                              }`}
                            >
                              {step.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {step.desc}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Customer & Delivery Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 space-y-1">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                      Customer
                    </span>
                    <div className="font-bold text-[#070B14] dark:text-white">{order.customerName}</div>
                    <div className="text-slate-500 dark:text-slate-400">{order.customerPhone}</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 space-y-1">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                      Fulfillment
                    </span>
                    <div className="font-bold text-[#070B14] dark:text-white">
                      {order.fulfillmentType === 'delivery' ? 'Shop Delivery' : 'Showroom Pickup'}
                    </div>
                    {order.deliveryAddress && (
                      <div className="text-slate-500 dark:text-slate-400 leading-snug">
                        {order.deliveryAddress}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="space-y-2.5">
                  <div className="text-xs font-extrabold text-[#070B14] dark:text-white">
                    Order Items ({order.items.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-navy-800 border-y border-slate-200 dark:border-navy-800">
                    {order.items.map((item, i) => (
                      <div key={i} className="py-2.5 flex justify-between items-center gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-[#070B14] dark:text-white truncate">
                            {item.productName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.colour ? `${item.colour} · ` : ''}
                            {item.quantity} {item.unit || 'pcs'} × ₦{item.unitPrice.toLocaleString()}
                          </div>
                        </div>
                        <div className="font-extrabold text-[#070B14] dark:text-amber-400 tabular-nums shrink-0">
                          ₦{item.totalPrice.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 flex justify-between items-center">
                    <span className="text-sm font-extrabold text-[#070B14] dark:text-white">
                      Total Amount
                    </span>
                    <span className="text-xl font-black text-[#070B14] dark:text-amber-400 tabular-nums">
                      ₦{order.totalAmount.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
