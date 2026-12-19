import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Database,
  ExternalLink,
  Info,
  Clock,
  Activity,
} from 'lucide-react';
import {
  runReadOnlyLiveAudit,
  DiagnosticAuditReport,
  DiagnosticSectionResult,
  DiagnosticStatus,
} from '../services/diagnosticAuditService';

interface DiagnosticAuditSectionProps {
  userId: string;
  ownerEmail: string;
  isShopOwner: boolean;
  onNavigateTab?: (tab: string) => void;
}

const SECTION_TARGET_TAB: Record<DiagnosticSectionResult['id'], string> = {
  inventory: 'inventory',
  stock_history: 'movements',
  sales_restocking: 'sales-history',
  adjustments_returns: 'movements',
  customer_debt: 'debts',
  expenses: 'expenses',
  pl_dashboard: 'reports',
};

function formatNaira(amount: number): string {
  return `₦${Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getStatusBadgeClasses(status: DiagnosticStatus): string {
  switch (status) {
    case 'PASS':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40';
    case 'FAIL':
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40';
    case 'NEEDS REVIEW':
    default:
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40';
  }
}

function StatusIcon({ status, className = 'w-4 h-4' }: { status: DiagnosticStatus; className?: string }) {
  if (status === 'PASS') return <CheckCircle2 className={`${className} text-emerald-500`} />;
  if (status === 'FAIL') return <XCircle className={`${className} text-rose-500`} />;
  return <AlertTriangle className={`${className} text-amber-500`} />;
}

export const DiagnosticAuditSection: React.FC<DiagnosticAuditSectionProps> = ({
  userId,
  ownerEmail,
  isShopOwner,
  onNavigateTab,
}) => {
  const [report, setReport] = useState<DiagnosticAuditReport | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | DiagnosticStatus>('ALL');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [copiedReport, setCopiedReport] = useState(false);

  const executeAudit = useCallback(async () => {
    if (!isShopOwner || !userId) return;
    setIsRunning(true);
    setRunError(null);
    try {
      const result = await runReadOnlyLiveAudit({
        merchantId: userId,
        ownerEmail,
      });
      setReport(result);
      // Auto-expand any FAIL or NEEDS REVIEW section, plus the first section if everything passes
      const initialExpanded: Record<string, boolean> = {};
      result.sections.forEach((sec, idx) => {
        initialExpanded[sec.id] = sec.status !== 'PASS' || idx === 0 || idx === result.sections.length - 1;
      });
      setExpandedSections(initialExpanded);
    } catch (err: any) {
      setRunError(err?.message || 'Failed to complete read-only Firestore diagnostic audit.');
    } finally {
      setIsRunning(false);
    }
  }, [isShopOwner, userId, ownerEmail]);

  useEffect(() => {
    if (isShopOwner) {
      executeAudit();
    }
  }, [isShopOwner, executeAudit]);

  const filteredSections = useMemo(() => {
    if (!report) return [];
    if (statusFilter === 'ALL') return report.sections;
    return report.sections.filter((s) => s.status === statusFilter);
  }, [report, statusFilter]);

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllExpanded = (expanded: boolean) => {
    if (!report) return;
    const next: Record<string, boolean> = {};
    report.sections.forEach((s) => {
      next[s.id] = expanded;
    });
    setExpandedSections(next);
  };

  const handleCopyReport = async () => {
    if (!report) return;
    const lines: string[] = [
      'SU & I MAIZARE — SAFE READ-ONLY LIVE DIAGNOSTIC REPORT',
      `Generated At: ${report.generatedAtIso} (Nigerian Date: ${report.nigerianDate})`,
      `Owner Session: ${report.ownerEmail}`,
      `Firestore Server Connectivity: ${report.liveServerConnected ? 'CONNECTED' : 'OFFLINE / CACHE'}`,
      `Overall Status: ${report.overallStatus} (PASS: ${report.counts.pass}, NEEDS REVIEW: ${report.counts.needsReview}, FAIL: ${report.counts.fail})`,
      '',
      'PROFIT & LOSS SNAPSHOTS (Africa/Lagos WAT):',
      `- Today: Net Sales ${formatNaira(report.plSnapshots.today.netSalesRevenue)} | COGS ${formatNaira(report.plSnapshots.today.costOfGoodsSold)} | OpEx ${formatNaira(report.plSnapshots.today.totalOperatingExpenses)} | Net Profit ${formatNaira(report.plSnapshots.today.netProfit)}`,
      `- This Week: Net Sales ${formatNaira(report.plSnapshots.thisWeek.netSalesRevenue)} | COGS ${formatNaira(report.plSnapshots.thisWeek.costOfGoodsSold)} | OpEx ${formatNaira(report.plSnapshots.thisWeek.totalOperatingExpenses)} | Net Profit ${formatNaira(report.plSnapshots.thisWeek.netProfit)}`,
      `- This Month: Net Sales ${formatNaira(report.plSnapshots.thisMonth.netSalesRevenue)} | COGS ${formatNaira(report.plSnapshots.thisMonth.costOfGoodsSold)} | OpEx ${formatNaira(report.plSnapshots.thisMonth.totalOperatingExpenses)} | Net Profit ${formatNaira(report.plSnapshots.thisMonth.netProfit)}`,
      `- This Year: Net Sales ${formatNaira(report.plSnapshots.thisYear.netSalesRevenue)} | COGS ${formatNaira(report.plSnapshots.thisYear.costOfGoodsSold)} | OpEx ${formatNaira(report.plSnapshots.thisYear.totalOperatingExpenses)} | Net Profit ${formatNaira(report.plSnapshots.thisYear.netProfit)}`,
      `- All Time: Net Sales ${formatNaira(report.plSnapshots.allTime.netSalesRevenue)} | COGS ${formatNaira(report.plSnapshots.allTime.costOfGoodsSold)} | OpEx ${formatNaira(report.plSnapshots.allTime.totalOperatingExpenses)} | Net Profit ${formatNaira(report.plSnapshots.allTime.netProfit)}`,
      '',
    ];

    report.sections.forEach((sec) => {
      lines.push(`=== ${sec.title} [${sec.status}] ===`);
      lines.push(`Collections: ${sec.collectionsInspected.join(', ')} (${sec.recordCount} docs)`);
      lines.push(`Summary: ${sec.summaryText}`);
      sec.stats.forEach((st) => lines.push(`  • ${st.label}: ${st.value}`));
      if (sec.discrepancies.length > 0) {
        lines.push('  Discrepancies:');
        sec.discrepancies.forEach((d) => {
          lines.push(`    - [${d.severity.toUpperCase()}] (${d.code}${d.recordId ? ` · ID:${d.recordId}` : ''}) ${d.message}`);
        });
      } else {
        lines.push('  Discrepancies: None');
      }
      lines.push('');
    });

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 3000);
    } catch {
      // Fallback ignored cleanly without alert
    }
  };

  // Owner-only authorization gate: non-owner staff cannot execute or view audit
  if (!isShopOwner) {
    return (
      <div className="max-w-2xl mx-auto mt-6 rounded-2xl border border-amber-500/35 bg-white dark:bg-[#0B132B] p-6 sm:p-8 text-center shadow-xl space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-500">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-black text-slate-900 dark:text-white">
          Shop Owner Access Required
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Safe Read-Only Diagnostic Mode inspects live production records across all shop ledgers and is restricted strictly to the authenticated shop owner account.
        </p>
        {onNavigateTab && (
          <button
            type="button"
            onClick={() => onNavigateTab('dashboard')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 text-navy-950 text-xs font-extrabold cursor-pointer shadow-md"
          >
            Return to Dashboard
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Safety & Session Banner */}
      <div className="rounded-2xl border border-amber-500/35 bg-white dark:bg-[#0B132B] p-4 sm:p-6 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-[11px] font-black uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" />
                Strictly Read-Only · Zero Production Writes
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-600 dark:text-amber-400 text-[11px] font-bold">
                <Lock className="w-3 h-3" />
                Owner Session: {ownerEmail}
              </span>
              {report && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                    report.liveServerConnected
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                  }`}
                >
                  <Database className="w-3 h-3" />
                  {report.liveServerConnected ? 'Live Firestore Connected' : 'Offline / Local Cache'}
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Safe Live Production Diagnostic Mode
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
              Reads your live Firebase production collections using your active authenticated session and existing Firestore Security Rules. Inspects inventory, stock history, sales, restocks, adjustments, returns, customer debts, expenses, and P&amp;L parity without modifying or deleting any record.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={executeAudit}
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-navy-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-amber-500/20 disabled:opacity-60 cursor-pointer transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${isRunning ? 'animate-spin' : ''}`} />
              <span>{isRunning ? 'Inspecting Live Records...' : report ? 'Re-run Live Audit' : 'Run Live Audit'}</span>
            </button>

            {report && (
              <button
                type="button"
                onClick={handleCopyReport}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-500/35 bg-slate-50 dark:bg-[#131C38] hover:border-amber-400 text-slate-800 dark:text-amber-300 text-xs sm:text-sm font-bold cursor-pointer transition-colors"
              >
                {copiedReport ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copiedReport ? 'Copied Report' : 'Copy Full Report'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Run Error Banner */}
      {runError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-extrabold text-rose-600 dark:text-rose-400">
              Diagnostic Read Interrupted
            </p>
            <p className="text-xs text-rose-700 dark:text-rose-300">{runError}</p>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {isRunning && !report && (
        <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#0B132B] p-10 text-center space-y-3">
          <div className="w-10 h-10 mx-auto border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-bold text-slate-800 dark:text-white">
            Reading live Firestore production collections...
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Checking inventory, stock movements, customer debts, receipts, expenses, and P&amp;L summaries.
          </p>
        </div>
      )}

      {/* Report Content */}
      {report && (
        <>
          {/* Collection Permission Errors (if any) */}
          {report.collectionErrors.length > 0 && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-black uppercase tracking-wider">
                <ShieldAlert className="w-4 h-4" />
                Firestore Read Errors ({report.collectionErrors.length})
              </div>
              <ul className="space-y-1 text-xs text-rose-700 dark:text-rose-300">
                {report.collectionErrors.map((ce, idx) => (
                  <li key={idx}>
                    <span className="font-mono font-bold">{ce.collection}:</span> {ce.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Overall Verdict + Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-amber-500/35 bg-white dark:bg-[#0B132B] p-4 shadow-sm flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Overall Audit Status
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-black ${getStatusBadgeClasses(
                      report.overallStatus
                    )}`}
                  >
                    <StatusIcon status={report.overallStatus} className="w-3.5 h-3.5" />
                    {report.overallStatus}
                  </span>
                </div>
              </div>
              <Activity className="w-8 h-8 text-amber-500/70 shrink-0" />
            </div>

            <div className="rounded-2xl border border-emerald-500/30 bg-white dark:bg-[#0B132B] p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Sections Passed
              </p>
              <p className="mt-1 text-2xl font-mono font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                {report.counts.pass} <span className="text-xs font-bold text-slate-400">/ {report.sections.length}</span>
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#0B132B] p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Needs Review / Warnings
              </p>
              <p className="mt-1 text-2xl font-mono font-black tabular-nums text-amber-600 dark:text-amber-400">
                {report.counts.needsReview}
              </p>
            </div>

            <div className="rounded-2xl border border-rose-500/30 bg-white dark:bg-[#0B132B] p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Critical Failures
              </p>
              <p className="mt-1 text-2xl font-mono font-black tabular-nums text-rose-600 dark:text-rose-400">
                {report.counts.fail}
              </p>
            </div>
          </div>

          {/* Live P&L Snapshot Across Date Presets (WAT) */}
          <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#0B132B] p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  Live P&amp;L Cross-Check (Africa/Lagos WAT · {report.nigerianDate})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Computed directly from inspected Firestore records. Restocking costs are excluded from sales &amp; OpEx.
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                <span>Last inspected: {new Date(report.generatedAtIso).toLocaleTimeString()}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { label: 'Today', data: report.plSnapshots.today },
                { label: 'This Week', data: report.plSnapshots.thisWeek },
                { label: 'This Month', data: report.plSnapshots.thisMonth },
                { label: 'This Year', data: report.plSnapshots.thisYear },
                { label: 'All Time', data: report.plSnapshots.allTime },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200 dark:border-amber-500/20 bg-slate-50 dark:bg-[#070B14]/70 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      {item.label}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {item.data.salesCount} sales
                    </span>
                  </div>
                  <div className="space-y-0.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Net Sales</span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatNaira(item.data.netSalesRevenue)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">COGS</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNaira(item.data.costOfGoodsSold)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Expenses</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        {formatNaira(item.data.totalOperatingExpenses)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                      <span className="font-bold text-slate-700 dark:text-slate-200">Net Profit</span>
                      <span
                        className={`font-mono font-black tabular-nums ${
                          item.data.netProfit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatNaira(item.data.netProfit)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Filter Bar & Expand/Collapse Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'FAIL', 'NEEDS REVIEW', 'PASS'] as const).map((filterKey) => {
                const count =
                  filterKey === 'ALL'
                    ? report.sections.length
                    : filterKey === 'PASS'
                    ? report.counts.pass
                    : filterKey === 'FAIL'
                    ? report.counts.fail
                    : report.counts.needsReview;
                const active = statusFilter === filterKey;
                return (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setStatusFilter(filterKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-navy-950 border-amber-400 shadow-sm'
                        : 'bg-white dark:bg-[#0B132B] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-amber-500/25 hover:border-amber-500/50'
                    }`}
                  >
                    {filterKey} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAllExpanded(true)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-amber-500/25 bg-white dark:bg-[#0B132B] text-slate-700 dark:text-slate-300 hover:border-amber-500/50 cursor-pointer"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setAllExpanded(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-amber-500/25 bg-white dark:bg-[#0B132B] text-slate-700 dark:text-slate-300 hover:border-amber-500/50 cursor-pointer"
              >
                Collapse All
              </button>
            </div>
          </div>

          {/* 7 Audit Section Cards */}
          <div className="space-y-4">
            {filteredSections.map((section) => {
              const isExpanded = Boolean(expandedSections[section.id]);
              const targetTab = SECTION_TARGET_TAB[section.id];
              const errCount = section.discrepancies.filter((d) => d.severity === 'error').length;
              const warnCount = section.discrepancies.filter((d) => d.severity === 'warning').length;

              return (
                <div
                  key={section.id}
                  className="rounded-2xl border border-slate-200 dark:border-amber-500/30 bg-white dark:bg-[#0B132B] shadow-sm overflow-hidden"
                >
                  {/* Section Header */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleSection(section.id)}
                      className="flex-1 text-left flex items-start gap-3 cursor-pointer"
                    >
                      <div className="mt-0.5 shrink-0">
                        <StatusIcon status={section.status} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                            {section.title}
                          </h3>
                          <span
                            className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${getStatusBadgeClasses(
                              section.status
                            )}`}
                          >
                            {section.status}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#131C38] text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                            {section.recordCount} records
                          </span>
                          {errCount > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                              {errCount} error{errCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {warnCount > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                              {warnCount} warning{warnCount === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {section.summaryText}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {onNavigateTab && targetTab && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab(targetTab)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/35 text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer transition-colors"
                        >
                          <span>Open Module</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleSection(section.id)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-amber-500/25 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#131C38] cursor-pointer"
                        aria-label={isExpanded ? 'Collapse section' : 'Expand section'}
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Body */}
                  {isExpanded && (
                    <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 dark:border-amber-500/15 space-y-4">
                      {/* Meta & Collections */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{section.subtitle}</span>
                        <span className="font-mono">
                          Collections: {section.collectionsInspected.join(', ')}
                        </span>
                      </div>

                      {/* KPI Stats Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        {section.stats.map((st) => (
                          <div
                            key={st.label}
                            className="rounded-xl border border-slate-200 dark:border-amber-500/20 bg-slate-50 dark:bg-[#070B14]/75 p-2.5"
                          >
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                              {st.label}
                            </p>
                            <p className="mt-1 text-xs sm:text-sm font-mono font-black tabular-nums text-slate-900 dark:text-white truncate">
                              {st.value}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Discrepancies List */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-amber-400">
                          Discrepancies &amp; Audit Findings ({section.discrepancies.length})
                        </h4>
                        {section.discrepancies.length === 0 ? (
                          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            No discrepancies detected across inspected records in this section.
                          </div>
                        ) : (
                          <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                            {section.discrepancies.map((issue, idx) => {
                              const badge =
                                issue.severity === 'error'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35'
                                  : issue.severity === 'warning'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35'
                                  : 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35';
                              return (
                                <div
                                  key={`${issue.code}-${idx}`}
                                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14]/65 px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center gap-2"
                                >
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${badge}`}>
                                      {issue.severity}
                                    </span>
                                    <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                      {issue.code}
                                    </span>
                                    {issue.recordId && (
                                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#131C38] text-slate-700 dark:text-slate-300">
                                        {issue.recordId}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-slate-800 dark:text-slate-200 font-medium leading-snug">
                                    {issue.message}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Actual Sample Records Inspected */}
                      {section.samples.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-amber-400 flex items-center gap-1.5">
                            <Info className="w-3.5 h-3.5" />
                            Sample Live Records Inspected ({section.samples.length})
                          </h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                            {section.samples.map((sample) => (
                              <div
                                key={sample.id}
                                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14]/60 p-3 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                    {sample.title}
                                  </p>
                                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                    {sample.id.slice(0, 8)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {sample.subtitle}
                                </p>
                                <p className="text-xs font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400 truncate">
                                  {sample.amountOrQty}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
