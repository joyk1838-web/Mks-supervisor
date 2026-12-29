export type ServiceStatus = 'Excellent' | 'Good' | 'Attention Required';

export interface CustomerWeeklyExecutiveSummary {
  overallStatus: ServiceStatus;
  totalWorkingDays: number;
  avgManpower: number;
  totalTasksCompleted: number;
  totalTasksPending: number;
  totalIssuesReported: number;
  machineInspectionStatus: string;
  periodicTaskCompletionRate: number;
  summaryNotes?: string;
}

export interface CustomerWeeklyDailyAttendanceRow {
  date: string;
  dayName: string;
  target: number;
  present: number;
  support: number;
  shortage: number;
  totalOnsite: number;
  status: string;
}

export interface CustomerWeeklyAttendanceSummary {
  targetManpower: number;
  averagePresent: number;
  totalShortageDays: number;
  totalMC: number;
  totalAbsent: number;
  totalUPL: number;
  totalSupportIn: number;
  totalSupportOut: number;
  averageOnsite: number;
  remarks: string;
  dailyBreakdown: CustomerWeeklyDailyAttendanceRow[];
}

export interface CustomerWeeklyInventoryItem {
  id: string;
  itemName: string;
  openingStock: number;
  received: number;
  used: number;
  closingStock: number;
  unit: string;
  status: 'Normal' | 'Low Stock' | 'Critical';
}

export interface CustomerWeeklyMachineItem {
  id: string;
  machineName: string;
  inspectionDate: string;
  visualInspection: 'Pass' | 'Attention' | 'Fail';
  workingTest: 'Pass' | 'Attention' | 'Fail';
  condition: 'Good' | 'Need Attention' | 'Unsafe';
  operationalStatus: 'Operational' | 'Standby' | 'Under Maintenance';
  maintenanceRequired: 'None' | 'Scheduled' | 'Completed';
  remarks: string;
}

export interface CustomerWeeklyDailyProgress {
  id: string;
  date: string;
  dayName: string;
  area: string;
  majorWorkCompleted: string;
  status: 'Completed' | 'In Progress';
  remarks?: string;
}

export interface CustomerWeeklyAdHocTask {
  id: string;
  taskId: string;
  requestDate: string;
  requester: string;
  area: string;
  description: string;
  completionDate: string;
  status: 'Completed' | 'In Progress' | 'Pending';
  remarks?: string;
}

export interface CustomerWeeklyPeriodicTask {
  id: string;
  taskName: string;
  area: string;
  frequency: 'Weekly' | 'Bi-Weekly' | 'Monthly' | 'Quarterly';
  plannedDate: string;
  completedDate: string;
  status: 'Completed' | 'In Progress' | 'Scheduled';
  remarks?: string;
}

export interface CustomerWeeklyIssue {
  id: string;
  reportId: string;
  date: string;
  area: string;
  issueTitle: string;
  priority: 'Low' | 'Medium' | 'High';
  status: string; // e.g. "Reported to Facilities Team" / "Pending Facilities Action"
  followUp: string;
}

export interface CustomerWeeklyNextWeekPlan {
  id: string;
  plannedDate: string;
  area: string;
  taskName: string;
  purpose: string;
  responsibleTeam: string;
  priority: 'Routine' | 'High' | 'Medium';
}

export interface CustomerWeeklyReport {
  id?: string;
  reportNumber: string; // CWSR-2026-W33
  siteName: string; // MKS Instrument
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  weekNumber: string; // "Week 33 (10/08/2026 – 16/08/2026)"
  preparedBy: string; // MD JOY HOSSEN
  preparedByDesignation: string; // Site Supervisor
  companyName: string; // NETTOYAGE STATION
  companyLogo?: string;
  supervisorSignature?: string;

  executiveSummary: CustomerWeeklyExecutiveSummary;
  attendanceSummary: CustomerWeeklyAttendanceSummary;
  inventorySummary: {
    items: CustomerWeeklyInventoryItem[];
    customerNote: string;
  };
  machineInspection: {
    totalMachines: number;
    passedGood: number;
    attentionRequired: number;
    failed: number;
    maintenanceReported: number;
    machines: CustomerWeeklyMachineItem[];
  };
  dailyWorkProgress: CustomerWeeklyDailyProgress[];
  adHocTasks: CustomerWeeklyAdHocTask[];
  periodicTasks: {
    completionRate: number;
    tasks: CustomerWeeklyPeriodicTask[];
  };
  issuesReport: {
    disclaimer: string;
    issues: CustomerWeeklyIssue[];
  };
  nextWeekPlan: CustomerWeeklyNextWeekPlan[];
  performanceSummary: {
    keyAchievements: string[];
    completedMajorActivities: string[];
    serviceContinuityStatement: string;
    areasRequiringAttention: string[];
    pendingCustomerAction: string[];
  };
  customerRemarks: {
    picName?: string;
    picDepartment?: string;
    comments?: string;
    date?: string;
    signature?: string;
  };
  supervisorVerification: {
    name: string;
    designation: string;
    date: string;
    signature?: string;
  };

  status: 'Draft' | 'Finalized' | 'Sent to Customer';
  createdAt: any;
  updatedAt: any;
}
