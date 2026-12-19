import React, { useState, useEffect, useRef } from 'react';
import { Product, ProductInput, DEFAULT_PRODUCT_CATEGORIES } from '../types';
import {
  X,
  Save,
  Package,
  Palette,
  AlertCircle,
  TrendingUp,
  Camera,
  Upload,
  Trash2,
  Sparkles,
  Barcode,
  Image as ImageIcon,
  Check,
  BellRing,
  RefreshCw
} from 'lucide-react';
import { generateSKU, isSkuDuplicate } from '../services/inventoryService';
import { uploadProductImage, compressImage } from '../services/imageService';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: ProductInput) => Promise<void>;
  initialProduct?: Product | null;
  existingProducts?: Product[];
  userId?: string;
  loading: boolean;
  error?: string | null;
}

import { QUANTITY_UNIT_OPTIONS } from '../utils/unitConverter';

const COMMON_UNITS = QUANTITY_UNIT_OPTIONS;

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialProduct,
  existingProducts = [],
  userId,
  loading,
  error,
}) => {
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_PRODUCT_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [colour, setColour] = useState('');
  const [quantity, setQuantity] = useState<string>('0');
  const [unit, setUnit] = useState('pcs');
  const [customUnit, setCustomUnit] = useState('');
  const [costPrice, setCostPrice] = useState<string>('0');
  const [sellingPrice, setSellingPrice] = useState<string>('0');
  const [lowStockThreshold, setLowStockThreshold] = useState<string>('5');

  // Conversion Settings States
  const [convEnabled, setConvEnabled] = useState(false);
  const [convStockUnit, setConvStockUnit] = useState('Roll');
  const [convSellingUnit, setConvSellingUnit] = useState('Pcs');
  const [convFactor, setConvFactor] = useState('50');
  const [isConvModalOpen, setIsConvModalOpen] = useState(false);

  // Image upload states
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialProduct) {
      setName(initialProduct.name || '');
      setSku(initialProduct.sku || '');

      const isDefaultCat = (DEFAULT_PRODUCT_CATEGORIES as readonly string[]).includes(initialProduct.category);
      if (isDefaultCat) {
        setCategory(initialProduct.category);
        setCustomCategory('');
      } else {
        setCategory('Other');
        setCustomCategory(initialProduct.category || '');
      }

      setColour(initialProduct.colour || '');
      setQuantity(String(initialProduct.quantity ?? 0));

      if ((COMMON_UNITS as readonly string[]).includes(initialProduct.unit)) {
        setUnit(initialProduct.unit);
        setCustomUnit('');
      } else {
        setUnit('Other');
        setCustomUnit(initialProduct.unit || 'pcs');
      }

      setCostPrice(String(initialProduct.costPrice ?? 0));
      setSellingPrice(String(initialProduct.sellingPrice ?? 0));
      setLowStockThreshold(String(initialProduct.lowStockThreshold ?? 5));
      setImageUrl(initialProduct.imageUrl || '');
      setImagePreview(initialProduct.imageUrl || '');

      if (initialProduct.conversionSettings) {
        setConvEnabled(initialProduct.conversionSettings.enabled);
        setConvStockUnit(initialProduct.conversionSettings.stockUnit || initialProduct.unit || 'Roll');
        setConvSellingUnit(initialProduct.conversionSettings.sellingUnit || 'Pcs');
        setConvFactor(String(initialProduct.conversionSettings.factor ?? 50));
      } else {
        setConvEnabled(false);
        setConvStockUnit(initialProduct.unit || 'Roll');
        setConvSellingUnit('Pcs');
        setConvFactor('50');
      }
    } else {
      setName('');
      setCategory(DEFAULT_PRODUCT_CATEGORIES[0]);
      setCustomCategory('');
      setColour('');
      setQuantity('0');
      setUnit('pcs');
      setCustomUnit('');
      setCostPrice('0');
      setSellingPrice('0');
      setLowStockThreshold('5');
      setImageUrl('');
      setImagePreview('');
      setConvEnabled(false);
      setConvStockUnit('Roll');
      setConvSellingUnit('Pcs');
      setConvFactor('50');
      // Auto-generate fresh SKU for new products
      setSku(generateSKU(DEFAULT_PRODUCT_CATEGORIES[0], 'PRD'));
    }
    setSelectedFile(null);
    setImageError(null);
    setValidationErrors({});
  }, [initialProduct, isOpen]);

  if (!isOpen) return null;

  // Handle SKU auto-generation
  const handleAutoGenerateSku = () => {
    const finalCategory = category === 'Other' ? (customCategory.trim() || 'GEN') : category;
    const generated = generateSKU(finalCategory, name.trim() || 'PRD');
    setSku(generated);
    setValidationErrors((prev) => {
      const copy = { ...prev };
      delete copy.sku;
      return copy;
    });
  };

  // Image Selection Handler (Gallery or Camera)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setImageError('Please select a valid image file (JPEG, PNG, WebP).');
      return;
    }

    try {
      setIsProcessingImage(true);
      setImageError(null);
      // Client-side compression creates snappy preview and lightweight upload
      const { dataUrl } = await compressImage(file, 800, 0.82);
      setSelectedFile(file);
      setImagePreview(dataUrl);
    } catch (err: any) {
      setImageError('Failed to process image: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsProcessingImage(false);
      // Reset input value so same file can be re-selected if desired
      e.target.value = '';
    }
  };

  const handleRemoveImage = () => {
    setSelectedFile(null);
    setImageUrl('');
    setImagePreview('');
    setImageError(null);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) {
      errs.name = 'Product name is required.';
    } else if (name.trim().length > 150) {
      errs.name = 'Product name must not exceed 150 characters.';
    }

    // SKU Validation
    const cleanSku = sku.trim().toUpperCase();
    if (cleanSku && isSkuDuplicate(cleanSku, existingProducts, initialProduct?.id)) {
      errs.sku = `Product code (SKU) "${cleanSku}" is already assigned to another product.`;
    }

    const finalCategory = category === 'Other' ? customCategory.trim() : category;
    if (!finalCategory) {
      errs.category = 'Category is required.';
    }

    const qty = parseFloat(quantity);
    if (isNaN(qty) || qty < 0) {
      errs.quantity = 'Quantity must be a non-negative number.';
    }

    const cp = parseFloat(costPrice);
    if (isNaN(cp) || cp < 0) {
      errs.costPrice = 'Cost price must be a valid non-negative number.';
    }

    const sp = parseFloat(sellingPrice);
    if (isNaN(sp) || sp < 0) {
      errs.sellingPrice = 'Selling price must be a valid non-negative number.';
    }

    const th = parseFloat(lowStockThreshold);
    if (isNaN(th) || th < 0) {
      errs.lowStockThreshold = 'Low stock threshold must be a non-negative number.';
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    let finalImageUrl = imageUrl;

    // If new image was selected, upload it via Firebase Storage
    if (selectedFile && userId) {
      try {
        setIsProcessingImage(true);
        const prodId = initialProduct?.id || `prd_${Date.now()}`;
        finalImageUrl = await uploadProductImage(userId, prodId, selectedFile);
      } catch (uploadErr: any) {
        console.warn('Image upload error:', uploadErr);
        // Fall back to preview data url if upload fails
        if (imagePreview) {
          finalImageUrl = imagePreview;
        }
      } finally {
        setIsProcessingImage(false);
      }
    }

    const finalCategory = category === 'Other' ? customCategory.trim() : category;
    const finalUnit = unit === 'Other' ? (customUnit.trim() || 'pcs') : unit;
    const finalSku = sku.trim().toUpperCase() || generateSKU(finalCategory, name.trim());

    const conversionSettings = convEnabled ? {
      enabled: true,
      stockUnit: convStockUnit.trim() || finalUnit,
      sellingUnit: convSellingUnit.trim() || 'Pcs',
      factor: parseFloat(convFactor) || 1,
    } : {
      enabled: false,
      stockUnit: finalUnit,
      sellingUnit: 'Pcs',
      factor: 1,
    };

    await onSubmit({
      name: name.trim(),
      category: finalCategory,
      colour: colour.trim(),
      sku: finalSku,
      imageUrl: finalImageUrl,
      quantity: parseFloat(quantity) || 0,
      unit: finalUnit,
      costPrice: parseFloat(costPrice) || 0,
      sellingPrice: parseFloat(sellingPrice) || 0,
      lowStockThreshold: parseFloat(lowStockThreshold) || 5,
      conversionSettings,
    });
  };

  const parsedCost = parseFloat(costPrice) || 0;
  const parsedSell = parseFloat(sellingPrice) || 0;
  const profitPerUnit = parsedSell - parsedCost;
  const marginPercent = parsedSell > 0 ? ((profitPerUnit / parsedSell) * 100).toFixed(1) : '0';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-950/40 dark:bg-navy-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-navy-800 max-w-2xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-300 text-slate-900 dark:text-slate-100 my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 bg-navy-950 text-white border-b border-navy-800">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-navy-900 text-amber-500 rounded-xl shadow-inner border border-navy-800">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold tracking-tight uppercase">
                {initialProduct ? 'Product Specification' : 'Initialize Product'}
              </h3>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Enterprise Inventory Management</p>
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

        {/* Hidden File & Camera Inputs */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-8 space-y-8 max-h-[80vh] overflow-y-auto custom-scrollbar">
          {error && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-500 text-[10px] font-bold uppercase tracking-widest flex items-start gap-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* SECTION: VISUAL ASSET */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Visual Identity
            </h3>

            <div className="flex flex-col sm:flex-row items-center gap-8">
              {/* Thumbnail Display */}
              <div className="relative w-32 h-32 rounded-2xl border-2 border-dashed border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-950 flex items-center justify-center overflow-hidden shrink-0 group">
                {imagePreview ? (
                  <>
                    <img
                      src={imagePreview}
                      alt="Product preview"
                      className="w-full h-full object-cover transition-transform group-hover:scale-110"
                    />
                    <div className="absolute inset-0 bg-navy-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <button
                        type="button"
                        onClick={handleRemoveImage}
                        className="p-2.5 rounded-xl bg-red-600 text-white cursor-pointer shadow-lg hover:bg-red-500"
                        title="Remove Image"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-center p-4">
                    <ImageIcon className="w-8 h-8 text-slate-300 dark:text-navy-800 mx-auto mb-2" />
                    <span className="text-[9px] font-bold text-slate-400 dark:text-navy-800 uppercase tracking-widest">No Asset</span>
                  </div>
                )}
                {isProcessingImage && (
                  <div className="absolute inset-0 bg-navy-950/80 flex items-center justify-center">
                    <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
              </div>

              {/* Upload & Camera Buttons */}
              <div className="flex-1 w-full space-y-4">
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessingImage}
                    className="px-6 py-3 bg-slate-100 dark:bg-navy-950 text-slate-900 dark:text-white text-[10px] font-bold uppercase tracking-widest rounded-lg border border-slate-200 dark:border-navy-800 flex items-center gap-2 cursor-pointer hover:bg-slate-200 dark:hover:bg-navy-800 transition-all"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Archive Upload
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={isProcessingImage}
                    className="px-6 py-3 bg-slate-100 dark:bg-navy-950 text-slate-900 dark:text-white text-[10px] font-bold uppercase tracking-widest rounded-lg border border-slate-200 dark:border-navy-800 flex items-center gap-2 cursor-pointer hover:bg-slate-200 dark:hover:bg-navy-800 transition-all"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Optical Scan
                  </button>
                </div>
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed uppercase tracking-widest">
                  Assets are synchronized across the global catalog. Supported formats: JPEG, PNG, WEBP.
                </p>
                {imageError && (
                  <p className="text-red-500 text-[10px] font-bold uppercase tracking-widest flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5" /> {imageError}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* SECTION: CORE DEFINITION */}
          <div className="space-y-6">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Core Definition
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-8 space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Product Designation</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                    <Package className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (validationErrors.name) {
                        setValidationErrors((prev) => {
                          const copy = { ...prev };
                          delete copy.name;
                          return copy;
                        });
                      }
                    }}
                    placeholder="ENTER PRODUCT NOMENCLATURE..."
                    className={`w-full bg-slate-50 dark:bg-navy-950 border ${
                      validationErrors.name ? 'border-red-500' : 'border-slate-200 dark:border-navy-800'
                    } rounded-xl pl-12 pr-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 transition-all uppercase`}
                  />
                </div>
              </div>

              <div className="md:col-span-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Reference SKU</label>
                  <button
                    type="button"
                    onClick={handleAutoGenerateSku}
                    className="text-[9px] font-bold text-amber-500 uppercase tracking-widest hover:text-amber-400 transition-colors"
                  >
                    Regenerate
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-amber-500">
                    <Barcode className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl pl-12 pr-4 py-3 text-xs font-bold font-mono text-amber-500 uppercase tracking-widest focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Classification</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer uppercase tracking-widest"
                >
                  {DEFAULT_PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  <option value="Other">Custom Category</option>
                </select>
                {category === 'Other' && (
                  <input
                    type="text"
                    placeholder="SPECIFY CATEGORY..."
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="mt-3 w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-widest"
                  />
                )}
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Variant / Colorway</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                    <Palette className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={colour}
                    onChange={(e) => setColour(e.target.value)}
                    placeholder="SPECIFY VARIANT..."
                    className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl pl-12 pr-4 py-3 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-widest focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION: LOGISTICS & ALERTS */}
          <div className="space-y-6">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Logistics & Alerts
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Opening Stock</label>
                <input
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold font-mono text-slate-900 dark:text-white tabular-nums"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Standard Unit</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-xl px-4 py-3 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-widest"
                >
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                  <option value="Other">Custom Unit</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-amber-500 uppercase tracking-[0.2em]">Safety Threshold</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-amber-500">
                    <BellRing className="w-4 h-4" />
                  </div>
                  <input
                    type="number"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="w-full bg-white dark:bg-navy-900 border border-amber-500/50 rounded-xl pl-12 pr-4 py-3 text-xs font-bold font-mono text-amber-500 tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Configure Unit Conversion Button */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setIsConvModalOpen(true)}
                className="px-4 py-2.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-all"
              >
                <RefreshCw className="w-4 h-4 text-amber-500" />
                <span>Configure Unit Conversion</span>
                {convEnabled && (
                  <span className="ml-1 px-2 py-0.5 rounded bg-emerald-500 text-white text-[10px] font-bold">Active</span>
                )}
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                {convEnabled ? `1 ${convStockUnit} = ${convFactor} ${convSellingUnit}` : 'Conversion disabled'}
              </span>
            </div>
          </div>

          {/* SECTION: FINANCIALS */}
          <div className="space-y-6">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
              <span className="w-6 h-px bg-amber-500/30" />
              Financial Matrix
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Unit Cost (COGS)</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400 font-bold text-xs">₦</span>
                  <input
                    type="number"
                    step="any"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="w-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-xl pl-10 pr-4 py-3 text-xs font-bold font-mono text-slate-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-amber-500 uppercase tracking-[0.2em]">Market Retail Price</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-amber-500 font-bold text-xs">₦</span>
                  <input
                    type="number"
                    step="any"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="w-full bg-white dark:bg-navy-900 border border-amber-500/50 rounded-xl pl-10 pr-4 py-3 text-xs font-bold font-mono text-amber-500 tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-4 bg-navy-950 border border-navy-800 rounded-xl shadow-inner">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-500/10 text-emerald-500 rounded-lg">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Projected Margin</div>
                  <div className="text-sm font-bold text-emerald-500 font-mono tracking-tight tabular-nums">
                    ₦{profitPerUnit.toLocaleString(undefined, { minimumFractionDigits: 2 })} <span className="text-[10px] opacity-60">({marginPercent}%)</span>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Asset Value</div>
                <div className="text-sm font-bold text-white font-mono tracking-tight tabular-nums">
                  ₦{(parsedCost * (parseFloat(quantity) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>

          {/* ACTIONS */}
          <div className="flex items-center justify-end gap-6 pt-8 border-t border-slate-100 dark:border-navy-800/50">
            <button
              type="button"
              disabled={loading || isProcessingImage}
              onClick={onClose}
              className="text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:text-navy-950 dark:hover:text-white transition-colors"
            >
              Discard Changes
            </button>
            <button
              type="submit"
              disabled={loading || isProcessingImage}
              className="px-8 py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-[10px] font-bold uppercase tracking-[0.2em] rounded-lg shadow-xl hover:bg-navy-900 dark:hover:bg-amber-400 transition-all flex items-center gap-3 disabled:opacity-50"
            >
              {loading || isProcessingImage ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{initialProduct ? 'Commit Update' : 'Initialize Asset'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Unit Conversion Configuration Modal */}
      {isConvModalOpen && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-navy-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-navy-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-amber-500/40 max-w-md w-full p-6 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-navy-800 pb-3">
              <h4 className="text-sm font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-amber-500" />
                <span>Unit Conversion Settings</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsConvModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-navy-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Enable Unit Conversion
                </span>
                <input
                  type="checkbox"
                  checked={convEnabled}
                  onChange={(e) => setConvEnabled(e.target.checked)}
                  className="w-5 h-5 accent-amber-500 cursor-pointer rounded"
                />
              </div>

              {convEnabled && (
                <div className="space-y-3.5 pt-2 border-t border-slate-200 dark:border-navy-800">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Inventory Stock Unit (e.g. Roll, Pack, Box)
                    </label>
                    <input
                      type="text"
                      value={convStockUnit}
                      onChange={(e) => setConvStockUnit(e.target.value)}
                      placeholder="Roll"
                      className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Selling Unit (e.g. Pcs, Yard, Meters)
                    </label>
                    <input
                      type="text"
                      value={convSellingUnit}
                      onChange={(e) => setConvSellingUnit(e.target.value)}
                      placeholder="Pcs"
                      className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-navy-700 rounded-xl px-3 py-2 font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Conversion Factor: 1 {convStockUnit || 'Roll'} = ? {convSellingUnit || 'Pcs'}
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.001"
                      value={convFactor}
                      onChange={(e) => setConvFactor(e.target.value)}
                      placeholder="50"
                      className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-300 dark:border-amber-500/50 rounded-xl px-3 py-2 font-mono font-bold text-sm text-amber-500 tabular-nums"
                    />
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Example: If 1 Roll = 50 Pieces, entering factor 50 ensures selling 1 Piece correctly deducts 0.02 Rolls (1/50) from stock.
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-navy-800">
              <button
                type="button"
                onClick={() => setIsConvModalOpen(false)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-navy-950 font-black uppercase text-xs rounded-xl shadow cursor-pointer"
              >
                Done / Save Settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

  );
};
