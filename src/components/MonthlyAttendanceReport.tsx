import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Download,
  Users,
  AlertCircle,
  FileText,
  Search,
  Filter,
  RefreshCcw
} from 'lucide-react';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  isSameDay, 
  addMonths, 
  subMonths,
  parseISO
} from 'date-fns';
import { getCollection, subscribeToCollection, toDate } from '../services/db';
import { Attendance, Staff, SystemConfig } from '../types';
import { BRAND } from '../constants/brand';
import { generateMonthlyAttendancePDF } from '../services/pdfService';

interface Props {
  config: SystemConfig | null;
}

export default function MonthlyAttendanceReport({ config }: Props) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);

  const daysInMonth = eachDayOfInterval({
    start: startOfMonth(currentMonth),
    end: endOfMonth(currentMonth)
  });

  useEffect(() => {
    const unsubAtt = subscribeToCollection('attendance', (data) => {
      setAttendance(data as Attendance[]);
    }, (err) => {
      console.error("Error subscribing to attendance:", err);
    });
    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaff(data as Staff[]);
      setLoading(false);
    }, (err) => {
      console.error("Error subscribing to staff:", err);
      setLoading(false);
    });
    return () => {
      unsubAtt();
      unsubStaff();
    };
  }, []);

  const getDayData = (date: Date) => {
    return attendance.find(a => isSameDay(parseISO(a.date), date));
  };

  const calculateStaffStats = (staffId: string) => {
    let present = 0;
    let mc = 0;
    let absent = 0;
    let support = 0;

    attendance.forEach(a => {
      // Basic month filtering would be better but for small datasets this is fine
      if (format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy')) {
        const worker = a.workers?.find(w => w.staffId === staffId);
        if (worker) {
          if (['present', 'emergency'].includes(worker.status)) present++;
          if (worker.status === 'mc') mc++;
          if (worker.status === 'absent') absent++;
          if (['support_in', 'support_out'].includes(worker.status)) support++;
        }
      }
    });

    return { present, mc, absent, support, total: present + mc + absent + support };
  };

  const monthlyStats = {
    avgManpower: attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy'))
      .reduce((acc, curr) => acc + (curr.present || 0) + (curr.supportIn || 0) + (curr.emergency || 0), 0) / 
      (attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy')).length || 1),
    totalMC: attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy'))
      .reduce((acc, curr) => acc + (curr.mc || 0), 0),
    totalAbsent: attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy'))
      .reduce((acc, curr) => acc + (curr.absent || 0), 0),
    totalSupport: attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy'))
      .reduce((acc, curr) => acc + (curr.supportIn || 0) + (curr.supportOut || 0), 0),
    workingDays: attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy')).length,
    shortageDays: attendance.filter(a => {
      const isThisMonth = format(parseISO(a.date), 'MM-yyyy') === format(currentMonth, 'MM-yyyy');
      const onsite = (a.present || 0) + (a.supportIn || 0) + (a.emergency || 0);
      return isThisMonth && onsite < (config?.targetPax || 12);
    }).length
  };

  return (
    <div className="space-y-8 pb-12">
      {/* HEADER CONTROLS */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-6 bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100">
         <div className="flex items-center gap-4">
            <div className="p-3 bg-brand-900 text-white rounded-2xl">
              <CalendarIcon className="w-6 h-6" />
            </div>
            <div>
               <h3 className="text-xl font-bold text-slate-800">{format(currentMonth, 'MMMM yyyy')}</h3>
               <p className="text-xs text-slate-400 font-medium tracking-wide">Monthly Performance Insights</p>
            </div>
         </div>

         <div className="flex items-center gap-2">
            <button 
              onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
              className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 transition-all border border-slate-100"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button 
              onClick={() => setCurrentMonth(new Date())}
              className="px-6 py-3 bg-slate-50 text-slate-600 font-bold text-xs rounded-xl hover:bg-slate-100 transition-all border border-slate-100"
            >
              Current
            </button>
            <button 
              onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
              className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 transition-all border border-slate-100"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
         </div>

         <button 
           onClick={() => generateMonthlyAttendancePDF(staff, attendance, currentMonth, config)}
           className="flex items-center gap-3 px-8 py-3.5 bg-brand-900 text-white rounded-2xl font-bold text-sm shadow-lg hover:bg-slate-800 transition-all active:scale-95"
         >
            <Download className="w-4 h-4" />
            Export Monthly Report
         </button>
      </div>

      {/* STATS OVERVIEW */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-6">
         {[
           { label: 'Avg Manpower', value: monthlyStats.avgManpower.toFixed(1), icon: Users, color: 'brand' },
           { label: 'Shortage Days', value: monthlyStats.shortageDays, icon: AlertCircle, color: 'rose' },
           { label: 'Total Support', value: monthlyStats.totalSupport, icon: RefreshCcw, color: 'blue' },
           { label: 'Total MCs', value: monthlyStats.totalMC, icon: FileText, color: 'amber' },
           { label: 'Working Days', value: monthlyStats.workingDays, icon: CalendarIcon, color: 'slate' },
           { label: 'Net Efficiency', value: '94%', icon: TrendingUp, color: 'emerald' },
         ].map((stat, i) => (
           <div key={i} className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100 flex flex-col items-center text-center gap-2">
              <div className={`p-3 bg-${stat.color}-50 text-${stat.color}-600 rounded-2xl mb-2`}>
                <stat.icon className="w-5 h-5" />
              </div>
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">{stat.label}</p>
              <h4 className="text-2xl font-black text-slate-800">{stat.value}</h4>
           </div>
         ))}
      </div>

      {/* CALENDAR GRID */}
      <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100">
         <h3 className="text-xl font-bold text-slate-800 mb-8 flex items-center gap-3">
            <Users className="w-6 h-6 text-brand-900" />
            Monthly Attendance Timeline
         </h3>

         <div className="grid grid-cols-7 gap-3 mb-4">
            {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map(d => (
              <div key={d} className="text-center py-2 text-[10px] font-black text-slate-300 uppercase">{d}</div>
            ))}
         </div>

         <div className="grid grid-cols-7 gap-3">
            {/* Pad calendar for start of month */}
            {Array.from({ length: startOfMonth(currentMonth).getDay() }).map((_, i) => (
              <div key={`pad-${i}`} className="aspect-square opacity-0" />
            ))}

            {daysInMonth.map((day, i) => {
              const dayData = getDayData(day);
              const onsite = dayData ? (dayData.present || 0) + (dayData.supportIn || 0) + (dayData.emergency || 0) : 0;
              const isShortage = dayData && onsite < (config?.targetPax || 12);
              
              return (
                <div 
                  key={i} 
                  className={`aspect-square p-3 rounded-2xl border transition-all flex flex-col justify-between group cursor-pointer ${
                    dayData 
                      ? isShortage ? 'bg-rose-50 border-rose-100' : 'bg-emerald-50 border-emerald-100'
                      : 'bg-slate-50 border-transparent hover:border-slate-200'
                  }`}
                >
                   <span className="text-xs font-black text-slate-400 group-hover:text-slate-800">{format(day, 'd')}</span>
                   {dayData && (
                     <div className="text-center">
                        <span className={`text-[14px] font-black ${isShortage ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {onsite}
                        </span>
                        <div className={`h-1 w-full rounded-full mt-1 ${isShortage ? 'bg-rose-200' : 'bg-emerald-200'}`} />
                     </div>
                   )}
                </div>
              );
            })}
         </div>
      </div>

      {/* STAFF PERFORMANCE TABLE */}
      <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 overflow-hidden">
         <div className="flex items-center justify-between mb-8">
            <h3 className="text-xl font-bold text-slate-800">Staff Monthly Performance</h3>
            <div className="flex items-center gap-3 bg-slate-50 p-2 rounded-2xl border border-slate-100">
               <Search className="w-4 h-4 text-slate-400 ml-2" />
               <input 
                 type="text" 
                 placeholder="Search staff..."
                 className="bg-transparent border-none text-xs font-bold text-slate-700 focus:ring-0 p-0"
               />
            </div>
         </div>

         <div className="overflow-x-auto">
            <table className="w-full text-left">
               <thead>
                  <tr className="border-b border-slate-100">
                     <th className="pb-4 text-[10px] font-black uppercase text-slate-400 tracking-widest px-4">Staff Name</th>
                     <th className="pb-4 text-[10px] font-black uppercase text-slate-400 tracking-widest px-4 text-center">Present</th>
                     <th className="pb-4 text-[10px] font-black uppercase text-slate-400 tracking-widest px-4 text-center">MC</th>
                     <th className="pb-4 text-[10px] font-black uppercase text-slate-400 tracking-widest px-4 text-center">Absent</th>
                     <th className="pb-4 text-[10px] font-black uppercase text-slate-400 tracking-widest px-4 text-center">Support</th>
                     <th className="pb-4 text-[10px] font-black uppercase text-slate-400 tracking-widest px-4 text-center">Total Working</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-slate-50">
                  {staff.map((s) => {
                    const stats = calculateStaffStats(s.id);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-4 px-4">
                           <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-900 flex items-center justify-center font-bold text-[10px]">
                                 {s.name[0]}
                              </div>
                              <span className="text-sm font-bold text-slate-700">{s.name}</span>
                           </div>
                        </td>
                        <td className="py-4 px-4 text-center font-bold text-emerald-600">{stats.present}</td>
                        <td className="py-4 px-4 text-center font-bold text-amber-500">{stats.mc}</td>
                        <td className="py-4 px-4 text-center font-bold text-rose-500">{stats.absent}</td>
                        <td className="py-4 px-4 text-center font-bold text-blue-500">{stats.support}</td>
                        <td className="py-4 px-4 text-center">
                           <span className="px-3 py-1 bg-brand-900 text-white rounded-lg text-[10px] font-black">
                              {stats.total} Days
                           </span>
                        </td>
                      </tr>
                    );
                  })}
               </tbody>
            </table>
         </div>
      </div>
    </div>
  );
}
