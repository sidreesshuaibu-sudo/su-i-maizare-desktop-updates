import React, { useState, useEffect, useRef } from 'react';
import { Product, Customer, RecordSaleInput } from '../types';
import { X, ShoppingCart, AlertCircle, Check, Info, Tag, UserPlus, Phone, MapPin, FileText, Smartphone, CreditCard, CheckCircle2, RefreshCw } from 'lucide-react';
import { createCustomer } from '../services/customerService';
import { MoniepointPosModal } from './MoniepointPosModal';
import { QUANTITY_UNIT_OPTIONS, getUnitMultiplier, toBaseStockQuantity } from '../utils/unitConverter';
import { roundMoney } from '../utils/saleReceiptBuilder';

interface RecordSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  products: Product[];
  customers: Customer[];
  userId?: string;
  onSaleCompleted: (saleInput: RecordSaleInput) => Promise<void>;
  loading: boolean;
  error?: string | null;
}

export const RecordSaleModal: React.FC<RecordSaleModalProps> = ({
  isOpen,
  onClose,
  product: initialProduct,
  products,
  customers,
  userId,
  onSaleCompleted,
  loading,
  error,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [quantityToSell, setQuantityToSell] = useState<string>('');
  const [selectedUnit, setSelectedUnit] = useState<string>('Pcs');
  const [unitPrice, setUnitPrice] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [isCreditSale, setIsCreditSale] = useState<boolean>(false);
  const [creditDebtAmount, setCreditDebtAmount] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Transfer' | 'POS'>('Cash');
  const [paymentStatus, setPaymentStatus] = useState<'Paid' | 'Part Payment' | 'Credit'>('Paid');
  const [paidAmount, setPaidAmount] = useState<string>('');
  const [saleNote, setSaleNote] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPosModalOpen, setIsPosModalOpen] = useState<boolean>(false);
  const [verifiedPosReference, setVerifiedPosReference] = useState<string | null>(null);
  const submitLockRef = useRef<boolean>(false);

  // Quick New Customer Modal State
  const [isNewCustomerModalOpen, setIsNewCustomerModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustNotice, setNewCustNotice] = useState('');
  const [newCustLoading, setNewCustLoading] = useState(false);
  const [newCustError, setNewCustError] = useState<string | null>(null);

  const activeProduct = selectedProductId
    ? products.find((p) => p.id === selectedProductId) || null
    : initialProduct || null;

  useEffect(() => {
    if (!isOpen) return;
    if (initialProduct) {
      setSelectedProductId(initialProduct.id);
      const prodUnit = initialProduct.unit || 'Pcs';
      setSelectedUnit(prodUnit);
      setUnitPrice(initialProduct.sellingPrice > 0 ? String(initialProduct.sellingPrice) : '');
    } else {
      setSelectedProductId('');
      setSelectedUnit('Pcs');
      setUnitPrice('');
    }
    setQuantityToSell('');
    setSelectedCustomerId('');
    setIsCreditSale(false);
    setCreditDebtAmount('0');
    setPaymentMethod('Cash');
    setPaymentStatus('Paid');
    setPaidAmount('');
    setSaleNote('');
    setLocalError(null);
    setVerifiedPosReference(null);
    setIsPosModalOpen(false);
  }, [initialProduct, isOpen]);

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    if (!prodId) {
      setUnitPrice('');
      setSelectedUnit('Pcs');
      return;
    }
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      const pUnit = prod.unit || 'Pcs';
      setSelectedUnit(pUnit);
      setUnitPrice(prod.sellingPrice > 0 ? String(prod.sellingPrice) : '');
    }
  };

  const handleUnitChange = (newUnit: string) => {
    const catalogUnit = activeProduct?.unit || 'Pcs';
    const oldMultiplier = getUnitMultiplier(selectedUnit, catalogUnit, activeProduct?.conversionSettings);
    const newMultiplier = getUnitMultiplier(newUnit, catalogUnit, activeProduct?.conversionSettings);
    const currentPriceNum = parseFloat(unitPrice) || 0;
    
    if (oldMultiplier > 0 && newMultiplier > 0 && currentPriceNum > 0) {
      const basePrice = currentPriceNum / oldMultiplier;
      const scaledPrice = Math.round(basePrice * newMultiplier * 100) / 100;
      setUnitPrice(String(scaledPrice));
    } else if (activeProduct && activeProduct.sellingPrice > 0) {
      setUnitPrice(String(Math.round(activeProduct.sellingPrice * newMultiplier * 100) / 100));
    }
    setSelectedUnit(newUnit);
  };

  const handleCreateNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      setNewCustError('Merchant ID not available.');
      return;
    }
    if (!newCustName.trim()) {
      setNewCustError('Customer name is required.');
      return;
    }
    if (!newCustPhone.trim()) {
      setNewCustError('Phone number is required.');
      return;
    }

    setNewCustLoading(true);
    setNewCustError(null);
    try {
      const created = await createCustomer(userId, {
        customerName: newCustName.trim(),
        phoneNumber: newCustPhone.trim(),
        address: newCustAddress.trim(),
        notice: newCustNotice.trim(),
        totalPurchase: 0,
        outstandingDebt: 0,
      });

      setSelectedCustomerId(created.id);
      setIsNewCustomerModalOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      setNewCustNotice('');
    } catch (err) {
      setNewCustError(err instanceof Error ? err.message : 'Failed to register customer.');
    } finally {
      setNewCustLoading(false);
    }
  };

  if (!isOpen) return null;

  const catalogUnit = activeProduct?.unit || 'Pcs';
  const currentAvailable = activeProduct ? activeProduct.quantity : 0;
  const numQty = parseFloat(quantityToSell) || 0;
  const numPrice = parseFloat(unitPrice) || 0;
  const unitMultiplier = getUnitMultiplier(selectedUnit, catalogUnit, activeProduct?.conversionSettings);
  const savedScaledPrice = roundMoney((activeProduct?.sellingPrice || 0) * unitMultiplier);
  const effectiveUnitPrice = numPrice > 0 ? roundMoney(numPrice) : savedScaledPrice;
  const baseStockDeduction = toBaseStockQuantity(numQty, selectedUnit, catalogUnit, activeProduct?.conversionSettings);
  const totalSaleAmount = roundMoney(numQty * effectiveUnitPrice);
  const isOutOfStock = currentAvailable <= 0;
  const isExceedingStock = baseStockDeduction > currentAvailable;
  const parsedPaidAmount = roundMoney(parseFloat(paidAmount) || 0);
  const balanceDue =
    paymentStatus === 'Part Payment'
      ? roundMoney(Math.max(0, totalSaleAmount - parsedPaidAmount))
      : paymentStatus === 'Credit'
      ? totalSaleAmount
      : 0;
  const posChargeAmount = paymentStatus === 'Part Payment' ? parsedPaidAmount : totalSaleAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submitLockRef.current) return;
    setLocalError(null);

    if (!activeProduct) {
      setLocalError('Please select a valid product.');
      return;
    }

    if (numQty <= 0) {
      setLocalError('Sale quantity must be greater than zero.');
      return;
    }

    if (isExceedingStock) {
      setLocalError(
        `Cannot sell ${numQty} ${selectedUnit} (requires ${baseStockDeduction} ${catalogUnit}). Only ${currentAvailable} ${catalogUnit} available in stock!`
      );
      return;
    }

    if (numPrice < 0) {
      setLocalError('Unit price cannot be negative.');
      return;
    }

    if (paymentStatus !== 'Paid' && !selectedCustomerId) {
      setLocalError('Please select or enroll a customer for Credit or Part Payment sales.');
      return;
    }

    if (paymentStatus === 'Part Payment' && (parsedPaidAmount <= 0 || parsedPaidAmount >= totalSaleAmount)) {
      setLocalError('For Part Payment, paid amount must be greater than zero and less than total sale amount.');
      return;
    }

    let customerName = undefined;
    if (selectedCustomerId) {
      const cust = customers.find((c) => c.id === selectedCustomerId);
      if (cust) customerName = cust.customerName;
    }

    const finalUnitPrice = effectiveUnitPrice;

    submitLockRef.current = true;
    try {
      await onSaleCompleted({
        productId: activeProduct.id,
        quantityToSell: numQty,
        unit: selectedUnit,
        unitPrice: finalUnitPrice,
        customerId: selectedCustomerId || undefined,
        customerName,
        paymentMethod,
        paymentStatus,
        paidAmount: paymentStatus === 'Paid' ? totalSaleAmount : (paymentStatus === 'Part Payment' ? parsedPaidAmount : 0),
        isCreditSale: paymentStatus !== 'Paid',
        creditDebtAmount: balanceDue,
        note: saleNote.trim() || undefined,
      });
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/40 dark:bg-navy-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-navy-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-300">
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 bg-navy-950 text-white border-b border-navy-800">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-navy-900 text-amber-500 rounded-xl shadow-inner border border-navy-800">
              <ShoppingCart className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight uppercase">Execute Transaction</h3>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Point of Sale Terminal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-navy-900 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-8 space-y-8">
          {(error || localError) && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-500 text-[10px] font-bold uppercase tracking-widest flex items-start gap-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError || error}</span>
            </div>
          )}

          {/* SECTION: ASSET SELECTION */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Inventory Selection
            </h3>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Product SKU / Name</label>
              <select
                value={activeProduct?.id || ''}
                onChange={(e) => handleProductChange(e.target.value)}
                disabled={loading}
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer uppercase tracking-widest"
              >
                <option value="">-- Choose a Product --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku ? `[${p.sku}] ` : ''}{p.name} {p.colour ? `(${p.colour})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {activeProduct && (
              <div className="flex items-center justify-between px-5 py-4 bg-navy-950 border border-navy-800 rounded-xl">
                <div>
                  <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Available Reserve</div>
                  <div className={`text-sm font-bold font-mono tracking-tight tabular-nums ${isOutOfStock ? 'text-red-500' : 'text-emerald-500'}`}>
                    {currentAvailable} {activeProduct.unit}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Status</div>
                  <div className={`text-[10px] font-black uppercase tracking-widest ${isOutOfStock ? 'text-red-500' : 'text-emerald-500'}`}>
                    {isOutOfStock ? 'Depleted' : 'Operational'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION: QUANTITY & PRICING */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Trade Parameters
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Sale Volume</label>
                  <span className="text-[9px] font-bold text-amber-500">Qty</span>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  disabled={!activeProduct || isOutOfStock}
                  value={quantityToSell}
                  placeholder="0"
                  onChange={(e) => setQuantityToSell(e.target.value)}
                  className={`w-full bg-slate-50 dark:bg-navy-950 border ${
                    isExceedingStock ? 'border-red-500' : 'border-slate-200 dark:border-navy-800'
                  } rounded-xl px-4 py-3 text-xs font-bold font-mono text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500`}
                />
                {/* Fabric measurement presets */}
                <div className="flex flex-wrap gap-1 pt-1">
                  {[0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 5, 10, 12].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setQuantityToSell(String(val))}
                      className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded border transition-colors ${
                        parseFloat(quantityToSell) === val
                          ? 'bg-amber-500 text-navy-950 border-amber-500 font-bold'
                          : 'bg-slate-100 dark:bg-navy-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-navy-800 hover:border-amber-500'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Unit Measure</label>
                  <span className="text-[9px] font-bold text-amber-500">Type</span>
                </div>
                <select
                  value={selectedUnit}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  disabled={!activeProduct}
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-3 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer uppercase tracking-wider"
                >
                  {QUANTITY_UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Unit Value</label>
                  <button
                    type="button"
                    onClick={() => {
                      const mult = getUnitMultiplier(selectedUnit, catalogUnit, activeProduct?.conversionSettings);
                      setUnitPrice(String(Math.round((activeProduct?.sellingPrice || 0) * mult * 100) / 100));
                    }}
                    className="text-[9px] font-bold text-amber-500 uppercase tracking-widest"
                  >
                    Reset
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-emerald-500 font-bold text-xs">₦</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={unitPrice}
                    placeholder="0.00"
                    onChange={(e) => setUnitPrice(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl pl-10 pr-4 py-3 text-xs font-bold font-mono text-emerald-500 tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: ENTITY & SETTLEMENT */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Entity & Settlement
            </h3>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Client Profile</label>
                <button
                  type="button"
                  onClick={() => setIsNewCustomerModalOpen(true)}
                  className="text-[9px] font-bold text-amber-500 uppercase tracking-widest"
                >
                  + Enroll Client
                </button>
              </div>
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  if (!e.target.value) setIsCreditSale(false);
                }}
                className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer uppercase tracking-widest"
              >
                <option value="">Anonymous Checkout</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerName}
                  </option>
                ))}
              </select>
            </div>

             <div className="space-y-4">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Payment Status</label>
              <div className="grid grid-cols-3 gap-3">
                {(['Paid', 'Part Payment', 'Credit'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => {
                      setPaymentStatus(status);
                      if (status === 'Paid') {
                        setPaidAmount(String(totalSaleAmount));
                        setIsCreditSale(false);
                        setCreditDebtAmount('0');
                      } else if (status === 'Credit') {
                        setPaidAmount('0');
                        setIsCreditSale(true);
                        setCreditDebtAmount(String(totalSaleAmount));
                      } else {
                        setIsCreditSale(true);
                        const curPaid = parseFloat(paidAmount) || 0;
                        const clampedPaid = curPaid > 0 && curPaid < totalSaleAmount ? curPaid : 0;
                        setCreditDebtAmount(String(roundMoney(Math.max(0, totalSaleAmount - clampedPaid))));
                      }
                    }}
                    className={`py-3 px-4 rounded-xl text-[10px] font-bold uppercase tracking-widest border transition-all ${
                      paymentStatus === status
                        ? 'bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 border-navy-950 dark:border-white shadow-lg'
                        : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-navy-800 text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {paymentStatus === 'Part Payment' && (
              <div className="space-y-2 pt-2">
                <label className="text-[9px] font-bold text-amber-500 uppercase tracking-widest">Amount Paid (Naira)</label>
                <input
                  type="number"
                  step="any"
                  max={Math.max(0, totalSaleAmount)}
                  value={paidAmount}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPaidAmount(val);
                    const p = roundMoney(parseFloat(val) || 0);
                    setCreditDebtAmount(String(roundMoney(Math.max(0, totalSaleAmount - p))));
                  }}
                  className="w-full bg-white dark:bg-navy-900 border border-amber-500/30 rounded-lg px-3 py-2 text-xs font-bold font-mono text-amber-500 tabular-nums focus:outline-none"
                />
                <div className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">Balance Due: ₦{balanceDue.toLocaleString()}</div>
              </div>
            )}

            <div className="space-y-4">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Payment Method</label>
              <div className="grid grid-cols-3 gap-3">
                {(['Cash', 'Transfer', 'POS'] as const).map((method) => {
                  const isSelected = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      disabled={loading}
                      className={`py-3 px-4 rounded-xl text-[10px] font-bold uppercase tracking-widest border transition-all ${
                        isSelected
                          ? 'bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 border-navy-950 dark:border-white shadow-lg'
                          : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-navy-800 text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {method}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Moniepoint POS Terminal Integration */}
            {paymentMethod === 'POS' && paymentStatus !== 'Credit' && (
              <div className="p-5 rounded-xl bg-blue-500/10 border border-blue-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-blue-500" />
                    <span className="text-[10px] font-bold text-blue-500 uppercase tracking-widest">Moniepoint Terminal</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-blue-500 text-white">PUSH-TO-PAY</span>
                </div>

                {verifiedPosReference ? (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      <div>
                        <div className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest text-left">Verified Confirmed</div>
                        <div className="text-[9px] font-mono text-slate-400">REF: {verifiedPosReference}</div>
                      </div>
                    </div>
                    <button type="button" onClick={() => setVerifiedPosReference(null)} className="text-[9px] font-bold text-slate-400 hover:text-white uppercase underline">Reset</button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsPosModalOpen(true)}
                    className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-all shadow-lg"
                  >
                    <CreditCard className="w-4 h-4" />
                    Dispatch Push Request (₦{posChargeAmount.toLocaleString()})
                  </button>
                )}
              </div>
            )}

            {/* Credit / Debt Logic */}
            {selectedCustomerId && (
              <div className="p-5 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-4">
                <label className="flex items-center gap-3 cursor-pointer group">
                  <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${(isCreditSale || paymentStatus !== 'Paid') ? 'bg-amber-500 border-amber-500' : 'border-slate-300 dark:border-navy-800'}`}>
                    {(isCreditSale || paymentStatus !== 'Paid') && <Check className="w-3.5 h-3.5 text-navy-950" />}
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={isCreditSale || paymentStatus !== 'Paid'}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsCreditSale(checked);
                        if (checked) {
                          setPaymentStatus('Credit');
                          setPaidAmount('0');
                          setCreditDebtAmount(String(totalSaleAmount));
                        } else {
                          setPaymentStatus('Paid');
                          setPaidAmount(String(totalSaleAmount));
                          setCreditDebtAmount('0');
                        }
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 group-hover:text-amber-500 uppercase tracking-widest">Enable Credit Facility</span>
                </label>

                {(isCreditSale || paymentStatus !== 'Paid') && (
                  <div className="space-y-2 pt-2 border-t border-amber-500/10">
                    <label className="text-[9px] font-bold text-amber-500 uppercase tracking-widest">Unpaid Balance (Naira)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={Math.max(0, totalSaleAmount)}
                      value={paymentStatus === 'Credit' ? String(totalSaleAmount) : (paymentStatus === 'Part Payment' ? String(balanceDue) : creditDebtAmount)}
                      onChange={(e) => {
                        const rawVal = e.target.value;
                        setCreditDebtAmount(rawVal);
                        const unpaid = Math.min(totalSaleAmount, Math.max(0, roundMoney(parseFloat(rawVal) || 0)));
                        const upFront = roundMoney(Math.max(0, totalSaleAmount - unpaid));
                        setPaidAmount(String(upFront));
                        if (unpaid <= 0.009) {
                          setPaymentStatus('Paid');
                          setIsCreditSale(false);
                        } else if (unpaid >= totalSaleAmount - 0.009) {
                          setPaymentStatus('Credit');
                          setIsCreditSale(true);
                        } else {
                          setPaymentStatus('Part Payment');
                          setIsCreditSale(true);
                        }
                      }}
                      className="w-full bg-white dark:bg-navy-900 border border-amber-500/30 rounded-lg px-3 py-2 text-xs font-bold font-mono text-amber-500 tabular-nums focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* TOTAL SUMMARY */}
          <div className="p-6 bg-navy-950 border border-navy-800 rounded-xl shadow-inner flex items-center justify-between">
            <div>
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Aggregate Value</div>
              <div className="text-2xl font-bold text-emerald-500 font-mono tracking-tight tabular-nums">
                ₦{totalSaleAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Stock Delta</div>
              <div className="text-xs font-bold text-white font-mono tracking-tight tabular-nums">
                -{numQty} {selectedUnit} {selectedUnit !== catalogUnit && `(${baseStockDeduction} ${catalogUnit})`}
              </div>
            </div>
          </div>

          {/* ACTIONS */}
          <div className="flex items-center justify-end gap-6 pt-6 border-t border-slate-100 dark:border-navy-800/50">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:text-navy-950 dark:hover:text-white transition-colors"
            >
              Abort
            </button>
            <button
              type="submit"
              disabled={loading || isOutOfStock || isExceedingStock}
              className="px-8 py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-[10px] font-bold uppercase tracking-[0.2em] rounded-lg shadow-xl hover:bg-navy-900 dark:hover:bg-amber-400 transition-all flex items-center gap-3 disabled:opacity-50"
            >
              {loading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Finalize Ledger</span>
            </button>
          </div>
        </form>
      </div>


      {/* Quick Register New Customer Modal */}
      {isNewCustomerModalOpen && (
        <div className="fixed inset-0 z-60 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white dark:bg-[#0F172A] rounded-2xl shadow-2xl border border-amber-500/30 max-w-md w-full p-6 animate-in fade-in zoom-in-95 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-base">Register New Customer On-the-Fly</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNewCustomerModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewCustomer} className="mt-4 space-y-3">
              {newCustError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                  <span>{newCustError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Customer Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="e.g. Amina Garba"
                  maxLength={120}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="e.g. +234 803 000 1111"
                  maxLength={30}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Address (Optional)
                </label>
                <input
                  type="text"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  placeholder="e.g. Sabon Gari Market, Kano"
                  maxLength={250}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Notice / Credit Terms (Optional)
                </label>
                <input
                  type="text"
                  value={newCustNotice}
                  onChange={(e) => setNewCustNotice(e.target.value)}
                  placeholder="e.g. Pay within 7 days"
                  maxLength={500}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewCustomerModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={newCustLoading}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md flex items-center gap-1.5"
                >
                  {newCustLoading ? (
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Save &amp; Select Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Moniepoint POS Push Payment Terminal Modal */}
      <MoniepointPosModal
        isOpen={isPosModalOpen}
        onClose={() => setIsPosModalOpen(false)}
        amount={posChargeAmount}
        customerName={customers.find((c) => c.id === selectedCustomerId)?.customerName}
        customerId={selectedCustomerId || undefined}
        defaultNarration={`SU & I MAIZARE Sale: ${activeProduct?.name || 'Product'} (₦${posChargeAmount.toLocaleString()})`}
        onPaymentSuccess={(paymentInfo) => {
          setVerifiedPosReference(paymentInfo.merchantReference);
          setSaleNote(`Moniepoint POS: ${paymentInfo.merchantReference}`);
        }}
      />
    </div>
  );
};
