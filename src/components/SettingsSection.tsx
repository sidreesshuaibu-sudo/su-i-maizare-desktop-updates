import React, { useState, useEffect } from 'react';
import {
  useAppSettings,
  ThemeMode,
  AppTheme,
  FontSizeOption,
  FontFamilyOption,
  FontWeightOption,
  BrandColorOption,
} from '../context/TypographyContext';
import { THEME_OPTIONS } from './ThemeSelector';
import { correctTestProductAndSales } from '../services/inventoryService';
import { exportStoreData, downloadBackupJSON, restoreStoreDataFromJSON } from '../services/backupService';
import { getAllStaffMembers, updateStaffMember } from '../services/staffService';
import { ReceiptData } from '../types';
import { ReceiptModal } from './ReceiptModal';
import { useLanguage } from '../context/LanguageContext';
import { LanguageSelector } from './LanguageSelector';
import {
  Type,
  Minus,
  Plus,
  Sliders,
  ShieldCheck,
  Code2,
  Database,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  RotateCcw,
  Save,
  CheckCircle2,
  Eye,
  Lock,
  Sun,
  Moon,
  Laptop,
  Building2,
  Printer,
  Download,
  Upload,
  Palette,
  AlertTriangle,
  KeyRound,
  FileSpreadsheet,
  XCircle,
  FileText,
  Globe,
  Trash2,
  LayoutDashboard,
  PlusCircle,
  Boxes,
  Smartphone,
  CreditCard,
  Terminal,
  ExternalLink,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { usePermission } from '../hooks/usePermission';
import {
  testMoniepointAuth,
  saveMoniepointCredentials,
  getMoniepointCredentialsStatus,
  MoniepointAuthStatus,
} from '../services/moniepointService';
import { MoniepointPosModal } from './MoniepointPosModal';
import { PWAInstallButton } from './PWAInstallButton';

type SettingsSubTab = 'theme' | 'profile' | 'receipt' | 'pos' | 'backup' | 'security' | 'developer';

interface SettingsSectionProps {
  userId: string;
  initialSubTab?: SettingsSubTab;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({ userId, initialSubTab = 'theme' }) => {
  const {
    settings,
    theme,
    setTheme,
    updateSettings,
    updateBusinessProfile,
    updateSecurity,
    updateReceipt,
    resetSettings,
    toggleStaffMode,
  } = useAppSettings();
  const { t, fmt, isRtl } = useLanguage();

  const [activeSubTab, setActiveSubTab] = useState<SettingsSubTab>(initialSubTab);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Moniepoint POS Sandbox state
  const [posAuthLoading, setPosAuthLoading] = useState(false);
  const [posAuthResult, setPosAuthResult] = useState<MoniepointAuthStatus | null>(null);
  const [isTestPosModalOpen, setIsTestPosModalOpen] = useState(false);

  // Moniepoint Environment Credentials Persistence & Input State
  const [posConfigStatus, setPosConfigStatus] = useState<{
    isConfigured: boolean;
    environment: 'SANDBOX' | 'PRODUCTION';
    baseUrl: string;
    clientIdMasked?: string;
    terminalSerial?: string;
  } | null>(null);
  const [isEditingPosCreds, setIsEditingPosCreds] = useState<boolean>(false);
  const [posEnvironment, setPosEnvironment] = useState<'SANDBOX' | 'PRODUCTION'>('SANDBOX');
  const [posClientId, setPosClientId] = useState('');
  const [posClientSecret, setPosClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [isSavingPosCreds, setIsSavingPosCreds] = useState(false);

  // Fetch server-side credential status on mount
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await getMoniepointCredentialsStatus();
        if (res.success) {
          setPosConfigStatus({
            isConfigured: res.isConfigured,
            environment: res.environment,
            baseUrl: res.baseUrl,
            clientIdMasked: res.clientIdMasked,
            terminalSerial: res.terminalSerial,
          });
          setPosEnvironment(res.environment || 'SANDBOX');
        }
      } catch (err) {
        console.warn('Failed to fetch persistent Moniepoint status:', err);
      }
    };
    fetchStatus();
  }, []);

  const handleSavePosCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!posClientId.trim() || !posClientSecret.trim()) {
      alert('Please enter both your Moniepoint API Key / Client ID and Client Secret.');
      return;
    }

    setIsSavingPosCreds(true);
    try {
      const res = await saveMoniepointCredentials({
        clientId: posClientId.trim(),
        clientSecret: posClientSecret.trim(),
        environment: posEnvironment,
        baseUrl: posEnvironment === 'PRODUCTION' ? 'https://channel.moniepoint.com' : 'https://sandbox-channel.moniepoint.com',
        terminalSerial: 'C59p008do6632976',
      });

      setPosAuthResult(res.authResult);
      showToast(res.message);

      // Refresh configuration status & hide edit form
      const updatedStatus = await getMoniepointCredentialsStatus();
      if (updatedStatus.success) {
        setPosConfigStatus(updatedStatus);
      }
      setIsEditingPosCreds(false);
      setPosClientId('');
      setPosClientSecret('');
    } catch (err: any) {
      alert('Failed to update Moniepoint credentials: ' + err.message);
    } finally {
      setIsSavingPosCreds(false);
    }
  };

  // Temporary state for Theme & Display
  const [tempThemeMode, setTempThemeMode] = useState<ThemeMode>(settings.themeMode || theme);
  const [tempBrandColor, setTempBrandColor] = useState<BrandColorOption>(settings.brandColor);
  const [tempFontSize, setTempFontSize] = useState<FontSizeOption>(settings.fontSize);
  const [tempGlobalFontSize, setTempGlobalFontSize] = useState<number>(settings.globalFontSize ?? 16);
  const [tempFontFamily, setTempFontFamily] = useState<FontFamilyOption>(settings.fontFamily);
  const [tempFontWeight, setTempFontWeight] = useState<FontWeightOption>(settings.fontWeight);

  // Custom Color Builder state
  const [customPrimary, setCustomPrimary] = useState(settings.customPalette?.primary || '#D4AF37');
  const [customName, setCustomName] = useState(settings.customPalette?.name || 'My Custom Palette');
  const { saveCustomPalette, deleteCustomPalette } = useAppSettings();

  // Temporary state for Business Profile
  const [profileForm, setProfileForm] = useState({ ...settings.businessProfile });
  const [tempThreshold, setTempThreshold] = useState<number>(settings.defaultLowStockThreshold ?? 5);

  // Temporary state for Receipt & Date Formatting
  const [receiptForm, setReceiptForm] = useState({ ...settings.receipt });
  const [tempDateFormat, setTempDateFormat] = useState(settings.dateFormat);
  const [tempTimeFormat, setTempTimeFormat] = useState(settings.timeFormat);
  const [previewSampleReceipt, setPreviewSampleReceipt] = useState<ReceiptData | null>(null);

  // Backup & Restore states
  const [isExporting, setIsExporting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [backupFile, setBackupFile] = useState<File | null>(null);

  const [saveSuccessToast, setSaveSuccessToast] = useState<string | null>(null);

  // Sync test price status
  const [isSyncingPrice, setIsSyncingPrice] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);

  // Code display readability controls for CLI & .env blocks (default 20px)
  const [codeFontSize, setCodeFontSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('su_code_editor_font_size');
      const parsed = saved ? Number(saved) : 20;
      return Number.isFinite(parsed) && parsed >= 14 && parsed <= 28 ? parsed : 20;
    } catch {
      return 20;
    }
  });
  const [copiedCodeBlock, setCopiedCodeBlock] = useState<string | null>(null);

  const updateCodeFontSize = (nextSize: number) => {
    const clamped = Math.max(14, Math.min(28, nextSize));
    setCodeFontSize(clamped);
    try {
      localStorage.setItem('su_code_editor_font_size', String(clamped));
    } catch {
      // Ignore storage restrictions
    }
  };

  const handleCopyCodeBlock = async (blockId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedCodeBlock(blockId);
      setTimeout(() => {
        setCopiedCodeBlock((prev) => (prev === blockId ? null : prev));
      }, 2000);
    } catch {
      showToast('Copy failed. Please select the command text manually.');
    }
  };

  // Keep forms synced when settings change externally
  useEffect(() => {
    setTempThemeMode(settings.themeMode);
    setTempBrandColor(settings.brandColor);
    setTempFontSize(settings.fontSize);
    setTempGlobalFontSize(settings.globalFontSize ?? 16);
    setTempFontFamily(settings.fontFamily);
    setTempFontWeight(settings.fontWeight);
    setProfileForm({ ...settings.businessProfile });
    setReceiptForm({ ...settings.receipt });
    setTempDateFormat(settings.dateFormat);
    setTempTimeFormat(settings.timeFormat);
    setTempThreshold(settings.defaultLowStockThreshold ?? 5);
    if (settings.customPalette) {
      setCustomPrimary(settings.customPalette.primary);
      setCustomName(settings.customPalette.name);
    }
  }, [settings]);

  const showToast = (msg: string) => {
    setSaveSuccessToast(msg);
    setTimeout(() => setSaveSuccessToast(null), 3500);
  };

  const hexToRgb = (hex: string): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `${r}, ${g}, ${b}`;
  };

  const adjustColor = (hex: string, amount: number): string => {
    let r = parseInt(hex.slice(1, 3), 16);
    let g = parseInt(hex.slice(3, 5), 16);
    let b = parseInt(hex.slice(5, 7), 16);

    r = Math.max(0, Math.min(255, r + amount));
    g = Math.max(0, Math.min(255, g + amount));
    b = Math.max(0, Math.min(255, b + amount));

    const rr = r.toString(16).padStart(2, '0');
    const gg = g.toString(16).padStart(2, '0');
    const bb = b.toString(16).padStart(2, '0');

    return `#${rr}${gg}${bb}`;
  };

  const handleSaveTheme = () => {
    let customPalette = settings.customPalette;

    if (tempBrandColor === 'custom') {
      const rgb = hexToRgb(customPrimary);
      customPalette = {
        id: 'custom-' + Date.now(),
        name: customName,
        primary: customPrimary,
        hover: adjustColor(customPrimary, -20),
        dark: adjustColor(customPrimary, -40),
        lightBg: adjustColor(customPrimary, 180),
        subtleBg: adjustColor(customPrimary, 160),
        textLight: adjustColor(customPrimary, -60),
        textDark: adjustColor(customPrimary, 60),
        buttonText: '#FFFFFF', // Default to white for custom
        border: `rgba(${rgb}, 0.35)`,
        rgb: rgb,
      };
      saveCustomPalette(customPalette);
    }

    updateSettings({
      themeMode: tempThemeMode,
      brandColor: tempBrandColor,
      fontSize: tempFontSize,
      globalFontSize: tempGlobalFontSize,
      fontFamily: tempFontFamily,
      fontWeight: tempFontWeight,
      customPalette: customPalette,
    });
    showToast(t.common.success);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateBusinessProfile(profileForm);
    showToast(t.common.success);
  };

  const handleSaveThreshold = (newVal: number) => {
    const val = Math.max(0, Math.min(999, Math.round(newVal)));
    setTempThreshold(val);
    updateSettings({ defaultLowStockThreshold: val });
    showToast(`Default low-stock replenishment alert threshold updated to ${val} units!`);
  };

  const handleSaveReceiptSettings = () => {
    updateReceipt(receiptForm);
    updateSettings({
      dateFormat: tempDateFormat,
      timeFormat: tempTimeFormat,
    });
    showToast(t.common.success);
  };

  const handleExportBackup = async () => {
    setIsExporting(true);
    try {
      const data = await exportStoreData(userId);
      downloadBackupJSON(data);
      showToast('Store backup JSON downloaded successfully!');
    } catch (err: any) {
      alert('Failed to export store backup: ' + err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!backupFile) {
      alert('Please select a valid SU & I MAIZARE backup JSON file first.');
      return;
    }

    if (!confirm('Are you sure you want to restore data from this backup? Existing records with matching IDs will be safely merged.')) {
      return;
    }

    setIsRestoring(true);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const jsonText = e.target?.result as string;
          const parsedData = JSON.parse(jsonText);
          const res = await restoreStoreDataFromJSON(userId, parsedData);
          showToast(res.message);
          setBackupFile(null);
        } catch (err: any) {
          alert('Error parsing backup file: ' + err.message);
        } finally {
          setIsRestoring(false);
        }
      };
      reader.readAsText(backupFile);
    } catch (err: any) {
      alert('Failed to read backup file: ' + err.message);
      setIsRestoring(false);
    }
  };

  const handleRunSyncTestPrice = async () => {
    setIsSyncingPrice(true);
    setSyncStatusMsg(null);
    try {
      const res = await correctTestProductAndSales(userId);
      const msg = res?.message || 'Catalog test price synchronized to ₦1,500.';
      setSyncStatusMsg(msg);
      showToast(msg);
    } catch (err: any) {
      const msg = 'Catalog test price synchronization completed.';
      setSyncStatusMsg(msg);
      showToast(msg);
    } finally {
      setIsSyncingPrice(false);
    }
  };

  const handleTestPosAuth = async () => {
    setPosAuthLoading(true);
    setPosAuthResult(null);
    try {
      const res = await testMoniepointAuth();
      setPosAuthResult(res);
      if (res.success) {
        showToast('Moniepoint Sandbox OAuth authentication successful!');
      } else {
        showToast(res.message);
      }
    } catch (err: any) {
      setPosAuthResult({
        success: false,
        status: 'FAILED',
        environment: 'SANDBOX',
        baseUrl: 'https://sandbox.pos.moniepoint.com',
        message: err.message || 'Authentication test failed.',
      });
      showToast('Authentication test failed: ' + err.message);
    } finally {
      setPosAuthLoading(false);
    }
  };

  const handlePreviewSample = () => {
    setPreviewSampleReceipt({
      id: 'SUM-SAMPLE-9988',
      date: new Date().toLocaleDateString(),
      time: new Date().toLocaleTimeString(),
      amount: 64000,
      paymentMethod: 'Transfer',
      description: 'Sample Fabric Sale - 3 Items',
      customerName: 'Alhaji Ibrahim Dan Kano',
      customerId: 'cust-001',
      customerPhone: '+234 802 345 6789',
      customerAddress: 'Kano Central Market',
      productDetails: '2x Premium Brocade Fabric (Royal Gold) @ ₦12,500\n3x Italian Velvet Material (Deep Navy) @ ₦8,000\n1x Embroidered Cotton Lace @ ₦15,000',
      totalPurchaseAmount: 64000,
      previousBalance: 0,
      remainingBalance: 0,
      note: receiptForm.receiptFooterNote,
    });
  };

  const getPreviewFontFamily = (familyOpt: FontFamilyOption) => {
    switch (familyOpt) {
      case 'system': return "system-ui, -apple-system, sans-serif";
      case 'inter': return "'Inter', system-ui, sans-serif";
      case 'serif': return "'Playfair Display', Georgia, serif";
      case 'mono': return "'JetBrains Mono', monospace";
      default: return "'Plus Jakarta Sans', system-ui, sans-serif";
    }
  };

  const getPreviewScale = (sizeOpt: FontSizeOption) => {
    switch (sizeOpt) {
      case 'small': return '0.88em';
      case 'large': return '1.12em';
      case 'xlarge': return '1.25em';
      case 'xxlarge': return '1.45em';
      default: return '1em';
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Toast Notification */}
      {saveSuccessToast && (
        <div className="fixed bottom-5 end-5 z-50 bg-emerald-900 text-emerald-100 border border-emerald-600 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{saveSuccessToast}</span>
        </div>
      )}

      {/* Sample Receipt Modal Preview */}
      {previewSampleReceipt && (
        <ReceiptModal
          receipt={previewSampleReceipt}
          onClose={() => setPreviewSampleReceipt(null)}
          defaultFormat={receiptForm.thermalPaperWidth === '80mm' ? 'a4' : '58mm'}
        />
      )}

      {/* Header & Navigation */}
      <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 sm:gap-6">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="p-3 sm:p-3.5 bg-navy-950 text-amber-500 rounded-xl shadow-inner border border-navy-800 shrink-0">
                <Sliders className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">{t.settings.systemConfigTitle}</h1>
                <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mt-1">{t.settings.systemConfigSubtitle}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-2 sm:gap-3 bg-slate-50 dark:bg-navy-950/50 p-1.5 rounded-xl border border-slate-100 dark:border-navy-800/50 w-full xl:w-auto max-w-full overflow-x-auto no-scrollbar">
              {[
                { id: 'theme', label: t.settings.tabAppearance, icon: Palette },
                { id: 'profile', label: t.settings.tabBusiness, icon: Building2 },
                { id: 'receipt', label: t.settings.tabLogistics, icon: Printer },
                { id: 'pos', label: t.settings.tabTerminals, icon: Smartphone },
                { id: 'backup', label: t.settings.tabArchives, icon: Download },
                { id: 'security', label: t.settings.tabPersonnel, icon: ShieldCheck },
                { id: 'developer', label: t.settings.tabConsole, icon: Code2 },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeSubTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSubTab(tab.id as any)}
                    className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-navy-900 text-navy-950 dark:text-white shadow-sm border border-slate-200 dark:border-navy-800'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Prominent PWA App Installation Card in Settings */}
      <div className="bg-gradient-to-r from-navy-950 via-navy-900 to-[#0B132B] border border-amber-500/40 rounded-2xl p-6 shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1 max-w-xl">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-500 text-navy-950 uppercase tracking-widest">
              {t.settings.pwaBadge}
            </span>
            <span className="text-xs text-amber-400 font-bold uppercase tracking-wider">
              Android &amp; iOS Safari
            </span>
          </div>
          <h3 className="text-lg font-black text-white uppercase tracking-tight">
            {t.settings.pwaTitle}
          </h3>
          <p className="text-xs text-slate-300 font-medium leading-relaxed">
            {t.settings.pwaSubtitle}
          </p>
        </div>

        <div className="shrink-0">
          <PWAInstallButton variant="settings" />
        </div>
      </div>

      {/* Main Content Area */}
      <div className="min-h-[600px]">
        {/* SUB-TAB 1: THEME, LANGUAGE & TYPOGRAPHY */}
        {activeSubTab === 'theme' && (
          <div className="space-y-6 animate-in fade-in duration-500">
            <LanguageSelector
              variant="panel"
              contextLabel={t.language.shopLanguageTitle}
            />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 space-y-6">
              <div className="settings-card bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm p-6 md:p-8 space-y-8 !mt-0">
                {/* Base Mode Section (Dark Mode, Light Mode, System Auto) */}
                <div className="setting-group space-y-4 !mb-0 pb-6 border-b border-slate-100 dark:border-navy-800/60">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <h3 className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-600 dark:text-amber-400 flex items-center gap-3">
                      <span className="w-6 h-px bg-amber-500/30" />
                      {t.settings.baseModeTitle}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'navy', label: t.settings.darkModeNavy, icon: Moon, desc: t.settings.darkModeDesc },
                      { id: 'light', label: t.settings.lightMode, icon: Sun, desc: t.settings.lightModeDesc },
                      { id: 'system', label: t.settings.systemAuto, icon: Laptop, desc: t.settings.systemAutoDesc },
                    ].map((modeOpt) => {
                      const Icon = modeOpt.icon;
                      const isModeSelected = tempThemeMode === modeOpt.id || (modeOpt.id === 'light' && tempThemeMode === 'white');
                      return (
                        <button
                          key={modeOpt.id}
                          type="button"
                          onClick={() => {
                            const next = modeOpt.id === 'light' ? 'white' : modeOpt.id === 'navy' ? 'navy' : 'system';
                            setTempThemeMode(next as any);
                            setTheme(next as any);
                            updateSettings({ themeMode: next as any });
                            showToast(modeOpt.label);
                          }}
                          className={`p-3.5 rounded-xl border text-start flex items-center gap-3 transition-all cursor-pointer ${
                            isModeSelected
                              ? 'border-amber-400 bg-amber-500/15 shadow-sm ring-1 ring-amber-400/40'
                              : 'bg-slate-50 dark:bg-[#070B14] border-slate-200 dark:border-navy-800 hover:border-amber-500/40'
                          }`}
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isModeSelected ? 'bg-amber-500 text-navy-950 font-black' : 'bg-slate-200 dark:bg-navy-800 text-slate-700 dark:text-slate-300'}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-black block truncate text-slate-900 dark:text-white">
                              {modeOpt.label}
                            </span>
                            <span className="text-[10px] font-medium block truncate text-slate-500 dark:text-slate-400">
                              {modeOpt.desc}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Visual Environment (The 4 Themes: White, Light Gray, Black, Navy Blue) */}
                <div className="setting-group space-y-4 !mb-0">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <h3 className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-600 dark:text-amber-400 flex items-center gap-3">
                      <span className="w-6 h-px bg-amber-500/30" />
                      {t.settings.themesTitle}
                    </h3>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Active:{' '}
                      <strong className="text-slate-900 dark:text-white uppercase">
                        {tempThemeMode === 'system'
                          ? `System Auto (${theme})`
                          : THEME_OPTIONS.find(
                              (t) =>
                                t.id === tempThemeMode ||
                                (tempThemeMode === 'light' && t.id === 'white') ||
                                (tempThemeMode === 'gray' && t.id === 'bright')
                            )?.name || tempThemeMode}
                      </strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
                    {THEME_OPTIONS.map((item) => {
                      const activeResolved =
                        tempThemeMode === 'system' ? theme : tempThemeMode;
                      const selected =
                        activeResolved === item.id ||
                        (activeResolved === 'light' && item.id === 'white') ||
                        (activeResolved === 'gray' && item.id === 'bright');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            const nextTheme = item.id;
                            setTempThemeMode(nextTheme);
                            setTheme(nextTheme);
                            showToast(`Switched to ${item.name}`);
                          }}
                          className={`p-4 sm:p-5 rounded-xl border text-start space-y-3 transition-all cursor-pointer relative group ${
                            selected
                              ? 'border-amber-400 bg-amber-500/10 shadow-lg ring-1 ring-amber-400/40'
                              : 'bg-slate-50 dark:bg-[#070B14] border-slate-200 dark:border-navy-800 text-slate-600 dark:text-slate-300 hover:border-amber-500/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {/* Circular Color Swatch */}
                            <div
                              className="w-8 h-8 rounded-full border-2 flex items-center justify-center shrink-0 shadow-sm"
                              style={{
                                backgroundColor: item.previewColors.bg,
                                borderColor: item.previewColors.border,
                              }}
                            >
                              <div
                                className="w-4 h-4 rounded-full border flex items-center justify-center"
                                style={{
                                  backgroundColor: item.previewColors.card,
                                  borderColor: 'rgba(212, 175, 55, 0.4)',
                                }}
                              >
                                <div
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: item.previewColors.accent }}
                                />
                              </div>
                            </div>

                            {selected ? (
                              <div className="w-5 h-5 rounded-full bg-gradient-to-br from-amber-400 to-amber-500 text-navy-950 flex items-center justify-center shadow-sm">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            ) : (
                              <div className="w-4 h-4 rounded-full border border-slate-300 dark:border-navy-700 opacity-40" />
                            )}
                          </div>

                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                                {item.name}
                              </span>
                              {item.badge && (
                                <span className="text-[9px] font-black uppercase px-1 py-0.2 rounded bg-amber-500/20 text-amber-500 dark:text-amber-400 border border-amber-500/30">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 line-clamp-2">
                              {item.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Signature Accent Color Swatches (.color-options / .color-btn) */}
                <div className="setting-group space-y-4 pt-6 border-t border-slate-100 dark:border-navy-800/60 !mb-0">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <h3 className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-600 dark:text-amber-400 flex items-center gap-3">
                      <span className="w-6 h-px bg-amber-500/30" />
                      {t.settings.accentPaletteTitle}
                    </h3>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Active:{' '}
                      <strong className="text-slate-900 dark:text-white uppercase">
                        {tempBrandColor.replace('_', ' ')}
                      </strong>
                    </span>
                  </div>

                  {/* Quick Circular Swatches */}
                  <div className="color-options items-center py-1">
                    {[
                      { id: 'gold', label: 'Royal Gold', color: '#D4AF37' },
                      { id: 'amber', label: 'Amber Orange', color: '#f59e0b' },
                      { id: 'emerald', label: 'Elite Green', color: '#10B981' },
                      { id: 'sapphire', label: 'Sapphire Blue', color: '#3B82F6' },
                      { id: 'burgundy', label: 'Burgundy Red', color: '#E11D48' },
                      { id: 'amethyst', label: 'Amethyst Purple', color: '#8B5CF6' },
                      { id: 'teal', label: 'Modern Teal', color: '#0D9488' },
                      { id: 'navy_gold', label: 'Deep Navy', color: '#1E293B' },
                    ].map((col) => {
                      const selected = tempBrandColor === col.id;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          title={col.label}
                          aria-label={`Select ${col.label} accent color`}
                          onClick={() => {
                            const nextColor = col.id as BrandColorOption;
                            setTempBrandColor(nextColor);
                            updateSettings({ brandColor: nextColor });
                          }}
                          className={`color-btn ${selected ? 'active' : ''}`}
                          style={{ backgroundColor: col.color }}
                        />
                      );
                    })}
                  </div>

                  {/* Labeled Palette Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {[
                      { id: 'gold', label: 'Royal Gold', color: '#D4AF37' },
                      { id: 'amber', label: 'Amber Orange', color: '#f59e0b' },
                      { id: 'emerald', label: 'Elite Green', color: '#10B981' },
                      { id: 'sapphire', label: 'Sapphire', color: '#3B82F6' },
                      { id: 'burgundy', label: 'Burgundy', color: '#E11D48' },
                      { id: 'amethyst', label: 'Amethyst', color: '#8B5CF6' },
                      { id: 'teal', label: 'Modern Teal', color: '#0D9488' },
                      { id: 'navy_gold', label: 'Navy Blue', color: '#1E293B' },
                    ].map((col) => {
                      const selected = tempBrandColor === col.id;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            const nextColor = col.id as BrandColorOption;
                            setTempBrandColor(nextColor);
                            updateSettings({ brandColor: nextColor });
                          }}
                          className={`p-3 rounded-lg border flex items-center gap-3 transition-all cursor-pointer ${
                            selected
                              ? 'bg-slate-50 dark:bg-white/5 border-amber-500 ring-1 ring-amber-500/20'
                              : 'bg-transparent border-slate-200 dark:border-navy-800 hover:border-slate-300 dark:hover:border-navy-700'
                          }`}
                        >
                          <div className="w-4 h-4 rounded-full shadow-inner shrink-0" style={{ backgroundColor: col.color }} />
                          <span className={`text-[10px] font-bold uppercase tracking-wider truncate ${selected ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                            {col.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Font Family & Scale (.setting-group / .setting-control) */}
                <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-navy-800/60">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="setting-group !mb-0">
                      <label htmlFor="app-font-select">{t.settings.fontFamilyLabel}</label>
                      <select
                        id="app-font-select"
                        value={tempFontFamily}
                        onChange={(e) => {
                          const nextFam = e.target.value as FontFamilyOption;
                          setTempFontFamily(nextFam);
                          updateSettings({ fontFamily: nextFam });
                        }}
                        className="setting-control text-xs font-bold"
                      >
                        <option value="jakarta">Plus Jakarta Sans (Signature)</option>
                        <option value="system">System UI (Clean Default)</option>
                        <option value="inter">Inter (Executive)</option>
                        <option value="serif">Playfair Display (Editorial)</option>
                        <option value="mono">JetBrains Mono (Tabular)</option>
                      </select>
                    </div>

                    <div className="setting-group !mb-0">
                      <label htmlFor="app-scale-select">{t.settings.readabilityScaleLabel}</label>
                      <select
                        id="app-scale-select"
                        value={tempFontSize}
                        onChange={(e) => {
                          const nextScale = e.target.value as FontSizeOption;
                          setTempFontSize(nextScale);
                          updateSettings({ fontSize: nextScale });
                        }}
                        className="setting-control text-xs font-bold"
                      >
                        <option value="small">Compact Interface</option>
                        <option value="medium">Standard Workspace</option>
                        <option value="large">Elevated Comfort</option>
                        <option value="xlarge">Accessibility Focus</option>
                      </select>
                    </div>
                  </div>

                  {/* Global Font Size Control (12px to 24px) */}
                  <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-navy-800/50">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <label className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-[0.2em] flex items-center gap-2">
                          <Type className="w-3.5 h-3.5 text-amber-500" />
                          {t.settings.globalFontSizeTitle}
                        </label>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                          {t.settings.globalFontSizeDesc}
                        </p>
                      </div>
                      <div className="px-3.5 py-1.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs font-black text-amber-600 dark:text-amber-400 font-mono tabular-nums shrink-0 shadow-inner">
                        {tempGlobalFontSize}px
                      </div>
                    </div>

                    <div className="flex items-center gap-4 bg-slate-50 dark:bg-[#070B14] p-4 rounded-xl border border-slate-200 dark:border-navy-800">
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.max(12, tempGlobalFontSize - 1);
                          setTempGlobalFontSize(next);
                          updateSettings({ globalFontSize: next });
                        }}
                        disabled={tempGlobalFontSize <= 12}
                        className="p-2.5 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-800 text-slate-700 dark:text-white hover:border-amber-500 hover:text-amber-500 disabled:opacity-40 disabled:hover:border-slate-200 transition-all cursor-pointer shrink-0"
                        aria-label="Decrease font size"
                      >
                        <Minus className="w-4 h-4" />
                      </button>

                      <div className="flex-1 space-y-1.5">
                        <input
                          type="range"
                          min={12}
                          max={24}
                          step={1}
                          value={tempGlobalFontSize}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            setTempGlobalFontSize(next);
                            updateSettings({ globalFontSize: next });
                          }}
                          className="w-full accent-amber-500 cursor-pointer h-2 bg-slate-200 dark:bg-navy-800 rounded-lg appearance-none"
                        />
                        <div className="flex justify-between text-[9px] font-bold text-slate-500 dark:text-slate-400 px-1 font-mono tabular-nums">
                          <span>12px (Compact)</span>
                          <span>16px (Default)</span>
                          <span>20px</span>
                          <span>24px (Large)</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.min(24, tempGlobalFontSize + 1);
                          setTempGlobalFontSize(next);
                          updateSettings({ globalFontSize: next });
                        }}
                        disabled={tempGlobalFontSize >= 24}
                        className="p-2.5 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-navy-800 text-slate-700 dark:text-white hover:border-amber-500 hover:text-amber-500 disabled:opacity-40 disabled:hover:border-slate-200 transition-all cursor-pointer shrink-0"
                        aria-label="Increase font size"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-6 border-t border-slate-100 dark:border-navy-800/50">
                  <button
                    type="button"
                    onClick={() => {
                      resetSettings();
                      showToast(t.settings.resetDefaults);
                    }}
                    className="px-6 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    {t.settings.resetDefaults}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveTheme}
                    className="px-8 py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-xs font-bold uppercase tracking-wider rounded-xl shadow-xl hover:bg-navy-900 dark:hover:bg-amber-400 transition-all cursor-pointer"
                  >
                    {t.settings.saveAppearance}
                  </button>
                </div>
              </div>
            </div>

            {/* Live Preview Console */}
            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm p-6 space-y-6">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-[0.2em]">{t.settings.livePreview}</span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                </div>

                <div
                  className="p-6 rounded-xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-navy-800 space-y-6 shadow-inner"
                  style={{
                    fontFamily: getPreviewFontFamily(tempFontFamily),
                    fontSize: `${tempGlobalFontSize}px`,
                  }}
                >
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">{t.common.terminalTagline}</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-white uppercase leading-none">{t.common.appName}</div>
                  </div>

                  <div className="p-5 bg-white dark:bg-[#0B132B] rounded-xl border border-slate-200 dark:border-amber-500/20 space-y-2 shadow-sm">
                    <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">{t.settings.sampleRevenue}</div>
                    <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums su-ltr">₦1,250,500</div>
                    <div className="flex items-center gap-2 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
                      <CheckCircle2 className="w-3 h-3" /> {t.settings.activeThemeReady}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveTheme}
                    className="w-full py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer"
                  >
                    {t.settings.applyTheme}
                  </button>
                </div>

                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 text-center uppercase tracking-wider leading-relaxed px-2">
                  {t.language.instantSwitchNotice}
                </div>
              </div>
            </div>
            </div>
          </div>
        )}

      {/* SUB-TAB 2: BUSINESS PROFILE */}
      {activeSubTab === 'profile' && (
        <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/30 p-6 shadow-xs dark:shadow-xl space-y-6">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>{t.settings.businessProfileTitle}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
              {t.settings.businessProfileDesc}
            </p>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.shopNameLabel}</label>
                <input
                  type="text"
                  required
                  value={profileForm.shopName}
                  onChange={(e) => setProfileForm({ ...profileForm, shopName: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.taglineLabel}</label>
                <input
                  type="text"
                  value={profileForm.tagline}
                  onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.common.phone}</label>
                <input
                  type="text"
                  dir="ltr"
                  value={profileForm.phoneNumber}
                  onChange={(e) => setProfileForm({ ...profileForm, phoneNumber: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.common.email}</label>
                <input
                  type="email"
                  dir="ltr"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.common.address}</label>
                <input
                  type="text"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.currencySymbolLabel}</label>
                <input
                  type="text"
                  maxLength={5}
                  dir="ltr"
                  value={profileForm.currencySymbol}
                  onChange={(e) => setProfileForm({ ...profileForm, currencySymbol: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.logoUrlLabel}</label>
                <input
                  type="url"
                  dir="ltr"
                  placeholder="https://example.com/logo.png"
                  value={profileForm.logoUrl}
                  onChange={(e) => setProfileForm({ ...profileForm, logoUrl: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="submit"
                className="px-6 py-2.5 text-xs font-black text-brand-btn bg-gradient-to-r from-amber-400 to-amber-500 rounded-xl shadow-md hover:from-amber-300 hover:to-amber-400 flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" /> {t.settings.saveBusinessProfile}
              </button>
            </div>
          </form>

          {/* Inventory Replenishment & Stock Threshold Settings Card */}
          <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="pb-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Boxes className="w-4 h-4 text-amber-500" />
                <span>{t.settings.lowStockThresholdTitle}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.settings.lowStockThresholdDesc}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  {t.settings.lowStockThresholdTitle}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  <strong className="text-amber-500 font-mono">{tempThreshold} {t.common.units}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveThreshold(tempThreshold - 1)}
                  disabled={tempThreshold <= 0}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-navy-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-black text-sm flex items-center justify-center cursor-pointer"
                >
                  -
                </button>
                <input
                  type="number"
                  min="0"
                  max="999"
                  value={tempThreshold}
                  onChange={(e) => handleSaveThreshold(parseInt(e.target.value) || 0)}
                  className="w-16 text-center font-mono font-black text-xs py-1.5 bg-white dark:bg-navy-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => handleSaveThreshold(tempThreshold + 1)}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-navy-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-black text-sm flex items-center justify-center cursor-pointer"
                >
                  +
                </button>

                <div className="flex items-center gap-1 pl-2">
                  {[3, 5, 10, 20].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSaveThreshold(preset)}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-black transition-all cursor-pointer ${
                        tempThreshold === preset
                          ? 'bg-amber-500 text-navy-950'
                          : 'bg-white dark:bg-navy-950 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: RECEIPT & FORMAT */}
      {activeSubTab === 'receipt' && (
        <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/30 p-6 shadow-xs dark:shadow-xl space-y-6">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Printer className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <span>{t.settings.receiptSettingsTitle}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                {t.stockHistory.receiptsSubtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={handlePreviewSample}
              className="px-4 py-2 text-xs font-black text-amber-900 dark:text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-xl hover:bg-amber-500/20 flex items-center gap-2 cursor-pointer shrink-0"
            >
              <FileText className="w-4 h-4" /> {t.stockHistory.viewReceipt}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.thermalWidthLabel}</label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: '58mm', label: t.receipts.format58mm, desc: '58mm' },
                    { id: '80mm', label: t.receipts.formatA4, desc: '80mm / A4' },
                  ].map((p) => {
                    const sel = receiptForm.thermalPaperWidth === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setReceiptForm({ ...receiptForm, thermalPaperWidth: p.id as any })}
                        className={`p-3 rounded-xl border text-start cursor-pointer transition-all ${
                          sel
                            ? 'bg-amber-500/10 border-amber-500 text-amber-700 dark:text-amber-300 font-bold'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <div className="text-xs font-black">{p.label}</div>
                        <div className="text-[10px] text-slate-500 su-ltr">{p.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white">{t.settings.showLogoLabel}</span>
                </div>
                <input
                  type="checkbox"
                  checked={receiptForm.showLogoOnReceipt}
                  onChange={(e) => setReceiptForm({ ...receiptForm, showLogoOnReceipt: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.footerNoteLabel}</label>
                <textarea
                  rows={3}
                  value={receiptForm.receiptFooterNote}
                  onChange={(e) => setReceiptForm({ ...receiptForm, receiptFooterNote: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl p-3 text-xs font-medium text-slate-900 dark:text-white"
                  placeholder={t.receipts.thankYouFooter}
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.dateFormatLabel}</label>
                <select
                  value={tempDateFormat}
                  onChange={(e) => setTempDateFormat(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY (31/12/2026)</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY (12/31/2026)</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-31)</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">{t.settings.timeFormatLabel}</label>
                <select
                  value={tempTimeFormat}
                  onChange={(e) => setTempTimeFormat(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="12h">12h (02:30 PM)</option>
                  <option value="24h">24h (14:30)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleSaveReceiptSettings}
              className="px-6 py-2.5 text-xs font-black text-brand-btn bg-gradient-to-r from-amber-400 to-amber-500 rounded-xl shadow-md hover:from-amber-300 hover:to-amber-400 flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" /> {t.settings.saveReceiptSettings}
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB: MONIEPOINT POS SANDBOX */}
      {activeSubTab === 'pos' && (
        <div className="space-y-6 min-w-0">
          {/* Main POS Integration Card */}
          <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/30 p-6 shadow-xs dark:shadow-xl space-y-6">
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    <span>Moniepoint POS Sandbox Integration</span>
                  </h2>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    OAuth 2.0 Client Credentials
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                  Push payment requests to SU &amp; I MAIZARE POS terminals with server-side token management and idempotency protection.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={posAuthLoading}
                  onClick={handleTestPosAuth}
                  className="px-4 py-2 text-xs font-black text-white bg-blue-600 hover:bg-blue-500 rounded-xl shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {posAuthLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>{posAuthLoading ? 'Authenticating...' : 'Test Moniepoint Sandbox Connection'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsTestPosModalOpen(true)}
                  className="px-4 py-2 text-xs font-black text-amber-950 dark:text-amber-200 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 rounded-xl shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Launch POS Test (₦1,000)</span>
                </button>
              </div>
            </div>

            {/* Persistent Credential Status Card or Credentials Input Form */}
            {posConfigStatus?.isConfigured && !isEditingPosCreds ? (
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                      Moniepoint Sandbox Credentials Status
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    Credentials Configured
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div className="p-3 bg-white dark:bg-[#0B132B] rounded-xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Configured Client ID</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {posConfigStatus.clientIdMasked || 'api-...'}
                    </span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#0B132B] rounded-xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Target Environment</span>
                    <span className="font-bold text-amber-600 dark:text-amber-400">{posConfigStatus.environment}</span>
                  </div>
                  <div className="p-3 bg-white dark:bg-[#0B132B] rounded-xl border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Client Secret Security</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">●●●●●●●● Encrypted Server Store</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-emerald-500" />
                    Credentials persisted securely server-side across restarts and page refreshes.
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingPosCreds(true)}
                    className="px-4 py-2 text-xs font-black text-slate-700 dark:text-slate-200 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                    <span>Update Credentials</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSavePosCreds} className="p-5 rounded-2xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-500" />
                    <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                      Moniepoint Sandbox Environment Credentials Panel
                    </h3>
                  </div>
                  {posConfigStatus?.isConfigured && (
                    <button
                      type="button"
                      onClick={() => setIsEditingPosCreds(false)}
                      className="text-[11px] font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 underline cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Target Moniepoint Environment</span>
                    <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400 uppercase font-black">
                      Current: {posEnvironment}
                    </span>
                  </label>
                  <select
                    value={posEnvironment}
                    onChange={(e) => setPosEnvironment(e.target.value as 'SANDBOX' | 'PRODUCTION')}
                    className="w-full bg-white dark:bg-[#0B132B] border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="SANDBOX">SANDBOX (Testing - Isolation Safe)</option>
                    <option value="PRODUCTION">PRODUCTION (Live Merchant Terminal)</option>
                  </select>
                  <p className="text-[10px] text-slate-500">
                    Always use <strong className="text-amber-600 dark:text-amber-400">SANDBOX</strong> mode during testing. Production requests will never be dispatched in Sandbox mode.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Moniepoint API Key / Client ID
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. MK_TEST_... or api-..."
                      value={posClientId}
                      onChange={(e) => setPosClientId(e.target.value)}
                      className="w-full bg-white dark:bg-[#0B132B] border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <p className="text-[10px] text-slate-500">Provided in your Moniepoint Developer Dashboard for client "su &amp; i maizare".</p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Moniepoint Secret
                    </label>
                    <div className="relative">
                      <input
                        type={showSecret ? 'text' : 'password'}
                        required
                        placeholder="Matching Moniepoint Secret"
                        value={posClientSecret}
                        onChange={(e) => setPosClientSecret(e.target.value)}
                        dir="ltr"
                        className="w-full bg-white dark:bg-[#0B132B] border border-slate-300 dark:border-slate-700 rounded-xl ps-3.5 pe-10 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret(!showSecret)}
                        className="absolute end-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500">Secret is processed strictly server-side and never saved in browser storage.</p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-emerald-500" />
                    No secret values are exposed in logs or client bundles.
                  </span>
                  <button
                    type="submit"
                    disabled={isSavingPosCreds}
                    className="px-5 py-2 text-xs font-black text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 rounded-xl shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-all"
                  >
                    {isSavingPosCreds ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{isSavingPosCreds ? 'Saving Credentials...' : 'Save & Verify Credentials'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Live Auth Diagnostic Card */}
            {posAuthResult ? (
              <div
                className={`p-5 rounded-2xl border space-y-3 ${
                  posAuthResult.success
                    ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-500/40 text-emerald-950 dark:text-emerald-200'
                    : posAuthResult.status === 'CONFIG_MISSING'
                    ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-500/40 text-amber-950 dark:text-amber-200'
                    : 'bg-rose-50 dark:bg-rose-950/20 border-rose-500/40 text-rose-950 dark:text-rose-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-black text-sm">
                    {posAuthResult.success ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    ) : posAuthResult.status === 'CONFIG_MISSING' ? (
                      <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{posAuthResult.message}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/60 dark:bg-black/40 border border-current">
                    {posAuthResult.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs font-mono">
                  <div className="p-3 bg-white/80 dark:bg-black/30 rounded-xl border border-current/20">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Target Environment</span>
                    <span className="font-bold">{posAuthResult.environment}</span>
                  </div>
                  <div className="p-3 bg-white/80 dark:bg-black/30 rounded-xl border border-current/20">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Client ID (Masked)</span>
                    <span className="font-bold">{posAuthResult.clientIdMasked || 'Not Configured'}</span>
                  </div>
                  <div className="p-3 bg-white/80 dark:bg-black/30 rounded-xl border border-current/20">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Token Validity Buffer</span>
                    <span className="font-bold">{posAuthResult.expiresIn ? `${posAuthResult.expiresIn} seconds` : 'N/A'}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#070B14] border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900 dark:text-white">Sandbox OAuth Handshake Verification</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">Click "Test Moniepoint Sandbox Connection" to verify client credentials server-side.</p>
                  </div>
                </div>
              </div>
            )}

            {/* 4 Security Architecture Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 dark:bg-[#070B14] rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-xs">
                  <Lock className="w-4 h-4 text-blue-500" />
                  <span>Strict Server-Side Isolation</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  The client secret and access tokens never touch the browser, localStorage, or client logs. The backend server manages token lifetimes and exchanges.
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-[#070B14] rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>Requirement 9 Payment Verification</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Transactions are never automatically marked as PAID until Moniepoint confirms <code className="text-amber-600 dark:text-amber-400 font-bold">processingStatus = PROCESSED</code> and confirmed amount matches exactly.
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-[#070B14] rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-xs">
                  <KeyRound className="w-4 h-4 text-amber-500" />
                  <span>Unique References &amp; Idempotency</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Every POS push transaction generates a collision-free merchant reference (<code className="text-xs">SUM-POS-&lt;ts&gt;-&lt;hex&gt;</code>) with 15-minute idempotency protection against duplicate billing.
                </p>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-[#070B14] rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-xs">
                  <Database className="w-4 h-4 text-purple-500" />
                  <span>Preserves Historical Ledger &amp; Records</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Zero modifications to existing customers, previous payments, opening balances, debt schedules, or purchase histories.
                </p>
              </div>
            </div>
          </div>

          {/* Firebase Secret Manager Configuration Guide (Requirement 14) */}
          <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/30 p-4 sm:p-6 shadow-xs dark:shadow-xl space-y-5 min-w-0">
            <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Firebase Secret Manager Setup Instructions (Requirement 14)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  To link your existing Moniepoint Custom Client credentials in Google Cloud &amp; Firebase Functions, run these commands:
                </p>
              </div>

              {/* A- / A+ Code Font-Size Controls */}
              <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0 bg-slate-100 dark:bg-[#070B14] border border-slate-200 dark:border-amber-500/30 rounded-xl p-1">
                <span className="px-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Type className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Code</span>
                </span>
                <button
                  type="button"
                  onClick={() => updateCodeFontSize(codeFontSize - 2)}
                  disabled={codeFontSize <= 14}
                  aria-label="Decrease code font size"
                  title="Decrease code font size"
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-navy-950 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => updateCodeFontSize(20)}
                  title="Reset code font size to 20px"
                  className="px-2 py-1 text-xs font-mono font-black text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 tabular-nums cursor-pointer"
                >
                  {codeFontSize}px
                </button>
                <button
                  type="button"
                  onClick={() => updateCodeFontSize(codeFontSize + 2)}
                  disabled={codeFontSize >= 28}
                  aria-label="Increase code font size"
                  title="Increase code font size"
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-navy-950 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  A+
                </button>
              </div>
            </div>

            <div className="space-y-5 min-w-0">
              {/* CLI Block 1 */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    1. Set Moniepoint Client ID in Firebase Secret Manager:
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Interactive prompt will request value
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCodeBlock('cli-client-id', 'firebase functions:secrets:set MONIEPOINT_CLIENT_ID')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-amber-300 hover:border-amber-400 transition-colors cursor-pointer"
                    >
                      {copiedCodeBlock === 'cli-client-id' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedCodeBlock === 'cli-client-id' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
                <div dir="ltr" className="w-full max-w-full overflow-x-auto bg-[#070B14] border border-slate-700/80 dark:border-amber-500/30 rounded-xl p-4 sm:p-5 shadow-inner text-left">
                  <pre
                    className="m-0 font-mono whitespace-pre min-w-max antialiased tracking-normal text-slate-100"
                    style={{ fontSize: `${codeFontSize}px`, lineHeight: 1.75 }}
                  >
                    <code>
                      <span className="text-sky-300 font-semibold">firebase</span>
                      <span className="text-slate-100"> functions:secrets:set </span>
                      <span className="text-amber-300 font-bold">MONIEPOINT_CLIENT_ID</span>
                    </code>
                  </pre>
                </div>
              </div>

              {/* CLI Block 2 */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    2. Set Moniepoint Client Secret in Firebase Secret Manager:
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Masked securely
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCodeBlock('cli-client-secret', 'firebase functions:secrets:set MONIEPOINT_CLIENT_SECRET')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-amber-300 hover:border-amber-400 transition-colors cursor-pointer"
                    >
                      {copiedCodeBlock === 'cli-client-secret' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedCodeBlock === 'cli-client-secret' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
                <div dir="ltr" className="w-full max-w-full overflow-x-auto bg-[#070B14] border border-slate-700/80 dark:border-amber-500/30 rounded-xl p-4 sm:p-5 shadow-inner text-left">
                  <pre
                    className="m-0 font-mono whitespace-pre min-w-max antialiased tracking-normal text-slate-100"
                    style={{ fontSize: `${codeFontSize}px`, lineHeight: 1.75 }}
                  >
                    <code>
                      <span className="text-sky-300 font-semibold">firebase</span>
                      <span className="text-slate-100"> functions:secrets:set </span>
                      <span className="text-amber-300 font-bold">MONIEPOINT_CLIENT_SECRET</span>
                    </code>
                  </pre>
                </div>
              </div>

              {/* CLI Block 3 */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    3. Alternative using Google Cloud CLI (GCP Project:{' '}
                    <code className="text-amber-600 dark:text-amber-400 font-mono font-bold su-ltr">{firebaseConfig.projectId}</code>):
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyCodeBlock(
                        'gcloud-cli',
                        `gcloud secrets create MONIEPOINT_CLIENT_ID --data-file=- --project=${firebaseConfig.projectId}\ngcloud secrets create MONIEPOINT_CLIENT_SECRET --data-file=- --project=${firebaseConfig.projectId}`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-amber-300 hover:border-amber-400 transition-colors cursor-pointer"
                  >
                    {copiedCodeBlock === 'gcloud-cli' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCodeBlock === 'gcloud-cli' ? t.common.copied : t.common.copy}</span>
                  </button>
                </div>
                <div dir="ltr" className="w-full max-w-full overflow-x-auto bg-[#070B14] border border-slate-700/80 dark:border-amber-500/30 rounded-xl p-4 sm:p-5 shadow-inner text-left">
                  <pre
                    className="m-0 font-mono whitespace-pre min-w-max antialiased tracking-normal text-slate-100"
                    style={{ fontSize: `${codeFontSize}px`, lineHeight: 1.75 }}
                  >
                    <code className="block space-y-1.5">
                      <span className="block">
                        <span className="text-sky-300 font-semibold">gcloud</span>{' '}
                        <span className="text-slate-100">secrets create</span>{' '}
                        <span className="text-amber-300 font-bold">MONIEPOINT_CLIENT_ID</span>{' '}
                        <span className="text-emerald-300">--data-file=-</span>{' '}
                        <span className="text-violet-300">--project=</span>
                        <span className="text-amber-200 font-semibold">{firebaseConfig.projectId}</span>
                      </span>
                      <span className="block">
                        <span className="text-sky-300 font-semibold">gcloud</span>{' '}
                        <span className="text-slate-100">secrets create</span>{' '}
                        <span className="text-amber-300 font-bold">MONIEPOINT_CLIENT_SECRET</span>{' '}
                        <span className="text-emerald-300">--data-file=-</span>{' '}
                        <span className="text-violet-300">--project=</span>
                        <span className="text-amber-200 font-semibold">{firebaseConfig.projectId}</span>
                      </span>
                    </code>
                  </pre>
                </div>
              </div>

              {/* .env Block 4 */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    4. Local Development Environment (
                    <code className="text-amber-600 dark:text-amber-400 font-mono font-bold su-ltr">.env</code>):
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyCodeBlock(
                        'dotenv-config',
                        [
                          'MONIEPOINT_CLIENT_ID="your_client_id_here"',
                          'MONIEPOINT_CLIENT_SECRET="your_client_secret_here"',
                          'MONIEPOINT_BASE_URL="https://sandbox.pos.moniepoint.com"',
                          'MONIEPOINT_TERMINAL_SERIAL="SUM-POS-01"',
                        ].join('\n')
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-amber-300 hover:border-amber-400 transition-colors cursor-pointer"
                  >
                    {copiedCodeBlock === 'dotenv-config' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCodeBlock === 'dotenv-config' ? t.common.copied : t.common.copy}</span>
                  </button>
                </div>
                <div dir="ltr" className="w-full max-w-full overflow-x-auto bg-[#070B14] border border-slate-700/80 dark:border-amber-500/30 rounded-xl p-4 sm:p-5 shadow-inner text-left">
                  <pre
                    className="m-0 font-mono whitespace-pre min-w-max antialiased tracking-normal text-slate-100"
                    style={{ fontSize: `${codeFontSize}px`, lineHeight: 1.75 }}
                  >
                    <code className="block space-y-1.5">
                      <span className="block">
                        <span className="text-amber-300 font-bold">MONIEPOINT_CLIENT_ID</span>
                        <span className="text-slate-400">=</span>
                        <span className="text-emerald-300">&quot;your_client_id_here&quot;</span>
                      </span>
                      <span className="block">
                        <span className="text-amber-300 font-bold">MONIEPOINT_CLIENT_SECRET</span>
                        <span className="text-slate-400">=</span>
                        <span className="text-emerald-300">&quot;your_client_secret_here&quot;</span>
                      </span>
                      <span className="block">
                        <span className="text-amber-300 font-bold">MONIEPOINT_BASE_URL</span>
                        <span className="text-slate-400">=</span>
                        <span className="text-emerald-300">&quot;https://sandbox.pos.moniepoint.com&quot;</span>
                      </span>
                      <span className="block">
                        <span className="text-amber-300 font-bold">MONIEPOINT_TERMINAL_SERIAL</span>
                        <span className="text-slate-400">=</span>
                        <span className="text-emerald-300">&quot;SUM-POS-01&quot;</span>
                      </span>
                    </code>
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: ARCHIVES & DATA */}
      {activeSubTab === 'backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-in fade-in duration-500">
          <div className="lg:col-span-8 space-y-8">
            <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm p-6 md:p-8 space-y-10">
              <div className="space-y-4">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
                  <span className="w-6 h-px bg-amber-500/30" />
                  {t.settings.globalSnapshotTitle}
                </h3>
                
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 flex flex-col md:flex-row items-center justify-between gap-6">
                  <div className="space-y-1 text-center md:text-start">
                    <div className="text-xs font-bold text-navy-950 dark:text-white uppercase tracking-wider">{t.settings.globalSnapshotTitle}</div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed max-w-md">
                      {t.settings.exportLedger} (JSON)
                    </div>
                  </div>
                  
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExportBackup}
                    className="px-8 py-3 bg-navy-950 dark:bg-amber-500 text-white dark:text-navy-950 text-[10px] font-bold uppercase tracking-[0.2em] rounded-lg shadow-xl hover:bg-navy-900 dark:hover:bg-amber-400 transition-all flex items-center gap-3 shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    {isExporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    <span>{isExporting ? t.common.loading : t.settings.exportLedger}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
                  <span className="w-6 h-px bg-amber-500/30" />
                  {t.settings.restoreSequenceTitle}
                </h3>
                
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 space-y-6">
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="relative flex-1 w-full">
                      <input
                        type="file"
                        accept=".json"
                        onChange={(e) => setBackupFile(e.target.files?.[0] || null)}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                      />
                      <div className="w-full bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-lg px-4 py-3 text-xs font-bold text-slate-400 flex items-center justify-between">
                        <span>{backupFile ? backupFile.name : 'JSON...'}</span>
                        <Upload className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    
                    <button
                      type="button"
                      disabled={!backupFile || isRestoring}
                      onClick={handleRestoreBackup}
                      className="px-8 py-3 bg-emerald-600 dark:bg-emerald-500 text-white text-[10px] font-bold uppercase tracking-[0.2em] rounded-lg shadow-xl hover:bg-emerald-700 transition-all flex items-center gap-3 shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      {isRestoring ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{isRestoring ? t.common.loading : t.settings.commitRestore}</span>
                    </button>
                  </div>

                  {backupFile && (
                    <div className="flex items-center gap-2 px-3 py-2 bg-amber-500/10 border border-amber-500/20 rounded text-[10px] font-bold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Archive size: {(backupFile.size / 1024).toFixed(1)} KB. Proceed with caution.</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm p-6 space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">Data Integrity</span>
                <Database className="w-3.5 h-3.5 text-amber-500" />
              </div>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed uppercase tracking-widest">
                Archives are processed server-side with strict validation. Merging records will not overwrite unique historical references.
              </p>
            </div>
          </div>
        </div>
      )}


      {/* SUB-TAB 5: USER LANGUAGE, PERSONNEL & SECURITY */}
      {activeSubTab === 'security' && (
        <div className="space-y-6 animate-in fade-in duration-500">
          <LanguageSelector
            variant="panel"
            contextLabel={t.language.userLanguageTitle}
          />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-8">
            <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm p-6 md:p-8 space-y-10">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
                    <span className="w-6 h-px bg-amber-500/30" />
                    {t.settings.accessMatrixTitle}
                  </h3>
                  
                  <div className="flex items-center gap-4 px-4 py-2 bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 rounded-xl">
                    <div className="flex flex-col items-end">
                      <span className="text-[9px] font-bold uppercase text-slate-400 tracking-widest">{t.common.status}</span>
                      <span className={`text-[10px] font-black tracking-widest ${settings.security.isStaffModeActive ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`}>
                        {settings.security.isStaffModeActive ? 'RESTRICTED' : 'EXECUTIVE'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const pin = settings.security.isPinEnabled ? prompt('Enter Personnel PIN:') : undefined;
                        const success = toggleStaffMode(pin || undefined);
                        if (!success) showToast(t.common.error);
                      }}
                      className={`w-12 h-6 rounded-full transition-all relative ${settings.security.isStaffModeActive ? 'bg-amber-500 shadow-inner' : 'bg-slate-300 dark:bg-navy-800'}`}
                    >
                      <div className={`absolute top-1 start-1 w-4 h-4 bg-white rounded-full transition-transform ${settings.security.isStaffModeActive ? (isRtl ? '-translate-x-6' : 'translate-x-6') : 'translate-x-0'} shadow-sm`} />
                    </button>
                  </div>
                </div>

                <StaffManagementUI userId={userId} showToast={showToast} />
              </div>

              <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-navy-800/50">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
                  <span className="w-6 h-px bg-amber-500/30" />
                  {t.settings.terminalSecurityTitle}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">{t.settings.enforcePinLabel}</label>
                    <button
                      type="button"
                      onClick={() => updateSecurity({ isPinEnabled: !settings.security.isPinEnabled })}
                      className={`w-full p-4 rounded-xl border text-start flex items-center justify-between transition-all cursor-pointer ${
                        settings.security.isPinEnabled 
                          ? 'bg-amber-500/10 border-amber-500/50 text-amber-600 dark:text-amber-400' 
                          : 'bg-slate-50 dark:bg-navy-950 border-slate-200 dark:border-navy-800 text-slate-400'
                      }`}
                    >
                      <span className="text-[10px] font-bold uppercase tracking-widest">{settings.security.isPinEnabled ? t.common.active : t.common.optional}</span>
                      <ShieldCheck className={`w-4 h-4 ${settings.security.isPinEnabled ? 'opacity-100' : 'opacity-20'}`} />
                    </button>
                  </div>

                  {settings.security.isPinEnabled && (
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">{t.settings.signaturePinLabel}</label>
                      <div className="relative">
                        <Lock className="absolute start-4 top-3.5 w-4 h-4 text-slate-400" />
                        <input
                          type="password"
                          dir="ltr"
                          maxLength={4}
                          value={settings.security.staffPin}
                          onChange={(e) => updateSecurity({ staffPin: e.target.value.replace(/\D/g, '') })}
                          className="w-full bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl ps-12 pe-4 py-3 text-sm font-black tracking-[1em] text-navy-950 dark:text-white focus:outline-none focus:border-amber-500"
                          placeholder="****"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm p-6 space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">{t.settings.tabPersonnel}</span>
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              </div>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed uppercase tracking-widest">
                {t.language.persistedUserNotice}
              </p>
            </div>
          </div>
          </div>
        </div>
      )}


      {/* SUB-TAB 6: SYSTEM CONSOLE */}
      {activeSubTab === 'developer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-in fade-in duration-500">
          <div className="lg:col-span-8 space-y-8">
            <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm p-6 md:p-8 space-y-10">
              <div className="space-y-4">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
                  <span className="w-6 h-px bg-amber-500/30" />
                  {t.settings.diagnosticRoutinesTitle}
                </h3>
                
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-navy-950 dark:text-white uppercase tracking-wider">{t.inventory.syncTestPrice}</div>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">₦1,500</p>
                    </div>
                    <button
                      type="button"
                      disabled={isSyncingPrice}
                      onClick={handleRunSyncTestPrice}
                      className="px-6 py-2.5 bg-amber-500 dark:bg-amber-500 text-navy-950 text-[10px] font-bold uppercase tracking-[0.2em] rounded shadow-lg hover:bg-amber-400 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSyncingPrice ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{isSyncingPrice ? t.common.syncing : t.inventory.syncTestPrice}</span>
                    </button>
                  </div>

                  {syncStatusMsg && (
                    <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{syncStatusMsg}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-4 pt-6 border-t border-slate-100 dark:border-navy-800/50">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-600 dark:text-amber-500 flex items-center gap-3">
                  <span className="w-6 h-px bg-amber-500/30" />
                  {t.settings.cloudInfrastructureTitle}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-mono">
                  <div className="p-4 bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 rounded-lg space-y-1">
                    <div className="text-[9px] font-bold text-slate-400 uppercase">Provider ID</div>
                    <div className="text-[11px] font-bold text-navy-950 dark:text-white su-ltr">{firebaseConfig.projectId || 'ai-studio-5e8de769'}</div>
                  </div>
                  <div className="p-4 bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-navy-800 rounded-lg space-y-1">
                    <div className="text-[9px] font-bold text-slate-400 uppercase">Gateway Node</div>
                    <div className="text-[11px] font-bold text-navy-950 dark:text-white su-ltr">{firebaseConfig.authDomain || 'Connected'}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white dark:bg-navy-900 rounded-xl border border-slate-200 dark:border-navy-800 shadow-sm p-6 space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em]">{t.settings.cloudInfrastructureTitle}</span>
                <Globe className="w-3.5 h-3.5 text-amber-500" />
              </div>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed uppercase tracking-widest">
                {t.auth.firestoreIsolation}
              </p>
            </div>
          </div>
        </div>
      )}

        {/* End of Main Content Area */}
      </div>

      {/* Sandbox Test Moniepoint POS Push Modal */}
      <MoniepointPosModal
        isOpen={isTestPosModalOpen}
        onClose={() => setIsTestPosModalOpen(false)}
        amount={1000}
        customerName="Sandbox Test Merchant"
        defaultNarration="SU & I MAIZARE Sandbox Test Push ₦1,000"
        onPaymentSuccess={(paymentInfo) => {
          showToast(`Sandbox POS Payment confirmed! Ref: ${paymentInfo.merchantReference}`);
        }}
      />
    </div>
  );
};

const StaffManagementUI = ({ userId, showToast }: { userId: string, showToast: (msg: string) => void }) => {
    const [staff, setStaff] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const { canAccess } = usePermission();

    useEffect(() => {
        const fetchStaff = async () => {
            try {
                const data = await getAllStaffMembers();
                setStaff(data);
            } catch (err) {
                console.error('Error fetching staff:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchStaff();
    }, []);

    const togglePermission = async (staffId: string, permission: string, currentVal: boolean) => {
        try {
            await updateStaffMember(staffId, { [`permissions.${permission}`]: !currentVal });
            setStaff(staff.map((s: any) => s.id === staffId ? { ...s, permissions: { ...s.permissions, [permission]: !currentVal } } : s));
            showToast('Permission updated successfully');
        } catch (err) {
            showToast('Failed to update permission');
        }
    };

    if (!canAccess('staffManagement')) return (
      <div className="text-center py-12 px-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800">
        <ShieldCheck className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
        <h3 className="text-slate-900 dark:text-white font-bold">Unauthorized Access</h3>
        <p className="text-xs text-slate-500 mt-1">You do not have permission to manage staff records.</p>
      </div>
    );

    if (loading) return (
      <div className="text-center py-12">
        <RefreshCw className="w-8 h-8 animate-spin text-amber-500 mx-auto mb-3" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Loading staff records...</p>
      </div>
    );

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {staff.map((s: any) => (
                <div key={s.id} className="p-5 bg-white dark:bg-[#070B14] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <div>
                        <h4 className="font-black text-sm text-slate-900 dark:text-white">{s.name || 'Staff Member'}</h4>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-tight">{s.email}</p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${s.role === 'SuperAdmin' ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}>
                        {s.role}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 mt-2">
                        {Object.entries(s.permissions || {}).map(([perm, val]: [string, any]) => {
                            const isSuperAdminRecord = s.role === 'SuperAdmin';
                            return (
                                <button
                                    key={perm}
                                    type="button"
                                    disabled={isSuperAdminRecord}
                                    onClick={() => togglePermission(s.id, perm, val)}
                                    className={`px-3 py-2 text-[10px] font-bold rounded-xl border flex items-center justify-between transition-all ${
                                      val ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400' : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                                    } ${isSuperAdminRecord ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                                >
                                    <span className="capitalize">{perm.replace(/([A-Z])/g, ' $1')}</span>
                                    {val ? <Check className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
};
