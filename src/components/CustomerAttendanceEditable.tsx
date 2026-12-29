import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Users, 
  Download, 
  Save, 
  Plus, 
  Trash2, 
  RefreshCcw,
  Layout,
  MessageCircle,
  FileText,
  Calendar
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { getCollection, setDocument, subscribeToCollection, serverTimestamp, toDate, deleteDocument, saveDocumentVerified } from '../services/db';
import { Attendance, CustomerAttendance, SystemConfig } from '../types';
import { generateCustomerAttendancePDF } from '../services/pdfService';
import { BRAND } from '../constants/brand';
import { useSaveTransaction, SaveButton, SaveStatusBanner } from './common/SaveActionControls';
import { useUnsavedChanges } from '../context/UnsavedChangesContext';
import { getSystemToday, getYesterdayKL, getTomorrowKL, formatDateKL, APP_TIMEZONE } from '../utils/timezone';
import { getDeviceType } from '../utils/device';

interface Props {
  config: SystemConfig | null;
}

export default function CustomerAttendanceEditable({ config }: Props) {
  const [selectedDate, setSelectedDate] = useState(() => getSystemToday());
  const [data, setData] = useState<CustomerAttendance>({
    date: selectedDate,
    title: 'Daily Manpower Report',
    manpowerCount: '',
    summary: {
      present: 0,
      support: 0,
      target: config?.targetPax || 12,
      shortage: 0
    },
    workers: [],
    remarks: 'All assigned areas covered. Operation proceeding as per schedule.',
    updatedAt: null
  });

  const [loading, setLoading] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const { setHasUnsavedChanges, registerSaveHandler, registerDiscardHandler } = useUnsavedChanges();

  // Verified Save Transaction
  const {
    status: saveStatus,
    executeSave,
    retrySave,
    errorMessage
  } = useSaveTransaction(async () => {
    const payload = {
      ...data,
      date: selectedDate,
      attendanceDate: selectedDate,
      businessDate: selectedDate,
      updatedDevice: getDeviceType(),
      updatedBy: BRAND.supervisorName,
      updatedAt: serverTimestamp()
    };

    const res = await saveDocumentVerified('customerAttendance', selectedDate, payload, {
      module: 'Customer Attendance',
      action: 'UPDATE',
      user: BRAND.supervisorName,
      details: `Saved customer presentation report for ${selectedDate}`
    });

    setIsDirty(false);
    setHasUnsavedChanges(false);
    return res;
  });

  useEffect(() => {
    if (isDirty) {
      registerSaveHandler(async () => {
        return await executeSave();
      });
      registerDiscardHandler(() => {
        setIsDirty(false);
        setHasUnsavedChanges(false);
      });
    }
  }, [isDirty, executeSave, registerSaveHandler, registerDiscardHandler, setHasUnsavedChanges]);

  // Sync date when changed
  useEffect(() => {
    setData(prev => ({ ...prev, date: selectedDate }));
    loadAttendanceData(selectedDate);
    setIsDirty(false);
    setHasUnsavedChanges(false);
  }, [selectedDate]);

  const loadAttendanceData = async (date: string) => {
    setLoading(true);
    try {
      // 1. Try to load existing customer attendance for this date
      const existing = await getCollection('customerAttendance');
      const found = (existing as CustomerAttendance[]).find(a => 
        (a.businessDate || a.attendanceDate || a.date) === date || a.id === date
      );

      if (found) {
        setData(found);
      } else {
        // 2. Fallback to real attendance to pre-populate
        const real = await getCollection('attendance');
        const realFound = (real as Attendance[]).find(a => 
          (a.businessDate || a.attendanceDate || a.date) === date || a.id === date
        );

        if (realFound) {
          const onsite = (realFound.present || 0) + (realFound.emergency || 0);
          const support = realFound.supportIn || 0;
          const target = config?.targetPax || 12;
          
          setData({
            date,
            title: 'Daily Manpower Report',
            manpowerCount: `${onsite + support} Pax`,
            summary: {
              present: onsite,
              support: support,
              target: target,
              shortage: Math.max(0, target - (onsite + support))
            },
            workers: (realFound.workers || [])
              .filter(w => ['present', 'support_in', 'emergency'].includes(w.status))
              .map(w => ({
                name: w.name,
                area: w.areas?.[0] || 'GENERAL',
                status: w.status === 'support_in' ? 'Support' : 'Full-Time'
              })),
            remarks: realFound.remarks || 'Operation proceeding as per schedule.',
            updatedAt: null
          });
        } else {
          // Reset if no data at all
          setData({
            date,
            title: 'Daily Manpower Report',
            manpowerCount: '0 Pax',
            summary: {
              present: 0,
              support: 0,
              target: config?.targetPax || 12,
              shortage: config?.targetPax || 12
            },
            workers: [],
            remarks: 'No attendance data recorded for this date.',
            updatedAt: null
          });
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const addWorker = () => {
    setIsDirty(true);
    setHasUnsavedChanges(true);
    const newWorker = { name: 'New Staff', area: 'GENERAL', status: 'Full-Time' };
    setData({
      ...data,
      workers: [...data.workers, newWorker]
    });
  };

  const removeWorker = (index: number) => {
    setIsDirty(true);
    setHasUnsavedChanges(true);
    setData({
      ...data,
      workers: data.workers.filter((_, i) => i !== index)
    });
  };

  const updateWorker = (index: number, updates: any) => {
    setIsDirty(true);
    setHasUnsavedChanges(true);
    const newWorkers = [...data.workers];
    newWorkers[index] = { ...newWorkers[index], ...updates };
    setData({ ...data, workers: newWorkers });
  };

  const exportPDF = () => {
    generateCustomerAttendancePDF(data, config);
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="grid lg:grid-cols-3 gap-8">
        {/* CONFIGURATION */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white p-8 rounded-[32px] shadow-subtle border border-slate-100">
            <div className="flex items-center justify-between mb-8">
               <div>
                  <h3 className="text-xl font-bold text-slate-800">Edit Customer Attendance</h3>
                  <p className="text-sm text-slate-500 font-medium">Fine-tune the version presented to the client.</p>
               </div>
               <div className="flex bg-slate-50 p-3 rounded-2xl border border-slate-100">
                  <Calendar className="w-4 h-4 text-brand-900 mr-2" />
                  <input 
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="bg-transparent border-none p-0 text-sm font-bold text-slate-700 focus:ring-0"
                  />
               </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6 mb-8">
               <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Report Title</label>
                  <input 
                    type="text"
                    value={data.title}
                    onChange={(e) => {
                      setIsDirty(true);
                      setHasUnsavedChanges(true);
                      setData({ ...data, title: e.target.value });
                    }}
                    className="w-full h-12 px-6 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  />
               </div>
               <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Manpower Label</label>
                  <input 
                    type="text"
                    value={data.manpowerCount}
                    onChange={(e) => {
                      setIsDirty(true);
                      setHasUnsavedChanges(true);
                      setData({ ...data, manpowerCount: e.target.value });
                    }}
                    className="w-full h-12 px-6 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  />
               </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase text-slate-400 tracking-widest pl-2">Staff Presentation List</h4>
                <button 
                  onClick={addWorker}
                  className="p-2 bg-brand-900 text-white rounded-lg hover:bg-slate-800 transition-all shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                {data.workers.length === 0 ? (
                  <div className="py-20 text-center bg-slate-50 rounded-[32px] border-2 border-dashed border-slate-200">
                    <Users className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                    <p className="text-slate-400 font-bold uppercase text-xs">No Staff List Generated</p>
                  </div>
                ) : (
                  data.workers.map((worker, i) => (
                    <motion.div 
                      layout
                      key={i}
                      className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 group"
                    >
                      <div className="flex-grow grid grid-cols-3 gap-4">
                        <input 
                          type="text"
                          value={worker.name}
                          onChange={(e) => updateWorker(i, { name: e.target.value })}
                          className="bg-white border-none rounded-xl px-3 py-2 text-xs font-bold text-slate-700 shadow-sm"
                          placeholder="Name"
                        />
                        <input 
                          type="text"
                          value={worker.area}
                          onChange={(e) => updateWorker(i, { area: e.target.value })}
                          className="bg-white border-none rounded-xl px-3 py-2 text-xs font-bold text-slate-700 shadow-sm"
                          placeholder="Area"
                        />
                        <select 
                          value={worker.status}
                          onChange={(e) => updateWorker(i, { status: e.target.value })}
                          className="bg-white border-none rounded-xl px-3 py-2 text-xs font-bold text-slate-700 shadow-sm"
                        >
                          <option>Full-Time</option>
                          <option>Support</option>
                          <option>Part-Time</option>
                        </select>
                      </div>
                      <button 
                        onClick={() => removeWorker(i)}
                        className="p-2 text-slate-300 hover:text-rose-500 transition-all opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </motion.div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="bg-white p-8 rounded-[32px] shadow-subtle border border-slate-100">
             <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Client Remarks</label>
                 <textarea 
                  value={data.remarks}
                  onChange={(e) => {
                    setIsDirty(true);
                    setHasUnsavedChanges(true);
                    setData({ ...data, remarks: e.target.value });
                  }}
                  className="w-full min-h-[120px] p-4 bg-slate-50 border-none rounded-[24px] focus:ring-2 focus:ring-brand-900/10 font-medium text-slate-700 resize-none"
                  placeholder="Enter remarks for the client..."
                />
             </div>
          </div>
        </div>

        {/* SUMMARY & ACTIONS */}
        <div className="space-y-6">
           <div className="bg-white p-8 rounded-[32px] shadow-subtle border border-slate-100">
              <h3 className="text-xl font-bold text-slate-800 mb-6">Manpower Summary</h3>
              <div className="space-y-4">
                 {[
                   { label: 'Present Staff', value: data.summary.present, key: 'present' },
                   { label: 'Support Staff', value: data.summary.support, key: 'support' },
                   { label: 'Target Pax', value: data.summary.target, key: 'target' },
                   { label: 'Shortage', value: data.summary.shortage, key: 'shortage' },
                 ].map((stat) => (
                   <div key={stat.key} className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                      <span className="text-xs font-bold text-slate-500">{stat.label}</span>
                      <input 
                        type="number"
                        value={stat.value}
                        onChange={(e) => {
                          setIsDirty(true);
                          setHasUnsavedChanges(true);
                          setData({
                            ...data,
                            summary: { ...data.summary, [stat.key]: parseInt(e.target.value) || 0 }
                          });
                        }}
                        className="w-16 bg-white border-none rounded-lg p-1 text-center font-black text-brand-900 shadow-sm"
                      />
                   </div>
                 ))}
              </div>
           </div>

           <div className="space-y-4">
              {isDirty && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between text-xs text-amber-900 font-bold">
                  <span>⚠ Unsaved Changes</span>
                  <span className="text-[10px] text-amber-700 font-semibold">Click Save</span>
                </div>
              )}

              <SaveButton
                status={saveStatus}
                onClick={executeSave}
                idleLabel="Save Customer Report"
                savingLabel="Saving to Database..."
                savedLabel="✓ Saved to Database"
                errorLabel="✕ Can't Save (Retry)"
                className="w-full py-5 rounded-[28px] text-base"
              />

              <SaveStatusBanner
                status={saveStatus}
                errorMessage={errorMessage}
                onRetry={retrySave}
              />

              <button 
                onClick={exportPDF}
                className="w-full p-5 bg-white text-slate-900 border border-slate-200 rounded-[28px] font-bold flex items-center justify-center gap-3 shadow-sm hover:bg-slate-50 transition-all active:scale-95 text-sm"
              >
                <Download className="w-5 h-5" />
                Export PDF
              </button>

              <p className="text-[10px] text-center text-slate-400 font-medium px-8 leading-relaxed uppercase tracking-widest">
                This version is purely for client presentation and does not affect internal real-time records.
              </p>
           </div>
        </div>
      </div>
    </div>
  );
}
