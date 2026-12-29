import React, { useState, useEffect } from 'react';
import { 
  Users, 
  FileText, 
  Calendar,
  Settings,
  Layout,
  Presentation,
  BarChart3
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import InternalAttendanceView from './InternalAttendanceView';
import CustomerAttendanceEditable from './CustomerAttendanceEditable';
import MonthlyAttendanceReport from './MonthlyAttendanceReport';
import { subscribeToConfig } from '../services/configService';
import { SystemConfig } from '../types';

type AttendancePage = 'INTERNAL' | 'CUSTOMER' | 'MONTHLY';

export default function AttendanceView() {
  const [activePage, setActivePage] = useState<AttendancePage>('INTERNAL');
  const [config, setConfig] = useState<SystemConfig | null>(null);

  useEffect(() => {
    const unsub = subscribeToConfig(setConfig);
    return () => unsub();
  }, []);

  const tabs = [
    { id: 'INTERNAL', label: 'Staff Attendance', icon: Users, desc: 'Real-time site deployment' },
    { id: 'CUSTOMER', label: 'Client Presentation', icon: Presentation, desc: 'Editable client format' },
    { id: 'MONTHLY', label: 'Attendance Analytics', icon: BarChart3, desc: 'Monthly performance data' }
  ];

  return (
    <div className="space-y-8 pb-12">
      {/* PROFESSIONAL TAB NAVIGATION */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-6">
         <div className="flex bg-white p-1.5 rounded-[24px] shadow-subtle border border-slate-100 w-full md:w-auto">
            {tabs.map((tab) => (
              <button 
                key={tab.id}
                onClick={() => setActivePage(tab.id as AttendancePage)}
                className={`flex-1 md:flex-none px-6 py-3 rounded-[20px] font-bold text-xs transition-all flex items-center justify-center gap-2 ${
                  activePage === tab.id 
                    ? 'bg-brand-900 text-white shadow-lg' 
                    : 'text-slate-400 hover:text-brand-900'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
         </div>

         <div className="hidden lg:flex items-center gap-3 px-6 py-3 bg-white rounded-2xl border border-brand-900/10 shadow-sm">
            <Layout className="w-4 h-4 text-brand-900" />
            <span className="text-[10px] font-black uppercase text-slate-500 tracking-widest">
              {tabs.find(t => t.id === activePage)?.desc}
            </span>
         </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
           key={activePage}
           initial={{ opacity: 0, y: 20 }}
           animate={{ opacity: 1, y: 0 }}
           exit={{ opacity: 0, y: -20 }}
           transition={{ duration: 0.3 }}
        >
          {activePage === 'INTERNAL' && <InternalAttendanceView />}
          {activePage === 'CUSTOMER' && <CustomerAttendanceEditable config={config} />}
          {activePage === 'MONTHLY' && <MonthlyAttendanceReport config={config} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
