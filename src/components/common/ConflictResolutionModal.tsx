import React, { useState } from 'react';
import { AlertTriangle, RefreshCw, X, Eye, ShieldAlert, ArrowRight, Laptop, Smartphone } from 'lucide-react';
import { formatDateKL } from '../../utils/timezone';
import { BRAND } from '../../constants/brand';

export interface ConflictDetails {
  remoteData: any;
  remoteUpdatedAt: any;
  remoteUpdatedBy?: string;
  remoteDevice?: string;
  localData?: any;
  recordTitle?: string;
}

export interface ConflictResolutionModalProps {
  isOpen: boolean;
  conflict: ConflictDetails | null;
  onRefreshData: () => void;
  onCancel: () => void;
  onForceOverwrite?: () => void;
}

export const ConflictResolutionModal: React.FC<ConflictResolutionModalProps> = ({
  isOpen,
  conflict,
  onRefreshData,
  onCancel,
  onForceOverwrite
}) => {
  const [showReview, setShowReview] = useState(false);

  if (!isOpen || !conflict) return null;

  const remoteDevice = conflict.remoteDevice || 'Another device';
  const remoteUser = conflict.remoteUpdatedBy || BRAND.supervisorName;
  const remoteTime = formatDateKL(conflict.remoteUpdatedAt, 'dateTime') || 'Just now';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 md:p-8 border border-amber-200 space-y-6">
        {/* Header Icon & Title */}
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 bg-amber-500/10 border border-amber-300 rounded-2xl flex items-center justify-center text-amber-600 shrink-0 shadow-sm">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
              Multi-Device Conflict Protection
            </div>
            <h3 className="text-lg md:text-xl font-black text-slate-900 leading-tight">
              This record was updated from another device.
            </h3>
          </div>
        </div>

        {/* Remote Update Card */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
          <div className="text-xs text-slate-600 leading-relaxed">
            While you had this record open, newer changes were saved to the central database from:
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Device</div>
              <div className="text-xs font-black text-slate-800 flex items-center gap-1.5 mt-0.5">
                {remoteDevice === 'Mobile' ? (
                  <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <Laptop className="w-3.5 h-3.5 text-indigo-600" />
                )}
                <span>{remoteDevice}</span>
              </div>
            </div>

            <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Updated By</div>
              <div className="text-xs font-black text-slate-800 truncate mt-0.5">
                {remoteUser}
              </div>
            </div>
          </div>

          <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between px-1">
            <span>Central Time (Asia/Kuala_Lumpur):</span>
            <span className="font-bold text-slate-700">{remoteTime}</span>
          </div>
        </div>

        {/* Review diff preview toggle */}
        {showReview && conflict.remoteData && (
          <div className="max-h-48 overflow-y-auto p-3.5 bg-slate-900 rounded-2xl text-slate-200 text-xs font-mono border border-slate-800 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
              Latest Database Version:
            </div>
            <pre className="text-[11px] whitespace-pre-wrap break-all text-slate-300">
              {JSON.stringify(conflict.remoteData, null, 2)}
            </pre>
          </div>
        )}

        {/* Options */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onRefreshData}
            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-md hover:shadow-lg active:scale-[0.98]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>REFRESH DATA (LOAD LATEST VERSION)</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShowReview(!showReview)}
              className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showReview ? 'HIDE CHANGES' : 'REVIEW CHANGES'}</span>
            </button>

            <button
              type="button"
              onClick={onCancel}
              className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold uppercase tracking-wider transition-all"
            >
              CANCEL
            </button>
          </div>

          {onForceOverwrite && (
            <button
              type="button"
              onClick={onForceOverwrite}
              className="w-full py-2 px-3 text-[11px] font-bold text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg transition-colors text-center"
            >
              Force overwrite with current screen data anyway (Not recommended)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
