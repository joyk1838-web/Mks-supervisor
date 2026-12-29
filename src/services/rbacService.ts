import { User } from 'firebase/auth';
import { PortalKey, UserAccessProfile, UserRole } from '../types/enterprise';
import {
  subscribeToCollection,
  saveDocumentVerified,
  serverTimestamp
} from './db';

export const SYSTEM_OWNER_EMAIL = 'joyk1838@gmail.com';

export interface RoleDefinition {
  role: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  allowedPortals: PortalKey[];
  defaultPortal: PortalKey;
  defaultRoute: string;
  canViewInternalData: boolean;
  canViewEmployeePrivateContacts: boolean;
  canManageUsersAndRoles: boolean;
  canConfigureIsoMaster: boolean;
  canApproveInternalActions: boolean;
}

export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  HEAD_OF_DEPARTMENT: {
    role: 'HEAD_OF_DEPARTMENT',
    label: 'Head of Department',
    shortLabel: 'HOD (Raymond Yeap)',
    description: 'Company-wide management visibility across all portals, approvals, ISO master config & role governance.',
    allowedPortals: ['CLIENT', 'INTERNAL', 'SUPERVISOR'],
    defaultPortal: 'INTERNAL',
    defaultRoute: '/',
    canViewInternalData: true,
    canViewEmployeePrivateContacts: true,
    canManageUsersAndRoles: true,
    canConfigureIsoMaster: true,
    canApproveInternalActions: true
  },
  OPERATION_EXECUTIVE: {
    role: 'OPERATION_EXECUTIVE',
    label: 'Operation Executive',
    shortLabel: 'Operation Executive (Muhd Sufyan)',
    description: 'Internal operational issues, manpower planning, worker follow-ups, inventory & client oversight.',
    allowedPortals: ['CLIENT', 'INTERNAL', 'SUPERVISOR'],
    defaultPortal: 'INTERNAL',
    defaultRoute: '/internal-issues',
    canViewInternalData: true,
    canViewEmployeePrivateContacts: true,
    canManageUsersAndRoles: false,
    canConfigureIsoMaster: true,
    canApproveInternalActions: true
  },
  SITE_SUPERVISOR: {
    role: 'SITE_SUPERVISOR',
    label: 'Site Supervisor',
    shortLabel: 'Site Supervisor (MD Joy Hossen)',
    description: 'Daily, weekly and monthly site operations, inspections, attendance, reporting & internal follow-ups.',
    allowedPortals: ['CLIENT', 'INTERNAL', 'SUPERVISOR'],
    defaultPortal: 'SUPERVISOR',
    defaultRoute: '/',
    canViewInternalData: true,
    canViewEmployeePrivateContacts: true,
    canManageUsersAndRoles: true,
    canConfigureIsoMaster: true,
    canApproveInternalActions: true
  },
  CLEANER: {
    role: 'CLEANER',
    label: 'Cleaner / Worker',
    shortLabel: 'Cleaner',
    description: 'Worker Task Portal, QR Machine Logbook, own attendance summary & assigned training.',
    allowedPortals: ['SUPERVISOR'],
    defaultPortal: 'SUPERVISOR',
    defaultRoute: '/worker-tasks',
    canViewInternalData: false,
    canViewEmployeePrivateContacts: false,
    canManageUsersAndRoles: false,
    canConfigureIsoMaster: false,
    canApproveInternalActions: false
  },
  CLIENT: {
    role: 'CLIENT',
    label: 'Client / Customer (MKS)',
    shortLabel: 'Client (MKS)',
    description: 'Authorized Client Management portal: inspections, daily/weekly reports, attendance summary, feedback & requests.',
    allowedPortals: ['CLIENT'],
    defaultPortal: 'CLIENT',
    defaultRoute: '/client-dashboard',
    canViewInternalData: false,
    canViewEmployeePrivateContacts: false,
    canManageUsersAndRoles: false,
    canConfigureIsoMaster: false,
    canApproveInternalActions: false
  }
};

const CLEANER_ALLOWED_ROUTES = new Set([
  '/worker-tasks',
  '/worker-logbook',
  '/training',
  '/customer-attendance-view'
]);

const CLIENT_ALLOWED_ROUTES = new Set([
  '/client-dashboard',
  '/supervisor-check',
  '/area-inspection',
  '/daily-cleaning-activity',
  '/customer-attendance',
  '/feedback',
  '/complaints',
  '/ad-hoq',
  '/request-management',
  '/tasks',
  '/monthly-work-plan',
  '/toilet-inspection',
  '/client-issue-report',
  '/maintenance',
  '/customer-weekly-report',
  '/visual-machine-inspection',
  '/machine-weekly',
  '/service-card',
  '/client-meetings',
  '/client-report-center',
  '/reports',
  '/master-calendar'
]);

export function resolveDefaultRoleForEmail(email?: string | null): UserRole {
  const norm = (email || '').trim().toLowerCase();
  if (!norm || norm === SYSTEM_OWNER_EMAIL) return 'SITE_SUPERVISOR';
  return 'SITE_SUPERVISOR';
}

export function resolveUserRole(
  user: User | null,
  accessProfiles: UserAccessProfile[],
  previewRoleOverride?: UserRole | null
): {
  actualRole: UserRole;
  effectiveRole: UserRole;
  definition: RoleDefinition;
  isSystemOwner: boolean;
  canSwitchPreviewRole: boolean;
} {
  const email = (user?.email || '').trim().toLowerCase();
  const isOwner = email === SYSTEM_OWNER_EMAIL;
  const matched = accessProfiles.find(
    p => p.isActive !== false && !p.isArchived && ((user?.uid && p.uid === user.uid) || (email && p.email.toLowerCase() === email))
  );

  const actualRole: UserRole = matched?.role || resolveDefaultRoleForEmail(email);
  const canSwitchPreviewRole =
    isOwner || actualRole === 'HEAD_OF_DEPARTMENT' || actualRole === 'SITE_SUPERVISOR';

  const effectiveRole: UserRole =
    canSwitchPreviewRole && previewRoleOverride ? previewRoleOverride : actualRole;

  return {
    actualRole,
    effectiveRole,
    definition: ROLE_DEFINITIONS[effectiveRole],
    isSystemOwner: isOwner,
    canSwitchPreviewRole
  };
}

export function isRouteAllowedForRole(route: string, role: UserRole): boolean {
  if (role === 'HEAD_OF_DEPARTMENT' || role === 'OPERATION_EXECUTIVE' || role === 'SITE_SUPERVISOR') {
    return true;
  }
  if (role === 'CLEANER') {
    return CLEANER_ALLOWED_ROUTES.has(route);
  }
  if (role === 'CLIENT') {
    return CLIENT_ALLOWED_ROUTES.has(route);
  }
  return false;
}

export function subscribeToUserAccessProfiles(callback: (profiles: UserAccessProfile[]) => void) {
  return subscribeToCollection('userRoles', (data) => {
    callback((data as UserAccessProfile[]).filter(p => !p.isArchived));
  });
}

export async function saveUserAccessProfile(
  input: Omit<UserAccessProfile, 'id'> & { id?: string },
  actorName: string
): Promise<string> {
  const cleanEmail = input.email.trim().toLowerCase();
  const docId = input.id || `ROLE_${cleanEmail.replace(/[^a-z0-9]/g, '_')}`;
  const res = await saveDocumentVerified(
    'userRoles',
    docId,
    {
      uid: input.uid || '',
      email: cleanEmail,
      displayName: input.displayName.trim() || cleanEmail,
      role: input.role,
      assignedStaffId: input.assignedStaffId || '',
      department: input.department || '',
      isActive: input.isActive !== false,
      isArchived: Boolean(input.isArchived),
      createdBy: input.createdBy || actorName,
      updatedBy: actorName,
      createdAt: input.createdAt || serverTimestamp()
    },
    {
      module: 'RBAC Access Control',
      action: 'UPDATE',
      user: actorName,
      details: `Assigned role ${input.role} to ${cleanEmail}`
    }
  );
  return res.id;
}
