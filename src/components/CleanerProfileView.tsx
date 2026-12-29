import React from 'react';
import EmployeeManagementView from './EmployeeManagementView';

interface CleanerProfileViewProps {
  initialStaffId?: string;
  initialProfileTab?: 'PROFILE' | 'ATTENDANCE' | 'ALLOCATION' | 'BUFFER' | 'OT' | 'LEAVE' | 'CARD' | 'TRAINING' | 'TASKS' | 'MACHINES' | 'REMARKS' | 'COMPLAINTS';
  onNavigateToComplaints?: (employeeName?: string) => void;
  onNavigateToAttendance?: () => void;
  onNavigateToAccessCards?: () => void;
}

export default function CleanerProfileView({
  initialStaffId,
  initialProfileTab,
  onNavigateToComplaints,
  onNavigateToAttendance,
  onNavigateToAccessCards
}: CleanerProfileViewProps) {
  return (
    <EmployeeManagementView
      initialStaffId={initialStaffId}
      initialProfileTab={initialProfileTab}
      onNavigateToComplaints={onNavigateToComplaints}
      onNavigateToAttendance={onNavigateToAttendance}
      onNavigateToAccessCards={onNavigateToAccessCards}
    />
  );
}
