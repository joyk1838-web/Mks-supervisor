export interface LeaveEmployee {
  id: string;
  employeeName: string;
  employeeNumber: string;
  department: string;
  site: string;
  designation: string;
  nricPassport: string;
  contactNumber: string;
  dateJoined: string;
  leaveEntitlement: number;
  balanceBF: number;
  cumulativeLeaveTaken: number;
  totalLeave: number;
  balanceOfLeave: number;
  createdAt?: string;
  updatedAt?: any;
}

export type LeaveType = 
  | 'Annual Leave'
  | 'Emergency Leave'
  | 'Compassionate Leave'
  | 'Special Leave'
  | 'Unpaid Leave'
  | 'Medical Leave';

export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected';

export interface LeaveApplication {
  id: string;
  applicationNumber?: string;
  date: string; // Date form submitted/created (e.g. DD-MM-YYYY)
  contactNumber: string;
  employeeName: string;
  employeeNumber: string;
  departmentSite: string;
  designation: string;
  nricPassport: string;
  dateJoined: string;
  
  leaveAppliedFrom: string; // DD-MM-YY or YYYY-MM-DD
  leaveAppliedTo: string;   // DD-MM-YY or YYYY-MM-DD
  numberOfDays: string;     // e.g. "1 Day"
  reasonOfLeave: string;
  
  leaveType: LeaveType;
  
  // Leave Balances
  balanceBF: string;
  leaveEntitlement: string;
  totalLeave: string;
  cumulativeLeaveTaken: string; // "Cummulative Leave Taken"
  currentLeaveApplied: string;
  balanceOfLeave: string;
  
  // Applicant Signature
  applicantSignature: string; // Base64 data URL
  
  // Supervisor Approval / Internal Use Only
  status: LeaveStatus;
  supervisorName?: string;
  supervisorDesignation?: string;
  approvalDate?: string;
  supervisorSignature?: string; // Base64 data URL
  rejectionReason?: string;
  supervisorComments?: string;
  
  createdAt: string;
  updatedAt?: any;
}

export interface LeaveSettings {
  companyLogo: string;
  companyName: string;
  supervisorName: string;
  supervisorDesignation: string;
  approvalSignature: string;
  leaveTypes: string[];
  versionText: string; // "Version 8/Jul/22"
}
