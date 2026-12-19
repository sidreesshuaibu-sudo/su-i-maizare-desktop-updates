export interface Customer {
  id: string;
  userId: string;
  customerName: string;
  phoneNumber: string;
  address: string;
  notice: string;
  totalPurchase: number;
  outstandingDebt: number;
  createdAt: string;
  updatedAt: string;
}

export type CustomerInput = {
  customerName: string;
  phoneNumber: string;
  address?: string;
  notice?: string;
  totalPurchase: number;
  outstandingDebt: number;
};

export const DEFAULT_PRODUCT_CATEGORIES = [
  'General Merchandise',
  'Fabrics & Textiles',
  'Clothing & Apparel',
  'Shoes & Footwear',
  'Accessories & Bags',
  'Perfumes & Scents',
  'Cosmetics & Beauty',
  'Provisions & Drinks',
  'Electronics & Hardware',
] as const;

export interface ProductConversionSettings {
  enabled: boolean;
  stockUnit: string;
  sellingUnit: string;
  factor: number;
}

export interface Product {
  id: string;
  userId: string;
  name: string;
  category: string;
  colour: string;
  sku?: string;
  imageUrl?: string;
  quantity: number;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  lowStockThreshold?: number;
  conversionSettings?: ProductConversionSettings;
  createdAt: string;
  updatedAt: string;
}

export type ProductInput = {
  name: string;
  category: string;
  colour?: string;
  sku?: string;
  imageUrl?: string;
  quantity: number;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  lowStockThreshold?: number;
  conversionSettings?: ProductConversionSettings;
};

export interface PublicProduct {
  id: string;
  userId: string;
  name: string;
  category: string;
  colour?: string;
  sku?: string;
  imageUrl?: string;
  quantity: number;
  unit: string;
  sellingPrice: number;
  inStock: boolean;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  userId: string;
  supplierCode: string;
  supplierName: string;
  contactPerson?: string;
  phoneNumber: string;
  email?: string;
  address?: string;
  notes?: string;
  totalPurchasesCount: number;
  totalAmountPurchased: number;
  lastPurchaseDate?: string;
  createdAt: string;
  updatedAt: string;
}

export type SupplierInput = {
  supplierName: string;
  contactPerson?: string;
  phoneNumber: string;
  email?: string;
  address?: string;
  notes?: string;
};

export type StockMovementType = 'sale' | 'restock' | 'adjustment' | 'return';

export interface StockMovement {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  colour?: string;
  sku?: string;
  imageUrl?: string;
  type: StockMovementType;
  quantityChanged: number;
  quantityBefore: number;
  quantityAfter: number;
  unit: string;
  unitPrice?: number;
  purchaseCost?: number;
  totalAmount: number;
  customerId?: string;
  customerName?: string;
  supplierId?: string;
  supplierName?: string;
  invoiceNumber?: string;
  note?: string;
  paymentMethod?: 'Cash' | 'Transfer' | 'POS' | 'Credit';
  paymentStatus?: 'Paid' | 'Part Payment' | 'Credit';
  isCreditSale?: boolean;
  creditDebtAmount?: number;
  paidAmount?: number;
  createdAt: string;
}

export type RecordSaleInput = {
  productId: string;
  quantityToSell: number;
  unitPrice: number;
  unit?: string;
  customerId?: string;
  customerName?: string;
  paymentMethod?: 'Cash' | 'Transfer' | 'POS';
  paymentStatus?: 'Paid' | 'Part Payment' | 'Credit';
  paidAmount?: number;
  isCreditSale?: boolean;
  creditDebtAmount?: number;
  note?: string;
};

export type RecordRestockInput = {
  productId: string;
  quantityToAdd: number;
  unitCostPrice: number;
  unit?: string;
  supplierId?: string;
  supplierName?: string;
  invoiceNumber?: string;
  note?: string;
};

export type RecordAdjustmentInput = {
  productId: string;
  newQuantity: number;
  reason: string;
};

export type RecordReturnInput = {
  productId: string;
  quantityReturned: number;
  unit?: string;
  unitPrice?: number;
  refundAmount?: number;
  customerId?: string;
  customerName?: string;
  reduceDebt?: boolean;
  debtRefundAmount?: number;
  note?: string;
};

export type PaymentMethod = 'Cash' | 'Transfer' | 'POS';

export const EXPENSE_CATEGORIES = [
  'Transportation',
  'Shop Rent',
  'Electricity',
  'Staff Salary',
  'Food',
  'Loading and Offloading',
  'Packaging',
  'Repairs',
  'Other Expenses',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number] | string;

export interface Expense {
  id: string;
  userId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export type ExpenseInput = {
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  description?: string;
};

export interface DebtPayment {
  id: string;
  userId: string;
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  date: string;
  note?: string;
  createdAt: string;
  isInitialSalePayment?: boolean;
  saleId?: string;
}

export type DebtPaymentInput = {
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  date: string;
  note?: string;
};

export interface DebtAdjustment {
  id: string;
  userId: string;
  customerId: string;
  customerName: string;
  amount: number;
  date: string;
  reason: string;
  createdAt: string;
}

export type DebtAdjustmentInput = {
  customerId: string;
  customerName: string;
  amount: number;
  reason: string;
  date?: string;
};

export interface ProfitLossMetrics {
  // Revenue
  grossSalesRevenue: number;
  salesReturns: number;
  netSalesRevenue: number;

  // COGS & Gross Profit
  costOfGoodsSold: number;
  grossProfit: number;
  grossProfitMargin: number;

  // Operating Expenses
  totalOperatingExpenses: number;
  expensesByCategory: Record<string, number>;

  // Net Profit
  netProfit: number;
  netProfitMargin: number;
  isProfitable: boolean;

  // Sales Payment Breakdown
  cashSales: number;
  transferSales: number;
  posSales: number;
  creditSales: number;
  directCashReceivedFromSales: number;

  // Debt & Collections
  newDebtIncurredInPeriod: number;
  debtCollectedInPeriod: number;
  debtCollectedByMethod: {
    cash: number;
    transfer: number;
    pos: number;
  };
  totalOutstandingDebtCurrent: number;

  // Cash Liquidity Realization (Actual Cash vs Net Profit)
  totalCashInflowCollected: number;
  totalOperatingExpensesPaid: number;
  totalStockPurchasesPaid: number;
  netCashFlowPosition: number;

  // Counts
  salesCount: number;
  returnsCount: number;
  expensesCount: number;
  debtPaymentsCount: number;
}

export type OnlineOrderStatus =
  | 'Received'
  | 'Processing'
  | 'Ready for Pickup'
  | 'Out for Delivery'
  | 'Completed'
  | 'Cancelled';

export type FulfillmentType = 'delivery' | 'pickup';
export type PaymentPreference = 'pay_on_delivery' | 'bank_transfer' | 'cash_on_pickup';

export interface OnlineOrderItem {
  productId: string;
  productName: string;
  colour?: string;
  sku?: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
}

export interface OnlineOrder {
  id: string;
  userId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress?: string;
  paymentPreference: PaymentPreference;
  items: OnlineOrderItem[];
  totalAmount: number;
  status: OnlineOrderStatus;
  notes?: string;
  stockDeducted?: boolean;
  isTest?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CreateOnlineOrderInput = {
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress?: string;
  paymentPreference: PaymentPreference;
  items: OnlineOrderItem[];
  totalAmount: number;
  notes?: string;
  isTest?: boolean;
};

export interface ShoppingCartItem {
  product: Product | PublicProduct;
  quantity: number;
}

export interface ReceiptLineItem {
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

export interface DailyPurchaseReportItem {
  name: string;
  colour?: string;
  sku?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
}

export interface DailyPurchaseReportInvoice {
  invoiceNumber: string;
  date: string;
  time: string;
  supplierName: string;
  paymentMethod: string;
  items: DailyPurchaseReportItem[];
  invoiceTotal: number;
  note?: string;
}

export interface ReceiptData {
  id: string;
  date: string;
  time?: string;
  amount: number;
  paymentMethod: string;
  description: string;
  source?: string;
  customerName: string;
  customerId: string;
  customerPhone?: string;
  customerAddress?: string;
  productDetails?: string;
  items?: ReceiptLineItem[];
  subtotalAmount?: number;
  totalPurchaseAmount: number;
  discountAmount?: number;
  balanceDue?: number;
  previousBalance: number;
  remainingBalance: number;
  note?: string;
  receiptType?: 'sale' | 'purchase' | 'debt_recovery' | 'debt_statement' | 'daily_purchase_report';
  originalDebtAmount?: number;
  totalPaymentsMade?: number;
  paymentStatusLabel?: string;
  isWithoutItems?: boolean;
  debtTransactionDescription?: string;
  shopLogoUrl?: string;
  purchaseInvoices?: DailyPurchaseReportInvoice[];
  totalUnitsCount?: number;
}



export type Role = 'SuperAdmin' | 'Manager' | 'Cashier' | 'Staff';

export interface Permissions {
  dashboard: boolean;
  products: boolean;
  inventory: boolean;
  sales: boolean;
  onlineOrders: boolean;
  onlineStorefront: boolean;
  customers: boolean;
  debts: boolean;
  expenses: boolean;
  profitLoss: boolean;
  movements: boolean;
  restocking: boolean;
  reports: boolean;
  settings: boolean;
  staffManagement: boolean;
}

export interface StaffMember {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: Role;
  permissions: Permissions;
  merchantId?: string;
}

export type PurchasePlanStatus = 'draft' | 'shopping' | 'completed';

export interface PurchasePlan {
  id: string;
  userId: string;
  title: string;
  tripDate: string;
  marketLocation?: string;
  status: PurchasePlanStatus;
  notes?: string;
  itemCount: number;
  purchasedCount: number;
  estimatedTotal: number;
  actualTotal: number;
  createdAt: string;
  updatedAt: string;
}

export type PurchasePlanInput = {
  title: string;
  tripDate: string;
  marketLocation?: string;
  status: PurchasePlanStatus;
  notes?: string;
};

export interface PurchasePlanItem {
  id: string;
  userId: string;
  planId: string;
  productName: string;
  unit: string;
  plannedQuantity: number;
  expectedBuyingPrice: number;
  supplierName?: string;
  notes?: string;
  isPurchased: boolean;
  actualQuantity?: number;
  actualBuyingPrice?: number;
  purchasedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PurchasePlanItemInput = {
  productName: string;
  unit?: string;
  plannedQuantity: number;
  expectedBuyingPrice: number;
  supplierName?: string;
  notes?: string;
  isPurchased?: boolean;
  actualQuantity?: number;
  actualBuyingPrice?: number;
};

export type TicketCategory =
  | 'Fabric Quality'
  | 'Delivery Issue'
  | 'Billing & Invoice'
  | 'Debt & Payment'
  | 'Custom Tailoring'
  | 'General Inquiry';

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TicketStatus = 'Open' | 'Pending' | 'In Progress' | 'Resolved' | 'Closed';

export interface SupportTicket {
  id: string;
  userId: string;
  customerName: string;
  phoneNumber: string;
  customerId?: string;
  category: TicketCategory;
  message: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedStaff: string;
  resolutionNotes?: string;
  satisfactionRating?: number; // 1 to 5
  feedbackNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type SupportTicketInput = {
  customerName: string;
  phoneNumber: string;
  customerId?: string;
  category: TicketCategory;
  message: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedStaff: string;
  resolutionNotes?: string;
  satisfactionRating?: number;
  feedbackNote?: string;
};

export interface CustomerFeedback {
  id: string;
  userId: string;
  customerId?: string;
  customerName: string;
  phoneNumber: string;
  rating: number; // 1 to 5
  comments: string;
  createdAt: string;
}

export type CustomerFeedbackInput = {
  customerId?: string;
  customerName: string;
  phoneNumber: string;
  rating: number;
  comments: string;
};


