import React, { useState } from 'react';
import NewLeaveApplicationView from './NewLeaveApplicationView';
import LeaveHistoryView from './LeaveHistoryView';
import EmployeeDatabaseView from './EmployeeDatabaseView';
import LeaveSettingsView from './LeaveSettingsView';
import { FileText, Clock, Users, Settings, PlusCircle } from 'lucide-react';
import { LeaveEmployee } from '../../types/leave';

export default function LeaveApplicationModule() {
  const [activeSubTab, setActiveSubTab] = useState<'new' | 'history' | 'employees' | 'settings'>('new');
  const [preselectedEmp, setPreselectedEmp] = useState<LeaveEmployee | null>(null);

  const handleSelectEmployeeForLeave = (emp: LeaveEmployee) => {
    setPreselectedEmp(emp);
    setActiveSubTab('new');
  };

  return (
    <div className="space-y-6 print-document">
      {/* SUB-NAVIGATION BAR (Hidden during print) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2 shadow-sm flex flex-wrap items-center gap-1 no-print">
        <button
          onClick={() => setActiveSubTab('new')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${
            activeSubTab === 'new'
              ? 'bg-brand-900 text-white shadow-md'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <PlusCircle className="w-4 h-4" />
          New Application
        </button>

        <button
          onClick={() => setActiveSubTab('history')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${
            activeSubTab === 'history'
              ? 'bg-brand-900 text-white shadow-md'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Clock className="w-4 h-4" />
          Leave History
        </button>

        <button
          onClick={() => setActiveSubTab('employees')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${
            activeSubTab === 'employees'
              ? 'bg-brand-900 text-white shadow-md'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          Employee Directory
        </button>

        <button
          onClick={() => setActiveSubTab('settings')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${
            activeSubTab === 'settings'
              ? 'bg-brand-900 text-white shadow-md'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Settings className="w-4 h-4" />
          Settings
        </button>
      </div>

      {/* RENDER ACTIVE TAB */}
      <div>
        {activeSubTab === 'new' && (
          <NewLeaveApplicationView
            initialEmployee={preselectedEmp}
            onSubmitted={() => {
              setPreselectedEmp(null);
              setActiveSubTab('history');
            }}
          />
        )}

        {activeSubTab === 'history' && (
          <LeaveHistoryView />
        )}

        {activeSubTab === 'employees' && (
          <EmployeeDatabaseView
            onSelectEmployeeForLeave={handleSelectEmployeeForLeave}
          />
        )}

        {activeSubTab === 'settings' && (
          <LeaveSettingsView />
        )}
      </div>
    </div>
  );
}
