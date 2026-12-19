import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Product, Customer, ReceiptData, StockMovement } from '../types';
import {
  X,
  ShoppingCart,
  Plus,
  Trash2,
  Copy,
  UserPlus,
  AlertCircle,
  Check,
  Tag,
  CreditCard,
  Smartphone,
  CheckCircle2,
  RefreshCw,
  Receipt,
  FileText,
  Sparkles,
  Scissors,
  Banknote,
  Calendar,
  ArrowLeft,
  Wallet,
  CheckSquare,
  Search,
} from 'lucide-react';
import { createCustomer } from '../services/customerService';
import {
  executeMultiItemSaleTransaction,
  executeEditSaleInvoiceTransaction,
  SaleItemInput,
} from '../services/inventoryService';
import { recordCustomerDebtAddition } from '../services/debtPaymentService';
import { getHumanReadableErrorMessage } from '../firebaseErrors';
import { MoniepointPosModal } from './MoniepointPosModal';
import { QuickOrderBox, QuickOrderLinePrefill } from './QuickOrderBox';
import { QUANTITY_UNIT_OPTIONS, getUnitMultiplier, toBaseStockQuantity } from '../utils/unitConverter';
import { aggregateSaleInvoiceMovements, roundMoney } from '../utils/saleReceiptBuilder';
import { getNigerianTodayDate } from '../utils/profitLossCalculator';

export interface EditingSaleInvoiceInput {
  invoiceNumber: string;
  createdAt?: string;
  movements: StockMovement[];
  customerId?: string;
  customerName?: string;
}

interface CreateInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  customers: Customer[];
  userId?: string;
  onSaleSuccess: (receipt: ReceiptData) => void;
  initialMode?: 'invoice' | 'debt';
  editingInvoice?: EditingSaleInvoiceInput | null;
  onDebtSuccess?: (info: {
    customerId: string;
    customerName: string;
    amount: number;
    previousDebt: number;
    newBalance: number;
    date: string;
  }) => void;
}

interface InvoiceLineItem {
  id: string;
  productId: string;      // empty string '' if manual/custom item
  productName: string;    // manual typed product or fabric name
  quantity: number | string; // starts empty string '', supports decimals (0.25, 0.5, 1.5, etc.)
  unitPrice: number | string; // starts empty string '', supports manual or catalog price in Naira
  unit: string;           // 'yards', 'pcs', 'meters', 'rolls', 'bundle'
  colour?: string;
}

const createEmptyLineItem = (): InvoiceLineItem => ({
  id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  productId: '',
  productName: '',
  quantity: '',
  unitPrice: '',
  unit: 'yards',
  colour: '',
});

const FABRIC_MEASUREMENT_PRESETS = [
  { label: '¼', value: 0.25 },
  { label: '½', value: 0.5 },
  { label: '¾', value: 0.75 },
  { label: '1', value: 1 },
  { label: '1¼', value: 1.25 },
  { label: '1½', value: 1.5 },
  { label: '1¾', value: 1.75 },
  { label: '2', value: 2 },
  { label: '2½', value: 2.5 },
  { label: '3', value: 3 },
  { label: '3½', value: 3.5 },
] as const;

const AVAILABLE_UNITS = QUANTITY_UNIT_OPTIONS;

export const CreateInvoiceModal: React.FC<CreateInvoiceModalProps> = ({
  isOpen,
  onClose,
  products,
  customers,
  userId,
  onSaleSuccess,
  initialMode = 'invoice',
  editingInvoice = null,
  onDebtSuccess,
}) => {
  const getTodayDate = () => getNigerianTodayDate();

  // Mode toggle: standard itemized invoice vs ADD DEBT WITHOUT ITEMS
  const [modalMode, setModalMode] = useState<'invoice' | 'debt'>(initialMode);

  // Line items state - starts with a single completely fresh, empty line item
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([createEmptyLineItem()]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  
  // Pricing & Payment state
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [discountValue, setDiscountValue] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Transfer' | 'POS'>('Cash');
  const [paymentStatus, setPaymentStatus] = useState<'Paid' | 'Part Payment' | 'Credit'>('Paid');
  const [paidAmount, setPaidAmount] = useState<string>('');
  const [isCreditSale, setIsCreditSale] = useState<boolean>(false);
  const [creditDebtAmount, setCreditDebtAmount] = useState<string>('0');
  const [saleNote, setSaleNote] = useState<string>('');
  
  // Status states
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quickOrderResetKey, setQuickOrderResetKey] = useState<number>(0);

  // ADD DEBT WITHOUT ITEMS form states
  const [debtCustomerId, setDebtCustomerId] = useState<string>('');
  const [debtCustomerName, setDebtCustomerName] = useState<string>('');
  const [debtAmount, setDebtAmount] = useState<string>('');
  const [debtDate, setDebtDate] = useState<string>(getTodayDate);
  const [debtNote, setDebtNote] = useState<string>('');
  const [debtSubmitting, setDebtSubmitting] = useState<boolean>(false);
  const [debtErrorMsg, setDebtErrorMsg] = useState<string | null>(null);
  const debtSubmitLockRef = useRef<boolean>(false);
  const invoiceSubmitLockRef = useRef<boolean>(false);

  // POS push integration
  const [isPosModalOpen, setIsPosModalOpen] = useState<boolean>(false);
  const [verifiedPosReference, setVerifiedPosReference] = useState<string | null>(null);

  // On-the-fly Customer Creation Modal State
  const [isNewCustOpen, setIsNewCustOpen] = useState<boolean>(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustLoading, setNewCustLoading] = useState(false);
  const [newCustError, setNewCustError] = useState<string | null>(null);

  // Bulk Product Selection state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkCategory, setBulkCategory] = useState('all');
  const [checkedBulkIds, setCheckedBulkIds] = useState<Record<string, boolean>>({});

  const productCategories = useMemo(() => {
    const cats = new Set<string>();
    products.forEach((p) => {
      if (p.category) cats.add(p.category);
    });
    return Array.from(cats);
  }, [products]);

  const filteredBulkProducts = useMemo(() => {
    return products.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(bulkSearch.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(bulkSearch.toLowerCase())) ||
        (p.colour && p.colour.toLowerCase().includes(bulkSearch.toLowerCase()));
      const matchCat = bulkCategory === 'all' || p.category === bulkCategory;
      return matchSearch && matchCat;
    });
  }, [products, bulkSearch, bulkCategory]);

  const handleToggleBulkCheck = (productId: string) => {
    setCheckedBulkIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  };

  const handleSelectAllFiltered = (select: boolean) => {
    const nextMap = { ...checkedBulkIds };
    filteredBulkProducts.forEach((p) => {
      nextMap[p.id] = select;
    });
    setCheckedBulkIds(nextMap);
  };

  const handleAddSelectedBulkToInvoice = () => {
    const selectedProdIds = Object.keys(checkedBulkIds).filter((id) => checkedBulkIds[id]);
    if (selectedProdIds.length === 0) {
      return;
    }

    setLineItems((prev) => {
      const hasEmptyFirstRow =
        prev.length === 1 && !prev[0].productId && !prev[0].productName.trim() && !prev[0].quantity;

      let newItems = hasEmptyFirstRow ? [] : [...prev];

      selectedProdIds.forEach((prodId, idx) => {
        const prod = products.find((p) => p.id === prodId);
        if (!prod) return;

        const existingIndex = newItems.findIndex((li) => li.productId === prod.id);
        if (existingIndex >= 0) {
          const currQty = parseFloat(String(newItems[existingIndex].quantity)) || 0;
          newItems[existingIndex] = {
            ...newItems[existingIndex],
            quantity: currQty + 1,
          };
        } else {
          const formattedName = prod.colour ? `${prod.name} (${prod.colour})` : prod.name;
          newItems.push({
            id: `bulk-${prod.id}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            productId: prod.id,
            productName: formattedName,
            quantity: 1,
            unitPrice: prod.sellingPrice > 0 ? prod.sellingPrice : '',
            unit: prod.unit || 'yards',
            colour: prod.colour || '',
          });
        }
      });

      return newItems.length > 0 ? newItems : [createEmptyLineItem()];
    });

    setCheckedBulkIds({});
    setIsBulkModalOpen(false);
  };

  const handleLoadQuickOrderItems = (prefillItems: QuickOrderLinePrefill[]) => {
    if (!prefillItems || prefillItems.length === 0) return;
    setErrorMsg(null);

    setLineItems((prev) => {
      const hasEmptyFirstRow =
        prev.length === 1 && !prev[0].productId && !prev[0].productName.trim() && !prev[0].quantity;

      const nextItems = hasEmptyFirstRow ? [] : [...prev];

      prefillItems.forEach((item, idx) => {
        const existingIndex = item.productId
          ? nextItems.findIndex(
              (li) => li.productId === item.productId && li.unit === (item.unit || li.unit)
            )
          : -1;

        if (existingIndex >= 0) {
          const currQty = parseFloat(String(nextItems[existingIndex].quantity)) || 0;
          nextItems[existingIndex] = {
            ...nextItems[existingIndex],
            quantity: roundMoney(currQty + item.quantity),
          };
        } else {
          nextItems.push({
            id: `qo-${item.productId || 'custom'}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            productId: item.productId,
            productName: item.productName,
            quantity: item.quantity > 0 ? item.quantity : '',
            unitPrice: item.unitPrice > 0 ? item.unitPrice : '',
            unit: item.unit || 'Pcs',
            colour: item.colour || '',
          });
        }
      });

      return nextItems.length > 0 ? nextItems : [createEmptyLineItem()];
    });
  };

  // Helper to completely reset the form to a fresh, empty invoice
  const resetForm = () => {
    setLineItems([createEmptyLineItem()]);
    setSelectedCustomerId('');
    setDiscountType('fixed');
    setDiscountValue('0');
    setPaymentMethod('Cash');
    setPaymentStatus('Paid');
    setPaidAmount('');
    setIsCreditSale(false);
    setCreditDebtAmount('0');
    setSaleNote('');
    setErrorMsg(null);
    setDebtCustomerId('');
    setDebtCustomerName('');
    setDebtAmount('');
    setDebtDate(getTodayDate());
    setDebtNote('');
    setDebtErrorMsg(null);
    setVerifiedPosReference(null);
    setIsPosModalOpen(false);
    setNewCustName('');
    setNewCustPhone('');
    setNewCustAddress('');
    setNewCustError(null);
    setQuickOrderResetKey((k) => k + 1);
  };

  const normalizeCustomerName = (name?: string) =>
    (name || '').trim().replace(/\s+/g, ' ').toLowerCase();

  const isEditing = Boolean(editingInvoice && editingInvoice.movements && editingInvoice.movements.length > 0);

  // Base quantities already consumed by the original invoice when editing
  const originalCatalogBaseQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!editingInvoice?.movements) return map;
    for (const m of editingInvoice.movements) {
      if (!m.productId || m.productId.startsWith('manual-') || m.productId === 'manual') continue;
      const prod = products.find((p) => p.id === m.productId);
      const baseQty = toBaseStockQuantity(
        m.quantityChanged || 0,
        m.unit || prod?.unit || 'pcs',
        prod?.unit || 'pcs',
        prod?.conversionSettings
      );
      map.set(m.productId, (map.get(m.productId) || 0) + baseQty);
    }
    return map;
  }, [editingInvoice, products]);

  // Populate form when editing an existing invoice, or reset to fresh empty invoice
  useEffect(() => {
    if (!isOpen) return;
    resetForm();

    if (editingInvoice && editingInvoice.movements && editingInvoice.movements.length > 0) {
      setModalMode('invoice');
      const agg = aggregateSaleInvoiceMovements(editingInvoice.movements);

      let matchedCustomerId = '';
      if (editingInvoice.customerId && customers.some((c) => c.id === editingInvoice.customerId)) {
        matchedCustomerId = editingInvoice.customerId;
      } else if (
        editingInvoice.customerName &&
        normalizeCustomerName(editingInvoice.customerName) !== 'walk-in customer'
      ) {
        const byName = customers.find(
          (c) => normalizeCustomerName(c.customerName) === normalizeCustomerName(editingInvoice.customerName)
        );
        if (byName) matchedCustomerId = byName.id;
      }
      setSelectedCustomerId(matchedCustomerId);

      const preloadedItems: InvoiceLineItem[] = editingInvoice.movements.map((m, idx) => {
        const isManual = !m.productId || m.productId.startsWith('manual-') || m.productId === 'manual';
        const matchedProd = !isManual ? products.find((p) => p.id === m.productId) : undefined;
        const qty = m.quantityChanged || 0;
        const unitPrice =
          typeof m.unitPrice === 'number' && m.unitPrice > 0
            ? m.unitPrice
            : qty > 0
            ? roundMoney((m.totalAmount || 0) / qty)
            : 0;
        const displayName = m.productName || matchedProd?.name || '';
        return {
          id: `edit-${m.id}-${idx}-${Date.now()}`,
          productId: matchedProd ? matchedProd.id : '',
          productName: displayName,
          quantity: qty > 0 ? qty : '',
          unitPrice: unitPrice > 0 ? unitPrice : '',
          unit: m.unit || matchedProd?.unit || 'yards',
          colour: m.colour || matchedProd?.colour || '',
        };
      });
      setLineItems(preloadedItems.length > 0 ? preloadedItems : [createEmptyLineItem()]);

      setDiscountType('fixed');
      setDiscountValue(String(agg.discountAmount || 0));

      const rawMethod = (agg.paymentMethod || editingInvoice.movements[0]?.paymentMethod || 'Cash').toLowerCase();
      if (rawMethod.includes('pos')) setPaymentMethod('POS');
      else if (rawMethod.includes('transfer')) setPaymentMethod('Transfer');
      else setPaymentMethod('Cash');

      setPaymentStatus(agg.paymentStatus);
      setIsCreditSale(agg.paymentStatus !== 'Paid');
      setPaidAmount(
        agg.paymentStatus === 'Paid'
          ? String(agg.netTotalAmount)
          : agg.paymentStatus === 'Part Payment'
          ? String(agg.paidAmount)
          : '0'
      );
      setCreditDebtAmount(String(agg.creditDebtAmount || 0));
      setSaleNote(editingInvoice.movements.find((m) => m.note)?.note || '');
    } else {
      setModalMode(initialMode);
    }
  }, [isOpen, initialMode, editingInvoice]);

  // Selected customer details
  const selectedCustomer = useMemo(() => {
    return customers.find((c) => c.id === selectedCustomerId) || null;
  }, [customers, selectedCustomerId]);

  const selectedDebtCustomer = useMemo(() => {
    if (debtCustomerId) {
      const byId = customers.find((c) => c.id === debtCustomerId);
      if (byId) return byId;
    }
    const normalized = normalizeCustomerName(debtCustomerName);
    if (!normalized) return null;
    return customers.find((c) => normalizeCustomerName(c.customerName) === normalized) || null;
  }, [customers, debtCustomerId, debtCustomerName]);

  // Handle adding a new line item - starts completely fresh and empty
  const handleAddLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      createEmptyLineItem(),
    ]);
  };

  // Handle duplicating an existing line item
  const handleDuplicateLineItem = (itemToDup: InvoiceLineItem) => {
    setLineItems((prev) => [
      ...prev,
      {
        ...itemToDup,
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      },
    ]);
  };

  // Handle removing a line item
  const handleRemoveLineItem = (id: string) => {
    if (lineItems.length <= 1) return;
    setLineItems((prev) => prev.filter((item) => item.id !== id));
  };

  // Handle manual product name change
  const handleItemNameChange = (lineId: string, name: string) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === lineId ? { ...item, productName: name } : item))
    );
  };

  // Handle catalog dropdown selection (optional shortcut)
  const handleItemCatalogSelect = (lineId: string, productId: string) => {
    if (!productId || productId === 'manual') {
      setLineItems((prev) =>
        prev.map((item) =>
          item.id === lineId
            ? { ...item, productId: '', productName: '', unitPrice: '', colour: '' }
            : item
        )
      );
      return;
    }

    const prod = products.find((p) => p.id === productId);
    if (prod) {
      setLineItems((prev) =>
        prev.map((item) => {
          if (item.id === lineId) {
            const formattedName = prod.colour ? `${prod.name} (${prod.colour})` : prod.name;
            return {
              ...item,
              productId: prod.id,
              productName: formattedName,
              unitPrice: prod.sellingPrice > 0 ? prod.sellingPrice : '',
              unit: prod.unit || item.unit || 'yards',
              colour: prod.colour || '',
            };
          }
          return item;
        })
      );
    }
  };

  // Safe numerical parsers for line items
  const getItemQty = (item: InvoiceLineItem): number => {
    if (typeof item.quantity === 'number') return item.quantity;
    const parsed = parseFloat(String(item.quantity));
    return isNaN(parsed) ? 0 : parsed;
  };

  const getItemPrice = (item: InvoiceLineItem): number => {
    if (typeof item.unitPrice === 'number') return item.unitPrice;
    const parsed = parseFloat(String(item.unitPrice));
    return isNaN(parsed) ? 0 : parsed;
  };

  const getItemSubtotal = (item: InvoiceLineItem): number => {
    return roundMoney(getItemQty(item) * getItemPrice(item));
  };

  // Handle quantity change (supports strings and decimals)
  const handleItemQtyChange = (lineId: string, val: string) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === lineId ? { ...item, quantity: val } : item))
    );
  };

  // Handle preset quantity click
  const handlePresetQty = (lineId: string, val: number) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === lineId ? { ...item, quantity: val } : item))
    );
  };

  // Handle unit price change
  const handleItemPriceChange = (lineId: string, val: string) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === lineId ? { ...item, unitPrice: val } : item))
    );
  };

  // Handle unit change (yards, pcs, meters, Dozen, etc.)
  const handleItemUnitChange = (lineId: string, newUnit: string) => {
    setLineItems((prev) =>
      prev.map((item) => {
        if (item.id !== lineId) return item;

        let newUnitPrice = item.unitPrice;
        if (item.productId && item.productId !== 'manual') {
          const prod = products.find((p) => p.id === item.productId);
          if (prod && prod.sellingPrice > 0) {
            const oldMult = getUnitMultiplier(item.unit, prod.unit, prod.conversionSettings);
            const newMult = getUnitMultiplier(newUnit, prod.unit, prod.conversionSettings);
            const currentP = typeof item.unitPrice === 'number' ? item.unitPrice : parseFloat(String(item.unitPrice)) || 0;
            const basePrice = currentP > 0 ? (oldMult > 0 ? currentP / oldMult : prod.sellingPrice) : prod.sellingPrice;
            newUnitPrice = Math.round((basePrice * newMult) * 100) / 100;
          }
        }

        return { ...item, unit: newUnit, unitPrice: newUnitPrice };
      })
    );
  };

  // Calculations: All calculated strictly from the current invoice data
  const grossSubtotal = useMemo(() => {
    return roundMoney(lineItems.reduce((sum, item) => sum + getItemSubtotal(item), 0));
  }, [lineItems]);

  const discountAmount = useMemo(() => {
    const val = parseFloat(discountValue) || 0;
    if (val <= 0 || grossSubtotal <= 0) return 0;
    if (discountType === 'percent') {
      return roundMoney(Math.min(grossSubtotal, (grossSubtotal * val) / 100));
    }
    return roundMoney(Math.min(grossSubtotal, val));
  }, [grossSubtotal, discountType, discountValue]);

  const netTotalAmount = roundMoney(Math.max(0, grossSubtotal - discountAmount));
  const parsedPaidAmount = roundMoney(parseFloat(paidAmount) || 0);
  const balanceDue =
    paymentStatus === 'Part Payment'
      ? roundMoney(Math.max(0, netTotalAmount - parsedPaidAmount))
      : paymentStatus === 'Credit'
      ? netTotalAmount
      : 0;

  // Quick Customer Creation
  const handleCreateNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      setNewCustError('Merchant account ID not available.');
      return;
    }
    if (!newCustName.trim()) {
      setNewCustError('Customer name is required.');
      return;
    }

    setNewCustLoading(true);
    setNewCustError(null);
    try {
      const created = await createCustomer(userId, {
        customerName: newCustName.trim(),
        phoneNumber: newCustPhone.trim() || 'NIL',
        address: newCustAddress.trim(),
        totalPurchase: 0,
        outstandingDebt: 0,
      });

      setSelectedCustomerId(created.id);
      setDebtCustomerId(created.id);
      setDebtCustomerName(created.customerName);
      setIsNewCustOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
    } catch (err: any) {
      setNewCustError(getHumanReadableErrorMessage(err) || err?.message || 'Failed to create customer record.');
    } finally {
      setNewCustLoading(false);
    }
  };

  // Submit Debt Without Items (No Product, No Quantity, No Unit Price, No Inventory Change)
  const handleSubmitDebtWithoutItems = async (e: React.FormEvent) => {
    e.preventDefault();
    if (debtSubmitting || debtSubmitLockRef.current) {
      return;
    }

    if (!userId) {
      setDebtErrorMsg('Merchant session not active.');
      return;
    }

    setDebtErrorMsg(null);

    const trimmedName = debtCustomerName.trim().replace(/\s+/g, ' ');
    if (!trimmedName && !debtCustomerId) {
      setDebtErrorMsg('Please select an existing customer or enter a Customer Name.');
      return;
    }

    const parsedAmount = parseFloat(debtAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setDebtErrorMsg('Please enter a valid Debt Amount (₦) greater than zero.');
      return;
    }

    const effectiveDate = debtDate.trim() || getTodayDate();

    debtSubmitLockRef.current = true;
    setDebtSubmitting(true);
    try {
      let targetCustomer =
        (debtCustomerId ? customers.find((c) => c.id === debtCustomerId) : null) ||
        selectedDebtCustomer;

      if (!targetCustomer) {
        const normalizedTarget = normalizeCustomerName(trimmedName);
        targetCustomer =
          customers.find((c) => normalizeCustomerName(c.customerName) === normalizedTarget) || null;
      }

      if (!targetCustomer) {
        targetCustomer = await createCustomer(userId, {
          customerName: trimmedName,
          phoneNumber: 'NIL',
          address: '',
          notice: '',
          totalPurchase: 0,
          outstandingDebt: 0,
        });
      }

      const previousDebt = targetCustomer.outstandingDebt || 0;
      const effectiveCustomerName = targetCustomer.customerName || trimmedName;
      const effectiveReason = debtNote.trim() || 'Debt added without items';

      await recordCustomerDebtAddition(userId, {
        customerId: targetCustomer.id,
        customerName: effectiveCustomerName,
        amount: parsedAmount,
        date: effectiveDate,
        reason: effectiveReason,
      });

      const newBalance = previousDebt + parsedAmount;

      resetForm();
      onClose();
      onDebtSuccess?.({
        customerId: targetCustomer.id,
        customerName: effectiveCustomerName,
        amount: parsedAmount,
        previousDebt,
        newBalance,
        date: effectiveDate,
      });
    } catch (err: any) {
      setDebtErrorMsg(getHumanReadableErrorMessage(err) || err?.message || 'Failed to save customer debt.');
    } finally {
      debtSubmitLockRef.current = false;
      setDebtSubmitting(false);
    }
  };

  // Submit Sale Invoice
  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || invoiceSubmitLockRef.current) return;
    if (!userId) {
      setErrorMsg('Merchant session not active.');
      return;
    }

    setErrorMsg(null);

    // Validations
    if (lineItems.length === 0) {
      setErrorMsg('Please add at least one product line item to the invoice.');
      return;
    }

    const requestedByProduct = new Map<string, number>();

    for (let i = 0; i < lineItems.length; i++) {
      const item = lineItems[i];
      if (!item.productName.trim()) {
        setErrorMsg(`Please enter or select a Product / Fabric Name for Item #${i + 1}.`);
        return;
      }
      const qty = getItemQty(item);
      if (qty <= 0) {
        setErrorMsg(`Please enter a valid Quantity greater than 0 for "${item.productName}".`);
        return;
      }
      const price = getItemPrice(item);
      if (price < 0) {
        setErrorMsg(`Unit price for "${item.productName}" cannot be negative.`);
        return;
      }

      // If linked to catalog, verify cumulative available stock (accounting for original invoice qty when editing)
      if (item.productId && item.productId !== 'manual') {
        const p = products.find((prod) => prod.id === item.productId);
        if (p) {
          const baseReq = toBaseStockQuantity(qty, item.unit, p.unit, p.conversionSettings);
          const cumulativeReq = (requestedByProduct.get(p.id) || 0) + baseReq;
          requestedByProduct.set(p.id, cumulativeReq);
          const effectiveAvailable = p.quantity + (originalCatalogBaseQtyMap.get(p.id) || 0);
          if (cumulativeReq > effectiveAvailable + 0.0001) {
            setErrorMsg(
              `Insufficient stock for "${p.name}"! Available: ${effectiveAvailable} ${p.unit || 'units'}, but requested ${cumulativeReq} ${p.unit || 'units'}.`
            );
            return;
          }
        }
      }
    }

    if (paymentStatus !== 'Paid' && !selectedCustomerId) {
      setErrorMsg('Please select or enroll a customer for Credit or Part Payment invoices so the unpaid balance is tracked.');
      return;
    }

    if (paymentStatus === 'Part Payment') {
      if (parsedPaidAmount <= 0) {
        setErrorMsg('For Part Payment, please specify the Amount Paid received.');
        return;
      }
      if (parsedPaidAmount >= netTotalAmount) {
        setErrorMsg('For Part Payment, Amount Paid must be less than the Net Total (otherwise select "Paid").');
        return;
      }
    }

    invoiceSubmitLockRef.current = true;
    setSubmitting(true);
    try {
      const salePayload: SaleItemInput[] = lineItems.map((item) => ({
        productId: item.productId || undefined,
        productName: item.productName.trim().slice(0, 150),
        unit: item.unit || 'yards',
        colour: item.colour || undefined,
        quantityToSell: getItemQty(item),
        unitPrice: getItemPrice(item),
      }));

      const txPayload = {
        items: salePayload,
        customerId: selectedCustomerId || undefined,
        customerName: selectedCustomer?.customerName,
        customerPhone: selectedCustomer?.phoneNumber,
        customerAddress: selectedCustomer?.address,
        paymentMethod,
        paymentStatus,
        paidAmount: paymentStatus === 'Paid' ? netTotalAmount : (paymentStatus === 'Part Payment' ? parsedPaidAmount : 0),
        isCreditSale: paymentStatus !== 'Paid',
        creditDebtAmount: balanceDue,
        discountAmount,
        note: saleNote.trim().slice(0, 500) || undefined,
      };

      const receipt = isEditing && editingInvoice
        ? await executeEditSaleInvoiceTransaction(
            userId,
            {
              invoiceNumber: editingInvoice.invoiceNumber,
              createdAt: editingInvoice.createdAt,
              movements: editingInvoice.movements,
            },
            txPayload
          )
        : await executeMultiItemSaleTransaction(userId, txPayload);

      // Completely reset invoice form so next sale starts fresh
      resetForm();
      onClose();
      onSaleSuccess(receipt);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to process sales invoice transaction.');
    } finally {
      invoiceSubmitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/70 dark:bg-navy-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="relative bg-white dark:bg-navy-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-5 bg-navy-950 text-white border-b border-amber-500/25 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="p-2.5 sm:p-3 bg-navy-900 text-amber-400 rounded-xl border border-amber-500/30 shadow-inner shrink-0">
              {modalMode === 'debt' ? <Banknote className="w-6 h-6" /> : <Receipt className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black tracking-tight uppercase flex items-center gap-2 text-white">
                <span>
                  {modalMode === 'debt'
                    ? 'ADD DEBT WITHOUT ITEMS'
                    : isEditing && editingInvoice
                    ? `EDIT INVOICE #${editingInvoice.invoiceNumber}`
                    : 'NEW SALE / CREATE INVOICE'}
                </span>
              </h2>
              <p className="text-xs font-bold text-amber-400 uppercase tracking-wide mt-0.5 truncate">
                SU &amp; I MAIZARE{' '}
                {modalMode === 'debt'
                  ? 'Customer Debt Ledger Entry'
                  : isEditing
                  ? 'Invoice Adjustment & Ledger Sync'
                  : 'Fabric & Retail Terminal'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 ml-auto">
            {modalMode === 'invoice' ? (
              !isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setDebtErrorMsg(null);
                    if (selectedCustomer) {
                      setDebtCustomerId(selectedCustomer.id);
                      setDebtCustomerName(selectedCustomer.customerName);
                    }
                    setModalMode('debt');
                  }}
                  className="px-3.5 sm:px-4 py-2 bg-amber-500 hover:bg-amber-400 text-navy-950 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-amber-500/25 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span>ADD DEBT WITHOUT ITEMS</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => setModalMode('invoice')}
                className="px-3.5 sm:px-4 py-2 bg-navy-900 hover:bg-navy-800 text-amber-400 border border-amber-500/40 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back to Sale Invoice</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-navy-900 transition-all cursor-pointer shrink-0"
              aria-label="Close invoice form"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* Mode Body Switcher */}
        {modalMode === 'debt' ? (
          <form onSubmit={handleSubmitDebtWithoutItems} className="p-4 sm:p-7 md:p-8 space-y-5 flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-navy-950/60">
            {debtErrorMsg && (
              <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-600 dark:text-rose-400 text-sm font-bold flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{debtErrorMsg}</span>
              </div>
            )}

            {/* Theme Callout Banner */}
            <div className="p-4 sm:p-5 rounded-2xl bg-navy-950 text-white border border-amber-500/30 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-amber-400">
                    Record Customer Debt Without Product Items
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed">
                    Record money owed directly to a customer&apos;s balance. No product name, quantity, unit price, or stock deduction is required.
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Selection & Name Card */}
            <div className="p-5 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  <span>Customer Details</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsNewCustOpen(true)}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 uppercase tracking-wide flex items-center gap-1.5 cursor-pointer py-1 px-2.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-500/10 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>+ Register New Client</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Select Existing Customer */}
                <div className="space-y-1.5">
                  <label htmlFor="debt-existing-customer" className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide block">
                    Select Existing Customer
                  </label>
                  <select
                    id="debt-existing-customer"
                    value={debtCustomerId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDebtCustomerId(val);
                      if (val) {
                        const found = customers.find((c) => c.id === val);
                        if (found) setDebtCustomerName(found.customerName);
                      } else {
                        setDebtCustomerName('');
                      }
                    }}
                    className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all cursor-pointer"
                  >
                    <option value="">-- Select Existing Customer (or type name) --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.customerName} {c.phoneNumber && c.phoneNumber !== 'NIL' ? `(${c.phoneNumber})` : ''} — Bal: ₦{(c.outstandingDebt || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Customer Name */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="debt-customer-name" className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide block">
                      Customer Name <span className="text-rose-500">*</span>
                    </label>
                    {debtCustomerId && (
                      <button
                        type="button"
                        onClick={() => {
                          setDebtCustomerId('');
                          setDebtCustomerName('');
                        }}
                        className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        Unlink / Enter Different Customer
                      </button>
                    )}
                  </div>
                  <input
                    id="debt-customer-name"
                    type="text"
                    required
                    maxLength={120}
                    value={debtCustomerName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setDebtCustomerName(nextName);
                      if (!nextName.trim()) {
                        setDebtCustomerId('');
                        return;
                      }
                      if (debtCustomerId) {
                        const selected = customers.find((c) => c.id === debtCustomerId);
                        if (!selected) {
                          setDebtCustomerId('');
                        }
                        // Keep selected existing customer linked while user stays on it unless cleared or another customer matches
                        return;
                      }
                      const matched = customers.find(
                        (c) => normalizeCustomerName(c.customerName) === normalizeCustomerName(nextName)
                      );
                      if (matched) {
                        setDebtCustomerId(matched.id);
                      }
                    }}
                    placeholder="Enter or select customer name"
                    className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                  />
                </div>
              </div>

              {/* Live Customer Balance Preview */}
              {selectedDebtCustomer ? (
                <div className="p-4 rounded-xl bg-navy-950/95 border border-amber-500/30 text-white space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                    <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Linked to Existing Customer: <strong className="text-white">{selectedDebtCustomer.customerName}</strong>
                      </span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      ID: #{selectedDebtCustomer.id.slice(0, 8)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Current Outstanding Balance
                      </span>
                      <span className="text-sm sm:text-base font-mono font-black text-amber-400 tabular-nums">
                        ₦{(selectedDebtCustomer.outstandingDebt || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Debt Being Added
                      </span>
                      <span className="text-sm sm:text-base font-mono font-black text-emerald-400 tabular-nums">
                        +₦{(parseFloat(debtAmount) > 0 ? parseFloat(debtAmount) : 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                        Projected New Balance
                      </span>
                      <span className="text-sm sm:text-base font-mono font-black text-white tabular-nums">
                        ₦{((selectedDebtCustomer.outstandingDebt || 0) + (parseFloat(debtAmount) > 0 ? parseFloat(debtAmount) : 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>
              ) : debtCustomerName.trim() ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>
                    A new customer ledger account for <strong>{debtCustomerName.trim()}</strong> will be created automatically with this debt balance.
                  </span>
                </div>
              ) : null}
            </div>

            {/* Debt Amount, Date & Optional Description */}
            <div className="p-5 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2">
                <Banknote className="w-4 h-4" />
                <span>Debt Amount &amp; Date</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Debt Amount (₦) */}
                <div className="space-y-1.5">
                  <label htmlFor="debt-amount-input" className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide block">
                    Debt Amount (₦) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-amber-500 font-black text-base pointer-events-none">
                      ₦
                    </span>
                    <input
                      id="debt-amount-input"
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={debtAmount}
                      onChange={(e) => setDebtAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl pl-9 pr-4 py-3 text-base font-mono font-black text-slate-900 dark:text-amber-400 tabular-nums focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                    />
                  </div>
                </div>

                {/* Debt Date */}
                <div className="space-y-1.5">
                  <label htmlFor="debt-date-input" className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-500" />
                    <span>Debt Date</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="debt-date-input"
                    type="date"
                    required
                    value={debtDate}
                    onChange={(e) => setDebtDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                  />
                </div>
              </div>

              {/* Optional Description / Note */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="debt-note-input" className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
                    Optional Description / Note
                  </label>
                  <span className="text-[10px] font-mono text-slate-400">{debtNote.length}/500</span>
                </div>
                <textarea
                  id="debt-note-input"
                  rows={3}
                  maxLength={500}
                  value={debtNote}
                  onChange={(e) => setDebtNote(e.target.value)}
                  placeholder="Optional description or note (e.g. Opening balance brought forward, cash advance, old credit)"
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all resize-none"
                />
              </div>
            </div>

            {/* Footer Action Banner */}
            <div className="p-5 sm:p-6 bg-navy-950 border border-amber-500/30 rounded-2xl shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4 text-white">
              <div className="space-y-0.5 w-full sm:w-auto text-center sm:text-left">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Debt Amount To Record
                </div>
                <div className="text-2xl sm:text-3xl font-black text-amber-400 font-mono tracking-tight tabular-nums">
                  ₦{(parseFloat(debtAmount) > 0 ? parseFloat(debtAmount) : 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-slate-400 font-medium">
                  No inventory stock will be deducted
                </div>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  disabled={debtSubmitting}
                  onClick={onClose}
                  className="px-5 py-3 text-xs font-bold text-slate-300 hover:text-white uppercase transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={debtSubmitting}
                  className="flex-1 sm:flex-initial px-7 py-3.5 bg-amber-500 hover:bg-amber-400 text-navy-950 text-xs font-black uppercase tracking-wider rounded-xl shadow-xl shadow-amber-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-95"
                >
                  {debtSubmitting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4 stroke-[3]" />
                  )}
                  <span>Save Debt</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
        /* Invoice Form Body */
        <form onSubmit={handleSubmitInvoice} className="p-4 sm:p-7 md:p-8 space-y-6 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          {errorMsg && (
            <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-600 dark:text-rose-400 text-sm font-bold flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 1. CUSTOMER INFORMATION */}
          <div className="p-5 bg-white dark:bg-navy-950/60 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Customer Account &amp; Identity
              </h3>
              <button
                type="button"
                onClick={() => setIsNewCustOpen(true)}
                className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 uppercase tracking-wide flex items-center gap-1.5 cursor-pointer py-1 px-2.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-500/10 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>+ Register New Client</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Select Customer</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    setSelectedCustomerId(e.target.value);
                    if (!e.target.value) setIsCreditSale(false);
                  }}
                  className="w-full bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all cursor-pointer"
                >
                  <option value="">Walk-in Customer / Cash Checkout</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customerName} {c.phoneNumber ? `(${c.phoneNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {selectedCustomer && (
                <div className="p-3.5 bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 space-y-1 text-xs">
                  <div className="font-extrabold text-sm text-slate-900 dark:text-white">{selectedCustomer.customerName}</div>
                  <div className="text-slate-500 dark:text-slate-400 font-medium">{selectedCustomer.phoneNumber || 'No phone recorded'}</div>
                  {selectedCustomer.address && <div className="text-slate-400 text-xs truncate">{selectedCustomer.address}</div>}
                  <div className="text-amber-500 font-bold text-xs mt-1">
                    Outstanding Balance: ₦{(selectedCustomer.outstandingDebt || 0).toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* QUICK ORDER BOX */}
          <QuickOrderBox
            products={products}
            onGenerateInvoice={handleLoadQuickOrderItems}
            resetTrigger={quickOrderResetKey}
          />

          {/* 2. PRODUCT LINE ITEMS */}
          <div className="p-5 bg-white dark:bg-navy-950/60 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4" />
                  Invoice Line Items ({lineItems.length})
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Type any fabric/product directly, or choose from catalog. Quick-click yardage buttons for fabric cuts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(true)}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-navy-950 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-md transition-all active:scale-95"
                >
                  <CheckSquare className="w-4 h-4" />
                  <span>+ Bulk Select Products</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-md transition-all active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Add Item</span>
                </button>
              </div>
            </div>

            {/* Line Items List */}
            <div className="space-y-4">
              {lineItems.map((item, index) => {
                const selectedProduct = products.find((p) => p.id === item.productId);
                const itemQty = getItemQty(item);
                const itemPrice = getItemPrice(item);
                const lineTotal = roundMoney(itemQty * itemPrice);
                const effectiveAvailable = selectedProduct
                  ? selectedProduct.quantity + (originalCatalogBaseQtyMap.get(selectedProduct.id) || 0)
                  : 0;
                const totalRequestedForProduct = selectedProduct
                  ? lineItems
                      .filter((li) => li.productId === selectedProduct.id)
                      .reduce(
                        (s, li) => s + toBaseStockQuantity(getItemQty(li), li.unit, selectedProduct.unit, selectedProduct.conversionSettings),
                        0
                      )
                  : 0;
                const isOutOfStock = selectedProduct ? effectiveAvailable <= 0 : false;
                const isExceedingStock =
                  selectedProduct && itemQty > 0
                    ? totalRequestedForProduct > effectiveAvailable + 0.0001
                    : false;

                return (
                  <div
                    key={item.id}
                    className="p-5 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm space-y-4 relative transition-all"
                  >
                    {/* Item Card Header */}
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-navy-800 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-black text-amber-500 font-mono uppercase bg-amber-500/10 px-2 py-0.5 rounded-md">
                          Item #{index + 1}
                        </span>
                        {item.productId ? (
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            <span>Linked to Catalog Product</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <Scissors className="w-3.5 h-3.5" />
                            <span>Custom / Direct Product</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDuplicateLineItem(item)}
                          className="text-slate-500 hover:text-amber-500 text-xs font-bold flex items-center gap-1 cursor-pointer py-1 px-2 rounded-lg hover:bg-slate-200 dark:hover:bg-navy-900 transition-colors"
                          title="Duplicate this item"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Duplicate</span>
                        </button>
                        {lineItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLineItem(item.id)}
                            className="text-rose-500 hover:text-rose-400 text-xs font-bold flex items-center gap-1 cursor-pointer py-1 px-2 rounded-lg hover:bg-rose-500/10 transition-colors"
                            title="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span className="hidden sm:inline">Remove</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Row 1: Product Name & Catalog Selector */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                      {/* Manual Product Name Input */}
                      <div className="lg:col-span-7 space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center gap-1">
                          <span>Product / Fabric Name</span>
                          <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={item.productName}
                          onChange={(e) => handleItemNameChange(item.id, e.target.value)}
                          placeholder="Type product name directly (e.g. Swiss Voile Brocade, Royal Atiku, Cashmere)"
                          className="w-full bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                        />
                      </div>

                      {/* Optional Catalog Dropdown Shortcut */}
                      <div className="lg:col-span-5 space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                          Select from Catalog (Optional Shortcut)
                        </label>
                        <select
                          value={item.productId}
                          onChange={(e) => handleItemCatalogSelect(item.id, e.target.value)}
                          className="w-full bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-3.5 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all cursor-pointer"
                        >
                          <option value="">-- Custom / Manual Entry (Not in Catalog) --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku ? `[${p.sku}] ` : ''}{p.name} {p.colour ? `(${p.colour})` : ''} - ₦{p.sellingPrice.toLocaleString()} ({p.quantity} {p.unit} left)
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row 2: Quantity, Fabric Measurement Presets, Unit Price & Subtotal */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start pt-1">
                      {/* Quantity & Unit */}
                      <div className="md:col-span-6 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                            Quantity / Length
                          </label>
                          <span className="text-[11px] text-amber-500 font-bold">
                            Supports Decimals (e.g. 1.5, 0.25)
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            inputMode="decimal"
                            placeholder="0"
                            value={item.quantity}
                            onChange={(e) => handleItemQtyChange(item.id, e.target.value)}
                            className={`flex-1 min-w-[92px] min-h-[44px] bg-white dark:bg-navy-900 border ${
                              isExceedingStock ? 'border-rose-500' : 'border-slate-300 dark:border-navy-700'
                            } rounded-xl px-4 py-2.5 text-base font-mono font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all`}
                          />

                          {/* Unit Selector */}
                          <select
                            value={item.unit}
                            onChange={(e) => handleItemUnitChange(item.id, e.target.value)}
                            className="min-w-[110px] max-w-[50%] min-h-[44px] bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer shrink-0"
                          >
                            {item.unit && !AVAILABLE_UNITS.some((u) => u === item.unit) && (
                              <option value={item.unit}>{item.unit}</option>
                            )}
                            {AVAILABLE_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Quick Fabric Measurement Presets */}
                        <div className="space-y-1 pt-1">
                          <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                            Quick Fabric Measurements:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {FABRIC_MEASUREMENT_PRESETS.map((preset) => {
                              const isSelected = item.quantity === preset.value || itemQty === preset.value;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => handlePresetQty(item.id, preset.value)}
                                  className={`py-1.5 px-2.5 sm:px-3 text-xs font-extrabold rounded-lg border transition-all cursor-pointer active:scale-95 ${
                                    isSelected
                                      ? 'bg-amber-500 text-navy-950 border-amber-500 shadow-sm'
                                      : 'bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-navy-700 hover:border-amber-500 hover:text-amber-500'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Unit Price (₦) */}
                      <div className="md:col-span-3 space-y-2">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide block">
                          Unit Price (₦)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-sm pointer-events-none">
                            ₦
                          </span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={item.unitPrice}
                            onChange={(e) => handleItemPriceChange(item.id, e.target.value)}
                            className="w-full bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl pl-8 pr-3 py-2.5 text-sm sm:text-base font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                          />
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Price per {item.unit}
                        </div>
                      </div>

                      {/* Subtotal Display */}
                      <div className="md:col-span-3 space-y-2 md:text-right">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide block">
                          Item Subtotal
                        </label>
                        <div className="text-lg sm:text-xl font-mono font-black text-emerald-500 py-1.5 tabular-nums">
                          ₦{lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {itemQty > 0 ? `${itemQty} ${item.unit}` : '0 ' + item.unit} × ₦{itemPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                    </div>

                    {/* Catalog Stock Warning / Availability Notice */}
                    {selectedProduct && (
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/60 dark:border-navy-800/60 flex-wrap gap-2">
                        {(() => {
                          const baseReq = toBaseStockQuantity(
                            itemQty,
                            item.unit,
                            selectedProduct.unit,
                            selectedProduct.conversionSettings
                          );
                          return (
                            <>
                              <span className={`font-bold ${isOutOfStock || isExceedingStock ? 'text-rose-500' : 'text-emerald-500'}`}>
                                Inventory Balance: {effectiveAvailable} {selectedProduct.unit || 'pcs'} available
                              </span>
                              {isExceedingStock && (
                                <span className="text-rose-500 font-extrabold animate-pulse">
                                  ⚠️ Requested ({itemQty} {item.unit} = {baseReq} {selectedProduct.unit || 'pcs'}) exceeds available stock!
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. DISCOUNT & SETTLEMENT SUMMARY */}
          <div className="p-5 bg-white dark:bg-navy-950/60 rounded-2xl border border-slate-200 dark:border-navy-800 shadow-sm space-y-5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-2">
              <Tag className="w-4 h-4" />
              Discounts &amp; Settlement Options
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Discount Controls */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wide">
                  Apply Discount
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-xl border border-slate-300 dark:border-navy-800 p-1 bg-white dark:bg-navy-900 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDiscountType('fixed')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        discountType === 'fixed'
                          ? 'bg-amber-500 text-navy-950 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      ₦ Fixed
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        discountType === 'percent'
                          ? 'bg-amber-500 text-navy-950 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      % Percent
                    </button>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder="Discount value"
                    className="w-full bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-2.5 text-sm font-mono font-bold text-amber-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                  />
                </div>
                {discountAmount > 0 && (
                  <div className="text-xs font-bold text-emerald-500">
                    Discount Subtracted: -₦{discountAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                )}
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wide">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Cash', 'Transfer', 'POS'] as const).map((method) => {
                    const isSelected = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        disabled={submitting}
                        className={`py-2.5 px-3 rounded-xl text-xs font-extrabold uppercase border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500 text-navy-950 border-amber-500 shadow-md'
                            : 'bg-white dark:bg-navy-900 border-slate-300 dark:border-navy-700 text-slate-600 dark:text-slate-300 hover:border-amber-500'
                        }`}
                      >
                        {method}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Payment Status Selector (Paid, Part Payment, Credit) */}
            <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-navy-800">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wide">
                Payment Status
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {(['Paid', 'Part Payment', 'Credit'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => {
                      setPaymentStatus(status);
                      if (status === 'Paid') setPaidAmount(String(netTotalAmount));
                      else if (status === 'Credit') setPaidAmount('0');
                    }}
                    disabled={submitting}
                    className={`py-3 px-3 rounded-xl text-xs font-black uppercase border transition-all cursor-pointer ${
                      paymentStatus === status
                        ? 'bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 border-navy-950 dark:border-white shadow-md'
                        : 'bg-white dark:bg-navy-900 border-slate-300 dark:border-navy-700 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              {/* Part Payment Inputs */}
              {paymentStatus === 'Part Payment' && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 mt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-amber-500 uppercase tracking-wide">
                        Amount Paid Received (₦)
                      </label>
                      <input
                        type="number"
                        step="any"
                        max={Math.max(0, netTotalAmount)}
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        placeholder="Enter upfront payment"
                        className="w-full bg-white dark:bg-navy-900 border border-amber-500/50 rounded-xl px-4 py-2.5 text-sm font-mono font-bold text-amber-500 tabular-nums focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                    <div className="p-3 bg-white dark:bg-navy-900 rounded-xl border border-amber-500/30">
                      <div className="text-[11px] font-bold text-slate-400 uppercase">Balance Due (To Debt)</div>
                      <div className="text-base font-mono font-black text-rose-500">
                        ₦{balanceDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Credit Notice */}
              {paymentStatus === 'Credit' && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-between">
                  <span>Full transaction balance will be recorded as customer credit debt.</span>
                  <span className="font-mono text-sm font-black">₦{netTotalAmount.toLocaleString()}</span>
                </div>
              )}
            </div>

            {/* Moniepoint POS Integration */}
            {paymentMethod === 'POS' && paymentStatus !== 'Credit' && (
              <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/30 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-bold text-blue-500">
                    <Smartphone className="w-4 h-4" />
                    <span>Moniepoint Push Terminal Integration</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-blue-500 text-white">LIVE PUSH</span>
                </div>

                {verifiedPosReference ? (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-emerald-500 font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Payment Verified (REF: {verifiedPosReference})</span>
                    </div>
                    <button type="button" onClick={() => setVerifiedPosReference(null)} className="text-slate-400 hover:text-white underline cursor-pointer">
                      Reset
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsPosModalOpen(true)}
                    className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold uppercase flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Dispatch POS Push Request (₦{(paymentStatus === 'Part Payment' ? parsedPaidAmount : netTotalAmount).toLocaleString()})</span>
                  </button>
                )}
              </div>
            )}

            {/* Optional Note */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                Invoice Reference / Notes (Optional)
              </label>
              <input
                type="text"
                value={saleNote}
                onChange={(e) => setSaleNote(e.target.value)}
                placeholder="e.g. Delivered to Kano Main Market Shop 4B, 3 pieces Shadda"
                maxLength={300}
                className="w-full bg-white dark:bg-navy-900 border border-slate-300 dark:border-navy-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* 4. FINAL GRAND TOTAL BANNER */}
          <div className="p-6 bg-navy-950 border border-navy-800 rounded-2xl shadow-xl flex flex-col sm:flex-row items-center justify-between gap-5 text-white">
            <div className="space-y-1 w-full sm:w-auto">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <span>Gross Subtotal: ₦{grossSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                {discountAmount > 0 && (
                  <span className="text-amber-400 font-bold">(-₦{discountAmount.toLocaleString()})</span>
                )}
              </div>
              <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono tracking-tight tabular-nums">
                NET TOTAL: ₦{netTotalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              {paymentStatus === 'Part Payment' && (
                <div className="text-xs font-bold text-amber-400">
                  Paid Upfront: ₦{parsedPaidAmount.toLocaleString()} · Balance Due: ₦{balanceDue.toLocaleString()}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-5 py-3 text-xs font-bold text-slate-400 hover:text-white uppercase transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || lineItems.length === 0}
                className="px-7 py-3.5 bg-amber-500 hover:bg-amber-400 text-navy-950 text-xs font-black uppercase tracking-wider rounded-xl shadow-xl transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer active:scale-95"
              >
                {submitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>{isEditing ? 'Save Invoice Changes' : 'Finalize Sale & Print Invoice'}</span>
              </button>
            </div>
          </div>
        </form>
        )}
      </div>

      {/* On-the-fly Customer Creation Modal */}
      {isNewCustOpen && (
        <div className="fixed inset-0 z-60 bg-navy-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-amber-500/30 max-w-md w-full p-6 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-navy-800">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-base">Quick Register Customer</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNewCustOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewCustomer} className="mt-4 space-y-3">
              {newCustError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-500 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{newCustError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Customer Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="e.g. Alhaji Dan Kano"
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="e.g. +234 803 000 0000"
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Address
                </label>
                <input
                  type="text"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  placeholder="e.g. Sabon Gari Market, Kano"
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-navy-800">
                <button
                  type="button"
                  onClick={() => setIsNewCustOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={newCustLoading}
                  className="px-5 py-2.5 text-xs font-extrabold text-navy-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  {newCustLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Save &amp; Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK PRODUCT SELECTION MODAL */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-60 bg-navy-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-amber-500/40 max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden text-slate-900 dark:text-white">
            {/* Header */}
            <div className="px-6 py-4 bg-navy-950 text-white flex items-center justify-between border-b border-amber-500/30">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40">
                  <CheckSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm uppercase tracking-wider">Bulk Product Selection</h3>
                  <p className="text-[10px] font-bold text-amber-400 uppercase tracking-widest">
                    Select multiple inventory items at once ({Object.values(checkedBulkIds).filter(Boolean).length} selected)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filters Toolbar */}
            <div className="p-4 bg-slate-50 dark:bg-navy-950/70 border-b border-slate-200 dark:border-navy-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bulkSearch}
                  onChange={(e) => setBulkSearch(e.target.value)}
                  placeholder="Search products by name, SKU or colour..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-900 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={bulkCategory}
                  onChange={(e) => setBulkCategory(e.target.value)}
                  className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-900 text-slate-900 dark:text-white"
                >
                  <option value="all">All Categories</option>
                  {productCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleSelectAllFiltered(true)}
                  className="px-3 py-2 rounded-xl text-xs font-extrabold bg-navy-950 text-amber-400 border border-amber-500/30 hover:bg-navy-900 cursor-pointer whitespace-nowrap"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAllFiltered(false)}
                  className="px-3 py-2 rounded-xl text-xs font-extrabold bg-slate-200 dark:bg-navy-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 cursor-pointer whitespace-nowrap"
                >
                  Deselect All
                </button>
              </div>
            </div>

            {/* Product List Table / Grid */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-[50vh] custom-scrollbar">
              {filteredBulkProducts.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs font-medium">
                  No products found matching your search.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredBulkProducts.map((p) => {
                    const isChecked = Boolean(checkedBulkIds[p.id]);
                    const isOutOfStock = p.quantity <= 0;

                    return (
                      <div
                        key={p.id}
                        onClick={() => !isOutOfStock && handleToggleBulkCheck(p.id)}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer ${
                          isOutOfStock
                            ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-navy-950/40 border-slate-200 dark:border-navy-800'
                            : isChecked
                            ? 'bg-amber-500/10 border-amber-400 ring-1 ring-amber-400/50'
                            : 'bg-white dark:bg-navy-900/80 border-slate-200 dark:border-navy-800 hover:border-amber-500/40'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-5 h-5 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-amber-500 border-amber-500 text-navy-950'
                                : 'border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-950'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>

                          <div className="min-w-0">
                            <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                              {p.name} {p.colour ? `(${p.colour})` : ''}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                              {p.sku && <span className="font-mono">SKU: {p.sku}</span>}
                              <span>•</span>
                              <span className={isOutOfStock ? 'text-rose-500 font-bold' : 'text-emerald-500 font-bold'}>
                                {p.quantity} {p.unit} left
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono font-black text-xs sm:text-sm text-amber-600 dark:text-amber-400">
                            ₦{p.sellingPrice.toLocaleString()}
                          </div>
                          <div className="text-[9px] font-bold text-slate-400 uppercase">
                            per {p.unit}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="p-4 bg-slate-50 dark:bg-navy-950 border-t border-slate-200 dark:border-navy-800 flex items-center justify-between gap-3">
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Selected: <span className="text-amber-500 font-black">{Object.values(checkedBulkIds).filter(Boolean).length}</span> products
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-200 dark:bg-navy-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Object.values(checkedBulkIds).filter(Boolean).length === 0}
                  onClick={handleAddSelectedBulkToInvoice}
                  className="px-6 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-navy-950 cursor-pointer shadow-md flex items-center gap-2"
                >
                  <CheckSquare className="w-4 h-4" />
                  <span>Add Selected Products to Invoice</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Moniepoint POS Terminal Integration */}
      <MoniepointPosModal
        isOpen={isPosModalOpen}
        onClose={() => setIsPosModalOpen(false)}
        amount={paymentStatus === 'Part Payment' ? parsedPaidAmount : netTotalAmount}
        customerName={selectedCustomer?.customerName}
        customerId={selectedCustomerId || undefined}
        defaultNarration={`SU & I MAIZARE Invoice (₦${(paymentStatus === 'Part Payment' ? parsedPaidAmount : netTotalAmount).toLocaleString()})`}
        onPaymentSuccess={(paymentInfo) => {
          setVerifiedPosReference(paymentInfo.merchantReference);
          setSaleNote(`Moniepoint POS: ${paymentInfo.merchantReference}`);
        }}
      />
    </div>
  );
};
