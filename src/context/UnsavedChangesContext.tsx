import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { UnsavedChangesModal } from '../components/common/SaveActionControls';

interface UnsavedChangesContextType {
  hasUnsavedChanges: boolean;
  setHasUnsavedChanges: (dirty: boolean) => void;
  registerSaveHandler: (saveFn: () => Promise<boolean | void>) => void;
  registerDiscardHandler: (discardFn: () => void) => void;
  attemptNavigation: (targetTab: string, onConfirmNavigate: (tab: string) => void) => boolean;
  clearDirtyState: () => void;
}

const UnsavedChangesContext = createContext<UnsavedChangesContextType | null>(null);

export const UnsavedChangesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [pendingCallback, setPendingCallback] = useState<((tab: string) => void) | null>(null);

  const [saveHandler, setSaveHandler] = useState<(() => Promise<boolean | void>) | null>(null);
  const [discardHandler, setDiscardHandler] = useState<(() => void) | null>(null);

  // Browser navigation / refresh guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const registerSaveHandler = useCallback((fn: () => Promise<boolean | void>) => {
    setSaveHandler(() => fn);
  }, []);

  const registerDiscardHandler = useCallback((fn: () => void) => {
    setDiscardHandler(() => fn);
  }, []);

  const clearDirtyState = useCallback(() => {
    setHasUnsavedChanges(false);
    setSaveHandler(null);
    setDiscardHandler(null);
    setIsModalOpen(false);
    setPendingTab(null);
    setPendingCallback(null);
  }, []);

  const attemptNavigation = useCallback(
    (targetTab: string, onConfirmNavigate: (tab: string) => void): boolean => {
      if (!hasUnsavedChanges) {
        onConfirmNavigate(targetTab);
        return true;
      }

      setPendingTab(targetTab);
      setPendingCallback(() => onConfirmNavigate);
      setIsModalOpen(true);
      return false;
    },
    [hasUnsavedChanges]
  );

  const handleModalSave = async () => {
    setIsSaving(true);
    try {
      if (saveHandler) {
        const ok = await saveHandler();
        if (ok === false) {
          setIsSaving(false);
          return; // Stay if save failed
        }
      }
      setIsModalOpen(false);
      setHasUnsavedChanges(false);
      if (pendingTab && pendingCallback) {
        pendingCallback(pendingTab);
      }
    } catch (err) {
      console.error('Failed to save before navigating:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleModalDiscard = () => {
    if (discardHandler) {
      discardHandler();
    }
    setIsModalOpen(false);
    setHasUnsavedChanges(false);
    if (pendingTab && pendingCallback) {
      pendingCallback(pendingTab);
    }
  };

  const handleModalCancel = () => {
    setIsModalOpen(false);
    setPendingTab(null);
    setPendingCallback(null);
  };

  return (
    <UnsavedChangesContext.Provider
      value={{
        hasUnsavedChanges,
        setHasUnsavedChanges,
        registerSaveHandler,
        registerDiscardHandler,
        attemptNavigation,
        clearDirtyState
      }}
    >
      {children}
      <UnsavedChangesModal
        isOpen={isModalOpen}
        onSave={handleModalSave}
        onDiscard={handleModalDiscard}
        onCancel={handleModalCancel}
        isSaving={isSaving}
      />
    </UnsavedChangesContext.Provider>
  );
};

export const useUnsavedChanges = () => {
  const context = useContext(UnsavedChangesContext);
  if (!context) {
    throw new Error('useUnsavedChanges must be used within an UnsavedChangesProvider');
  }
  return context;
};
