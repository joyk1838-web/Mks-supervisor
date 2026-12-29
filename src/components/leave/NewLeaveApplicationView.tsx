import React, { useState, useEffect, useRef } from 'react';
import { LeaveApplication, LeaveEmployee, LeaveSettings, LeaveType } from '../../types/leave';
import { setDocument, subscribeToCollection, subscribeToDocument, getCollection, triggerGlobalSyncRefresh } from '../../services/db';
import OfficialLeaveFormDocument from './OfficialLeaveFormDocument';
import SignaturePadModal from './SignaturePadModal';
import { PenTool, CheckCircle2, User, Printer, Download, Sparkles } from 'lucide-react';
import { exportElementToPdf } from '../../utils/pdfExport';
import { generateLeaveApplicationPDF } from '../../services/pdfService';

interface NewLeaveApplicationViewProps {
  onSubmitted?: () => void;
  initialEmployee?: LeaveEmployee | null;
}

export default function NewLeaveApplicationView({ onSubmitted, initialEmployee }: NewLeaveApplicationViewProps) {
  const [employees, setEmployees] = useState<LeaveEmployee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [settings, setSettings] = useState<LeaveSettings | null>(null);
  const [isSigModalOpen, setIsSigModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  
  const formDocRef = useRef<HTMLDivElement | null>(null);

  const todayStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');

  const [formData, setFormData] = useState<Partial<LeaveApplication>>({
    date: todayStr,
    contactNumber: '',
    employeeName: '',
    employeeNumber: '',
    departmentSite: '',
    designation: '',
    nricPassport: '',
    dateJoined: '',
    leaveAppliedFrom: '',
    leaveAppliedTo: '',
    numberOfDays: '1 Day',
    reasonOfLeave: '',
    leaveType: 'Annual Leave',
    balanceBF: '0',
    leaveEntitlement: '14',
    totalLeave: '14',
    cumulativeLeaveTaken: '0',
    currentLeaveApplied: '1',
    balanceOfLeave: '13',
    applicantSignature: '',
    status: 'Pending'
  });

  useEffect(() => {
    // Load employees
    const unsubStaff = subscribeToCollection('leaveEmployees', (data) => {
      setEmployees(data as LeaveEmployee[]);
    }, (err) => console.warn('Failed to load leaveEmployees', err));

    // Load settings
    const unsubSettings = subscribeToDocument('leaveSettings', 'leave_settings_config', (data) => {
      if (data) setSettings(data as LeaveSettings);
    }, (err) => console.warn('Failed to load leaveSettings', err));

    return () => {
      unsubStaff();
      unsubSettings();
    };
  }, []);

  useEffect(() => {
    if (initialEmployee) {
      setSelectedEmpId(initialEmployee.id);
      const entitlement = initialEmployee.leaveEntitlement ?? 14;
      const bF = initialEmployee.balanceBF ?? 0;
      const total = entitlement + bF;
      const taken = initialEmployee.cumulativeLeaveTaken ?? 0;
      const current = parseFloat(formData.numberOfDays || '1') || 1;
      const bal = total - taken - current;

      setFormData(prev => ({
        ...prev,
        employeeName: initialEmployee.employeeName || '',
        employeeNumber: initialEmployee.employeeNumber || '',
        departmentSite: `${initialEmployee.department || ''}${initialEmployee.site ? ' / ' + initialEmployee.site : ''}`,
        designation: initialEmployee.designation || '',
        nricPassport: initialEmployee.nricPassport || '',
        contactNumber: initialEmployee.contactNumber || '',
        dateJoined: initialEmployee.dateJoined || '',
        balanceBF: String(bF),
        leaveEntitlement: String(entitlement),
        totalLeave: String(total),
        cumulativeLeaveTaken: String(taken),
        currentLeaveApplied: String(current),
        balanceOfLeave: String(Math.max(0, bal))
      }));
    }
  }, [initialEmployee]);

  // When employee is selected, auto-fill fields!
  const handleSelectEmployee = (empId: string) => {
    setSelectedEmpId(empId);
    if (!empId) return;

    const emp = employees.find(e => e.id === empId);
    if (emp) {
      const entitlement = emp.leaveEntitlement ?? 14;
      const bF = emp.balanceBF ?? 0;
      const total = entitlement + bF;
      const taken = emp.cumulativeLeaveTaken ?? 0;
      const current = parseFloat(formData.numberOfDays || '1') || 1;
      const bal = total - taken - current;

      setFormData(prev => ({
        ...prev,
        employeeName: emp.employeeName || '',
        employeeNumber: emp.employeeNumber || '',
        departmentSite: `${emp.department || ''}${emp.site ? ' / ' + emp.site : ''}`,
        designation: emp.designation || '',
        nricPassport: emp.nricPassport || '',
        contactNumber: emp.contactNumber || '',
        dateJoined: emp.dateJoined || '',
        balanceBF: String(bF),
        leaveEntitlement: String(entitlement),
        totalLeave: String(total),
        cumulativeLeaveTaken: String(taken),
        currentLeaveApplied: String(current),
        balanceOfLeave: String(Math.max(0, bal))
      }));
    }
  };

  const handleLeaveTypeChange = (type: LeaveType) => {
    setFormData(prev => ({ ...prev, leaveType: type }));
  };

  const handleDaysChange = (val: string) => {
    const numDays = parseFloat(val) || 0;
    const total = (parseFloat(formData.balanceBF || '0') || 0) + (parseFloat(formData.leaveEntitlement || '0') || 0);
    const taken = parseFloat(formData.cumulativeLeaveTaken || '0') || 0;
    const bal = total - taken - numDays;

    setFormData(prev => ({
      ...prev,
      numberOfDays: val.endsWith('Day') || val.endsWith('Days') ? val : `${val} Day${numDays > 1 ? 's' : ''}`,
      currentLeaveApplied: String(numDays),
      balanceOfLeave: String(Math.max(0, bal))
    }));
  };

  const [lastSubmittedAppNo, setLastSubmittedAppNo] = useState<string>('');
  const [createdAppModal, setCreatedAppModal] = useState<LeaveApplication | null>(null);

  const generateLeaveAppNumber = async (): Promise<string> => {
    const currentYear = new Date().getFullYear();
    const prefix = `${currentYear}-`;
    let maxSeq = 0;

    try {
      // 1. Read existing from cache
      const cached = JSON.parse(localStorage.getItem('cached_leave_applications') || '[]');
      if (Array.isArray(cached)) {
        cached.forEach((item: any) => {
          if (item.applicationNumber) {
            const cleanNo = item.applicationNumber.replace(/^LV-/, '');
            if (cleanNo.startsWith(prefix)) {
              const parts = cleanNo.split('-');
              const seq = parseInt(parts[1], 10);
              if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
            }
          }
        });
      }

      // 2. Read existing from Firestore
      const firestoreDocs = await getCollection('leaveApplications');
      if (Array.isArray(firestoreDocs)) {
        firestoreDocs.forEach((item: any) => {
          if (item.applicationNumber) {
            const cleanNo = item.applicationNumber.replace(/^LV-/, '');
            if (cleanNo.startsWith(prefix)) {
              const parts = cleanNo.split('-');
              const seq = parseInt(parts[1], 10);
              if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
            }
          }
        });
      }
    } catch (e) {
      console.warn('Error reading existing leave applications for seq generation:', e);
    }

    const nextSeq = maxSeq + 1;
    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 12. VALIDATION OF REQUIRED FIELDS
    const missing: string[] = [];
    if (!formData.employeeName || !formData.employeeName.trim()) missing.push('Employee Name');
    if (!formData.leaveType) missing.push('Leave Type');
    if (!formData.leaveAppliedFrom || !formData.leaveAppliedFrom.trim()) missing.push('Leave Applied From Date');
    if (!formData.leaveAppliedTo || !formData.leaveAppliedTo.trim()) missing.push('Leave Applied To Date');
    if (!formData.reasonOfLeave || !formData.reasonOfLeave.trim()) missing.push('Reason of Leave Application');
    if (!formData.applicantSignature) missing.push('Applicant Signature');

    if (missing.length > 0) {
      alert(`Validation Error: Please fill in all required fields before submitting:\n\n• ${missing.join('\n• ')}`);
      return;
    }

    setSubmitting(true);
    try {
      // 5. GENERATE UNIQUE LEAVE ID (LV-2026-0001)
      const appNumber = await generateLeaveAppNumber();
      setLastSubmittedAppNo(appNumber);

      const recordToSave: LeaveApplication = {
        id: `leave_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        date: formData.date || todayStr,
        contactNumber: formData.contactNumber || '',
        employeeName: formData.employeeName || '',
        employeeNumber: formData.employeeNumber || '',
        departmentSite: formData.departmentSite || '',
        designation: formData.designation || '',
        nricPassport: formData.nricPassport || '',
        dateJoined: formData.dateJoined || '',
        leaveAppliedFrom: formData.leaveAppliedFrom || '',
        leaveAppliedTo: formData.leaveAppliedTo || '',
        numberOfDays: formData.numberOfDays || '1 Day',
        reasonOfLeave: formData.reasonOfLeave || '',
        leaveType: (formData.leaveType as LeaveType) || 'Annual Leave',
        balanceBF: formData.balanceBF || '0',
        leaveEntitlement: formData.leaveEntitlement || '14',
        totalLeave: formData.totalLeave || '14',
        cumulativeLeaveTaken: formData.cumulativeLeaveTaken || '0',
        currentLeaveApplied: formData.currentLeaveApplied || '1',
        balanceOfLeave: formData.balanceOfLeave || '13',
        applicantSignature: formData.applicantSignature || '',
        status: 'Pending',
        applicationNumber: appNumber,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // 1. SAVE INTO CENTRAL CLOUD FIRESTORE DATABASE (PERSISTENT & SHARED ACROSS ALL DEVICES)
      try {
        await setDocument('leaveApplications', recordToSave.id, recordToSave);
        triggerGlobalSyncRefresh();
      } catch (dbErr: any) {
        console.error('Firestore cloud save failed:', dbErr);
        alert(`Cloud sync warning: ${dbErr?.message || String(dbErr)}`);
      }

      // 2. LOCAL CACHE BACKUP (Harmless offline fallback)
      try {
        const cached = JSON.parse(localStorage.getItem('cached_leave_applications') || '[]');
        localStorage.setItem('cached_leave_applications', JSON.stringify([recordToSave, ...cached.filter((c: any) => c.id !== recordToSave.id)]));
      } catch (localErr) {
        console.warn('Local cache write failed:', localErr);
      }

      setCreatedAppModal(recordToSave);
      setShowSuccessToast(true);

      // Reset form
      setFormData({
        date: todayStr,
        contactNumber: '',
        employeeName: '',
        employeeNumber: '',
        departmentSite: '',
        designation: '',
        nricPassport: '',
        dateJoined: '',
        leaveAppliedFrom: '',
        leaveAppliedTo: '',
        numberOfDays: '1 Day',
        reasonOfLeave: '',
        leaveType: 'Annual Leave',
        balanceBF: '0',
        leaveEntitlement: '14',
        totalLeave: '14',
        cumulativeLeaveTaken: '0',
        currentLeaveApplied: '1',
        balanceOfLeave: '13',
        applicantSignature: '',
        status: 'Pending'
      });
      setSelectedEmpId('');

    } catch (error: any) {
      // 14. ERROR HANDLING - DO NOT SILENTLY FAIL
      console.error('Error submitting leave application:', error);
      alert(`Failed to save leave application: ${error?.message || String(error)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPDF = async () => {
    await generateLeaveApplicationPDF(formData, settings || undefined);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-8">
      {/* 13. SUCCESS CONFIRMATION MODAL */}
      {createdAppModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200 border border-slate-100">
            <div className="text-center space-y-3">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-black text-slate-900">Leave Application Saved Successfully</h3>
              <p className="text-sm text-slate-500">
                The leave application has been recorded in the database.
              </p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-center space-y-1">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block">Application Number</span>
              <span className="text-2xl font-black font-mono text-brand-900 tracking-wider">
                {createdAppModal.applicationNumber}
              </span>
              <div className="text-xs font-semibold text-slate-600 pt-1">
                Employee: <span className="text-slate-900">{createdAppModal.employeeName}</span> ({createdAppModal.employeeNumber})
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCreatedAppModal(null);
                  if (onSubmitted) onSubmitted();
                }}
                className="w-full bg-brand-900 hover:bg-slate-800 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition-all text-sm flex items-center justify-center gap-2"
              >
                <span>View in Leave History & Approvals</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedAppModal(null)}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2.5 px-4 rounded-xl text-sm transition-all"
              >
                Create Another Application
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS TOAST */}
      {showSuccessToast && (
        <div className="fixed top-20 right-6 z-50 bg-emerald-900 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top duration-300">
          <CheckCircle2 className="w-6 h-6 text-emerald-300" />
          <div>
            <p className="font-bold text-sm">Leave Application Saved Successfully</p>
            <p className="text-xs text-emerald-200">App No: {lastSubmittedAppNo || 'Generated'}</p>
          </div>
        </div>
      )}

      {/* TOP INSTRUCTION BANNER */}
      <div className="bg-gradient-to-r from-brand-900 via-slate-800 to-brand-900 text-white rounded-2xl p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="text-xl font-bold">New Leave Application</h2>
          </div>
          <p className="text-sm text-slate-300 max-w-2xl">
            Fill out the form below or select an employee to auto-fill. The live document preview below reflects the exact official company paper template.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-all border border-white/20"
          >
            <Printer className="w-4 h-4" />
            Print Form
          </button>
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="flex items-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2.5 rounded-xl text-sm font-bold transition-all shadow-md"
          >
            <Download className="w-4 h-4" />
            Download A4 PDF
          </button>
        </div>
      </div>

      {/* INTERACTIVE INPUT FORM */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div className="flex items-center justify-between border-b pb-4">
          <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
            <User className="w-5 h-5 text-brand-900" />
            Employee Details
          </h3>

          {/* Quick Auto-fill Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Auto-fill Employee:</span>
            <select
              value={selectedEmpId}
              onChange={(e) => handleSelectEmployee(e.target.value)}
              className="text-sm bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-900"
            >
              <option value="">-- Choose Employee --</option>
              {employees.map(e => (
                <option key={e.id} value={e.id}>
                  {e.employeeName} ({e.employeeNumber}) - {e.department}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* EMPLOYEE INFO GRID */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
            <input
              type="text"
              value={formData.date || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Contact Number</label>
            <input
              type="text"
              value={formData.contactNumber || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, contactNumber: e.target.value }))}
              placeholder="e.g. 0179601621"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Employee Name *</label>
            <input
              type="text"
              required
              value={formData.employeeName || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, employeeName: e.target.value }))}
              placeholder="Full Name"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Department / Site</label>
            <input
              type="text"
              value={formData.departmentSite || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, departmentSite: e.target.value }))}
              placeholder="e.g. MKs"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Employee Number</label>
            <input
              type="text"
              value={formData.employeeNumber || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, employeeNumber: e.target.value }))}
              placeholder="e.g. B01065"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">NRIC / Passport No.</label>
            <input
              type="text"
              value={formData.nricPassport || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, nricPassport: e.target.value }))}
              placeholder="e.g. A 03082100"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Designation</label>
            <input
              type="text"
              value={formData.designation || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, designation: e.target.value }))}
              placeholder="Job Title"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Date Joined</label>
            <input
              type="text"
              value={formData.dateJoined || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, dateJoined: e.target.value }))}
              placeholder="DD-MM-YYYY"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>
        </div>

        {/* LEAVE DATES & REASON */}
        <div className="border-t pt-4 space-y-4">
          <h4 className="font-bold text-slate-800 text-sm">Leave Application Details</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Leave Applied From</label>
              <input
                type="text"
                placeholder="e.g. 12-06-26"
                value={formData.leaveAppliedFrom || ''}
                onChange={(e) => setFormData(prev => ({ ...prev, leaveAppliedFrom: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Leave Applied To</label>
              <input
                type="text"
                placeholder="e.g. 12-06-26"
                value={formData.leaveAppliedTo || ''}
                onChange={(e) => setFormData(prev => ({ ...prev, leaveAppliedTo: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Number of Days</label>
              <input
                type="text"
                placeholder="e.g. 1 Day"
                value={formData.numberOfDays || ''}
                onChange={(e) => handleDaysChange(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Reason of Leave Application</label>
            <input
              type="text"
              placeholder="e.g. Meet my uncle / Personal matter"
              value={formData.reasonOfLeave || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, reasonOfLeave: e.target.value }))}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>
        </div>

        {/* LEAVE TYPE & LEAVE BALANCES */}
        <div className="border-t pt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* LEAVE TYPE SELECTOR */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Leave Type (Select Only One)
            </label>
            <div className="space-y-2">
              {[
                'Annual Leave',
                'Emergency Leave',
                'Compassionate Leave',
                'Special Leave',
                'Unpaid Leave',
                'Medical Leave'
              ].map((type) => {
                const isSelected = formData.leaveType === type;
                return (
                  <label
                    key={type}
                    onClick={() => handleLeaveTypeChange(type as LeaveType)}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'border-brand-900 bg-brand-50/60 font-bold text-brand-950 shadow-sm'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="leaveType"
                      checked={isSelected}
                      onChange={() => handleLeaveTypeChange(type as LeaveType)}
                      className="accent-brand-900 w-4 h-4"
                    />
                    <span className="text-sm">{type}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* LEAVE BALANCE SECTION */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
            <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider border-b pb-2">
              Leave Balance Section
            </h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Balance B/F</label>
                <input
                  type="text"
                  value={formData.balanceBF || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, balanceBF: e.target.value }))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Leave Entitlement</label>
                <input
                  type="text"
                  value={formData.leaveEntitlement || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, leaveEntitlement: e.target.value }))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Total Leave</label>
                <input
                  type="text"
                  value={formData.totalLeave || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, totalLeave: e.target.value }))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Cummulative Leave Taken</label>
                <input
                  type="text"
                  value={formData.cumulativeLeaveTaken || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, cumulativeLeaveTaken: e.target.value }))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Current Leave Applied</label>
                <input
                  type="text"
                  value={formData.currentLeaveApplied || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, currentLeaveApplied: e.target.value }))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Balance of Leave</label>
                <input
                  type="text"
                  value={formData.balanceOfLeave || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, balanceOfLeave: e.target.value }))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
                />
              </div>
            </div>
          </div>
        </div>

        {/* APPLICANT SIGNATURE & SUBMIT */}
        <div className="border-t pt-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setIsSigModalOpen(true)}
              className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm"
            >
              <PenTool className="w-4 h-4" />
              {formData.applicantSignature ? 'Redraw Signature' : 'Sign Application'}
            </button>

            {formData.applicantSignature ? (
              <div className="h-12 border border-slate-300 rounded-lg px-2 bg-slate-50 flex items-center">
                <img
                  src={formData.applicantSignature}
                  alt="Applicant Sig"
                  className="max-h-10 object-contain"
                />
              </div>
            ) : (
              <span className="text-xs text-amber-700 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200 font-medium">
                * Applicant Signature required
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full md:w-auto flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-3 rounded-xl font-bold text-base shadow-lg transition-all disabled:opacity-50"
          >
            <CheckCircle2 className="w-5 h-5" />
            {submitting ? 'Submitting Application...' : 'Submit Leave Application'}
          </button>
        </div>
      </form>

      {/* SIGNATURE MODAL */}
      <SignaturePadModal
        isOpen={isSigModalOpen}
        onClose={() => setIsSigModalOpen(false)}
        onSave={(sigData) => setFormData(prev => ({ ...prev, applicantSignature: sigData }))}
        title="Applicant Signature (Finger / Touch / Stylus)"
      />

      {/* LIVE FORM DOCUMENT PREVIEW (EXACT 100% OFFICIAL COMPANY FORM) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-2">
          <h3 className="font-bold text-slate-800 text-lg">
            Official Document Live Preview
          </h3>
          <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-3 py-1 rounded-full border">
            A4 Portrait (Print Ready)
          </span>
        </div>

        <div className="overflow-x-auto bg-slate-200 p-4 md:p-8 rounded-2xl border border-slate-300 flex justify-center">
          <div className="shadow-2xl bg-white rounded-none">
            <OfficialLeaveFormDocument
              application={formData}
              settings={settings || undefined}
              containerRef={formDocRef}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
