import React, { useState, useEffect } from 'react';
import { LeaveSettings } from '../../types/leave';
import { subscribeToDocument, setDocument } from '../../services/db';
import SignaturePadModal from './SignaturePadModal';
import { Settings, Save, CheckCircle2, PenTool, Image, Building } from 'lucide-react';
import { BRAND } from '../../constants/brand';

export default function LeaveSettingsView() {
  const [settings, setSettings] = useState<LeaveSettings>({
    companyLogo: BRAND.logo,
    companyName: 'Nettoyage Station',
    supervisorName: 'Operations Manager',
    supervisorDesignation: 'Site Operations Manager',
    approvalSignature: '',
    leaveTypes: [
      'Annual Leave',
      'Emergency Leave',
      'Compassionate Leave',
      'Special Leave',
      'Unpaid Leave',
      'Medical Leave'
    ],
    versionText: 'Version 8/Jul/22'
  });

  const [saving, setSaving] = useState(false);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [isSigModalOpen, setIsSigModalOpen] = useState(false);

  useEffect(() => {
    const unsub = subscribeToDocument('leaveSettings', 'leave_settings_config', (data) => {
      if (data) {
        setSettings(prev => ({ ...prev, ...(data as LeaveSettings) }));
      }
    }, (err) => console.warn('Failed to load leaveSettings config', err));

    return () => unsub();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDocument('leaveSettings', 'leave_settings_config', {
        ...settings,
        updatedAt: new Date().toISOString()
      });

      setShowSavedToast(true);
      setTimeout(() => setShowSavedToast(false), 3000);
    } catch (err) {
      console.error('Error saving leave settings:', err);
      alert('Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* TOAST */}
      {showSavedToast && (
        <div className="fixed top-20 right-6 z-50 bg-emerald-900 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top duration-300">
          <CheckCircle2 className="w-6 h-6 text-emerald-300" />
          <p className="font-bold text-sm">Leave Module Settings Saved!</p>
        </div>
      )}

      {/* HEADER */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Settings className="w-5 h-5 text-brand-900" />
          Leave Module Configuration
        </h2>
        <p className="text-xs text-slate-500">
          Configure default company details, default supervisor approval signatures, and form versioning.
        </p>
      </div>

      <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
        {/* COMPANY DETAILS */}
        <div className="space-y-4 border-b pb-6">
          <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wider flex items-center gap-2">
            <Building className="w-4 h-4 text-brand-900" />
            Company Identity
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Company Name</label>
              <input
                type="text"
                value={settings.companyName}
                onChange={(e) => setSettings(prev => ({ ...prev, companyName: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Document Version Footer</label>
              <input
                type="text"
                value={settings.versionText}
                onChange={(e) => setSettings(prev => ({ ...prev, versionText: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">Corporate Brand Logo</label>
            <div className="flex items-center gap-4">
              <div className="h-16 w-36 border border-slate-200 rounded-xl bg-slate-50 flex items-center justify-center overflow-hidden p-2">
                <img src={settings.companyLogo || BRAND.logo} alt="Logo" className="max-h-full max-w-full object-contain" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-700">Official Company Insignia</p>
                <p className="text-[11px] text-slate-400">Synchronized with System Master Branding.</p>
              </div>
            </div>
          </div>
        </div>

        {/* DEFAULT SUPERVISOR APPROVAL INFO */}
        <div className="space-y-4 border-b pb-6">
          <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wider flex items-center gap-2">
            <PenTool className="w-4 h-4 text-brand-900" />
            Default Supervisor Approval
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Default Supervisor Name</label>
              <input
                type="text"
                value={settings.supervisorName}
                onChange={(e) => setSettings(prev => ({ ...prev, supervisorName: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Default Supervisor Designation</label>
              <input
                type="text"
                value={settings.supervisorDesignation}
                onChange={(e) => setSettings(prev => ({ ...prev, supervisorDesignation: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">Stored Approval Signature</label>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setIsSigModalOpen(true)}
                className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300"
              >
                <PenTool className="w-4 h-4 text-brand-900" />
                {settings.approvalSignature ? 'Redraw Default Signature' : 'Draw Default Signature'}
              </button>

              {settings.approvalSignature ? (
                <div className="h-12 border border-slate-200 rounded-lg px-3 bg-slate-50 flex items-center">
                  <img src={settings.approvalSignature} alt="Default Sig" className="max-h-10 object-contain" />
                </div>
              ) : (
                <span className="text-xs text-slate-400 italic">No default signature set</span>
              )}
            </div>
          </div>
        </div>

        {/* SAVE BUTTON */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 bg-brand-900 hover:bg-brand-800 text-white px-8 py-3 rounded-xl font-bold text-sm shadow-md transition-all disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Settings...' : 'Save All Settings'}
          </button>
        </div>
      </form>

      {/* SIGNATURE MODAL */}
      <SignaturePadModal
        isOpen={isSigModalOpen}
        onClose={() => setIsSigModalOpen(false)}
        onSave={(sigData) => setSettings(prev => ({ ...prev, approvalSignature: sigData }))}
        title="Default Supervisor Approval Signature"
      />
    </div>
  );
}
