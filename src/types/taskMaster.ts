export type StandardFrequency =
  | 'when_required'
  | '2x_daily'
  | 'daily'
  | 'weekly'
  | '2x_weekly'
  | 'fortnightly'
  | 'monthly'
  | '2_monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'yearly'
  | 'ad_hoc'
  | 'not_specified'
  | 'custom';

export type ExactFrequency = StandardFrequency;

export type CustomFrequencyUnit = 'days' | 'weeks' | 'months';

export interface CustomFrequencyRule {
  interval: number; // e.g. 10, 3, 45
  unit: CustomFrequencyUnit; // 'days' | 'weeks' | 'months'
  customLabel?: string; // e.g. "Every 10 Days", "Every 3 Weeks"
}

export type TaskType = 'sow' | 'custom' | 'ad_hoc' | 'wr';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type OccurrenceStatus =
  | 'pending'
  | 'due_today'
  | 'upcoming'
  | 'in_progress'
  | 'completed'
  | 'overdue'
  | 'missed'
  | 'verified'
  | 'returned'
  | 'rescheduled'
  | 'cancelled'
  | 'inactive'
  | 'archived'
  | 'not_started'
  | 'skipped';

export interface TaskTemplate {
  id: string; // e.g. "TM-1001" or string ID
  sowCode?: string;
  name: string; // Task Name
  area: string; // Area / Location
  location?: string;
  category: string; // Category (e.g. Washroom, Production, Office, Glass & Facade, High Dusting, Floor Care)
  frequency: ExactFrequency;
  customFrequency?: CustomFrequencyRule;
  taskType: TaskType;
  priority?: TaskPriority;
  defaultAssignedTo?: string; // Assigned Team or Worker Name
  assignedTeam?: string; // Team e.g. "Team Alpha (Washroom)", "MKS Cleaning Team"
  description?: string;
  notes?: string;
  scheduleRule?: string;
  startDate?: string; // YYYY-MM-DD
  nextDueDate?: string; // YYYY-MM-DD (auto-calculated)
  lastCompletedDate?: string;
  currentStatus?: OccurrenceStatus;
  isActive: boolean;
  isArchived?: boolean;
  isFrequencyUnspecified?: boolean;
  requiredSlot?: string;
  createdBy?: string;
  createdAt?: any;
  modifiedBy?: string;
  lastModifiedDate?: string;
  updatedAt?: any;
}

export interface TaskOccurrence {
  id: string;
  templateId: string;
  sowCode?: string;
  name: string;
  area: string;
  location: string;
  category: string;
  frequency: ExactFrequency;
  customFrequency?: CustomFrequencyRule;
  taskType: TaskType;
  priority?: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // e.g. "17:00", "09:00 - 11:00 AM"
  dueSlot?: string; // e.g. "Early Week", "Late Week", "Morning", "Regular"
  status: OccurrenceStatus;
  assignedTo: string;
  assignedWorkers?: string[];
  assignedTeam?: string;
  assignedBy?: string;
  assignedDate?: string;
  instructions?: string;
  startedAt?: any;
  completedAt?: any;
  completedBy?: string;
  completedDate?: string;
  completedTime?: string;
  verifiedAt?: any;
  verifiedBy?: string;
  verifiedDate?: string;
  workerNote?: string;
  supervisorNote?: string;
  remarks?: string;
  notes?: string;
  rescheduledDate?: string;
  rescheduledReason?: string;
  serviceCardCreated?: boolean;
  serviceCardId?: string;
  sharedAt?: any;
  sharedBy?: string;
  legacyBulkCompletion?: boolean;
  bulkUpdatedDate?: string;
  bulkUpdatedBy?: string;
  previousStatus?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface TaskShareHistory {
  id: string;
  sharedBy: string; // e.g. MD JOY HOSSEN
  sharedTo: string; // Worker or Team name e.g. MD RASHED
  targetType: 'worker' | 'team' | 'multiple';
  taskCount: number;
  taskIds: string[];
  taskNames: string[];
  shareMethod: 'whatsapp' | 'native_share' | 'copy' | 'pdf';
  shareDate: string; // YYYY-MM-DD
  shareTime: string; // HH:mm
  messagePreview?: string;
  supervisorNote?: string;
  priority?: TaskPriority;
  status: 'shared' | 'acknowledged' | 'in_progress' | 'completed';
  timestamp: any;
}

export interface TaskAuditLog {
  id: string;
  templateId: string;
  taskName: string;
  area?: string;
  action: 'CREATE' | 'UPDATE' | 'CHANGE_FREQUENCY' | 'DUPLICATE' | 'ARCHIVE' | 'RESTORE' | 'ACTIVATE' | 'DEACTIVATE' | 'RESCHEDULE' | 'COMPLETE' | 'DELETE';
  changedBy: string; // e.g. "MD JOY HOSSEN"
  userRole?: string;
  fieldName?: string;
  previousValue?: string;
  newValue?: string;
  details?: string;
  timestamp: any;
  formattedDate?: string;
  formattedTime?: string;
}

export interface AreaItem {
  id: string;
  name: string;
  building?: string;
  floor?: string;
  zone?: string;
  isArchived?: boolean;
  createdAt?: any;
}

export interface CategoryItem {
  id: string;
  name: string;
  description?: string;
  color?: string;
  isArchived?: boolean;
  createdAt?: any;
}

export interface TeamItem {
  id: string;
  name: string;
  leaderName?: string;
  members?: string[];
  assignedAreas?: string[];
  isActive?: boolean;
}

export interface TaskFilterOptions {
  status?: OccurrenceStatus | 'all';
  area?: string;
  frequency?: ExactFrequency | 'all';
  category?: string | 'all';
  taskType?: TaskType | 'all';
  priority?: TaskPriority | 'all';
  assignedTo?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  includeArchived?: boolean;
  onlyOverdue?: boolean;
  onlyDueToday?: boolean;
}

export const FREQUENCY_LABELS: Record<ExactFrequency, string> = {
  'when_required': 'WR (When Required)',
  '2x_daily': '2× Daily',
  'daily': 'Daily',
  'weekly': 'Weekly',
  '2x_weekly': 'Weekly 2×',
  'fortnightly': 'Fortnightly (14 Days)',
  'monthly': 'Monthly',
  '2_monthly': 'Two Monthly (60 Days)',
  'quarterly': 'Quarterly (90 Days)',
  'half_yearly': 'Half-Yearly (6 Months)',
  'yearly': 'Yearly (12 Months)',
  'custom': 'Custom Frequency',
  'ad_hoc': 'AD-HOC Order',
  'not_specified': 'Frequency Not Specified'
};

export const FREQUENCY_SHORT_LABELS: Record<ExactFrequency, string> = {
  'when_required': 'WR',
  '2x_daily': '2x Daily',
  'daily': 'Daily',
  'weekly': 'Weekly',
  '2x_weekly': 'Weekly 2x',
  'fortnightly': 'Fortnightly',
  'monthly': 'Monthly',
  '2_monthly': '2-Monthly',
  'quarterly': 'Quarterly',
  'half_yearly': 'Half-Yearly',
  'yearly': 'Yearly',
  'custom': 'Custom',
  'ad_hoc': 'AD-HOC',
  'not_specified': 'Unspecified'
};

export const FREQUENCY_COLORS: Record<ExactFrequency, { bg: string; text: string; border: string; badge: string }> = {
  'when_required': { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', badge: 'bg-slate-200 text-slate-800' },
  'daily': { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', badge: 'bg-blue-100 text-blue-800' },
  '2x_daily': { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', badge: 'bg-emerald-100 text-emerald-800' },
  'weekly': { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', badge: 'bg-sky-100 text-sky-800' },
  '2x_weekly': { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200', badge: 'bg-indigo-100 text-indigo-800' },
  'fortnightly': { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200', badge: 'bg-cyan-100 text-cyan-800' },
  'monthly': { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200', badge: 'bg-purple-100 text-purple-800' },
  '2_monthly': { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', badge: 'bg-amber-100 text-amber-800' },
  'quarterly': { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', badge: 'bg-rose-100 text-rose-800' },
  'half_yearly': { bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200', badge: 'bg-teal-100 text-teal-800' },
  'yearly': { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200', badge: 'bg-violet-100 text-violet-800' },
  'custom': { bg: 'bg-fuchsia-50', text: 'text-fuchsia-700', border: 'border-fuchsia-200', badge: 'bg-fuchsia-100 text-fuchsia-800' },
  'ad_hoc': { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200', badge: 'bg-orange-100 text-orange-800' },
  'not_specified': { bg: 'bg-amber-50', text: 'text-amber-900', border: 'border-amber-300', badge: 'bg-amber-200 text-amber-900' }
};

export const STATUS_LABELS: Record<OccurrenceStatus, string> = {
  'pending': 'Pending',
  'due_today': 'Due Today',
  'upcoming': 'Upcoming',
  'not_started': 'Pending',
  'in_progress': 'In Progress',
  'completed': 'Completed',
  'overdue': 'Overdue',
  'missed': 'Missed',
  'verified': 'Verified',
  'returned': 'Returned',
  'rescheduled': 'Rescheduled',
  'skipped': 'Skipped',
  'cancelled': 'Cancelled',
  'inactive': 'Inactive',
  'archived': 'Archived'
};

export const STATUS_BADGES: Record<OccurrenceStatus, { bg: string; text: string; dot: string; border: string }> = {
  'pending': { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400', border: 'border-slate-200' },
  'due_today': { bg: 'bg-blue-100', text: 'text-blue-800', dot: 'bg-blue-600', border: 'border-blue-300' },
  'upcoming': { bg: 'bg-slate-50', text: 'text-slate-600', dot: 'bg-slate-300', border: 'border-slate-200' },
  'not_started': { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400', border: 'border-slate-200' },
  'in_progress': { bg: 'bg-amber-100', text: 'text-amber-900', dot: 'bg-amber-500', border: 'border-amber-200' },
  'completed': { bg: 'bg-emerald-100', text: 'text-emerald-800', dot: 'bg-emerald-500', border: 'border-emerald-200' },
  'overdue': { bg: 'bg-rose-100', text: 'text-rose-800', dot: 'bg-rose-500', border: 'border-rose-300' },
  'missed': { bg: 'bg-red-100', text: 'text-red-900', dot: 'bg-red-600', border: 'border-red-300' },
  'verified': { bg: 'bg-purple-100', text: 'text-purple-800', dot: 'bg-purple-600', border: 'border-purple-200' },
  'returned': { bg: 'bg-amber-100', text: 'text-amber-900', dot: 'bg-amber-500', border: 'border-amber-200' },
  'rescheduled': { bg: 'bg-sky-100', text: 'text-sky-800', dot: 'bg-sky-500', border: 'border-sky-200' },
  'skipped': { bg: 'bg-gray-100', text: 'text-gray-700', dot: 'bg-gray-400', border: 'border-gray-200' },
  'cancelled': { bg: 'bg-gray-100', text: 'text-gray-600', dot: 'bg-gray-400', border: 'border-gray-200' },
  'inactive': { bg: 'bg-gray-100', text: 'text-gray-500', dot: 'bg-gray-400', border: 'border-gray-200' },
  'archived': { bg: 'bg-slate-100', text: 'text-slate-500', dot: 'bg-slate-400', border: 'border-slate-200' }
};

export const PRIORITY_BADGES: Record<TaskPriority, { bg: string; text: string; border: string }> = {
  'low': { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-200' },
  'medium': { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  'high': { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  'urgent': { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' }
};
