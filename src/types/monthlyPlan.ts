import { ExactFrequency } from './taskMaster';

export type MonthlyPlanTaskStatus = 
  | 'PLANNED'
  | 'ASSIGNED'
  | 'IN PROGRESS'
  | 'COMPLETED'
  | 'POSTPONED'
  | 'RESCHEDULED'
  | 'CANCELLED';

export interface MonthlyPlanTask {
  id: string;
  templateId?: string;
  sowCode?: string;
  name: string;
  area: string;
  frequency: ExactFrequency | string;
  date: string; // YYYY-MM-DD
  dayName: string; // Monday, Tuesday...
  weekNumber: number; // 1, 2, 3, 4, 5
  assignedWorker?: string;
  assignedTeam?: string;
  supportHeadcount?: number;
  status: MonthlyPlanTaskStatus;
  remarks?: string;
  isAdHoc?: boolean;
  originalDate?: string;
  rescheduledReason?: string;
  category?: string;
  priority?: 'low' | 'medium' | 'high' | 'critical';
}

export interface MonthlyPlanVersionHistory {
  version: number;
  updatedAt: string;
  updatedBy: string;
  notes?: string;
  tasksCount: number;
}

export interface MonthlyWorkPlanDocument {
  id: string;
  year: number;
  month: number; // 1 to 12
  planningMonth: string; // '2026-10'
  monthName: string; // 'October 2026'
  generatedDate: string;
  generatedBy: string;
  version: number;
  status: 'draft' | 'finalized' | 'sent';
  isLocked: boolean;
  tasks: MonthlyPlanTask[];
  summary: {
    total: number;
    weekly: number;
    fortnightly: number;
    monthly: number;
    twoMonthly: number;
    quarterly: number;
    wr: number;
    daily: number;
    adHoc: number;
  };
  history?: MonthlyPlanVersionHistory[];
  lastUpdated?: string;
  lastUpdatedBy?: string;
}
