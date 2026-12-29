import React, { useState, useEffect, useRef } from 'react';
import { LeaveApplication, LeaveSettings, LeaveStatus, LeaveType, LeaveEmployee } from '../../types/leave';
import { subscribeToCollection, updateDocument, deleteDocument, subscribeToDocument, getCollection, fetchCollectionFromServer, triggerGlobalSyncRefresh } from '../../services/db';
import OfficialLeaveFormDocument from './OfficialLeaveFormDocument';
import SignaturePadModal from './SignaturePadModal';
import { 
  Search, 
  Filter, 
  Calendar, 
  CheckCircle, 
  XCircle, 
  Clock, 
  Printer, 
  Download, 
  Share2, 
  Eye, 
  PenTool, 
  Trash2, 
  X, 
  FileText,
  UserCheck,
  RefreshCw
} from 'lucide-react';
import { exportElementToPdf } from '../../utils/pdfExport';
import { generateLeaveApplicationPDF } from '../../services/pdfService';

function parseFlexibleDate(dateStr?: string | number): Date | null {
  if (!dateStr) return null;
  if (typeof dateStr === 'number') return new Date(dateStr);

  const str = String(dateStr).trim();
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) return parsed;

  const parts = str.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) return d;
    } else {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      let year = parseInt(parts[2], 10);
      if (year < 100) year += 2000;
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) return d;
    }
  }
  return null;
}

export default function LeaveHistoryView() {
  const [applications, setApplications] = useState<LeaveApplication[]>([]);
  const [settings, setSettings] = useState<LeaveSettings | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Modals
  const [previewApp, setPreviewApp] = useState<LeaveApplication | null>(null);
  const [approvalApp, setApprovalApp] = useState<LeaveApplication | null>(null);

  // Supervisor Form State
  const [supStatus, setSupStatus] = useState<LeaveStatus>('Approved');
  const [supName, setSupName] = useState('');
  const [supDesignation, setSupDesignation] = useState('');
  const [supDate, setSupDate] = useState('');
  const [supSignature, setSupSignature] = useState('');
  const [supComments, setSupComments] = useState('');
  const [isSupSigModalOpen, setIsSupSigModalOpen] = useState(false);
  const [savingApproval, setSavingApproval] = useState(false);

  const previewDocRef = useRef<HTMLDivElement | null>(null);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);

  const processAndSetApps = (records: LeaveApplication[]) => {
    const year = new Date().getFullYear();
    let seq = 1;
    const formattedApps = records.map(app => {
      let appNo = app.applicationNumber;
      if (!appNo) {
        const appYear = app.date ? (app.date.split('-').pop() || year) : year;
        appNo = `${appYear}-${String(seq).padStart(4, '0')}`;
        seq++;
      } else {
        appNo = appNo.replace(/^LV-/, '');
      }
      return { ...app, applicationNumber: appNo };
    });

    formattedApps.sort((a, b) => {
      const dA = parseFlexibleDate(a.createdAt || a.date)?.getTime() || 0;
      const dB = parseFlexibleDate(b.createdAt || b.date)?.getTime() || 0;
      return dB - dA;
    });

    setApplications(formattedApps);
    try {
      localStorage.setItem('cached_leave_applications', JSON.stringify(formattedApps));
    } catch (e) {}
  };

  const handleForceCloudSync = async () => {
    setIsCloudSyncing(true);
    try {
      const data = await fetchCollectionFromServer('leaveApplications');
      if (data && Array.isArray(data)) {
        processAndSetApps(data as LeaveApplication[]);
      }
    } catch (err) {
      console.warn('Force cloud sync error:', err);
    } finally {
      setIsCloudSyncing(false);
    }
  };

  useEffect(() => {
    const unsubApps = subscribeToCollection('leaveApplications', (firestoreData) => {
      const remoteList = (firestoreData || []) as LeaveApplication[];
      // If server returned data or empty array from live connection, respect it
      if (remoteList.length > 0) {
        processAndSetApps(remoteList);
      } else {
        // Only if Firestore had no docs yet, check local cache fallback
        try {
          const cached = localStorage.getItem('cached_leave_applications');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              processAndSetApps(parsed);
              return;
            }
          }
        } catch (e) {}
        processAndSetApps([]);
      }
    }, (err) => {
      console.warn('Failed to fetch leaveApplications from server, falling back to local cache', err);
      try {
        const cached = localStorage.getItem('cached_leave_applications');
        if (cached) {
          processAndSetApps(JSON.parse(cached));
        }
      } catch (e) {}
    });

    const unsubSettings = subscribeToDocument('leaveSettings', 'leave_settings_config', (data) => {
      if (data) {
        const s = data as LeaveSettings;
        setSettings(s);
      }
    }, (err) => console.warn('Failed to fetch leaveSettings', err));

    return () => {
      unsubApps();
      unsubSettings();
    };
  }, []);

  // Filter Logic
  const filteredApps = applications.filter(app => {
    const q = searchTerm.toLowerCase().trim();
    const matchSearch = !q || 
      (app.employeeName || '').toLowerCase().includes(q) ||
      (app.employeeNumber || '').toLowerCase().includes(q) ||
      (app.departmentSite || '').toLowerCase().includes(q) ||
      (app.applicationNumber || '').toLowerCase().includes(q) ||
      (app.reasonOfLeave || '').toLowerCase().includes(q);

    const matchType = !filterType || app.leaveType === filterType;
    const matchStatus = !filterStatus || app.status === filterStatus;

    // Date filtering (from app.createdAt, app.date, or app.leaveAppliedFrom)
    let matchMonth = true;
    let matchYear = true;

    if (filterMonth || filterYear) {
      const appDateObj = parseFlexibleDate(app.createdAt) || parseFlexibleDate(app.date) || parseFlexibleDate(app.leaveAppliedFrom);
      if (appDateObj) {
        if (filterMonth) {
          matchMonth = (appDateObj.getMonth() + 1).toString().padStart(2, '0') === filterMonth;
        }
        if (filterYear) {
          matchYear = appDateObj.getFullYear().toString() === filterYear;
        }
      }
    }

    return matchSearch && matchType && matchStatus && matchMonth && matchYear;
  });

  const handleResetFilters = () => {
    setSearchTerm('');
    setFilterMonth('');
    setFilterYear('');
    setFilterType('');
    setFilterStatus('');
  };

  const handleOpenApproval = (app: LeaveApplication) => {
    setApprovalApp(app);
    setSupStatus(app.status === 'Pending' ? 'Approved' : app.status);
    setSupName(app.supervisorName || settings?.supervisorName || 'Operations Supervisor');
    setSupDesignation(app.supervisorDesignation || settings?.supervisorDesignation || 'Site Supervisor');
    setSupDate(app.approvalDate || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-'));
    setSupSignature(app.supervisorSignature || settings?.approvalSignature || '');
    setSupComments(app.supervisorComments || '');
  };

  const handleSaveApproval = async () => {
    if (!approvalApp) return;
    setSavingApproval(true);
    try {
      await updateDocument('leaveApplications', approvalApp.id, {
        status: supStatus,
        supervisorName: supName,
        supervisorDesignation: supDesignation,
        approvalDate: supDate,
        supervisorSignature: supSignature,
        supervisorComments: supComments,
        updatedAt: new Date().toISOString()
      });

      // Update local state immediately
      setApplications(prev => prev.map(a => a.id === approvalApp.id ? {
        ...a,
        status: supStatus,
        supervisorName: supName,
        supervisorDesignation: supDesignation,
        approvalDate: supDate,
        supervisorSignature: supSignature,
        supervisorComments: supComments,
      } : a));
      triggerGlobalSyncRefresh();

      // Also update local storage cache
      try {
        const cached = JSON.parse(localStorage.getItem('cached_leave_applications') || '[]');
        const updated = cached.map((item: any) => item.id === approvalApp.id ? {
          ...item,
          status: supStatus,
          supervisorName: supName,
          supervisorDesignation: supDesignation,
          approvalDate: supDate,
          supervisorSignature: supSignature,
          supervisorComments: supComments,
        } : item);
        localStorage.setItem('cached_leave_applications', JSON.stringify(updated));
      } catch (e) {}

      // If approved, update cumulative leave taken for employee
      if (supStatus === 'Approved') {
        const empNumber = approvalApp.employeeNumber;
        const empName = approvalApp.employeeName;

        const staffData = await getCollection('leaveEmployees');
        if (staffData && Array.isArray(staffData)) {
          const match = (staffData as LeaveEmployee[]).find(e => 
            (empNumber && e.employeeNumber === empNumber) ||
            (empName && e.employeeName.toLowerCase() === empName.toLowerCase())
          );

          if (match) {
            const daysCount = parseFloat(approvalApp.numberOfDays || '0') || 1;
            const currentTaken = match.cumulativeLeaveTaken || 0;
            const newTaken = currentTaken + daysCount;

            await updateDocument('leaveEmployees', match.id, {
              cumulativeLeaveTaken: newTaken,
              updatedAt: new Date().toISOString()
            });
          }
        }
      }

      setApprovalApp(null);
    } catch (err: any) {
      console.error('Error saving approval:', err);
      alert(`Failed to save approval update: ${err?.message || String(err)}`);
    } finally {
      setSavingApproval(false);
    }
  };

  const handleDeleteApp = async (id: string, name: string, appNo?: string) => {
    if (confirm(`Are you sure you want to delete leave application ${appNo ? appNo + ' ' : ''}for "${name}"?\n\nThis action cannot be undone.`)) {
      try {
        // Delete from Firestore
        await deleteDocument('leaveApplications', id);
        triggerGlobalSyncRefresh();

        // Remove from local storage cache
        try {
          const cached = JSON.parse(localStorage.getItem('cached_leave_applications') || '[]');
          const filtered = cached.filter((item: any) => item.id !== id && item.applicationNumber !== appNo);
          localStorage.setItem('cached_leave_applications', JSON.stringify(filtered));
        } catch (e) {}

        // Remove from state instantly
        setApplications(prev => prev.filter(a => a.id !== id && a.applicationNumber !== appNo));
      } catch (err: any) {
        console.error('Error deleting application:', err);
        alert(`Failed to delete application: ${err?.message || String(err)}`);
      }
    }
  };

  // 10. EXPORT TO EXCEL / CSV
  const handleExportExcel = () => {
    if (filteredApps.length === 0) {
      alert('No leave records to export.');
      return;
    }

    const headers = [
      'Application Number',
      'Employee Name',
      'Employee ID',
      'Department / Site',
      'Designation',
      'Contact Number',
      'Leave Type',
      'From Date',
      'To Date',
      'Days',
      'Reason',
      'Status',
      'Submitted Date'
    ];

    const rows = filteredApps.map(app => [
      `"${app.applicationNumber || 'N/A'}"`,
      `"${(app.employeeName || '').replace(/"/g, '""')}"`,
      `"${(app.employeeNumber || '').replace(/"/g, '""')}"`,
      `"${(app.departmentSite || '').replace(/"/g, '""')}"`,
      `"${(app.designation || '').replace(/"/g, '""')}"`,
      `"${(app.contactNumber || '').replace(/"/g, '""')}"`,
      `"${(app.leaveType || '').replace(/"/g, '""')}"`,
      `"${(app.leaveAppliedFrom || '').replace(/"/g, '""')}"`,
      `"${(app.leaveAppliedTo || '').replace(/"/g, '""')}"`,
      `"${(app.numberOfDays || '').replace(/"/g, '""')}"`,
      `"${(app.reasonOfLeave || '').replace(/"/g, '""')}"`,
      `"${(app.status || '').replace(/"/g, '""')}"`,
      `"${(app.date || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Nettoyage_Leave_History_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPDF = async (app: LeaveApplication) => {
    await generateLeaveApplicationPDF(app, settings || undefined);
  };

  const handleWhatsAppShare = (app: LeaveApplication) => {
    const text = `*NETTOYAGE STATION - LEAVE APPLICATION*\n` +
      `👤 *Employee:* ${app.employeeName} (${app.employeeNumber})\n` +
      `📍 *Site/Dept:* ${app.departmentSite}\n` +
      `📅 *Dates:* ${app.leaveAppliedFrom} to ${app.leaveAppliedTo} (${app.numberOfDays})\n` +
      `📋 *Leave Type:* ${app.leaveType}\n` +
      `📝 *Reason:* ${app.reasonOfLeave}\n` +
      `STATUS: *${app.status.toUpperCase()}*\n` +
      `----------------------------\n` +
      `Sent via Nettoyage Station Management System.`;

    const encoded = encodeURIComponent(text);
    window.open(`https://wa.me/?text=${encoded}`, '_blank');
  };

  return (
    <div className="space-y-6">
      {/* HEADER & FILTERS */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <FileText className="w-5 h-5 text-brand-900" />
              Leave History & Approvals
            </h2>
            <p className="text-xs text-slate-500">
              Manage, approve, filter, and export official leave application records.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <button
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl font-bold transition-all shadow-sm"
              title="Export filtered records to Excel CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              onClick={handleForceCloudSync}
              disabled={isCloudSyncing}
              className="flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-xl font-semibold border border-indigo-200 transition-all disabled:opacity-50"
              title="Force sync latest leave records directly from central Cloud Firestore"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-indigo-600 ${isCloudSyncing ? 'animate-spin' : ''}`} />
              <span>{isCloudSyncing ? 'Syncing...' : 'Sync Cloud'}</span>
            </button>

            <button
              onClick={handleResetFilters}
              className="flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl font-semibold border transition-all"
              title="Reset all search & filters"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              <span>Reset</span>
            </button>

            <div className="bg-slate-100 px-3 py-1.5 rounded-xl border flex items-center gap-1.5">
              <span>Total Records:</span>
              <span className="bg-brand-900 text-white px-2 py-0.5 rounded-full text-xs font-bold">
                {filteredApps.length}
              </span>
            </div>
          </div>
        </div>

        {/* SEARCH & FILTER CONTROLS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-sm">
          {/* Search Box */}
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search by name, emp #, site..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 font-medium focus:outline-none focus:ring-2 focus:ring-brand-900"
            />
          </div>

          {/* Year */}
          <div>
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            >
              <option value="">All Years</option>
              <option value="2026">2026</option>
              <option value="2025">2025</option>
              <option value="2024">2024</option>
            </select>
          </div>

          {/* Month */}
          <div>
            <select
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            >
              <option value="">All Months</option>
              <option value="01">January</option>
              <option value="02">February</option>
              <option value="03">March</option>
              <option value="04">April</option>
              <option value="05">May</option>
              <option value="06">June</option>
              <option value="07">July</option>
              <option value="08">August</option>
              <option value="09">September</option>
              <option value="10">October</option>
              <option value="11">November</option>
              <option value="12">December</option>
            </select>
          </div>

          {/* Leave Type */}
          <div>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            >
              <option value="">All Leave Types</option>
              <option value="Annual Leave">Annual Leave</option>
              <option value="Emergency Leave">Emergency Leave</option>
              <option value="Compassionate Leave">Compassionate Leave</option>
              <option value="Special Leave">Special Leave</option>
              <option value="Unpaid Leave">Unpaid Leave</option>
              <option value="Medical Leave">Medical Leave</option>
            </select>
          </div>

          {/* Status */}
          <div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            >
              <option value="">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>
      </div>

      {/* APPLICATIONS LIST */}
      {filteredApps.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <Calendar className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-700 text-lg">No Leave Records Found</h3>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            No leave applications match your search criteria. Try clearing filters or submit a new leave application.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredApps.map((app) => {
            return (
              <div
                key={app.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Top Bar: Name & Status */}
                  <div className="flex items-start justify-between gap-2 border-b pb-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="bg-brand-50 text-brand-900 border border-brand-200 px-2 py-0.5 rounded-md font-mono text-xs font-black tracking-wider">
                          {app.applicationNumber ? app.applicationNumber.replace(/^LV-/, '') : '2026-0000'}
                        </span>
                      </div>
                      <h4 className="font-bold text-slate-900 text-base">
                        {app.employeeName}
                      </h4>
                      <p className="text-xs text-slate-500 font-medium">
                        Emp #{app.employeeNumber || 'N/A'} • {app.departmentSite || 'Site N/A'}
                      </p>
                    </div>

                    <span className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1 shrink-0 ${
                      app.status === 'Approved' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' :
                      app.status === 'Rejected' ? 'bg-rose-50 text-rose-800 border-rose-200' :
                      'bg-amber-50 text-amber-800 border-amber-200'
                    }`}>
                      {app.status === 'Approved' && <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />}
                      {app.status === 'Rejected' && <XCircle className="w-3.5 h-3.5 text-rose-600" />}
                      {app.status === 'Pending' && <Clock className="w-3.5 h-3.5 text-amber-600" />}
                      {app.status}
                    </span>
                  </div>

                  {/* Details Grid */}
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-slate-400 font-semibold block">Leave Type</span>
                      <span className="font-bold text-slate-800">{app.leaveType}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block">Duration</span>
                      <span className="font-bold text-slate-800">{app.numberOfDays}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block">Dates</span>
                      <span className="font-medium text-slate-700">
                        {app.leaveAppliedFrom} to {app.leaveAppliedTo}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-400 font-semibold block">Submitted Date</span>
                      <span className="font-medium text-slate-700">{app.date}</span>
                    </div>
                  </div>

                  {/* Reason */}
                  <div className="text-xs">
                    <span className="text-slate-500 font-semibold">Reason: </span>
                    <span className="text-slate-800 font-medium">{app.reasonOfLeave || 'None provided'}</span>
                  </div>
                </div>

                {/* Bottom Action Buttons */}
                <div className="border-t pt-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setPreviewApp(app)}
                      title="Preview Official Form"
                      className="p-2 hover:bg-slate-100 rounded-lg text-slate-700 transition-colors flex items-center gap-1 text-xs font-semibold"
                    >
                      <Eye className="w-4 h-4 text-brand-900" />
                      View
                    </button>

                    <button
                      onClick={() => handleDownloadPDF(app)}
                      title="Download A4 PDF"
                      className="p-2 hover:bg-slate-100 rounded-lg text-slate-700 transition-colors flex items-center gap-1 text-xs font-semibold"
                    >
                      <Download className="w-4 h-4 text-emerald-700" />
                      PDF
                    </button>

                    <button
                      onClick={() => handleWhatsAppShare(app)}
                      title="Share via WhatsApp"
                      className="p-2 hover:bg-slate-100 rounded-lg text-emerald-700 transition-colors flex items-center gap-1 text-xs font-semibold"
                    >
                      <Share2 className="w-4 h-4 text-emerald-600" />
                      Share
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleOpenApproval(app)}
                      className="flex items-center gap-1 bg-brand-900 hover:bg-brand-800 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Supervisor
                    </button>

                    <button
                      onClick={() => handleDeleteApp(app.id, app.employeeName, app.applicationNumber)}
                      title="Delete Record"
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PREVIEW MODAL */}
      {previewApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-slate-900 text-white rounded-2xl shadow-2xl max-w-4xl w-full p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-400" />
                Official Form Preview - {previewApp.employeeName}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-700"
                >
                  <Printer className="w-4 h-4" /> Print
                </button>
                <button
                  onClick={() => handleDownloadPDF(previewApp)}
                  className="flex items-center gap-1 bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 rounded-lg text-xs font-bold"
                >
                  <Download className="w-4 h-4" /> Download PDF
                </button>
                <button
                  onClick={() => setPreviewApp(null)}
                  className="p-1.5 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-200 p-4 rounded-xl flex justify-center">
              <div className="shadow-2xl bg-white rounded-none">
                <OfficialLeaveFormDocument
                  application={previewApp}
                  settings={settings || undefined}
                  containerRef={previewDocRef}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUPERVISOR APPROVAL MODAL */}
      {approvalApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-brand-900" />
                  Supervisor Approval / Internal Use
                </h3>
                <p className="text-xs text-slate-500">
                  Update approval status for {approvalApp.employeeName} ({approvalApp.leaveType})
                </p>
              </div>
              <button
                onClick={() => setApprovalApp(null)}
                className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              {/* STATUS CHOICE */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Decision Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Pending', 'Approved', 'Rejected'] as LeaveStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSupStatus(st)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                        supStatus === st
                          ? st === 'Approved' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : st === 'Rejected' ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                            : 'bg-amber-500 text-white border-amber-500 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* SUPERVISOR NAME & DESIGNATION */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Supervisor Name</label>
                  <input
                    type="text"
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Designation</label>
                  <input
                    type="text"
                    value={supDesignation}
                    onChange={(e) => setSupDesignation(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
              </div>

              {/* DATE */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Approval Date</label>
                <input
                  type="text"
                  value={supDate}
                  onChange={(e) => setSupDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                />
              </div>

              {/* SUPERVISOR SIGNATURE */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Supervisor Signature</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsSupSigModalOpen(true)}
                    className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300"
                  >
                    <PenTool className="w-4 h-4 text-brand-900" />
                    {supSignature ? 'Redraw Signature' : 'Add Signature'}
                  </button>

                  {supSignature ? (
                    <div className="h-10 border border-slate-200 rounded-lg px-2 bg-slate-50 flex items-center">
                      <img src={supSignature} alt="Sup Sig" className="max-h-8 object-contain" />
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400 italic">No signature attached</span>
                  )}
                </div>
              </div>

              {/* COMMENTS */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Supervisor Comments / Reason</label>
                <textarea
                  rows={2}
                  value={supComments}
                  onChange={(e) => setSupComments(e.target.value)}
                  placeholder="Optional comments for employee..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                />
              </div>
            </div>

            <div className="border-t pt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setApprovalApp(null)}
                className="px-4 py-2 border border-slate-200 text-slate-600 text-sm font-semibold rounded-xl hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveApproval}
                disabled={savingApproval}
                className="px-6 py-2 bg-brand-900 text-white text-sm font-bold rounded-xl hover:bg-brand-800 shadow-md disabled:opacity-50"
              >
                {savingApproval ? 'Saving...' : 'Save Approval'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUPERVISOR SIGNATURE DRAWING MODAL */}
      <SignaturePadModal
        isOpen={isSupSigModalOpen}
        onClose={() => setIsSupSigModalOpen(false)}
        onSave={(sigData) => setSupSignature(sigData)}
        title="Supervisor Signature"
      />
    </div>
  );
}
