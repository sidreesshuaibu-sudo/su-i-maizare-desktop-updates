import React, { useState, useMemo, useEffect } from 'react';
import { Product, PublicProduct, ShoppingCartItem, CreateOnlineOrderInput, OnlineOrder } from '../../types';
import { createOnlineOrder, getCustomerOrderHistory } from '../../services/onlineOrderService';
import { useAppSettings } from '../../context/TypographyContext';
import {
  ShoppingBag,
  Search,
  Truck,
  ShieldCheck,
  ShoppingCart,
  X,
  Home,
  LayoutGrid,
  Tag,
  ClipboardList,
  User,
  Plus,
  Minus,
  ArrowLeft,
  MessageCircle,
  MapPin,
  Phone,
  Clock,
  CheckCircle2,
  Package,
  Scissors,
  Sparkles,
  Gem,
  Layers,
  Cpu,
  SlidersHorizontal,
  LogIn,
  LogOut,
  Loader2,
  Store,
  Share2,
  LayoutDashboard,
  ExternalLink,
} from 'lucide-react';
import { ShoppingCartModal, formatWhatsAppUrl } from './ShoppingCartModal';
import { GuestCheckoutModal } from './GuestCheckoutModal';
import { OrderTrackingModal } from './OrderTrackingModal';
import { ShareShopModal } from './ShareShopModal';
import { ProductImageFrame } from './ProductImageFrame';
import { BrandLogo } from '../BrandLogo';
import { ThemeSelector } from '../ThemeSelector';
import heroBannerImg from '../../assets/images/storefront_hero_banner_1795423677466.jpg';
import dealsBannerImg from '../../assets/images/storefront_deals_banner_1795423678344.jpg';

interface PublicStorefrontProps {
  merchantId: string;
  products: (Product | PublicProduct)[];
  testProducts?: (Product | PublicProduct)[];
  currentUser?: any;
  hasAdminSidebar?: boolean;
  isAuthorizedAdmin?: boolean;
  onOpenMerchantAdmin: () => void;
  onOpenPublicShop?: () => void;
  onOpenAuthModal?: () => void;
  onLogout?: () => void;
}

type StorefrontNavTab = 'home' | 'categories' | 'deals' | 'cart' | 'orders' | 'account';

interface StoreCategoryDef {
  id: string;
  label: string;
  shortLabel: string;
  keywords: string[];
  icon: React.FC<{ className?: string }>;
}

export const STOREFRONT_CATEGORIES: StoreCategoryDef[] = [
  { id: 'All Categories', label: 'All Categories', shortLabel: 'All', keywords: [], icon: LayoutGrid },
  { id: 'Zare (Thread)', label: 'Zare (Thread)', shortLabel: 'Zare (Thread)', keywords: ['zare', 'thread', 'spool', 'bobbin', 'yarn'], icon: Layers },
  { id: 'Toyobo', label: 'Toyobo', shortLabel: 'Toyobo', keywords: ['toyobo', 'shadda', 'cotton', 'senator', 'fabric', 'yadi', 'abaya', 'shifum'], icon: Package },
  { id: 'Zip (Zippers)', label: 'Zip (Zippers)', shortLabel: 'Zip (Zippers)', keywords: ['zip', 'zipper', 'slider'], icon: SlidersHorizontal },
  { id: 'Stones', label: 'Stones', shortLabel: 'Stones', keywords: ['stone', 'rhinestone', 'crystal', 'diamante'], icon: Gem },
  { id: 'Beads', label: 'Beads', shortLabel: 'Beads', keywords: ['bead', 'pearl', 'sequin', 'shuwaruski'], icon: Sparkles },
  { id: 'Lace', label: 'Lace', shortLabel: 'Lace', keywords: ['lace', 'swiss', 'guipure', 'net', 'voile', 'veil', 'viel', 'jessey', 'jiesey', 'roba', 'metterlick', 'mash'], icon: Sparkles },
  { id: 'Embroidery Machines', label: 'Embroidery Machines', shortLabel: 'Embroidery', keywords: ['embroidery', 'machine', 'sewing machine', 'motor'], icon: Cpu },
  { id: 'Scissors', label: 'Scissors', shortLabel: 'Scissors', keywords: ['scissor', 'shear', 'cutter', 'trimmer'], icon: Scissors },
  { id: 'Sewing Accessories', label: 'Sewing Accessories', shortLabel: 'Accessories', keywords: ['accessor', 'needle', 'pin', 'chalk', 'tape', 'button', 'hook', 'elastic', 'lining', 'gumstay', 'gum', 'hemi', 'hemy', 'stay', 'oil', 'rip', 'gampose', 'sewing'], icon: ShoppingBag },
];

export function matchesStorefrontCategory(product: Product | PublicProduct, selectedCategory: string): boolean {
  if (!selectedCategory || selectedCategory === 'All Categories' || selectedCategory === 'All Products') {
    return true;
  }

  const catDef = STOREFRONT_CATEGORIES.find((c) => c.id === selectedCategory);
  const rawCat = (product.category || '').toLowerCase();
  const rawName = (product.name || '').toLowerCase();
  const combined = `${rawCat} ${rawName}`;

  if (rawCat === selectedCategory.toLowerCase()) {
    return true;
  }

  if (catDef && catDef.keywords.length > 0) {
    if (catDef.id === 'Toyobo') {
      if (
        rawName.includes('toyobo') ||
        rawCat.includes('toyobo') ||
        rawName.includes('yadi') ||
        rawCat.includes('yadi') ||
        rawName.includes('abaya') ||
        rawCat.includes('abaya') ||
        rawName.includes('shifum') ||
        rawName.includes('sip')
      ) {
        return true;
      }
      if (rawCat.includes('fabric') && !rawName.includes('lace')) return true;
      return false;
    }
    if (catDef.id === 'Lace') {
      return (
        rawName.includes('lace') ||
        rawCat.includes('lace') ||
        rawName.includes('swiss') ||
        rawName.includes('guipure') ||
        rawName.includes('veil') ||
        rawName.includes('viel') ||
        rawCat.includes('veil') ||
        rawCat.includes('roba') ||
        rawName.includes('metterlick') ||
        rawName.includes('mash')
      );
    }
    return catDef.keywords.some((kw) => combined.includes(kw));
  }

  return rawCat.includes(selectedCategory.toLowerCase());
}

export const PublicStorefront: React.FC<PublicStorefrontProps> = ({
  merchantId,
  products,
  testProducts = [],
  currentUser,
  hasAdminSidebar = false,
  isAuthorizedAdmin = false,
  onOpenMerchantAdmin,
  onOpenPublicShop,
  onOpenAuthModal,
  onLogout,
}) => {
  const { settings } = useAppSettings();
  const businessPhone = settings.businessProfile?.phoneNumber || '08063585078';
  const businessLogoUrl = settings.businessProfile?.logoUrl || '';

  const [isTestMode, setIsTestMode] = useState<boolean>(() => {
    if (!testProducts || testProducts.length === 0) return false;
    try {
      return localStorage.getItem('su_i_maizare_storefront_test_mode') === 'true';
    } catch {
      return false;
    }
  });

  const toggleTestMode = (enabled: boolean) => {
    setIsTestMode(enabled);
    try {
      localStorage.setItem('su_i_maizare_storefront_test_mode', String(enabled));
    } catch {}
  };

  const activeProducts = useMemo(() => {
    if (isTestMode && testProducts.length > 0) {
      return testProducts;
    }
    return products;
  }, [isTestMode, testProducts, products]);

  // Persistent Cart State
  const [cartItems, setCartItems] = useState<ShoppingCartItem[]>(() => {
    try {
      const saved = localStorage.getItem('su_storefront_cart_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Sync cart item prices & stock with live Firestore products only when values actually change
  useEffect(() => {
    if (activeProducts.length === 0) return;
    const prodMap = new Map(activeProducts.map((p) => [p.id, p]));
    setCartItems((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev
        .map((item) => {
          const fresh = prodMap.get(item.product.id);
          if (!fresh) return item;
          const clampedQty = fresh.quantity > 0 ? Math.min(item.quantity, fresh.quantity) : 0;
          if (
            clampedQty !== item.quantity ||
            fresh.sellingPrice !== item.product.sellingPrice ||
            fresh.quantity !== item.product.quantity ||
            fresh.name !== item.product.name ||
            fresh.imageUrl !== item.product.imageUrl
          ) {
            changed = true;
            return { product: fresh, quantity: clampedQty };
          }
          return item;
        })
        .filter((item) => {
          if (item.quantity <= 0) {
            changed = true;
            return false;
          }
          return true;
        });
      return changed ? next : prev;
    });
  }, [activeProducts]);

  useEffect(() => {
    try {
      localStorage.setItem('su_storefront_cart_v1', JSON.stringify(cartItems));
    } catch {}
  }, [cartItems]);

  // Navigation & View states
  const [activeNav, setActiveNav] = useState<StorefrontNavTab>('home');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isTrackOpen, setIsTrackOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);

  // Search, Category & Sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All Categories');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'in-stock'>('featured');

  // Product Detail Page state
  const [selectedProduct, setSelectedProduct] = useState<(Product | PublicProduct) | null>(null);
  const [detailQty, setDetailQty] = useState(1);

  // Toast feedback on Add to Cart
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2400);
  };

  // Order confirmation, tracking & local recent orders
  const [placedOrderNumber, setPlacedOrderNumber] = useState<string | null>(null);
  const [trackPhone, setTrackPhone] = useState<string>('');
  const [recentOrders, setRecentOrders] = useState<OnlineOrder[]>(() => {
    try {
      const saved = localStorage.getItem('su_storefront_recent_orders');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Saved customer checkout profile
  const [savedProfile, setSavedProfile] = useState<{ name: string; phone: string; address: string }>(() => {
    try {
      const saved = localStorage.getItem('su_customer_checkout_profile');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      name: currentUser?.displayName || '',
      phone: '',
      address: '',
    };
  });

  const [profileSaveMsg, setProfileSaveMsg] = useState<string | null>(null);

  // Registered / Phone Order History state
  const [historyPhoneQuery, setHistoryPhoneQuery] = useState(savedProfile.phone || '');
  const [orderHistory, setOrderHistory] = useState<OnlineOrder[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Auto-load order history when opening Orders tab or after placing a new order
  useEffect(() => {
    if (activeNav !== 'orders') return;
    const effectivePhone = historyPhoneQuery.trim() || trackPhone.trim() || savedProfile.phone.trim();
    if (!currentUser && !effectivePhone) return;

    if (!historyPhoneQuery.trim() && effectivePhone) {
      setHistoryPhoneQuery(effectivePhone);
    }

    let cancelled = false;
    const loadHistory = async () => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const results = await getCustomerOrderHistory(merchantId, {
          phone: effectivePhone,
          name: currentUser?.displayName || savedProfile.name,
          includeAllIfEmpty: false,
        });
        if (!cancelled) {
          setOrderHistory(results);
        }
      } catch (err: any) {
        if (!cancelled) {
          setHistoryError(err?.message || 'Unable to load order history right now.');
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };

    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [activeNav, currentUser, merchantId, placedOrderNumber]);

  const handleLookupHistoryByPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!historyPhoneQuery.trim()) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const results = await getCustomerOrderHistory(merchantId, { phone: historyPhoneQuery.trim() });
      setOrderHistory(results);
    } catch (err: any) {
      setHistoryError(err?.message || 'Failed to look up orders.');
    } finally {
      setHistoryLoading(false);
    }
  };

  // Filtered & sorted products
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = activeProducts.filter((product) => {
      const matchesSearch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        (product.category || '').toLowerCase().includes(q) ||
        (product.colour || '').toLowerCase().includes(q) ||
        (product.sku || '').toLowerCase().includes(q);

      const matchesCat = matchesStorefrontCategory(product, selectedCategory);
      const matchesDealsStock = activeNav === 'deals' ? product.quantity > 0 : true;
      const matchesInStockSort = sortBy === 'in-stock' ? product.quantity > 0 : true;

      return matchesSearch && matchesCat && matchesDealsStock && matchesInStockSort;
    });

    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => a.sellingPrice - b.sellingPrice);
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => b.sellingPrice - a.sellingPrice);
    } else if (sortBy === 'featured' || activeNav === 'deals') {
      // Prioritize in-stock products with real images first
      list = [...list].sort((a, b) => {
        const aStock = a.quantity > 0 ? 1 : 0;
        const bStock = b.quantity > 0 ? 1 : 0;
        if (aStock !== bStock) return bStock - aStock;
        const aImg = a.imageUrl ? 1 : 0;
        const bImg = b.imageUrl ? 1 : 0;
        if (aImg !== bImg) return bImg - aImg;
        return 0;
      });
    }

    return list;
  }, [activeProducts, searchQuery, selectedCategory, sortBy, activeNav]);

  // Cart operations
  const handleAddToCart = (product: Product | PublicProduct, quantity = 1) => {
    if (product.quantity <= 0) return;

    setCartItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.product.id === product.id);
      if (existingIndex > -1) {
        const updated = [...prev];
        const newQty = Math.min(product.quantity, updated[existingIndex].quantity + quantity);
        updated[existingIndex] = { ...updated[existingIndex], quantity: newQty };
        return updated;
      }
      return [...prev, { product, quantity: Math.min(product.quantity, quantity) }];
    });
    showToast(`Added ${quantity}× ${product.name} to cart`);
  };

  const handleUpdateCartQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      handleRemoveCartItem(productId);
      return;
    }
    setCartItems((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, quantity: Math.min(item.product.quantity, quantity) }
          : item
      )
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  const cartTotalAmount = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + item.product.sellingPrice * item.quantity, 0);
  }, [cartItems]);

  const totalCartCount = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + item.quantity, 0);
  }, [cartItems]);

  const handleSubmitOrder = async (input: CreateOnlineOrderInput): Promise<OnlineOrder> => {
    const createdOrder = await createOnlineOrder(merchantId, input, isTestMode);
    setPlacedOrderNumber(createdOrder.orderNumber);
    setTrackPhone(createdOrder.customerPhone);
    setSavedProfile((prev) => ({
      name: createdOrder.customerName || prev.name,
      phone: createdOrder.customerPhone || prev.phone,
      address: createdOrder.deliveryAddress || prev.address,
    }));
    setCartItems([]);

    // Save locally so guest or customer sees their order immediately in Orders tab
    setRecentOrders((prev) => {
      const next = [createdOrder, ...prev.filter((o) => o.orderNumber !== createdOrder.orderNumber)].slice(0, 20);
      try {
        localStorage.setItem('su_storefront_recent_orders', JSON.stringify(next));
      } catch {}
      return next;
    });

    return createdOrder;
  };

  const openProductDetail = (product: Product | PublicProduct) => {
    setSelectedProduct(product);
    setDetailQty(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectCategoryAndView = (catId: string) => {
    setSelectedCategory(catId);
    if (activeNav === 'categories') {
      document.getElementById('storefront-catalog-grid')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Merge Firestore order history and local recent orders without duplicates
  const combinedOrders = useMemo(() => {
    const seen = new Set<string>();
    const list: OnlineOrder[] = [];
    for (const o of [...orderHistory, ...recentOrders]) {
      if (!seen.has(o.orderNumber)) {
        seen.add(o.orderNumber);
        list.push(o);
      }
    }
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [orderHistory, recentOrders]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const cat of STOREFRONT_CATEGORIES) {
      map[cat.id] = activeProducts.filter((p) => matchesStorefrontCategory(p, cat.id)).length;
    }
    return map;
  }, [activeProducts]);

  // Keep selectedProduct synced with live Firestore updates (stock/price)
  const liveSelectedProduct = useMemo(() => {
    if (!selectedProduct) return null;
    return activeProducts.find((p) => p.id === selectedProduct.id) || selectedProduct;
  }, [selectedProduct, activeProducts]);

  const relatedProducts = useMemo(() => {
    if (!liveSelectedProduct) return [];
    return activeProducts
      .filter((p) => p.id !== liveSelectedProduct.id && p.quantity > 0)
      .slice(0, 4);
  }, [activeProducts, liveSelectedProduct]);

  return (
    <div
      className={`su-storefront min-h-screen w-full max-w-full min-w-0 flex flex-col font-sans pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:pb-28 overflow-x-clip transition-colors duration-200 ${
        hasAdminSidebar
          ? 'rounded-none sm:rounded-2xl border-y sm:border border-slate-200 dark:border-amber-500/20 shadow-xl'
          : ''
      }`}
      style={{
        backgroundColor: 'var(--bg-app, #070B14)',
        color: 'var(--text-main, #F8FAFC)',
      }}
    >
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-20 right-3 sm:right-4 z-50 max-w-[calc(100vw-1.5rem)] bg-[#070B14] text-amber-300 border border-amber-500/50 px-3.5 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 sf-meta font-bold animate-in fade-in slide-in-from-top-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{toastMsg}</span>
        </div>
      )}

      {/* Sandbox Banner */}
      {isTestMode && (
        <div className="w-full bg-amber-500 text-[#070B14] px-3 sm:px-4 py-1.5 sf-meta font-extrabold flex items-center justify-between gap-2">
          <span className="truncate">Sandbox Preview Active · Test orders do not affect live stock</span>
          <button
            type="button"
            onClick={() => toggleTestMode(false)}
            className="sf-btn-compact underline font-extrabold cursor-pointer whitespace-nowrap shrink-0"
          >
            Exit Test Mode
          </button>
        </div>
      )}

      {/* Clear Mode Separation Bar: Public Online Shop vs Admin Dashboard */}
      <div className="w-full bg-[#050811] text-slate-200 border-b border-amber-500/20 px-3 sm:px-5 py-1.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 text-[11px] font-bold">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="truncate text-slate-300">
              {hasAdminSidebar ? 'Admin Storefront Preview' : 'Public Online Shop · Customer Storefront'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasAdminSidebar && onOpenPublicShop && (
              <button
                type="button"
                onClick={onOpenPublicShop}
                className="sf-btn-compact inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#131C38] hover:bg-[#1C2541] text-slate-200 border border-amber-500/25 font-bold cursor-pointer whitespace-nowrap"
              >
                <span>Open /shop</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenMerchantAdmin}
              className="sf-btn-compact inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 hover:text-[#070B14] text-amber-300 border border-amber-500/40 font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hasAdminSidebar
                  ? 'Back to Admin Dashboard'
                  : isAuthorizedAdmin
                  ? 'Admin Dashboard'
                  : 'Admin / Staff Login'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 1. COMPACT NAVY BLUE MARKETPLACE HEADER + HORIZONTAL CATEGORIES */}
      <header className="w-full max-w-full bg-gradient-to-r from-[#070B14] via-[#0B132B] to-[#070B14] text-white border-b border-amber-500/30 px-3 sm:px-5 pt-2.5 pb-2.5 sm:py-3">
        <div className="max-w-7xl mx-auto space-y-2.5 min-w-0">
          {/* Top Row: Official Brand Logo + Inline Search + Quick Actions */}
          <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedProduct(null);
                setActiveNav('home');
              }}
              className="flex items-center gap-2 sm:gap-2.5 text-left cursor-pointer min-w-0 flex-1 md:flex-initial"
            >
              <BrandLogo logoUrl={businessLogoUrl} size="md" />
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-black tracking-tight text-white uppercase leading-tight truncate">
                  SU &amp; I MAIZARE
                </h1>
                <p className="sf-badge font-extrabold tracking-wider text-amber-400 uppercase mt-0.5 truncate">
                  SEWING MATERIALS &amp; MORE.
                </p>
              </div>
            </button>

            {/* Desktop Inline Search Bar */}
            <div className="hidden md:block flex-1 max-w-xl mx-3 min-w-0">
              <div className="relative">
                <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (selectedProduct) setSelectedProduct(null);
                    if (activeNav !== 'home' && activeNav !== 'categories' && activeNav !== 'deals') {
                      setActiveNav('home');
                    }
                  }}
                  placeholder="Search Zare thread, Toyobo, Zip, Stones, Beads, Lace..."
                  className="sf-input w-full pl-10 pr-9 py-2 bg-[#0B132B] border border-amber-500/40 rounded-full font-medium text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Header Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!hasAdminSidebar && <ThemeSelector align="right" className="shrink-0" />}

              <button
                type="button"
                onClick={() => setIsShareOpen(true)}
                className="sf-btn-compact flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#131C38] hover:bg-[#1C2541] border border-amber-500/25 font-bold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                aria-label="Share online shop link"
              >
                <Share2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden sm:inline">Share</span>
              </button>

              <button
                type="button"
                onClick={() => setIsTrackOpen(true)}
                className="sf-btn-compact hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#131C38] hover:bg-[#1C2541] border border-amber-500/25 font-bold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Truck className="w-4 h-4" />
                <span>Track Order</span>
              </button>

              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="sf-btn-compact relative flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold shadow-lg transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <ShoppingCart className="w-4 h-4 stroke-[2.5]" />
                <span>Cart</span>
                {totalCartCount > 0 && (
                  <span className="sf-badge px-1.5 py-0.5 min-w-[18px] rounded-full bg-[#070B14] text-amber-400 font-black tabular-nums text-center">
                    {totalCartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Mobile Search Bar */}
          <div className="md:hidden relative w-full min-w-0">
            <Search className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (selectedProduct) setSelectedProduct(null);
                if (activeNav !== 'home' && activeNav !== 'categories' && activeNav !== 'deals') {
                  setActiveNav('home');
                }
              }}
              placeholder="Search thread, Toyobo, zip, stones, lace..."
              className="sf-input w-full pl-9 pr-8 py-2 bg-[#0B132B] border border-amber-500/40 rounded-full font-medium text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Horizontal Shopping Categories Bar right in Shop Navigation */}
          {!liveSelectedProduct && (activeNav === 'home' || activeNav === 'categories' || activeNav === 'deals') && (
            <nav aria-label="Product Categories" className="w-full max-w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5 pb-0.5">
              {STOREFRONT_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`sf-btn-compact inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg font-extrabold whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500 text-[#070B14] border-amber-400 shadow-sm'
                        : 'bg-[#131C38]/85 text-slate-200 border-amber-500/20 hover:border-amber-400/60 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#070B14]' : 'text-amber-400'}`} />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </header>

      {/* 2. PRODUCT DETAILS PAGE (WHEN A PRODUCT IS SELECTED) */}
      {liveSelectedProduct ? (
        <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-amber-500/25 text-xs font-bold text-[#070B14] dark:text-white hover:border-amber-500 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-amber-500" />
              <span>Back to Shop</span>
            </button>

            <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
              {liveSelectedProduct.category || 'Sewing Materials'}
            </span>
          </div>

          {/* Contiguous Product Details Module */}
          <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 overflow-hidden shadow-lg grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Image Gallery (Full Contain Framing so whole product is visible) */}
            <div className="lg:col-span-6 bg-white dark:bg-[#070B14] relative min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] flex items-center justify-center p-4">
              <ProductImageFrame
                src={liveSelectedProduct.imageUrl}
                alt={liveSelectedProduct.name}
                priority
                fit="contain"
                className="w-full h-full max-h-[420px]"
              />
              {liveSelectedProduct.quantity <= 0 && (
                <div className="absolute inset-0 bg-[#070B14]/60 flex items-center justify-center">
                  <span className="px-4 py-2 rounded-xl bg-rose-600 text-white sf-meta font-extrabold uppercase tracking-wider">
                    Out of Stock
                  </span>
                </div>
              )}
            </div>

            {/* Purchase & Info Column */}
            <div className="lg:col-span-6 p-4 sm:p-8 flex flex-col justify-between space-y-6 min-w-0">
              {(() => {
                const inStock = liveSelectedProduct.quantity > 0;
                const whatsappSingleMsg = `Hello SU & I MAIZARE! I want to order:\n\nProduct: ${liveSelectedProduct.name}${liveSelectedProduct.colour ? `\nColour: ${liveSelectedProduct.colour}` : ''}\nQuantity: ${detailQty} ${liveSelectedProduct.unit || 'pcs'}\nUnit Price: ₦${liveSelectedProduct.sellingPrice.toLocaleString()}\nTotal: ₦${(liveSelectedProduct.sellingPrice * detailQty).toLocaleString()}`;

                return (
                  <>
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2 sf-meta text-slate-500 dark:text-slate-400 font-semibold">
                        <span className="text-amber-600 dark:text-amber-400 font-bold">
                          {liveSelectedProduct.category || 'General'}
                        </span>
                        {liveSelectedProduct.sku && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">SKU: {liveSelectedProduct.sku}</span>
                          </>
                        )}
                      </div>

                      <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-[#070B14] dark:text-white leading-tight break-words">
                        {liveSelectedProduct.name}
                      </h2>

                      {/* Authentic Live Price Display */}
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-amber-500/25 flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-2xl sm:text-3xl font-black text-[#070B14] dark:text-amber-400 tabular-nums">
                            ₦{liveSelectedProduct.sellingPrice.toLocaleString()}
                          </span>
                          <span className="sf-meta font-bold text-slate-500 dark:text-slate-400">
                            / {liveSelectedProduct.unit || 'pcs'}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg sf-meta font-extrabold ${
                            inStock
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {inStock
                            ? `${liveSelectedProduct.quantity.toLocaleString()} ${liveSelectedProduct.unit || 'pcs'} in stock`
                            : 'Out of Stock'}
                        </span>
                      </div>

                      {/* Attributes */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 sf-meta">
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800">
                          <span className="text-slate-500 dark:text-slate-400 block sf-badge">Available Stock</span>
                          <span className={`font-extrabold mt-0.5 block tabular-nums ${inStock ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {inStock ? `${liveSelectedProduct.quantity.toLocaleString()} ${liveSelectedProduct.unit || 'pcs'}` : '0 in stock'}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800">
                          <span className="text-slate-500 dark:text-slate-400 block sf-badge">Unit</span>
                          <span className="font-extrabold text-[#070B14] dark:text-white mt-0.5 block">
                            {liveSelectedProduct.unit || 'Piece'}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 col-span-2 sm:col-span-1">
                          <span className="text-slate-500 dark:text-slate-400 block sf-badge">Colour / Variant</span>
                          <span className="font-extrabold text-[#070B14] dark:text-white mt-0.5 block break-words">
                            {liveSelectedProduct.colour || 'Standard'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quantity & Buy Actions */}
                    <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-navy-800">
                      {inStock && (
                        <div className="flex items-center justify-between">
                          <span className="sf-meta font-bold text-slate-600 dark:text-slate-300">Quantity</span>
                          <div className="flex items-center gap-2 bg-slate-100 dark:bg-[#070B14] p-1 rounded-xl border border-slate-200 dark:border-navy-800">
                            <button
                              type="button"
                              onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                              className="w-9 h-9 rounded-lg bg-white dark:bg-[#0B132B] flex items-center justify-center text-[#070B14] dark:text-white hover:bg-amber-500 hover:text-[#070B14] transition-colors cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-10 text-center text-sm font-black tabular-nums text-[#070B14] dark:text-white">
                              {detailQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDetailQty((q) => Math.min(liveSelectedProduct.quantity, q + 1))}
                              className="w-9 h-9 rounded-lg bg-white dark:bg-[#0B132B] flex items-center justify-center text-[#070B14] dark:text-white hover:bg-amber-500 hover:text-[#070B14] transition-colors cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          disabled={!inStock}
                          onClick={() => handleAddToCart(liveSelectedProduct, detailQty)}
                          className="sf-btn-compact w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#070B14] font-extrabold uppercase tracking-wider rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <ShoppingCart className="w-4 h-4" />
                          <span>{inStock ? 'Add to Cart' : 'Out of Stock'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!inStock}
                          onClick={() => {
                            handleAddToCart(liveSelectedProduct, detailQty);
                            setIsCheckoutOpen(true);
                          }}
                          className="sf-btn-compact w-full py-3.5 px-4 bg-[#070B14] hover:bg-[#131C38] dark:bg-white dark:hover:bg-slate-100 disabled:opacity-40 text-white dark:text-[#070B14] border border-amber-500/30 font-extrabold uppercase tracking-wider rounded-xl transition-all active:scale-95 cursor-pointer"
                        >
                          Buy Now (Guest Checkout)
                        </button>
                      </div>

                      <a
                        href={formatWhatsAppUrl(businessPhone, whatsappSingleMsg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white sf-meta font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Order via WhatsApp</span>
                      </a>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Related Products */}
          {relatedProducts.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm sm:text-base font-black text-[#070B14] dark:text-white">
                More from SU &amp; I MAIZARE
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                {relatedProducts.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => openProductDetail(rel)}
                    className="bg-white dark:bg-[#0B132B] rounded-xl border border-slate-200 dark:border-navy-800 overflow-hidden text-left hover:border-amber-500/50 transition-all cursor-pointer flex flex-col min-w-0"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-white dark:bg-[#070B14] p-2">
                      <ProductImageFrame src={rel.imageUrl} alt={rel.name} fit="contain" />
                    </div>
                    <div className="p-2.5 sm:p-3 space-y-1">
                      <div className="sf-title-xs font-bold text-[#070B14] dark:text-white line-clamp-2">{rel.name}</div>
                      <div className="sf-price font-black text-amber-600 dark:text-amber-400 tabular-nums">
                        ₦{rel.sellingPrice.toLocaleString()}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <>
          {/* 3. HOME / CATEGORIES / DEALS VIEWS */}
          {(activeNav === 'home' || activeNav === 'categories' || activeNav === 'deals') && (
            <div className="flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-5 py-2.5 sm:py-4 space-y-3 min-w-0">
              {/* Compact Slim Hero Banner (Home only, keeps product catalog immediately visible above fold) */}
              {activeNav === 'home' && !searchQuery && (
                <section className="relative rounded-xl overflow-hidden bg-[#070B14] border border-amber-500/35 px-3 py-2 sm:px-5 sm:py-2.5 flex items-center justify-between gap-2">
                  <img
                    src={heroBannerImg}
                    alt="SU & I MAIZARE Sewing Materials & Fabrics"
                    className="absolute inset-0 w-full h-full object-cover opacity-25"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#070B14]/85 to-[#070B14]/70" />

                  <div className="relative z-10 flex items-center gap-2 min-w-0 flex-1">
                    <span className="sf-badge hidden sm:inline-block px-2 py-0.5 rounded bg-amber-500 text-[#070B14] font-black uppercase tracking-wider shrink-0">
                      Wholesale &amp; Retail
                    </span>
                    <div className="min-w-0">
                      <h2 className="sf-title-xs font-black text-white leading-snug truncate">
                        Quality Sewing Materials · Direct Store Prices
                      </h2>
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveNav('deals')}
                      className="sf-btn-compact px-2.5 py-1 sm:px-3 sm:py-1.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-lg transition-all cursor-pointer whitespace-nowrap"
                    >
                      Flash Deals
                    </button>
                    <a
                      href={formatWhatsAppUrl(businessPhone, 'Hello SU & I MAIZARE! I would like to inquire about wholesale sewing materials.')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sf-meta inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg transition-all whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </section>
              )}

              {/* Flash Deals Banner & Highlight Row */}
              {activeNav === 'deals' && (
                <section className="relative rounded-xl overflow-hidden bg-[#070B14] border border-amber-500/45 px-3.5 py-3 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3 shadow-md">
                  <img
                    src={dealsBannerImg}
                    alt="SU & I MAIZARE Flash Deals"
                    className="absolute inset-0 w-full h-full object-cover opacity-30"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#070B14]/85 to-[#070B14]/65" />
                  <div className="relative z-10 min-w-0 flex-1 space-y-0.5">
                    <div className="sf-badge font-extrabold uppercase tracking-wider text-amber-400">
                      SU &amp; I MAIZARE · Flash Deals
                    </div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-snug">
                      Ready-to-Ship In-Stock Sewing Materials at Direct Shop Prices
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav('home')}
                    className="sf-btn-compact relative z-10 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Full Catalog
                  </button>
                </section>
              )}

              {/* Dedicated Categories Visual Explorer (Categories Tab) */}
              {activeNav === 'categories' && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-black text-[#070B14] dark:text-white">
                      Shop by Material Category
                    </h2>
                    <span className="sf-meta font-bold text-slate-500 dark:text-slate-400">
                      {STOREFRONT_CATEGORIES.length} Categories
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {STOREFRONT_CATEGORIES.map((cat) => {
                      const Icon = cat.icon;
                      const isActive = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => selectCategoryAndView(cat.id)}
                          className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 min-w-0 ${
                            isActive
                              ? 'bg-[#070B14] dark:bg-amber-500 text-white dark:text-[#070B14] border-amber-500 shadow-md'
                              : 'bg-white dark:bg-[#0B132B] text-[#070B14] dark:text-white border-slate-200 dark:border-navy-800 hover:border-amber-500/50'
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-amber-500 text-[#070B14] dark:bg-[#070B14] dark:text-amber-400'
                                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="sf-title-xs font-extrabold truncate">{cat.label}</div>
                            <div className={`sf-badge font-semibold ${isActive ? 'text-amber-300 dark:text-[#070B14]/80' : 'text-slate-500 dark:text-slate-400'}`}>
                              {categoryCounts[cat.id] || 0} items
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Featured / Catalog Header & Sort Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-black text-[#070B14] dark:text-white truncate">
                    {searchQuery
                      ? `Search: "${searchQuery}"`
                      : selectedCategory === 'All Categories'
                      ? activeNav === 'deals'
                        ? 'Flash Deals In Stock'
                        : 'Featured Sewing Materials'
                      : selectedCategory}
                  </h2>
                  <span className="sf-meta font-bold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                    · {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    aria-label="Sort products"
                    className="sf-select px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-800 font-bold text-[#070B14] dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="featured">Sort: Featured</option>
                    <option value="in-stock">In Stock Only</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                  </select>
                </div>
              </div>

              {/* TWO-COLUMN MOBILE / MULTI-COLUMN DESKTOP PRODUCT GRID */}
              <section id="storefront-catalog-grid" className="scroll-mt-24 sm:scroll-mt-28 w-full min-w-0">
                {filteredProducts.length === 0 ? (
                  <div className="py-14 px-4 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 flex flex-col items-center justify-center text-center space-y-4">
                    <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-[#070B14] flex items-center justify-center border border-amber-500/20">
                      <ShoppingBag className="w-7 h-7 text-amber-500" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-base font-extrabold text-[#070B14] dark:text-white">
                        No Matching Materials Found
                      </h3>
                      <p className="sf-meta font-medium text-slate-500 dark:text-slate-400 max-w-sm">
                        Try clearing your search or choosing &ldquo;All Categories&rdquo; to see every available item in store.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('All Categories');
                        setSortBy('featured');
                      }}
                      className="sf-btn-compact px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-xl cursor-pointer transition-colors"
                    >
                      Show All Products
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4 w-full min-w-0">
                    {filteredProducts.map((product, index) => {
                      const inStock = product.quantity > 0;
                      const isLowStock =
                        inStock &&
                        product.quantity <=
                          ('lowStockThreshold' in product && typeof product.lowStockThreshold === 'number'
                            ? product.lowStockThreshold
                            : 5);
                      const cartEntry = cartItems.find((ci) => ci.product.id === product.id);
                      const inCartQty = cartEntry ? cartEntry.quantity : 0;
                      const descriptor = [product.category || 'Sewing Material', product.colour].filter(Boolean).join(' · ');

                      return (
                        <article
                          key={product.id}
                          className="group min-w-0 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200/90 dark:border-navy-800 hover:border-amber-500/70 shadow-sm hover:shadow-xl transition-all duration-200 overflow-hidden flex flex-col justify-between"
                        >
                          {/* Balanced 4:3 Studio Frame with object-contain so complete product image shows without cropping */}
                          <div
                            onClick={() => openProductDetail(product)}
                            className="relative aspect-[4/3] w-full bg-white dark:bg-[#070B14] overflow-hidden cursor-pointer border-b border-slate-100 dark:border-navy-800 shrink-0 p-2"
                          >
                            <ProductImageFrame
                              src={product.imageUrl}
                              alt={product.name}
                              fit="contain"
                              priority={index < 12}
                              className="group-hover:scale-[1.03] transition-transform duration-300"
                            />

                            {!inStock && (
                              <div className="absolute inset-0 bg-[#070B14]/55 flex items-center justify-center">
                                <span className="sf-badge px-2.5 py-1 rounded-lg bg-rose-600 text-white font-extrabold uppercase tracking-wide shadow">
                                  Sold Out
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Card Body: Clean Typography, Unclipped Description, Availability & Live Price */}
                          <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2 min-w-0">
                            <div
                              onClick={() => openProductDetail(product)}
                              className="space-y-1 cursor-pointer min-w-0"
                            >
                              <div className="sf-badge font-semibold text-slate-500 dark:text-slate-400 line-clamp-1 break-words">
                                {descriptor}
                              </div>

                              <h3 className="sf-title-xs font-bold text-[#070B14] dark:text-white line-clamp-2 min-h-[2.45em] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors break-words">
                                {product.name}
                              </h3>

                              {/* Live Stock Availability */}
                              <div
                                className={`sf-meta font-bold tabular-nums break-words ${
                                  !inStock
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : isLowStock
                                    ? 'text-amber-600 dark:text-amber-300'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {inStock
                                  ? `${product.quantity.toLocaleString()} ${product.unit || 'pcs'} in stock`
                                  : 'Out of Stock'}
                              </div>
                            </div>

                            {/* Live Selling Price & Add to Cart CTA */}
                            <div className="space-y-2 pt-1.5 border-t border-slate-100 dark:border-navy-800/80 min-w-0">
                              <div className="flex items-baseline gap-x-1 flex-wrap min-w-0">
                                <span className="sf-price font-black text-[#070B14] dark:text-amber-400 tabular-nums break-all">
                                  ₦{product.sellingPrice.toLocaleString()}
                                </span>
                                <span className="sf-badge font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                  / {product.unit || 'pcs'}
                                </span>
                              </div>

                              {inCartQty > 0 && inStock ? (
                                <div className="flex items-center gap-1 w-full h-9 rounded-xl bg-amber-500/15 dark:bg-amber-500/20 border border-amber-500/60 p-0.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleUpdateCartQuantity(product.id, inCartQty - 1);
                                    }}
                                    className="sf-btn-compact w-7 sm:w-8 h-full rounded-lg bg-white dark:bg-[#070B14] text-[#070B14] dark:text-white font-black flex items-center justify-center hover:bg-amber-500 hover:text-[#070B14] transition-colors cursor-pointer shrink-0"
                                    aria-label={`Decrease quantity of ${product.name}`}
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setIsCartOpen(true);
                                    }}
                                    className="sf-btn-compact flex-1 min-w-0 text-center font-extrabold text-[#070B14] dark:text-amber-300 truncate px-1 cursor-pointer"
                                  >
                                    In Cart ({inCartQty})
                                  </button>
                                  <button
                                    type="button"
                                    disabled={inCartQty >= product.quantity}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAddToCart(product, 1);
                                    }}
                                    className="sf-btn-compact w-7 sm:w-8 h-full rounded-lg bg-amber-500 text-[#070B14] font-black flex items-center justify-center hover:bg-amber-400 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                                    aria-label={`Increase quantity of ${product.name}`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!inStock}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAddToCart(product, 1);
                                  }}
                                  className="sf-btn-compact w-full h-9 px-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 dark:disabled:bg-navy-800 disabled:text-slate-400 text-[#070B14] font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                                >
                                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{inStock ? 'Add to Cart' : 'Out of Stock'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 4. INLINE CART VIEW (Bottom Nav -> Cart) */}
          {activeNav === 'cart' && (
            <div className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-black text-[#070B14] dark:text-white">Shopping Cart</h2>
                  <p className="sf-meta font-medium text-slate-500 dark:text-slate-400">
                    {totalCartCount} {totalCartCount === 1 ? 'item' : 'items'} ready for checkout
                  </p>
                </div>
                {cartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="sf-btn-compact font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                  >
                    Clear Cart
                  </button>
                )}
              </div>

              {cartItems.length === 0 ? (
                <div className="py-16 px-4 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-slate-100 dark:bg-[#070B14] flex items-center justify-center border border-amber-500/20">
                    <ShoppingCart className="w-7 h-7 text-amber-500" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-[#070B14] dark:text-white">Your Cart is Empty</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Add sewing threads, Toyobo fabrics, laces, beads, or tailoring tools to begin.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav('home')}
                    className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-[#070B14] text-xs font-extrabold rounded-xl cursor-pointer"
                  >
                    Browse Products
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-3">
                    {cartItems.map((item) => (
                      <div
                        key={item.product.id}
                        className="flex gap-3 p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-800 min-w-0"
                      >
                        <div
                          onClick={() => openProductDetail(item.product)}
                          className="w-20 h-20 rounded-xl overflow-hidden bg-white dark:bg-[#070B14] border border-slate-100 dark:border-navy-800 p-1 shrink-0 cursor-pointer"
                        >
                          <ProductImageFrame src={item.product.imageUrl} alt={item.product.name} fit="contain" />
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div className="flex justify-between items-start gap-2">
                            <div className="min-w-0">
                              <h4 className="sf-title-xs font-bold text-[#070B14] dark:text-white line-clamp-2">
                                {item.product.name}
                              </h4>
                              <p className="sf-meta text-slate-500 dark:text-slate-400">
                                ₦{item.product.sellingPrice.toLocaleString()} / {item.product.unit || 'pcs'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveCartItem(item.product.id)}
                              className="sf-btn-compact font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          </div>

                          <div className="flex items-center justify-between pt-2 gap-2">
                            <div className="flex items-center border border-slate-200 dark:border-navy-800 rounded-lg bg-slate-50 dark:bg-[#070B14]">
                              <button
                                type="button"
                                onClick={() => handleUpdateCartQuantity(item.product.id, item.quantity - 1)}
                                className="w-8 h-8 flex items-center justify-center text-[#070B14] dark:text-white cursor-pointer"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-8 text-center sf-meta font-black tabular-nums text-[#070B14] dark:text-white">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleUpdateCartQuantity(item.product.id, item.quantity + 1)}
                                disabled={item.quantity >= item.product.quantity}
                                className="w-8 h-8 flex items-center justify-center text-[#070B14] dark:text-white disabled:opacity-30 cursor-pointer"
                                aria-label="Increase quantity"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <span className="sf-price font-black text-[#070B14] dark:text-amber-400 tabular-nums">
                              ₦{(item.product.sellingPrice * item.quantity).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="lg:col-span-5 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 p-5 space-y-4 h-fit">
                    <h3 className="text-sm font-extrabold text-[#070B14] dark:text-white">Checkout Summary</h3>
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Items ({totalCartCount})</span>
                      <span className="font-bold text-[#070B14] dark:text-white tabular-nums">
                        ₦{cartTotalAmount.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-3 border-t border-slate-200 dark:border-navy-800">
                      <span className="text-sm font-extrabold text-[#070B14] dark:text-white">Total</span>
                      <span className="text-xl font-black text-[#070B14] dark:text-amber-400 tabular-nums">
                        ₦{cartTotalAmount.toLocaleString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCheckoutOpen(true)}
                      className="sf-btn-compact w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold uppercase tracking-wider rounded-xl shadow-md cursor-pointer transition-all"
                    >
                      Checkout Without Login
                    </button>
                    <a
                      href={formatWhatsAppUrl(
                        businessPhone,
                        [
                          'Hello SU & I MAIZARE! I want to order:',
                          ...cartItems.map(
                            (it, i) =>
                              `${i + 1}. ${it.product.name} (${it.quantity} ${it.product.unit || 'pcs'}) - ₦${(
                                it.product.sellingPrice * it.quantity
                              ).toLocaleString()}`
                          ),
                          `Total: ₦${cartTotalAmount.toLocaleString()}`,
                        ].join('\n')
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sf-meta w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Order via WhatsApp</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. ORDERS & ORDER HISTORY VIEW (Bottom Nav -> Orders) */}
          {activeNav === 'orders' && (
            <div className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-black text-[#070B14] dark:text-white">Orders &amp; History</h2>
                  <p className="sf-meta font-medium text-slate-500 dark:text-slate-400">
                    {currentUser
                      ? `Order history for ${currentUser.displayName || currentUser.email}`
                      : 'Track your order by Order # or look up order history by phone number'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsTrackOpen(true)}
                  className="sf-btn-compact px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-xl flex items-center gap-2 cursor-pointer self-start sm:self-auto shrink-0"
                >
                  <Truck className="w-4 h-4" />
                  <span>Track Order #</span>
                </button>
              </div>

              {/* Phone Lookup for Order History */}
              <form
                onSubmit={handleLookupHistoryByPhone}
                className="p-3.5 sm:p-4 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 flex flex-col sm:flex-row gap-3 min-w-0"
              >
                <div className="relative flex-1 min-w-0">
                  <Phone className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={historyPhoneQuery}
                    onChange={(e) => setHistoryPhoneQuery(e.target.value)}
                    placeholder="Enter phone number to load orders (e.g. 08012345678)"
                    className="sf-input w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl font-semibold text-[#070B14] dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={historyLoading}
                  className="sf-btn-compact px-5 py-2.5 bg-[#070B14] dark:bg-amber-500 text-white dark:text-[#070B14] font-extrabold rounded-xl cursor-pointer whitespace-nowrap flex items-center justify-center gap-2"
                >
                  {historyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Load Order History</span>
                </button>
              </form>

              {historyError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 sf-meta font-bold text-rose-700 dark:text-rose-300">
                  {historyError}
                </div>
              )}

              {historyLoading ? (
                <div className="py-12 flex flex-col items-center justify-center space-y-3">
                  <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
                  <span className="sf-meta font-bold text-slate-500 dark:text-slate-400">Loading orders...</span>
                </div>
              ) : combinedOrders.length === 0 ? (
                <div className="py-14 px-4 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 text-center space-y-3">
                  <ClipboardList className="w-10 h-10 text-amber-500 mx-auto" />
                  <h3 className="text-base font-extrabold text-[#070B14] dark:text-white">No Orders Found Yet</h3>
                  <p className="sf-meta text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Orders you place here or look up with your phone number will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {combinedOrders.map((ord) => (
                    <div
                      key={ord.orderNumber}
                      className="p-4 sm:p-5 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 space-y-3 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-navy-800">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black font-mono text-[#070B14] dark:text-amber-400">
                              #{ord.orderNumber}
                            </span>
                            <span className="sf-badge px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                              {ord.status}
                            </span>
                          </div>
                          <div className="sf-badge text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {new Date(ord.createdAt).toLocaleString()} · {ord.customerName}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="sf-price font-black text-[#070B14] dark:text-white tabular-nums">
                            ₦{ord.totalAmount.toLocaleString()}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPlacedOrderNumber(ord.orderNumber);
                              setTrackPhone(ord.customerPhone);
                              setIsTrackOpen(true);
                            }}
                            className="sf-btn-compact font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                          >
                            Track Live Status →
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        {ord.items.map((item, idx) => (
                          <div key={idx} className="flex justify-between sf-meta text-slate-600 dark:text-slate-300 gap-2">
                            <span className="truncate pr-2">
                              {item.quantity} {item.unit || 'pcs'} × {item.productName}
                            </span>
                            <span className="font-bold tabular-nums shrink-0">
                              ₦{item.totalPrice.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. ACCOUNT & STORE INFO VIEW (Bottom Nav -> Account) */}
          {activeNav === 'account' && (
            <div className="flex-1 max-w-3xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5 min-w-0">
              <div className="p-4 sm:p-6 bg-[#070B14] text-white rounded-2xl border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-amber-500 text-[#070B14] flex items-center justify-center font-black text-lg shrink-0">
                    {currentUser ? (currentUser.displayName || currentUser.email || 'U')[0].toUpperCase() : <User className="w-6 h-6" />}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-black text-white truncate">
                      {currentUser ? currentUser.displayName || currentUser.email : 'Guest Shopper'}
                    </h2>
                    <p className="sf-meta text-amber-400 font-semibold">
                      {currentUser ? 'Signed in · Order history active' : 'Shop freely without login, or sign in to sync orders'}
                    </p>
                  </div>
                </div>

                {currentUser ? (
                  onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="sf-btn-compact px-4 py-2.5 bg-[#131C38] hover:bg-[#1C2541] text-amber-300 border border-amber-500/30 font-extrabold rounded-xl flex items-center gap-2 cursor-pointer self-start sm:self-auto shrink-0"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  )
                ) : (
                  onOpenAuthModal && (
                    <button
                      type="button"
                      onClick={onOpenAuthModal}
                      className="sf-btn-compact px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-xl flex items-center gap-2 cursor-pointer self-start sm:self-auto shrink-0"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Customer Sign In</span>
                    </button>
                  )
                )}
              </div>

              {/* Saved Delivery Information */}
              <div className="p-4 sm:p-6 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 space-y-4">
                <div>
                  <h3 className="text-sm font-extrabold text-[#070B14] dark:text-white">
                    Saved Delivery Details
                  </h3>
                  <p className="sf-meta text-slate-500 dark:text-slate-400">
                    Pre-fills your name, phone, and address for faster checkout.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block sf-meta font-bold text-slate-600 dark:text-slate-300 mb-1">Full Name</label>
                    <input
                      type="text"
                      value={savedProfile.name}
                      onChange={(e) => setSavedProfile((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Your name"
                      className="sf-input w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl font-semibold text-[#070B14] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block sf-meta font-bold text-slate-600 dark:text-slate-300 mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={savedProfile.phone}
                      onChange={(e) => setSavedProfile((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="080XXXXXXXX"
                      className="sf-input w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl font-semibold text-[#070B14] dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block sf-meta font-bold text-slate-600 dark:text-slate-300 mb-1">Default Address</label>
                  <input
                    type="text"
                    value={savedProfile.address}
                    onChange={(e) => setSavedProfile((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Street, area, city..."
                    className="sf-input w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 rounded-xl font-semibold text-[#070B14] dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.setItem('su_customer_checkout_profile', JSON.stringify(savedProfile));
                        setProfileSaveMsg('Saved for fast checkout!');
                        setTimeout(() => setProfileSaveMsg(null), 2500);
                      } catch {}
                    }}
                    className="sf-btn-compact px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-xl cursor-pointer"
                  >
                    Save Details
                  </button>
                  {profileSaveMsg && (
                    <span className="sf-meta font-bold text-emerald-600 dark:text-emerald-400">{profileSaveMsg}</span>
                  )}
                </div>
              </div>

              {/* Store Showroom & Support */}
              <div className="p-4 sm:p-6 bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-navy-800 space-y-4">
                <h3 className="text-sm font-extrabold text-[#070B14] dark:text-white">
                  SU &amp; I MAIZARE Showroom &amp; Support
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sf-meta">
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800">
                    <MapPin className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[#070B14] dark:text-white">Store Location</div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">K/Arewa, Hadejia, Jigawa State, Nigeria</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800">
                    <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[#070B14] dark:text-white">Opening Hours</div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">Mon – Sat: 09:00 AM – 06:00 PM</div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <a
                    href={formatWhatsAppUrl(businessPhone, 'Hello SU & I MAIZARE! I need assistance with my order.')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sf-meta flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Chat on WhatsApp ({businessPhone})</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setIsShareOpen(true)}
                    className="sf-btn-compact py-3 px-4 bg-amber-500 hover:bg-amber-400 text-[#070B14] font-extrabold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share Store Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenMerchantAdmin}
                    className="sf-btn-compact py-3 px-4 bg-[#070B14] dark:bg-[#131C38] text-amber-400 border border-amber-500/30 font-extrabold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Store className="w-4 h-4" />
                    <span>{isAuthorizedAdmin ? 'Admin Console' : 'Staff / Owner Portal'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Storefront Footer */}
      <footer className="bg-[#070B14] text-slate-400 py-6 sm:py-8 px-4 sm:px-6 border-t border-amber-500/20 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 sf-meta">
          <div className="text-center sm:text-left">
            <span className="font-black text-white uppercase tracking-wider">SU &amp; I MAIZARE</span>
            <span className="mx-2 text-slate-600">·</span>
            <span>SEWING MATERIALS &amp; MORE. · K/Arewa, Hadejia · Tel: 08063585078</span>
          </div>
          <div className="flex items-center gap-4 font-bold">
            <span className="flex items-center gap-1 text-amber-400">
              <ShieldCheck className="w-4 h-4" />
              Verified Merchant
            </span>
            <button
              type="button"
              onClick={() => setIsTrackOpen(true)}
              className="sf-btn-compact hover:text-amber-400 transition-colors cursor-pointer"
            >
              Track Order
            </button>
          </div>
        </div>
      </footer>

      {/* 7. FIXED BOTTOM NAVIGATION BAR: Home, Categories, Deals, Cart, Orders, Account */}
      <nav
        aria-label="Online Shop Bottom Navigation"
        className={`su-storefront-bottom-nav fixed bottom-0 left-0 right-0 ${
          hasAdminSidebar ? 'md:left-64 lg:left-72' : ''
        } z-40 bg-[#070B14]/95 backdrop-blur-md border-t border-amber-500/30 shadow-2xl`}
      >
        <div className="max-w-4xl mx-auto grid grid-cols-5 h-[62px] sm:h-16 min-w-0">
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'categories', label: 'Categories', icon: LayoutGrid },
            { id: 'deals', label: 'Deals', icon: Tag },
            { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: totalCartCount },
            { id: 'account', label: 'Account', icon: User },
          ].map((navItem) => {
            const Icon = navItem.icon;
            const isActive = activeNav === navItem.id && !liveSelectedProduct;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => {
                  setSelectedProduct(null);
                  setActiveNav(navItem.id as StorefrontNavTab);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative min-w-0 flex flex-col items-center justify-center gap-1 px-0.5 transition-colors cursor-pointer ${
                  isActive ? 'text-amber-400' : 'text-slate-400 hover:text-white'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                  {typeof navItem.badge === 'number' && navItem.badge > 0 && (
                    <span className="sf-badge absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-[#070B14] font-black flex items-center justify-center tabular-nums">
                      {navItem.badge}
                    </span>
                  )}
                </div>
                <span className="sf-nav-label font-bold whitespace-nowrap truncate max-w-full px-0.5">
                  {navItem.label}
                </span>
                {isActive && (
                  <span className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-amber-400 rounded-full" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Slide-over Cart Modal (triggered from header Cart button) */}
      <ShoppingCartModal
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cartItems={cartItems}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
        onClearCart={handleClearCart}
        whatsappPhone={businessPhone}
      />

      {/* Guest Checkout Modal */}
      <GuestCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        cartItems={cartItems}
        cartTotal={cartTotalAmount}
        onSubmitOrder={handleSubmitOrder}
        isTestMode={isTestMode}
        initialCustomerName={savedProfile.name || currentUser?.displayName || ''}
        initialCustomerPhone={savedProfile.phone}
        initialDeliveryAddress={savedProfile.address}
        whatsappPhone={businessPhone}
        onOrderSuccess={(orderNum) => {
          setPlacedOrderNumber(orderNum);
        }}
        onOpenTracking={(orderNum) => {
          setPlacedOrderNumber(orderNum);
          setIsCheckoutOpen(false);
          setIsTrackOpen(true);
        }}
      />

      {/* Order Tracking Modal */}
      <OrderTrackingModal
        isOpen={isTrackOpen}
        onClose={() => setIsTrackOpen(false)}
        merchantId={merchantId}
        initialOrderNumber={placedOrderNumber || ''}
        initialPhone={trackPhone || savedProfile.phone}
      />

      {/* Share Shop Modal */}
      <ShareShopModal isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} />
    </div>
  );
};