import React, { useState, useCallback } from 'react';
import { Check, Loader2, AlertCircle, RefreshCw, X, AlertTriangle, Trash2, ShieldAlert } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface UseSaveTransactionOptions {
  onSuccess?: (data?: any) => void;
  onError?: (error: any) => void;
  autoResetDelay?: number;
}

export function useSaveTransaction(
  saveFn?: () => Promise<any>,
  options?: UseSaveTransactionOptions
) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSavedTime, setLastSavedTime] = useState<Date | null>(null);

  const executeSave = useCallback(
    async (customFn?: () => Promise<any>): Promise<boolean> => {
      const fn = customFn || saveFn;
      if (!fn) {
        console.warn('No save function provided to useSaveTransaction');
        return false;
      }

      setStatus('saving');
      setErrorMessage(null);

      try {
        const result = await fn();
        setStatus('saved');
        setLastSavedTime(new Date());

        if (options?.onSuccess) {
          options.onSuccess(result);
        }

        const delay = options?.autoResetDelay ?? 2500;
        if (delay > 0) {
          setTimeout(() => {
            setStatus(prev => (prev === 'saved' ? 'idle' : prev));
          }, delay);
        }

        return true;
      } catch (err: any) {
        console.error('Save transaction failed:', err);
        setStatus('error');
        setErrorMessage(
          err?.message?.includes('network') || err?.message?.includes('offline')
            ? "Can't save changes. Please check your connection and try again."
            : "Can't save changes. Please check your connection and try again."
        );

        if (options?.onError) {
          options.onError(err);
        }

        return false;
      }
    },
    [saveFn, options]
  );

  const retrySave = useCallback(async () => {
    return executeSave();
  }, [executeSave]);

  const resetStatus = useCallback(() => {
    setStatus('idle');
    setErrorMessage(null);
  }, []);

  return {
    status,
    setStatus,
    isSaving: status === 'saving',
    isSaved: status === 'saved',
    isError: status === 'error',
    errorMessage,
    lastSavedTime,
    executeSave,
    retrySave,
    resetStatus
  };
}

export interface SaveButtonProps {
  status: SaveStatus;
  onClick?: () => void | Promise<any>;
  onRetry?: () => void | Promise<any>;
  idleLabel?: string;
  savingLabel?: string;
  savedLabel?: string;
  errorLabel?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  hasUnsavedChanges?: boolean;
}

export const SaveButton: React.FC<SaveButtonProps> = ({
  status,
  onClick,
  onRetry,
  idleLabel = 'SAVE',
  savingLabel = 'SAVING... Please wait',
  savedLabel = '✓ SAVED SUCCESSFULLY',
  errorLabel = "✕ CAN'T SAVE",
  disabled = false,
  type = 'button',
  className = '',
  hasUnsavedChanges = false
}) => {
  const isSaving = status === 'saving';
  const isSaved = status === 'saved';
  const isError = status === 'error';

  let bgClass = 'bg-brand-900 hover:bg-slate-800 text-white shadow-md';
  if (isSaved) bgClass = 'bg-emerald-600 text-white shadow-md';
  if (isError) bgClass = 'bg-rose-600 hover:bg-rose-700 text-white shadow-md';
  if (isSaving) bgClass = 'bg-slate-700 text-slate-200 cursor-not-allowed';

  return (
    <div className="flex items-center gap-2">
      <button
        type={type}
        disabled={disabled || isSaving}
        onClick={isError && onRetry ? onRetry : onClick}
        className={`px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2 select-none active:scale-[0.98] ${bgClass} ${className} ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        }`}
      >
        {isSaving && <Loader2 className="w-4 h-4 animate-spin text-amber-300" />}
        {isSaved && <Check className="w-4 h-4 text-white" />}
        {isError && <AlertCircle className="w-4 h-4 text-white" />}

        <span>
          {isSaving ? savingLabel : isSaved ? savedLabel : isError ? errorLabel : idleLabel}
        </span>
      </button>

      {isError && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-2.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors"
          title="Retry Save"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>RETRY SAVE</span>
        </button>
      )}

      {hasUnsavedChanges && status === 'idle' && (
        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg">
          <AlertTriangle className="w-3 h-3 text-amber-500" />
          UNSAVED CHANGES
        </span>
      )}
    </div>
  );
};

export interface SaveStatusBannerProps {
  status: SaveStatus;
  errorMessage?: string | null;
  onRetry?: () => void;
  hasUnsavedChanges?: boolean;
}

export const SaveStatusBanner: React.FC<SaveStatusBannerProps> = ({
  status,
  errorMessage,
  onRetry,
  hasUnsavedChanges
}) => {
  if (status === 'error') {
    return (
      <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-rose-900 text-xs animate-in fade-in duration-200">
        <div className="flex items-center gap-2 font-medium">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage || "Can't save changes. Please check your connection and try again."}</span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>RETRY SAVE</span>
          </button>
        )}
      </div>
    );
  }

  if (status === 'saved') {
    return (
      <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-2xl flex items-center gap-2 text-emerald-800 text-xs font-bold animate-in fade-in duration-200">
        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>✓ DONE — SAVED SUCCESSFULLY</span>
      </div>
    );
  }

  if (hasUnsavedChanges) {
    return (
      <div className="bg-amber-50 border border-amber-200 p-3 rounded-2xl flex items-center gap-2 text-amber-900 text-xs font-semibold animate-in fade-in duration-200">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>⚠ You have unsaved changes in this form. Click Save when finished.</span>
      </div>
    );
  }

  return null;
};

export interface UnsavedChangesModalProps {
  isOpen: boolean;
  onSave: () => Promise<any> | void;
  onDiscard: () => void;
  onCancel: () => void;
  isSaving?: boolean;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  isOpen,
  onSave,
  onDiscard,
  onCancel,
  isSaving = false
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 border border-slate-100 space-y-5">
        <div className="w-12 h-12 bg-amber-50 rounded-2xl flex items-center justify-center border border-amber-200 text-amber-600 mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <div className="text-center space-y-2">
          <h3 className="text-lg font-black text-slate-800">Unsaved Changes</h3>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            You have unsaved changes in your form. Do you want to Save or Discard?
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={onSave}
            className="py-2.5 px-3 bg-brand-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1 shadow-md disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>SAVE</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onDiscard}
            className="py-2.5 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold uppercase tracking-wider transition-all border border-rose-200"
          >
            DISCARD
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold uppercase tracking-wider transition-all"
          >
            CANCEL
          </button>
        </div>
      </div>
    </div>
  );
};

export interface DeleteConfirmModalProps {
  isOpen: boolean;
  title?: string;
  message?: string;
  description?: string;
  itemDescription?: string;
  confirmLabel?: string;
  isDeleting?: boolean;
  onConfirm: () => void | Promise<any>;
  onCancel: () => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  isOpen,
  title = 'Delete Record',
  message,
  description,
  itemDescription,
  confirmLabel = 'DELETE RECORD',
  isDeleting = false,
  onConfirm,
  onCancel
}) => {
  if (!isOpen) return null;
  const displayMessage = message || description || 'Are you sure you want to delete this record? This action cannot be undone.';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 border border-slate-100 space-y-5">
        <div className="w-12 h-12 bg-rose-50 rounded-2xl flex items-center justify-center border border-rose-200 text-rose-600 mx-auto">
          <Trash2 className="w-6 h-6" />
        </div>

        <div className="text-center space-y-2">
          <h3 className="text-lg font-black text-slate-800">{title}</h3>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">{displayMessage}</p>
          {itemDescription && (
            <div className="p-2.5 bg-slate-50 rounded-xl text-[11px] font-mono text-slate-700 font-semibold border border-slate-200 break-all">
              {itemDescription}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold uppercase tracking-wider transition-all"
          >
            CANCEL
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirm}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
