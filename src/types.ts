export * from './types/taskMaster';
export * from './types/enterprise';

export enum TaskFrequency {
  DAILY = "daily",
  WEEKLY = "weekly",
  MONTHLY = "monthly",
  QUARTERLY = "quarterly",
  CUSTOM = "custom",
}

export enum TaskStatus {
  PENDING = "pending",
  IN_PROGRESS = "in_progress",
  COMPLETED = "completed",
  OVERDUE = "overdue",
}

export interface Task {
  id: string;
  name: string;
  area: string;
  jobsite?: string;
  frequency: TaskFrequency;
  category: string;
  status: TaskStatus;
  lastCompletedAt?: any; // Firestore Timestamp
  nextDueDate?: any; // Firestore Timestamp
  createdAt: any; // Firestore Timestamp
}

export interface TaskLog {
  id: string;
  taskId: string;
  taskName: string;
  area: string;
  jobsite?: string;
  frequency: string;
  completedAt: any;
  supervisorName: string;
  notes?: string;
}

export interface AreaCheck {
  id: string;
  area: string;
  issues: string;
  actionTaken: string;
  checkTime: any;
  supervisorId: string;
}

export enum MachineInspectionStatus {
  GOOD = "good",
  REPAIR_NEEDED = "repair_needed",
  REPLACE_IMMEDIATELY = "replace_immediately",
  MISSING = "missing",
}

export interface MachineCheckpoint {
  id: string;
  name: string;
  status: MachineInspectionStatus;
}

export enum VisualInspectionStatus {
  GOOD = "good",
  NEED_ATTENTION = "need_attention",
  UNSAFE = "unsafe",
}

export interface VisualCheckpoints {
  [key: string]: VisualInspectionStatus;
}

export interface MachineProfessionalInspectionDetails {
  machineId: string;
  machineName: string;
  type: string;
  visualChecks: VisualCheckpoints;
  remarks: string;
  overallStatus: VisualInspectionStatus;
}

export interface MachineWeeklyInspection {
  id?: string;
  weekEnding: string; // YYYY-WW or Date Range
  inspectionDate: string;
  machines: MachineProfessionalInspectionDetails[];
  supervisorName: string;
  supervisorId: string;
  maintenanceRecommendations?: string;
  createdAt: any;
}

export interface MaintenanceRecord {
  id?: string;
  machineName: string;
  inspectionId: string;
  issueDetails: string;
  repairDate?: string;
  repairDetails?: string;
  cost?: number;
  vendor?: string;
  nextMaintenanceDate?: string;
  status: 'pending' | 'in_progress' | 'completed';
  createdAt: any;
}

export enum SupervisorCheckStatus {
  CLEAN = "clean",
  NEEDS_ATTENTION = "needs_attention",
  NOT_CLEAN = "not_clean",
  IN_PROGRESS = "in_progress",
  ISSUE_FIXED = "issue_fixed",
}

export interface SupervisorCheck {
  id?: string;
  areaType: string;
  zone?: string;
  areaKey?: string;
  location: string;
  businessDate?: string;
  status: SupervisorCheckStatus;
  complaint?: string;
  remarks: string;
  notes?: string;
  actionTaken?: string;
  cleanerInCharge?: string;
  isSpotCheck?: boolean;
  qualityChecklist?: {
    cleaningQuality: boolean;
    floor: boolean;
    glass: boolean;
    dust: boolean;
    waste: boolean;
    toilets: boolean;
    safety: boolean;
    customerRequirements: boolean;
  };
  photos?: string[];
  createdAt: any;
  updatedAt?: any;
  supervisorName: string;
  supervisorId: string;
}

export enum MachineCondition {
  GOOD = "good",
  NEED_ATTENTION = "need_attention",
  UNSAFE = "unsafe",
}

export interface Machine {
  id: string;
  name: string;
  type: string;
  serialNumber?: string;
  lastCondition: MachineCondition;
  lastCheckedAt?: any;
  isActive?: boolean;
}

export enum MaintenanceType {
  PREVENTIVE = "preventive",
  REPAIR = "repair",
  INSPECTION = "inspection",
  OIL_CHANGE = "oil_change",
}

export interface MachineMaintenance {
  id: string;
  machineId: string;
  machineName: string;
  type: MaintenanceType;
  frequency: TaskFrequency;
  nextDueDate: any;
  assignedTechnician: string;
  status: TaskStatus;
  cost?: number;
  lastPerformedAt?: any;
  notes?: string;
  createdAt: any;
}

export interface MachineCheck {
  id: string;
  machineId: string;
  machineName: string;
  condition: MachineCondition;
  issues: string;
  repairNeeded: boolean;
  checkedAt: any;
  supervisorName?: string;
}

export interface Staff {
  id: string;
  name: string;
  employeeId?: string;
  preferredName?: string;
  gender?: 'Male' | 'Female';
  position?: string;
  positionDetail?: string;
  employmentType?: string;
  status?: 'ACTIVE' | 'INACTIVE' | 'ON LEAVE' | 'BUFFER' | 'RESIGNED' | 'TRANSFERRED';
  joinDate?: string;
  lastWorkingDate?: string;
  department?: string;
  company?: string;
  workLocation?: string;
  contactNumber?: string;
  emergencyContact?: string;
  accessCardNumber?: string;
  photo?: string;
  remarks?: string;
  standardArea?: string;
  isFemale?: boolean;
  isBuffer?: boolean;
  isHelper?: boolean;
  isActive: boolean;
  isArchived?: boolean;
  createdBy?: string;
  updatedBy?: string;
  createdAt: any;
  updatedAt?: any;
}

export type AttendanceItemStatus = 
  | 'present' 
  | 'absent' 
  | 'mc' 
  | 'off' 
  | 'upl' 
  | 'emergency' 
  | 'support_in' 
  | 'support_out' 
  | 'al' 
  | 'rep'
  | 'off_day_ot'
  | 'other_site_ot'
  | 'buffer_support';

export interface WorkerAssignment {
  staffId: string;
  employeeId?: string;
  name: string;
  areas: string[];
  status: AttendanceItemStatus; 
  assignmentType: string;
  destinationSite?: string;
  isOT?: boolean;
  otHours?: string;
  startTime?: string;
  endTime?: string;
  totalHours?: number;
  supportArea?: string;
  supportReason?: string;
  originalOffDate?: string;
  replacementPerson?: string;
  approvedBy?: string;
  remarks?: string;
  isFemale?: boolean;
  isHelper?: boolean;
}

export interface Attendance {
  id: string; // Typically the date string YYYY-MM-DD
  date: string;
  day?: string;
  attendanceDate?: string; // Dedicated attendance business date in Asia/Kuala_Lumpur
  businessDate?: string;   // Single source of truth business date (YYYY-MM-DD)
  male?: number;
  female?: number;
  total?: number;
  short?: number;
  present: number;
  mc: number;
  al?: number;
  rep?: number;
  absent: number;
  upl: number;
  offDay: number;
  offDayOT?: number;
  otherSiteOT?: number;
  bufferSupport?: number;
  emergency: number;
  supportIn: number;
  supportOut: number;
  totalBuffer?: number;
  bufferRemaining?: number;
  unavailableBuffer?: number;
  totalStaff: number;
  workers?: WorkerAssignment[];
  remarks?: string;
  updatedAt: any;
  updatedBy?: string;
  updatedDevice?: string;
  createdAt?: any;
  createdDevice?: string;
}

export interface BufferSupportRecord {
  id?: string;
  employeeId: string;
  employeeName: string;
  supportDate: string;
  supportArea: string;
  originalSite?: string;
  supportReason: string;
  supportIn: string;
  supportOut: string;
  otHours?: number;
  status: 'AVAILABLE' | 'SUPPORTING SITE' | 'OFF' | 'MC' | 'AL' | 'UPL' | 'ABS' | 'COMPLETED';
  remarks?: string;
  approvedBy?: string;
  createdAt?: any;
}

export interface OTRecord {
  id?: string;
  employeeId: string;
  employeeName: string;
  date: string;
  day?: string;
  type: 'OFF_DAY_OT' | 'OTHER_SITE_OT' | 'REGULAR_OT';
  site?: string;
  startTime: string;
  endTime: string;
  totalHours: number;
  reason?: string;
  approvedBy?: string;
  remarks?: string;
  createdAt?: any;
}

export interface ReplacementOffRecord {
  id?: string;
  employeeId: string;
  employeeName: string;
  replacementDate: string;
  originalOffDate: string;
  reason: string;
  replacementPerson?: string;
  approvedBy?: string;
  remarks?: string;
  status: 'APPROVED' | 'PENDING' | 'TAKEN';
  createdAt?: any;
}

export interface WorkAllocationRecord {
  id?: string;
  employeeId: string;
  employeeName: string;
  date: string;
  assignedArea: string;
  role: string;
  startTime: string;
  endTime: string;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CHANGED';
  updatedBy?: string;
  createdAt?: any;
}

export enum RequestStatus {
  PENDING = "pending",
  ASSIGNED = "assigned",
  COMPLETED = "completed",
}

export interface RequestedTask {
  id: string;
  description: string;
  status: RequestStatus;
  assignedTo?: string;
  createdAt: any;
  completedAt?: any;
}

export interface CustomerAttendance {
  id?: string;
  date: string;
  businessDate?: string;
  attendanceDate?: string;
  updatedBy?: string;
  updatedDevice?: 'Mobile' | 'Laptop';
  title: string;
  manpowerCount: string;
  summary: {
    present: number;
    support: number;
    target: number;
    shortage: number;
  };
  workers: {
    name: string;
    area: string;
    status: string;
  }[];
  remarks: string;
  updatedAt: any;
}

export enum AdHocStatus {
  PENDING = "pending",
  IN_PROGRESS = "in_progress",
  COMPLETED = "completed",
  CANCELLED = "cancelled",
}

export type AdHocStatusExtended =
  | 'NEW'
  | 'PENDING'
  | 'APPROVED'
  | 'ASSIGNED'
  | 'IN PROGRESS'
  | 'ON HOLD'
  | 'WAITING FOR CUSTOMER'
  | 'COMPLETED'
  | 'VERIFIED'
  | 'CANCELLED'
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type AdHocCategory =
  | 'Customer Request'
  | 'Management Request'
  | 'Additional Cleaning'
  | 'Deep Cleaning'
  | 'Emergency Cleaning'
  | 'Maintenance Support'
  | 'Special Arrangement'
  | 'Event Support'
  | 'Inspection Finding'
  | 'Other';

export type AdHocPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export interface AdHocAssignedCleaner {
  staffId: string;
  employeeId?: string;
  name: string;
}

export interface AdHocTimelineEntry {
  id: string;
  date: string;
  time: string;
  event:
    | 'Task Created'
    | 'Task Approved'
    | 'Task Assigned'
    | 'Work Started'
    | 'Work Paused'
    | 'Work Resumed'
    | 'Work Completed'
    | 'Customer Verified'
    | 'Status Updated'
    | 'Assignment Updated';
  status?: string;
  note: string;
  performedBy: string;
}

export interface AdHocTask {
  id: string;
  adHocId?: string; // ADH-2026-0001
  requestorName: string;
  requestorDepartment: string;
  customerDepartment?: string;
  taskTitle?: string;
  description: string;
  area: string;
  category?: AdHocCategory | string;
  priority?: AdHocPriority;
  dateRequested: any; // Firestore Timestamp or ISO date string
  requestTime?: string; // HH:mm
  assignedSupervisor?: string;
  assignedCleaners?: AdHocAssignedCleaner[];
  assignedTeam?: string;
  arrangementDetails?: string;
  supportHC: number;
  supportTime: string;
  plannedStartDate?: string;
  plannedStartTime?: string;
  actualStartTime?: string;
  dateCompleted?: any;
  actualCompletionTime?: string;
  actualWorkingHours?: number | string;
  status: AdHocStatus | AdHocStatusExtended;
  customerVerification?: {
    verified: boolean;
    verifiedBy?: string;
    verifiedDate?: string;
    verifiedTime?: string;
    remarks?: string;
  };
  photoEvidence?: string;
  remarks?: string;
  timeline?: AdHocTimelineEntry[];
  isArchived?: boolean;
  createdBy?: string;
  updatedBy?: string;
  createdAt: any;
  updatedAt: any;
}

export enum LogStatus {
  CHECKED_OUT = "checked_out",
  RETURNED = "returned",
}

export interface LogbookMachine {
  id: string;
  name: string;
  nameBn: string; // Bangla name
  serialNumber: string;
  category: string;
  isActive: boolean;
  lastWorkerName?: string;
  status: 'available' | 'in_use' | 'maintenance';
  createdAt: any;
}

export interface LogbookWorker {
  id: string;
  name: string;
  nameBn?: string;
  isActive: boolean;
  createdAt: any;
}

export interface MachineLog {
  id: string;
  machineId: string;
  machineName: string;
  machineSerialNumber?: string;
  workerName: string;
  workerId: string;
  
  // Checkout Data
  timeOut: any;
  checkoutChecklist: { [key: string]: boolean };
  checkoutRemarks: string;
  checkoutSignature: string;
  checkoutNewDamage?: boolean;
  checkoutDamageDescription?: string;

  // Return Data
  timeIn?: any;
  returnChecklist?: { [key: string]: boolean };
  returnRemarks?: string;
  returnSignature?: string;
  returnNewDamage?: boolean;
  returnDamageDescription?: string;
  
  status: LogStatus;
  createdAt: any;
}

export interface SystemConfig {
  supervisorName: string;
  supervisorDesignation: string;
  companyName: string;
  siteName: string;
  logo: string;
  reportHeader: string;
  areas: string[];
  departments: string[];
  targetPax: number;
  complaintList: string[];
  reportSettings: {
    showStaffSummary: boolean;
    showMachineStatus: boolean;
    showAreaChecks: boolean;
    showComplaints: boolean;
  };
  signature?: {
    enabled: boolean;
    image: string;
    name: string;
    designation: string;
  };
}

export interface VisualCheckItemResult {
  item: string;
  status: 'OK' | 'NOT OK' | 'N/A';
  remarks?: string;
  photo?: string;
}

export type OverallInspectionStatus = 'PASS' | 'ATTENTION' | 'FAIL';

export interface VisualMachineInspectionRecord {
  id?: string;
  inspectionId: string;
  machineId: string;
  machineName: string;
  machineType?: string;
  serialNumber?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  inspector: string; // Default MD JOY HOSSEN
  inspectorId?: string;
  signature?: string;
  items: VisualCheckItemResult[];
  overallStatus: OverallInspectionStatus;
  remarks?: string;
  photos?: string[];
  createdAt: any;
  updatedAt: any;
  createdDevice?: string;
  updatedDevice?: string;
}

export type AccessCardStatus = 
  | 'ACTIVE' 
  | 'NOT ASSIGNED' 
  | 'LOST' 
  | 'DAMAGED' 
  | 'RETURNED' 
  | 'EXPIRED' 
  | 'SUSPENDED' 
  | 'DEACTIVATED' 
  | 'BLOCKED' 
  | 'INACTIVE';

export interface AccessCardHistoryEvent {
  id: string;
  date: string;
  action: 'ISSUED' | 'TRANSFERRED' | 'SUSPENDED' | 'LOST' | 'DAMAGED' | 'RETURNED' | 'REISSUED';
  employeeId?: string;
  employeeName?: string;
  performedBy?: string;
  remarks?: string;
}

export interface AccessCard {
  id: string; // Document ID
  accessCardId?: string; // Access Card ID
  staffId: string; // Employee / Worker ID
  workerId?: string; // Employee / Worker ID alias
  name: string; // Name
  employeeNumber?: string; // Employee Number if available
  department: string; // Department / Company
  company?: string; // Company
  position?: string; // Position / Designation
  cardNumber?: string; // Access Card Number
  accessAreas: string[];
  status: AccessCardStatus;
  issueDate?: string; // Issue Date
  expiryDate?: string; // Expiry Date
  returnDate?: string; // Return Date
  cardType?: string; // e.g. RFID, Magnetic, NFC
  accessLevel?: string; // e.g. General, High Security, All Areas
  photo?: string;
  remarks?: string; // Remarks
  site: string;
  accessType: string;
  supervisor: string;
  history?: AccessCardHistoryEvent[];
  createdBy?: string;
  updatedBy?: string;
  createdDevice?: string;
  updatedDevice?: string;
  createdAt: any;
  updatedAt: any;
}

export type ClientIssueCategory =
  | 'Toilet'
  | 'Plumbing'
  | 'Electrical'
  | 'Air Conditioner'
  | 'Furniture'
  | 'Building'
  | 'Safety Hazard'
  | 'Cleaning Equipment'
  | 'Housekeeping'
  | 'Water Leakage'
  | 'Others';

export type ClientIssuePriority = 'Low' | 'Medium' | 'High';

export type ClientIssueStatus = 'Reported' | 'Acknowledged' | 'Under Review' | 'Completed';

export type ClientIssueReminderFreq = 'No Reminder' | '1 Day' | '3 Days' | '7 Days' | 'Custom';

export type ActionRequiredType =
  | 'Facilities Inspection Required'
  | 'Repair Required'
  | 'Replacement Required'
  | 'Vendor Support Required'
  | 'Monitoring Required';

export interface ClientIssuePhoto {
  id: string;
  type: 'Before' | 'Additional';
  url: string;
  caption?: string;
  timestamp: string;
}

export interface ClientIssueTimelineItem {
  id: string;
  date: string;
  time: string;
  updatedBy: string;
  statusFrom?: string;
  statusTo?: string;
  remarks?: string;
}

export interface ClientIssueReport {
  id: string;
  reportId: string; // e.g. CIR-2026-0001
  date: string;
  time: string;
  reportedBy: string; // Default: MD JOY HOSSEN
  company: string; // Default: Nettoyage Station
  site: string; // e.g. MKS Instrument
  area: string; // Location / Area
  category: ClientIssueCategory;
  priority: ClientIssuePriority;
  issueTitle: string;
  issueDescription: string;
  
  photos: ClientIssuePhoto[];
  driveLink?: string; // Google Drive Link (Optional)

  // Reported To Facilities Team
  reportedToPIC?: string;
  reportedToDept?: string;

  status: ClientIssueStatus;

  // Actions Required (Checkboxes)
  actionsRequired: ActionRequiredType[];

  // Facilities Team Remarks
  facilitiesRemarks?: string;

  // Follow-up & Reminders
  reminderFrequency: ClientIssueReminderFreq;
  customReminderDays?: number;

  // Signatures / Declarations
  supervisorName?: string;
  supervisorSignature?: string;

  clientAckName?: string;
  clientAckDept?: string;
  clientAckSignature?: string;
  clientAckDate?: string;

  timeline: ClientIssueTimelineItem[];

  createdAt: any;
  updatedAt: any;
  createdBy?: string;
}

export interface ClientIssueSettings {
  categories: string[];
  priorities: string[];
  reminderOptions: string[];
  companyName: string;
  siteName: string;
  supervisorName: string;
  supervisorDesignation: string;
  supervisorSignature?: string;
  companyLogoUrl?: string;
}

export type WorkerNoteCategory =
  | 'Reminder'
  | 'Warning'
  | 'Training'
  | 'Performance'
  | 'Good Job'
  | 'Attendance'
  | 'Safety'
  | 'Cleaning Quality'
  | 'Machine Handling'
  | 'Others';

export type WorkerNotePriority = 'Low' | 'Medium' | 'High';

export type WorkerNoteStatus = 'Open' | 'Closed' | 'Worker Acknowledged';

export interface WorkerNote {
  id: string;
  noteId: string;
  workerName: string;
  employeeId?: string;
  department?: string;
  date: string;
  time: string;
  category: WorkerNoteCategory;
  priority: WorkerNotePriority;
  notes: string;
  photos?: string[];
  supervisorName: string;
  supervisorSignature?: string;
  status: WorkerNoteStatus;
  workerSignature?: string;
  workerAckDate?: string;
  createdAt?: any;
  updatedAt?: any;
}

// ==========================================
// 1. CUSTOMER FEEDBACK & COMPLAINTS
// ==========================================
export type FeedbackType =
  | 'Complaint'
  | 'Positive Feedback'
  | 'Cleaning Quality'
  | 'Toilet Complaint'
  | 'Manpower'
  | 'Behaviour'
  | 'Safety'
  | 'Machine'
  | 'Chemical'
  | 'Service Delay'
  | 'Other';

export type FeedbackSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type FeedbackStatus =
  | 'NEW'
  | 'OPEN'
  | 'IN PROGRESS'
  | 'FOLLOW-UP'
  | 'RESOLVED'
  | 'CLOSED';

export interface CustomerFeedback {
  id: string;
  feedbackId: string; // FB-2026-0001
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  source: string; // Customer, Management, Cleaner, Supervisor, Floor Walk, Other
  customerDept: string;
  areaLocation: string;
  feedbackType: FeedbackType;
  description: string;
  severity: FeedbackSeverity;
  reportedBy: string;
  assignedCleanerId?: string;
  assignedCleanerName?: string;
  investigationStatus?: 'Pending Investigation' | 'Verified Valid' | 'Inconclusive' | 'Unsubstantiated' | 'Training Required';
  immediateAction?: string;
  rootCause?: string;
  correctiveAction?: string;
  preventiveAction?: string;
  followUpDate?: string;
  status: FeedbackStatus;
  supervisorNotes?: string;
  attachmentRef?: string;
  customerConfirmation?: string;
  closureDate?: string;
  isArchived?: boolean;
  createdAt: any;
  updatedAt: any;
}

// ==========================================
// 2. SYSTEM IMPROVEMENT / CONTINUOUS IMPROVEMENT
// ==========================================
export type ImprovementStatus =
  | 'IDEA'
  | 'REVIEWING'
  | 'APPROVED'
  | 'IN PROGRESS'
  | 'IMPLEMENTED'
  | 'REJECTED';

export interface SystemImprovement {
  id: string;
  improvementId: string; // IMP-2026-0001
  date: string;
  source: string;
  area: string;
  currentProblem: string;
  suggestedImprovement: string;
  reason: string;
  expectedBenefit: string;
  actionRequired: string;
  responsiblePerson: string;
  targetDate: string;
  status: ImprovementStatus;
  result?: string;
  supervisorNotes?: string;
  isArchived?: boolean;
  createdAt: any;
  updatedAt: any;
}

// ==========================================
// 3. CLEANER TRAINING MANAGEMENT
// ==========================================
export interface TrainingTopic {
  id: string;
  code?: string;
  title: string;
  category: string;
  description?: string;
  durationMinutes?: number;
  isArchived?: boolean;
  createdAt: any;
}

export type TrainingRecordStatus = 'Scheduled' | 'Completed' | 'Postponed' | 'Cancelled';

export interface TrainingParticipant {
  staffId: string;
  staffName: string;
  employeeId?: string;
  signed?: boolean;
  score?: string;
  remarks?: string;
}

export interface TrainingRecord {
  id: string;
  trainingId: string; // TRN-2026-0001
  trainingDate: string; // YYYY-MM-DD
  trainingTime?: string;
  trainingTopic: string;
  trainer: string; // e.g. MD JOY HOSSEN
  location: string;
  trainingType: 'Classroom' | 'Hands-on / On-Job' | 'Refresher' | 'Safety Briefing' | 'Toolbox Meeting';
  trainingNotes?: string;
  workerAttendance: TrainingParticipant[];
  supervisorSignature?: string;
  supervisorName?: string;
  nextTrainingDate?: string;
  status: TrainingRecordStatus;
  remarks?: string;
  attachmentRef?: string;
  isArchived?: boolean;
  createdAt: any;
  updatedAt: any;
}

// ==========================================
// 4. SERVICE ISSUE / DAMAGE TRACKER
// ==========================================
export type ServiceIssueType =
  | 'Broken item'
  | 'Damaged equipment'
  | 'Cleaning issue'
  | 'Facility issue'
  | 'Chemical issue'
  | 'Machine issue'
  | 'Safety issue'
  | 'Customer complaint'
  | 'Other';

export interface ServiceIssue {
  id: string;
  issueId: string; // ISS-2026-0001
  date: string;
  time?: string;
  area: string;
  category: ServiceIssueType | string;
  description: string;
  reportedBy: string;
  responsibleTeam: string;
  actionTaken?: string;
  status: 'Reported' | 'In Progress' | 'Pending Parts/Vendor' | 'Resolved' | 'Closed';
  followUpDate?: string;
  closureDate?: string;
  notes?: string;
  isArchived?: boolean;
  createdAt: any;
  updatedAt: any;
}

// ==========================================
// 5. AUDIT LOG TRACKER
// ==========================================
export interface SystemAuditLog {
  id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'ARCHIVE' | 'RESTORE' | 'STATUS_CHANGE';
  entity: 'Feedback' | 'Improvement' | 'Training' | 'Task' | 'Machine' | 'Issue' | 'Attendance' | 'Settings' | 'Request';
  entityId: string;
  entityName?: string;
  performedBy: string;
  changes?: Record<string, { from: any; to: any }>;
  notes?: string;
  timestamp: any;
}

// ==========================================
// 6. OPERATIONAL REQUEST MANAGEMENT
// ==========================================
export type RequestType =
  | 'PRODUCT / CONSUMABLE'
  | 'PURCHASE / ORDER'
  | 'MAINTENANCE'
  | 'ELECTRICAL'
  | 'PLUMBING'
  | 'MACHINE / EQUIPMENT'
  | 'REPAIR'
  | 'REPLACEMENT'
  | 'PPE'
  | 'MANPOWER'
  | 'FACILITIES'
  | 'IT'
  | 'CUSTOMER REQUEST'
  | 'APPROVAL'
  | 'OTHER';

export type RequestPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type RequestDepartment =
  | 'MANAGEMENT'
  | 'FACILITIES'
  | 'MAINTENANCE'
  | 'PURCHASING'
  | 'CUSTOMER'
  | 'IT'
  | 'HR'
  | 'OTHER';

export type OperationalRequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING'
  | 'ACKNOWLEDGED'
  | 'IN PROGRESS'
  | 'WAITING FOR APPROVAL'
  | 'WAITING FOR PURCHASE'
  | 'WAITING FOR PART'
  | 'WAITING FOR CONTRACTOR'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'OVERDUE';

export interface RequestFollowUp {
  id: string;
  followUpNumber: number;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  note: string;
  recordedBy: string;
  nextFollowUpDate?: string;
  nextFollowUpTime?: string;
  createdAt: any;
}

export interface OperationalRequest {
  id: string; // docId
  requestId: string; // REQ-2026-0001
  requestDate: string; // YYYY-MM-DD
  requestorName: string;
  requestorDepartment: string;
  requestType: RequestType;
  title: string;
  description: string;
  location: string;
  priority: RequestPriority;
  itemOrWork: string;
  quantity?: number | string;
  unit?: string;
  estimatedCost?: string | number;
  requiredByDate?: string;
  assignedDepartment: RequestDepartment;
  assignedPerson?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  remarks?: string;
  status: OperationalRequestStatus;

  // Follow-up tracking
  latestFollowUpDate?: string;
  latestFollowUpTime?: string;
  nextFollowUpDate?: string;
  nextFollowUpTime?: string;
  reminderNote?: string;
  followUps: RequestFollowUp[];

  // Resolution info
  completedDate?: string;
  completedBy?: string;
  completionNotes?: string;

  createdAt?: any;
  updatedAt?: any;
  businessDate?: string;
  createdDevice?: string;
  updatedDevice?: string;
}

/* =========================================================================
   CUSTOMER COMPLAINT TRACKING
   ========================================================================= */

export type ComplaintStatus =
  | 'NEW'
  | 'INVESTIGATING'
  | 'ACTION REQUIRED'
  | 'IN PROGRESS'
  | 'WAITING FOR VERIFICATION'
  | 'RESOLVED'
  | 'CLOSED'
  | 'ESCALATED';

export type ComplaintSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ComplaintTimelineEntry {
  id: string;
  action: string;
  details: string;
  performedBy: string;
  timestamp: string;
}

export interface CustomerComplaint {
  id: string;
  complaintId: string; // CMP-2026-XXXX
  date: string; // YYYY-MM-DD
  time?: string;
  customerName: string;
  customerDepartment: string;
  areaLocation: string;
  category: string;
  severity: ComplaintSeverity;
  title: string;
  description: string;
  relatedEmployeeId?: string;
  relatedEmployeeName?: string;
  assignedSupervisor: string;
  rootCause?: string;
  immediateAction?: string;
  correctiveAction?: string;
  preventiveAction?: string;
  dueDate?: string;
  resolvedDate?: string;
  verifiedByCustomer?: boolean;
  customerSignOffName?: string;
  evidencePhoto?: string;
  status: ComplaintStatus;
  timeline?: ComplaintTimelineEntry[];
  isArchived?: boolean;
  createdAt?: any;
  updatedAt?: any;
  createdBy?: string;
  updatedBy?: string;
  businessDate?: string;
}

/* =========================================================================
   REMINDER CENTER & PUSH NOTIFICATION ENGINE (FCM + iOS PWA)
   ========================================================================= */

export type ReminderCategory =
  | 'DAILY_TASK'
  | 'TASK_OVERDUE'
  | 'WEEKLY_PERIODIC_TASK'
  | 'MONTHLY_TASK'
  | 'AD_HOC_TASK'
  | 'CUSTOMER_COMPLAINT'
  | 'REQUEST_MANAGEMENT'
  | 'FOLLOW_UP'
  | 'INSPECTION'
  | 'INVENTORY_LOW_STOCK'
  | 'ATTENDANCE'
  | 'TRAINING'
  | 'AUDIT_REVIEW'
  | 'CORRECTIVE_ACTION'
  | 'CUSTOM_SUPERVISOR';

export type ReminderTimingOption =
  | 'AT_TIME'
  | '15_MIN_BEFORE'
  | '30_MIN_BEFORE'
  | '1_HOUR_BEFORE'
  | '1_DAY_BEFORE'
  | 'DAILY_CHECK'
  | 'CUSTOM';

export type ReminderRepeatOption = 'ONCE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type ReminderChannel = 'PUSH' | 'IN_APP' | 'BOTH';

export interface ReminderRecord {
  id: string;
  reminderId: string; // REM-2026-XXXX
  title: string;
  message: string;
  category: ReminderCategory;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:mm (24h MYT)
  timingOption: ReminderTimingOption;
  customOffsetMinutes?: number;
  repeatOption: ReminderRepeatOption;
  channel: ReminderChannel;
  relatedModule?: string;
  relatedRecordId?: string;
  relatedRoute?: string;
  assignedTo?: string;
  isActive: boolean;
  isCompleted: boolean;
  completedAt?: string;
  snoozedUntil?: string;
  lastTriggeredDate?: string;
  lastTriggeredAt?: any;
  dedupeKey?: string;
  createdBy?: string;
  createdByUid?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface PushDeviceRecord {
  id: string;
  uid: string;
  email?: string;
  displayName?: string;
  token: string;
  deviceName: string;
  deviceType: 'Mobile' | 'Laptop' | 'Tablet' | 'Desktop' | string;
  platform: string;
  userAgent?: string;
  isStandalonePwa?: boolean;
  isActive: boolean;
  lastSeenAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface NotificationDeliveryLog {
  id: string;
  reminderId?: string;
  dedupeKey: string;
  title: string;
  body: string;
  category: ReminderCategory | string;
  targetRoute?: string;
  status: 'SENT' | 'PARTIAL' | 'FAILED' | 'CONFIG_MISSING' | 'SKIPPED_QUIET_HOURS' | 'DUPLICATE_PREVENTED';
  sentCount: number;
  failedCount: number;
  errorMessage?: string;
  missingConfig?: string[];
  deliveredAt?: any;
  createdDate?: string;
  createdTime?: string;
}

export interface NotificationSettingsConfig {
  id: string;
  uid: string;
  pushEnabled: boolean;
  inAppSoundEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:mm e.g. '22:00'
  quietHoursEnd: string; // HH:mm e.g. '06:30'
  dailySummaryEnabled?: boolean;
  dailySummaryTime?: string; // HH:mm e.g. '08:00'
  lastDailySummaryDate?: string;
  enabledCategories: Record<ReminderCategory, boolean>;
  updatedAt?: any;
}

/* =========================================================================
   CLIENT REPORT CENTER (UNIFIED 10-SECTION OPERATIONAL PERFORMANCE REPORT)
   ========================================================================= */

export type ClientReportType = 'Daily' | 'Weekly' | 'Monthly' | 'Custom';

export interface ClientReportRecord {
  id: string;
  reportNumber: string; // CRC-2026-XXXX
  reportType: ClientReportType;
  version: number;
  parentReportId?: string;
  siteName: string;
  departmentFilter: string;
  startDate: string;
  endDate: string;
  preparedBy: string;
  status: 'DRAFT' | 'FINALIZED';
  executiveSummary: string;
  supervisorRemarks?: string;
  customerSignOffName?: string;
  customerVerified?: boolean;
  sections: {
    attendance: {
      presentTotal: number;
      targetTotal: number;
      attendanceRate: number;
      mcCount: number;
      absentCount: number;
      bufferSupportCount: number;
      rows: Array<{ date: string; present: number; target: number; mc: number; absent: number; support: number }>;
    };
    inventory: {
      totalItemsTracked: number;
      requestsCount: number;
      fulfilledCount: number;
      lowStockAlerts: number;
      rows: Array<{ item: string; category: string; quantity: string; status: string; remarks: string }>;
    };
    visualMachineInspection: {
      totalInspections: number;
      goodCount: number;
      attentionCount: number;
      unsafeCount: number;
      rows: Array<{ date: string; machine: string; condition: string; inspector: string; remarks: string }>;
    };
    dailyTasks: {
      totalScheduled: number;
      completed: number;
      verified: number;
      overdue: number;
      completionRate: number;
      rows: Array<{ area: string; scheduled: number; completed: number; rate: string }>;
    };
    adHocTasks: {
      total: number;
      completed: number;
      pending: number;
      totalSupportHours: number;
      rows: Array<{ id: string; title: string; area: string; requestor: string; status: string; completedDate: string }>;
    };
    periodicTasks: {
      total: number;
      completed: number;
      pending: number;
      rows: Array<{ taskName: string; area: string; frequency: string; dueDate: string; status: string }>;
    };
    nextWeekPlan: {
      rows: Array<{ taskName: string; area: string; frequency: string; plannedDate: string; assignedTo: string }>;
    };
    complaintsAndIssues: {
      totalComplaints: number;
      resolvedComplaints: number;
      openComplaints: number;
      totalClientIssues: number;
      resolvedIssues: number;
      rows: Array<{ refId: string; type: string; area: string; description: string; severity: string; status: string }>;
    };
    requestManagement: {
      total: number;
      completed: number;
      pending: number;
      rows: Array<{ reqId: string; title: string; department: string; priority: string; status: string }>;
    };
    correctiveActionsAndTraining: {
      trainingSessions: number;
      cleanersTrained: number;
      kaizenIdeas: number;
      kaizenImplemented: number;
      rows: Array<{ type: string; date: string; topicOrProblem: string; picOrTrainer: string; status: string }>;
    };
  };
  createdAt?: any;
  updatedAt?: any;
  finalizedAt?: string;
}






