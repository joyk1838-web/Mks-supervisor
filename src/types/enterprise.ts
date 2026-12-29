export type PortalKey = 'CLIENT' | 'INTERNAL' | 'SUPERVISOR';

export type UserRole =
  | 'HEAD_OF_DEPARTMENT'
  | 'OPERATION_EXECUTIVE'
  | 'SITE_SUPERVISOR'
  | 'CLEANER'
  | 'CLIENT';

export interface UserAccessProfile {
  id: string;
  uid?: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedStaffId?: string;
  department?: string;
  isActive: boolean;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

/* =========================================================================
   INTERNAL OPERATION ISSUES & OPERATION EXECUTIVE FOLLOW-UP
   ========================================================================= */

export type InternalIssueCategory =
  | 'Worker / Cleaner Issues'
  | 'Manpower Shortage'
  | 'Worker Replacement'
  | 'Attendance Problems'
  | 'MC / UPL / AL Issues'
  | 'Worker Discipline'
  | 'Worker Performance'
  | 'Salary / Payroll Issues'
  | 'Uniform / PPE'
  | 'Access Card Issues'
  | 'Worker Complaints'
  | 'Customer-related operational issues'
  | 'Equipment / Machine Issues'
  | 'Chemical / Cleaning Materials'
  | 'Transport / Accommodation Issues'
  | 'Other Internal Issues';

export type InternalIssuePriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type InternalIssueStatus =
  | 'OPEN'
  | 'SUBMITTED'
  | 'ACKNOWLEDGED'
  | 'IN PROGRESS'
  | 'WAITING'
  | 'RESOLVED'
  | 'CLOSED';

export interface InternalIssueTimelineEntry {
  id: string;
  date: string;
  time: string;
  action: string;
  note: string;
  oeResponse?: string;
  statusFrom?: string;
  statusTo?: string;
  recordedBy: string;
  timestamp: string;
}

export interface InternalIssue {
  id: string;
  issueId: string; // INT-ISS-2026-XXXX
  dateReported: string; // YYYY-MM-DD
  issueCategory: InternalIssueCategory;
  employeeName?: string;
  employeeId?: string;
  staffDocId?: string;
  issueDescription: string;
  reportedBy: string;
  assignedTo: string;
  priority: InternalIssuePriority;
  actionRequired: string;
  lastFollowUpDate?: string;
  nextFollowUpDate?: string;
  followUpNotes?: string;
  operationExecutiveResponse?: string;
  resolutionActionTaken?: string;
  status: InternalIssueStatus;
  supportingPhotos?: string[];
  timeline: InternalIssueTimelineEntry[];
  calendarEventId?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
  businessDate?: string;
}

/* =========================================================================
   ISO DOCUMENT CONTROL (ADMIN CONFIGURABLE MASTER LIST)
   ========================================================================= */

export type IsoDocumentStatus = 'PENDING' | 'IN PROGRESS' | 'SUBMITTED' | 'COMPLETED' | 'OVERDUE';

export interface IsoDocumentHistoryEntry {
  id: string;
  date: string;
  action: string;
  version: string;
  remarks: string;
  performedBy: string;
}

export interface IsoDocumentRecord {
  id: string;
  documentName: string;
  documentCode: string;
  documentCategory: string;
  responsiblePerson: string;
  requiredDate: string; // YYYY-MM-DD
  submissionDeadline: string; // YYYY-MM-DD
  completionStatus: IsoDocumentStatus;
  reviewDate?: string;
  documentVersion: string;
  fileAttachmentUrl?: string;
  fileAttachmentName?: string;
  remarks?: string;
  history: IsoDocumentHistoryEntry[];
  calendarEventId?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
  businessDate?: string;
}

/* =========================================================================
   SUPERVISOR PORTAL: DAILY GROOMING CHECK
   ========================================================================= */

export type GroomingStatus = 'PASS' | 'NEEDS_IMPROVEMENT' | 'FAIL';

export interface GroomingCheckRecord {
  id: string;
  businessDate: string; // YYYY-MM-DD
  staffId: string;
  employeeId?: string;
  employeeName: string;
  status: GroomingStatus;
  checklist?: {
    uniformClean: boolean;
    idCardVisible: boolean;
    ppeProperShoes: boolean;
    neatHairAndHygiene: boolean;
  };
  photoUrl?: string;
  sharedToGroup?: boolean;
  remarks?: string;
  checkedBy: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

/* =========================================================================
   SUPERVISOR & CLIENT PORTAL: DAILY CLEANING ACTIVITY
   ========================================================================= */

export type CleaningActivityStatus = 'COMPLETED' | 'PENDING' | 'INCOMPLETE';

export interface CleaningActivityRecord {
  id: string;
  activityId: string;
  businessDate: string; // YYYY-MM-DD
  activityTime?: string;
  staffId?: string;
  employeeId?: string;
  employeeName: string;
  areaName: string;
  taskId?: string;
  taskName: string;
  status: CleaningActivityStatus;
  photoUrls?: string[];
  remarks?: string;
  verifiedBy?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

/* =========================================================================
   WEEKLY TOOLBOX BRIEFING RECORDS
   ========================================================================= */

export interface ToolboxParticipant {
  staffId: string;
  employeeId?: string;
  name: string;
  present: boolean;
  signed: boolean;
  signatureDataUrl?: string;
  remarks?: string;
}

export interface ToolboxBriefingRecord {
  id: string;
  briefingId: string; // TBX-2026-XXXX
  briefingDate: string; // YYYY-MM-DD
  briefingTime: string; // HH:mm
  topic: string;
  location: string;
  trainer: string;
  summaryPoints?: string;
  participants: ToolboxParticipant[];
  evidencePhotoUrls?: string[];
  sharedToGroup?: boolean;
  supervisorSignature?: string;
  status: 'SCHEDULED' | 'COMPLETED';
  calendarEventId?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
  businessDate?: string;
}

/* =========================================================================
   WEEKLY MEETING PRESENTATION (PPT) TRACKER — DEADLINE BEFORE THURSDAY
   ========================================================================= */

export type WeeklyPptStatus = 'NOT STARTED' | 'IN PROGRESS' | 'READY' | 'SUBMITTED';

export interface WeeklyPptRecord {
  id: string;
  reportingWeek: string; // YYYY-Www
  meetingDate: string; // YYYY-MM-DD
  thursdayDeadline: string; // YYYY-MM-DD (Wednesday evening / before Thursday)
  preparedBy: string;
  status: WeeklyPptStatus;
  fileUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  remarks?: string;
  submittedAt?: string;
  calendarEventId?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
  businessDate?: string;
}

/* =========================================================================
   INTERNAL INVENTORY, SR / STOCK REQUISITION & MONTHLY INVENTORY REPORT
   ========================================================================= */

export type InventoryCategory = 'Chemical' | 'Consumable' | 'PPE' | 'Tool / Equipment' | 'Spare Part';

export interface InventoryItemRecord {
  id: string;
  itemCode: string;
  itemName: string;
  category: InventoryCategory;
  unit: string;
  openingStock: number;
  stockReceived: number;
  stockIssued: number;
  closingBalance: number;
  minStockLevel: number;
  discrepancyQty?: number;
  discrepancyNote?: string;
  storageLocation?: string;
  lastUpdatedDate: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

export type StockRequisitionStatus = 'PENDING' | 'APPROVED' | 'ORDERED' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED';

export interface StockRequisitionRecord {
  id: string;
  srNumber: string; // SR-2026-XXXX
  requestDate: string;
  requiredDate?: string;
  requestedBy: string;
  itemsSummary: string;
  itemLines: Array<{
    itemId?: string;
    itemName: string;
    requestedQty: number;
    receivedQty: number;
    unit: string;
  }>;
  status: StockRequisitionStatus;
  approvedBy?: string;
  receivedDate?: string;
  remarks?: string;
  calendarEventId?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

export interface MonthlyInventoryReportRecord {
  id: string;
  reportMonth: string; // YYYY-MM
  generatedDate: string;
  generatedBy: string;
  totalItems: number;
  totalOpeningQty: number;
  totalReceivedQty: number;
  totalIssuedQty: number;
  totalClosingQty: number;
  lowStockCount: number;
  discrepancyCount: number;
  rows: Array<{
    itemCode: string;
    itemName: string;
    category: string;
    unit: string;
    openingStock: number;
    stockReceived: number;
    stockIssued: number;
    closingBalance: number;
    minStockLevel: number;
    discrepancyQty: number;
    isLowStock: boolean;
  }>;
  remarks?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

/* =========================================================================
   MEETING RECORDS, INTERNAL AUDITS, DOCUMENT RENEWALS & NOTICES
   ========================================================================= */

export interface MeetingRecord {
  id: string;
  meetingId: string;
  meetingScope: 'CLIENT' | 'INTERNAL';
  title: string;
  meetingDate: string;
  meetingTime: string;
  location: string;
  chairperson: string;
  attendees: string;
  agenda: string;
  minutesSummary: string;
  actionItems?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  calendarEventId?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

export interface InternalAuditRecord {
  id: string;
  auditId: string;
  auditDate: string;
  auditArea: string;
  auditor: string;
  checklistSummary: string;
  scorePercent?: number;
  findings?: string;
  correctiveAction?: string;
  status: 'SCHEDULED' | 'IN PROGRESS' | 'PASSED' | 'ACTION REQUIRED' | 'CLOSED';
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

export interface DocumentRenewalRecord {
  id: string;
  documentName: string;
  documentType: string;
  referenceNumber?: string;
  ownerName: string;
  issueDate?: string;
  expiryDate: string;
  renewalReminderDays: number;
  status: 'ACTIVE' | 'EXPIRING SOON' | 'EXPIRED' | 'RENEWED';
  remarks?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

export interface CompanyNoticeRecord {
  id: string;
  title: string;
  category: 'POLICY' | 'SAFETY' | 'OPERATIONS' | 'HR' | 'URGENT';
  effectiveDate: string;
  issuedBy: string;
  targetAudience: string;
  content: string;
  isActive: boolean;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
}

/* =========================================================================
   GOOGLE CALENDAR — NETTOYAGE STATION — OPERATION MASTER CALENDAR
   ========================================================================= */

export type CalendarSyncStatus = 'SYNCED' | 'PENDING' | 'FAILED';

export type CalendarRecurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export type CalendarCategory =
  | 'Daily Attendance'
  | 'Daily Grooming Check'
  | 'Daily Area Inspection'
  | 'Daily Cleaning Activity'
  | 'AD-HOC Task'
  | 'Customer Request'
  | 'Internal Operation Issue'
  | 'Operation Executive Follow-up'
  | 'Worker Follow-up'
  | 'Toolbox Briefing'
  | 'Weekly Machine Inspection'
  | 'Weekly Meeting'
  | 'Thursday PPT Deadline'
  | 'ISO Document Deadline'
  | 'SR Update'
  | 'Monthly Stock Balance Update'
  | 'Monthly Inventory Report'
  | 'Training Session'
  | 'Customer Meeting'
  | 'Periodic Cleaning Task'
  | 'Corrective Action Deadline'
  | 'Other Operational Activity';

export interface MasterCalendarEvent {
  id: string;
  uniqueRecordKey: string; // e.g. TOOLBOX::TBX-2026-001 (prevents duplicates)
  title: string;
  description: string;
  category: CalendarCategory;
  portal: PortalKey;
  sourceModule: string;
  sourceRecordId?: string;
  sourceRoute: string;
  location?: string;
  assignedPerson?: string;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  timezone: 'Asia/Kuala_Lumpur';
  recurrence: CalendarRecurrence;
  reminderMinutesBefore: number;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE' | 'CANCELLED';
  googleCalendarId?: string;
  googleEventId?: string;
  syncStatus: CalendarSyncStatus;
  syncError?: string;
  lastSyncedAt?: string;
  etag?: string;
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
  businessDate?: string;
}
