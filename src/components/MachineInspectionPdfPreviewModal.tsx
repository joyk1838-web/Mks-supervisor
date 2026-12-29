import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Download, 
  Share2, 
  Printer, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  FileText, 
  ShieldCheck, 
  Calendar, 
  Clock, 
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { SystemConfig } from '../types';
import { buildVisualInspectionPdfDoc, generateVisualInspectionReport } from '../services/pdfService';
import { BRAND } from '../constants/brand';

interface MachineInspectionPdfPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  inspectionData: any;
  config?: SystemConfig | null;
  onRefreshData?: () => void;
}

export default function MachineInspectionPdfPreviewModal({
  isOpen,
  onClose,
  inspectionData,
  config,
  onRefreshData
}: MachineInspectionPdfPreviewModalProps) {
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // Compute machine stats
  const stats = useMemo(() => {
    if (!inspectionData?.machines) {
      return { total: 0, good: 0, attention: 0, unsafe: 0 };
    }
    const machines = inspectionData.machines as any[];
    const total = machines.length;

    let good = 0;
    let attention = 0;
    let unsafe = 0;

    machines.forEach(m => {
      const status = String(m.overallStatus || '').toLowerCase();
      const checks = m.visualChecks || m.items;
      let isUnsafe = status === 'unsafe' || status === 'fail' || status === 'unsafe/fail';
      let isAttention = status === 'need_attention' || status === 'attention';

      if (!isUnsafe && !isAttention && checks) {
        if (Array.isArray(checks)) {
          isUnsafe = checks.some((c: any) => {
            const s = String(c.status || '').toUpperCase();
            return s === 'NOT OK' || s === 'UNSAFE' || s === 'FAIL';
          });
          if (!isUnsafe) {
            isAttention = checks.some((c: any) => {
              const s = String(c.status || '').toUpperCase();
              return s === 'NEED ATTENTION' || s === 'ATTENTION';
            });
          }
        } else if (typeof checks === 'object') {
          const vals = Object.values(checks);
          isUnsafe = vals.some((v: any) => {
            const s = String(typeof v === 'object' ? v?.status : v || '').toLowerCase();
            return s === 'unsafe' || s === 'not ok' || s === 'fail';
          });
          if (!isUnsafe) {
            isAttention = vals.some((v: any) => {
              const s = String(typeof v === 'object' ? v?.status : v || '').toLowerCase();
              return s === 'need_attention' || s === 'attention';
            });
          }
        }
      }

      if (isUnsafe) unsafe++;
      else if (isAttention) attention++;
      else good++;
    });

    return { total, good, attention, unsafe };
  }, [inspectionData]);

  // Generate PDF Blob URL for live preview
  useEffect(() => {
    if (!isOpen || !inspectionData) {
      if (pdfBlobUrl) {
        URL.revokeObjectURL(pdfBlobUrl);
        setPdfBlobUrl(null);
      }
      return;
    }

    try {
      setIsGenerating(true);
      const doc = buildVisualInspectionPdfDoc(inspectionData, config);
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
    } catch (err) {
      console.error('Failed to generate PDF preview:', err);
    } finally {
      setIsGenerating(false);
    }

    return () => {
      if (pdfBlobUrl) {
        URL.revokeObjectURL(pdfBlobUrl);
      }
    };
  }, [isOpen, inspectionData, config]);

  if (!isOpen || !inspectionData) return null;

  const handleDownload = () => {
    const filename = `Machine_Visual_Inspection_${config?.siteName || 'MKS'}_${inspectionData.weekEnding || inspectionData.inspectionDate || 'Record'}.pdf`;
    generateVisualInspectionReport(inspectionData, config, filename);
  };

  const handleWhatsAppShare = () => {
    const site = config?.siteName || 'MKS SITE OPERATIONS';
    const date = inspectionData.inspectionDate || inspectionData.date || 'Today';
    const week = inspectionData.weekEnding || inspectionData.week || 'Weekly';

    let msg = `*MACHINE VISUAL INSPECTION & VERIFICATION*\n`;
    msg += `MKS CLEANING - OPERATIONAL SAFETY COMPLIANCE\n\n`;
    msg += `📅 Date: *${date}*\n`;
    msg += `🗓️ Week: *${week}*\n`;
    msg += `📍 Site: *${site}*\n\n`;
    msg += `*SUMMARY DASHBOARD:*\n`;
    msg += `• Machines Checked: *${stats.total}*\n`;
    msg += `• Good Condition: *${stats.good}* ✅\n`;
    msg += `• Need Attention: *${stats.attention}* ⚠️\n`;
    msg += `• Unsafe / Fail: *${stats.unsafe}* ❌\n\n`;
    
    if (stats.unsafe > 0) {
      msg += `*SUPERVISOR DECLARATION:*\n`;
      msg += `“Machine inspection completed. One or more machines require corrective action before safe operational use.”\n\n`;
    } else {
      msg += `*SUPERVISOR DECLARATION:*\n`;
      msg += `“All machines have been visually inspected and found to be in safe working condition for operational use.”\n\n`;
    }

    msg += `*Supervisor:* ${inspectionData.supervisorName || config?.supervisorName || 'MD JOY HOSSEN'}\n`;
    msg += `_One-Page Official Verification Record (ISO Compliant)_`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  const handlePrint = () => {
    if (pdfBlobUrl) {
      const printWindow = window.open(pdfBlobUrl, '_blank');
      if (printWindow) {
        printWindow.focus();
        printWindow.print();
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl h-[92vh] flex flex-col overflow-hidden">
        
        {/* MODAL HEADER */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600 text-white rounded-2xl shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900 tracking-tight">
                  Machine Visual Inspection & Verification
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                  PAGE 1 OF 1 GUARANTEED
                </span>
                <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                  A4 Portrait
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                MKS CLEANING · Operational Safety & Inspection Record · Single-Page Layout
              </p>
            </div>
          </div>

          {/* CLOSE & ACTION BUTTONS */}
          <div className="flex items-center gap-2">
            {onRefreshData && (
              <button
                onClick={onRefreshData}
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition-colors"
                title="Refresh inspection data"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* METRICS & QUICK SUMMARY BAR */}
        <div className="px-6 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 font-bold text-slate-700">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider font-extrabold">Total:</span>
              <span className="text-slate-900 font-black">{stats.total}</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 font-bold">
              <span className="text-[10px] text-emerald-600 uppercase tracking-wider font-extrabold">Good:</span>
              <span className="font-black">{stats.good}</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 font-bold">
              <span className="text-[10px] text-amber-600 uppercase tracking-wider font-extrabold">Attention:</span>
              <span className="font-black">{stats.attention}</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-100 font-bold">
              <span className="text-[10px] text-rose-600 uppercase tracking-wider font-extrabold">Unsafe/Fail:</span>
              <span className="font-black">{stats.unsafe}</span>
            </div>
          </div>

          {/* MAIN ACTIONS */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleWhatsAppShare}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
            <button
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              onClick={handleDownload}
              className="px-4 py-2 rounded-xl text-xs font-black bg-blue-600 text-white hover:bg-blue-700 transition-all flex items-center gap-2 shadow-md hover:shadow-lg active:scale-95"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF (1 Page)</span>
            </button>
          </div>
        </div>

        {/* PDF PREVIEW VIEWER BODY */}
        <div className="flex-1 bg-slate-900/90 p-4 sm:p-6 overflow-hidden flex items-center justify-center">
          {isGenerating ? (
            <div className="flex flex-col items-center gap-3 text-white">
              <RefreshCw className="w-8 h-8 animate-spin text-blue-400" />
              <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Generating 1-Page A4 Compliance Document...
              </p>
            </div>
          ) : pdfBlobUrl ? (
            <div className="w-full h-full max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-700/50 flex flex-col">
              <iframe
                src={`${pdfBlobUrl}#toolbar=0&navpanes=0&scrollbar=1`}
                className="w-full h-full border-none"
                title="Machine Visual Inspection One-Page PDF Preview"
              />
            </div>
          ) : (
            <div className="text-center text-slate-400 space-y-2">
              <AlertTriangle className="w-8 h-8 mx-auto text-amber-400" />
              <p className="text-xs font-bold">Could not load PDF preview.</p>
              <button
                onClick={handleDownload}
                className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold"
              >
                Download PDF Directly
              </button>
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="px-6 py-3 bg-white border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            <span className="font-semibold text-slate-600">Strictly locked to Page 1 of 1 · Never splits</span>
          </div>
          <p className="text-[11px] text-slate-400 hidden sm:block">
            Central Database Source of Truth · Mobile, Laptop & Print Synchronized
          </p>
        </div>

      </div>
    </div>
  );
}
