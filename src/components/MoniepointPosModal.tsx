import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  ShieldCheck,
  Smartphone,
  Info,
} from 'lucide-react';
import {
  requestPosPayment,
  checkPosPaymentStatus,
  simulateTerminalStatus,
  PosPaymentStatusResponse,
} from '../services/moniepointService';

interface MoniepointPosModalProps {
  isOpen: boolean;
  onClose: () => void;
  amount: number;
  customerName?: string;
  customerId?: string;
  defaultNarration?: string;
  onPaymentSuccess: (paymentInfo: {
    merchantReference: string;
    amount: number;
    transactionTime: string;
    terminalSerialNumber?: string;
  }) => void;
}

export const MoniepointPosModal: React.FC<MoniepointPosModalProps> = ({
  isOpen,
  onClose,
  amount,
  customerName,
  customerId,
  defaultNarration,
  onPaymentSuccess,
}) => {
  const [step, setStep] = useState<'initiating' | 'waiting' | 'success' | 'failed'>('initiating');
  const [merchantReference, setMerchantReference] = useState<string>('');
  const [terminalSerial, setTerminalSerial] = useState<string>('SUM-POS-01');
  const [statusMsg, setStatusMsg] = useState<string>('Connecting to Moniepoint POS Sandbox...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pollCount, setPollCount] = useState<number>(0);
  const [isSimulated, setIsSimulated] = useState<boolean>(true);
  const [simulatingAction, setSimulatingAction] = useState<boolean>(false);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Stop polling on unmount or close
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  // Initiate Push Payment on Modal Open
  useEffect(() => {
    if (!isOpen) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      setStep('initiating');
      setMerchantReference('');
      setErrorMsg(null);
      setPollCount(0);
      return;
    }

    const startPayment = async () => {
      setStep('initiating');
      setErrorMsg(null);
      setStatusMsg('Initiating Moniepoint POS push payment...');

      try {
        const initRes = await requestPosPayment({
          amount,
          customerName,
          customerId,
          terminalSerialNumber: terminalSerial,
          narration: defaultNarration || `SU & I MAIZARE POS Sale ₦${amount.toLocaleString()}`,
        });

        setMerchantReference(initRes.merchantReference);
        if (initRes.terminalSerialNumber) setTerminalSerial(initRes.terminalSerialNumber);
        setIsSimulated(Boolean(initRes.isSimulated));
        setStep('waiting');
        setStatusMsg('Payment pushed to Moniepoint terminal. Awaiting customer card or PIN...');

        // Start Status Polling every 3.5 seconds
        startPolling(initRes.merchantReference);
      } catch (err: any) {
        setStep('failed');
        setErrorMsg(err?.message || 'Failed to connect to Moniepoint POS terminal.');
      }
    };

    startPayment();
  }, [isOpen, amount]);

  const startPolling = (ref: string) => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);

    pollTimerRef.current = setInterval(async () => {
      try {
        setPollCount((prev) => prev + 1);
        const statusRes: PosPaymentStatusResponse = await checkPosPaymentStatus(ref);

        // Strict Requirement 9:
        // Only mark as PAID when processingStatus === 'PROCESSED' (or COMPLETED) AND amount matches
        if (statusRes.isPaid && statusRes.amount === amount) {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          setStep('success');
          setStatusMsg('Payment verified and confirmed by Moniepoint!');

          // Notify parent component after short delay to display success
          setTimeout(() => {
            onPaymentSuccess({
              merchantReference: statusRes.merchantReference,
              amount: statusRes.amount,
              transactionTime: statusRes.transactionTime || new Date().toISOString(),
              terminalSerialNumber: statusRes.terminalSerialNumber,
            });
            onClose();
          }, 1400);
        } else if (
          statusRes.processingStatus === 'DECLINED' ||
          statusRes.processingStatus === 'FAILED' ||
          statusRes.processingStatus === 'EXPIRED'
        ) {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          setStep('failed');
          setErrorMsg(`Transaction ${statusRes.processingStatus.toLowerCase()} on Moniepoint terminal.`);
        }
      } catch (err: any) {
        console.warn('Status poll warning:', err);
      }
    }, 3500);
  };

  const handleSimulateStatus = async (targetStatus: 'PROCESSED' | 'DECLINED' | 'FAILED') => {
    if (!merchantReference || simulatingAction) return;
    setSimulatingAction(true);
    try {
      const res = await simulateTerminalStatus(merchantReference, targetStatus);
      if (res.isPaid && res.amount === amount) {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        setStep('success');
        setStatusMsg('Payment approved and confirmed in Sandbox simulation!');
        setTimeout(() => {
          onPaymentSuccess({
            merchantReference: res.merchantReference,
            amount: res.amount,
            transactionTime: res.transactionTime || new Date().toISOString(),
            terminalSerialNumber: res.terminalSerialNumber,
          });
          onClose();
        }, 1400);
      } else {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        setStep('failed');
        setErrorMsg(`Transaction was ${targetStatus.toLowerCase()} in Sandbox simulation.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to simulate terminal response.');
    } finally {
      setSimulatingAction(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-amber-500/30 max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-[#070B14] border-b border-slate-200 dark:border-amber-500/20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-bold text-sm leading-tight">Moniepoint POS Terminal</h3>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  Sandbox
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Push-to-terminal payment processing</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Amount Card */}
          <div className="text-center p-5 rounded-2xl bg-gradient-to-b from-blue-500/5 to-amber-500/5 dark:from-slate-900/60 dark:to-slate-900/40 border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Requested Total</span>
            <div className="text-3xl font-black font-mono text-slate-900 dark:text-white mt-1">
              ₦{amount.toLocaleString()}
            </div>
            {customerName && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mt-1">
                Customer: {customerName}
              </p>
            )}
          </div>

          {/* Transaction Metadata */}
          {merchantReference && (
            <div className="p-3 bg-slate-50 dark:bg-[#070B14] rounded-xl border border-slate-200 dark:border-slate-800 text-[11px] space-y-1 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500">Reference:</span>
                <span className="font-bold text-slate-900 dark:text-white truncate max-w-[200px]">
                  {merchantReference}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Terminal:</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">{terminalSerial}</span>
              </div>
            </div>
          )}

          {/* State Indicators */}
          {step === 'initiating' && (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
              <RefreshCw className="w-8 h-8 animate-spin text-blue-500" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">{statusMsg}</p>
            </div>
          )}

          {step === 'waiting' && (
            <div className="flex flex-col items-center justify-center py-4 text-center space-y-3">
              <div className="relative">
                <div className="w-14 h-14 rounded-full bg-blue-500/10 border-2 border-blue-500/40 flex items-center justify-center text-blue-500 animate-pulse">
                  <CreditCard className="w-7 h-7" />
                </div>
                <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center text-[10px] font-black">
                  {pollCount}
                </div>
              </div>
              <div>
                <p className="text-xs font-black text-slate-900 dark:text-white">{statusMsg}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Terminal is listening for card tap, swipe, or account transfer confirmation.
                </p>
              </div>

              {/* Sandbox Simulation Bar */}
              <div className="w-full pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">
                  <span className="flex items-center gap-1">
                    <Info className="w-3 h-3" /> Sandbox Test Controls
                  </span>
                  <span>Simulate Terminal Response</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={simulatingAction}
                    onClick={() => handleSimulateStatus('PROCESSED')}
                    className="py-2 px-3 text-xs font-black rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve Payment</span>
                  </button>
                  <button
                    type="button"
                    disabled={simulatingAction}
                    onClick={() => handleSimulateStatus('DECLINED')}
                    className="py-2 px-3 text-xs font-black rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Decline / Cancel</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'success' && (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-3 animate-in zoom-in-95">
              <div className="w-14 h-14 rounded-full bg-emerald-500/10 border-2 border-emerald-500 flex items-center justify-center text-emerald-500">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-sm font-black text-emerald-600 dark:text-emerald-400">Payment Confirmed!</h4>
                <p className="text-xs text-slate-500 mt-0.5">{statusMsg}</p>
                <p className="text-[10px] text-slate-400 font-mono mt-1">Ref: {merchantReference}</p>
              </div>
            </div>
          )}

          {step === 'failed' && (
            <div className="flex flex-col items-center justify-center py-5 text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-rose-500/10 border-2 border-rose-500 flex items-center justify-center text-rose-500">
                <XCircle className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-sm font-black text-rose-600 dark:text-rose-400">Transaction Failed</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{errorMsg || 'Payment was not approved.'}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                Close &amp; Choose Other Method
              </button>
            </div>
          )}

          {/* Footer Security Badge */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
            <span>Moniepoint OAuth 2.0 Client Credentials Verification</span>
          </div>
        </div>
      </div>
    </div>
  );
};
