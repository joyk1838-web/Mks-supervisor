import {
  Home,
  Users,
  CheckSquare,
  Wrench,
  BarChart3,
  Grid,
  FileText,
  NotebookPen,
  FileSignature,
  Monitor,
  CreditCard,
  ClipboardCheck,
  ShieldCheck,
  CheckCircle2,
  CalendarDays,
  Settings,
  QrCode,
  MessageSquare,
  Lightbulb,
  GraduationCap,
  UserCheck,
  FileBarChart,
  ClipboardList,
  Bell,
  Layers,
  ShieldAlert,
  MapPin,
  Calendar,
  Package,
  Building2,
  Briefcase,
  Presentation,
  Camera,
  FolderCheck,
  Phone
} from 'lucide-react';
import { PortalKey, UserRole } from '../types/enterprise';

export interface PortalDefinition {
  id: PortalKey;
  label: string;
  shortLabel: string;
  description: string;
  defaultRoute: string;
}

export interface PortalNavItem {
  icon: any;
  label: string;
  path: string;
  roles?: UserRole[];
}

export interface PortalNavGroup {
  group: string;
  items: PortalNavItem[];
}

export const PORTAL_DEFINITIONS: PortalDefinition[] = [
  {
    id: 'SUPERVISOR',
    label: 'Supervisor Management',
    shortLabel: '3. Supervisor',
    description: 'Daily, weekly & monthly operations by Site Supervisor MD JOY HOSSEN',
    defaultRoute: '/'
  },
  {
    id: 'INTERNAL',
    label: 'Internal Nettoyage Station',
    shortLabel: '2. Internal',
    description: 'Management directory, OE issue follow-ups, ISO control, inventory & governance',
    defaultRoute: '/'
  },
  {
    id: 'CLIENT',
    label: 'Client Management',
    shortLabel: '1. Client',
    description: 'MKS Instruments Batu Kawan reports, inspections, attendance & requests',
    defaultRoute: '/client-dashboard'
  }
];

export const PORTAL_NAV_GROUPS: Record<PortalKey, PortalNavGroup[]> = {
  CLIENT: [
    {
      group: 'Client Overview & Inspections',
      items: [
        { icon: Building2, label: 'Client Dashboard', path: '/client-dashboard' },
        { icon: MapPin, label: 'Client Area Inspection', path: '/supervisor-check' },
        { icon: Camera, label: 'Daily Cleaning Activity', path: '/daily-cleaning-activity' },
        { icon: CheckCircle2, label: 'Toilet Inspection', path: '/toilet-inspection' },
        { icon: ShieldCheck, label: 'Machine Inspection Reports', path: '/visual-machine-inspection' }
      ]
    },
    {
      group: 'Attendance, Work Plans & Requests',
      items: [
        { icon: Users, label: 'Daily Attendance Report', path: '/customer-attendance' },
        { icon: CalendarDays, label: 'Monthly Work Plan', path: '/monthly-work-plan' },
        { icon: CheckSquare, label: 'Periodic Cleaning Tasks', path: '/tasks' },
        { icon: ClipboardCheck, label: 'Client Requests / AD-HOC', path: '/ad-hoq' },
        { icon: ClipboardList, label: 'Request Management', path: '/request-management' },
        { icon: MessageSquare, label: 'Customer Feedback', path: '/feedback' },
        { icon: ShieldAlert, label: 'Customer Complaints', path: '/complaints' },
        { icon: FileText, label: 'Client Issue Reports', path: '/client-issue-report' }
      ]
    },
    {
      group: 'Reports, Service Cards & Meetings',
      items: [
        { icon: Layers, label: 'Client Documents & Reports', path: '/client-report-center' },
        { icon: FileBarChart, label: 'Weekly Customer Reports', path: '/customer-weekly-report' },
        { icon: FileSignature, label: 'Service Cards', path: '/service-card' },
        { icon: Users, label: 'Client Meeting Records', path: '/client-meetings' },
        { icon: Calendar, label: 'Operation Master Calendar', path: '/master-calendar' },
        { icon: BarChart3, label: 'Reports Hub', path: '/reports' }
      ]
    }
  ],
  INTERNAL: [
    {
      group: 'Company Management & Issues',
      items: [
        { icon: Home, label: 'Company Dashboard', path: '/' },
        { icon: Phone, label: 'Management Contacts', path: '/management-directory' },
        { icon: ShieldAlert, label: 'Internal Issues & OE Follow-up', path: '/internal-issues' },
        { icon: Calendar, label: 'Operation Master Calendar', path: '/master-calendar' }
      ]
    },
    {
      group: 'Workforce, Access & Training',
      items: [
        { icon: Users, label: 'Employee Master', path: '/employees' },
        { icon: UserCheck, label: 'Cleaner Profiles', path: '/cleaner-profile' },
        { icon: Users, label: 'Employee Attendance', path: '/attendance' },
        { icon: FileSignature, label: 'Leave Applications', path: '/leave-application' },
        { icon: CreditCard, label: 'Access Card Management', path: '/access-cards' },
        { icon: GraduationCap, label: 'Training Management', path: '/training' },
        { icon: Users, label: 'Toolbox Briefing Records', path: '/toolbox-briefing' }
      ]
    },
    {
      group: 'Inventory, ISO & Governance',
      items: [
        { icon: Package, label: 'Inventory, SR & Monthly Report', path: '/internal-inventory' },
        { icon: FolderCheck, label: 'ISO Document Control', path: '/iso-documents' },
        { icon: Wrench, label: 'Equipment & Maintenance', path: '/machines' },
        { icon: Wrench, label: 'Machine Repair Logs', path: '/machine-repair' },
        { icon: Briefcase, label: 'Internal Meeting Records', path: '/internal-meetings' },
        { icon: ShieldCheck, label: 'Audits, Renewals & Notices', path: '/internal-governance' },
        { icon: Lightbulb, label: 'System Improvement', path: '/system-improvement' },
        { icon: Settings, label: 'Settings & RBAC', path: '/settings' }
      ]
    }
  ],
  SUPERVISOR: [
    {
      group: 'Daily Responsibilities',
      items: [
        { icon: Home, label: 'Supervisor Dashboard', path: '/' },
        { icon: UserCheck, label: '1. Daily Grooming Check', path: '/grooming-check' },
        { icon: Users, label: '2. Daily Attendance (9M+2F+1S)', path: '/attendance' },
        { icon: MapPin, label: '3. Daily Area Inspection', path: '/supervisor-check' },
        { icon: Camera, label: '4. Daily Cleaning Activity', path: '/daily-cleaning-activity' },
        { icon: CheckSquare, label: 'Daily & Periodic Tasks', path: '/tasks' },
        { icon: ClipboardCheck, label: 'AD-HOC Task Manager', path: '/ad-hoq' },
        { icon: Bell, label: 'Reminder & Alert Center', path: '/reminders' }
      ]
    },
    {
      group: 'Weekly & Monthly Responsibilities',
      items: [
        { icon: Users, label: '1. Weekly Toolbox Briefing', path: '/toolbox-briefing' },
        { icon: ShieldCheck, label: '2. Machine Inspection Report', path: '/visual-machine-inspection' },
        { icon: Presentation, label: '3. Weekly Meeting PPT (Thu)', path: '/weekly-ppt' },
        { icon: CalendarDays, label: 'Weekend Tasks', path: '/weekend-tasks' },
        { icon: Calendar, label: 'Operation Master Calendar', path: '/master-calendar' },
        { icon: Package, label: 'Monthly SR & Stock Balance', path: '/internal-inventory' },
        { icon: FolderCheck, label: 'Monthly ISO Document Control', path: '/iso-documents' },
        { icon: FileBarChart, label: 'Monthly Service Report', path: '/monthly-report' },
        { icon: NotebookPen, label: 'Worker Notes', path: '/worker-notes' },
        { icon: Monitor, label: 'Machine Logbook', path: '/machine-logbook' },
        { icon: QrCode, label: 'Worker QR Portal', path: '/worker-logbook' },
        { icon: Users, label: 'Worker Task Portal', path: '/worker-tasks' }
      ]
    }
  ]
};

export function inferPortalForRoute(route: string, currentPortal: PortalKey): PortalKey {
  const currentHas = PORTAL_NAV_GROUPS[currentPortal].some((g) => g.items.some((i) => i.path === route));
  if (currentHas) return currentPortal;
  const order: PortalKey[] = ['CLIENT', 'INTERNAL', 'SUPERVISOR'];
  for (const portal of order) {
    if (PORTAL_NAV_GROUPS[portal].some((g) => g.items.some((i) => i.path === route))) {
      return portal;
    }
  }
  return currentPortal;
}

export const PRIMARY_NAV_ITEMS = [
  { icon: Home, label: 'Home', path: '/' },
  { icon: Users, label: 'Attendance', path: '/attendance' },
  { icon: CheckSquare, label: 'Tasks', path: '/tasks' },
  { icon: MapPin, label: 'Areas', path: '/supervisor-check' },
  { icon: Calendar, label: 'Calendar', path: '/master-calendar' },
  { icon: Grid, label: 'More', path: '#more' }
];

export const MORE_MENU_ITEMS = [
  // New Enterprise Portals & Modules
  { icon: Building2, label: 'Client Portal Dashboard', path: '/client-dashboard', category: 'Client Portal' },
  { icon: Users, label: 'Client Meeting Records', path: '/client-meetings', category: 'Client Portal' },
  { icon: ShieldAlert, label: 'Internal Issues & OE Follow-up', path: '/internal-issues', category: 'Internal Portal' },
  { icon: FolderCheck, label: 'ISO Document Control', path: '/iso-documents', category: 'Internal Portal' },
  { icon: Package, label: 'Internal Inventory & SR', path: '/internal-inventory', category: 'Internal Portal' },
  { icon: Briefcase, label: 'Internal Meeting Records', path: '/internal-meetings', category: 'Internal Portal' },
  { icon: ShieldCheck, label: 'Audits, Renewals & Notices', path: '/internal-governance', category: 'Internal Portal' },
  { icon: Phone, label: 'Management Contacts', path: '/management-directory', category: 'Internal Portal' },
  { icon: UserCheck, label: 'Daily Grooming Check', path: '/grooming-check', category: 'Supervisor' },
  { icon: Camera, label: 'Daily Cleaning Activity', path: '/daily-cleaning-activity', category: 'Supervisor' },
  { icon: Users, label: 'Weekly Toolbox Briefing', path: '/toolbox-briefing', category: 'Supervisor' },
  { icon: Presentation, label: 'Weekly Meeting PPT (Thu)', path: '/weekly-ppt', category: 'Supervisor' },
  { icon: Calendar, label: 'Operation Master Calendar', path: '/master-calendar', category: 'Calendar' },

  // Quality & Management Upgrades
  { icon: Users, label: 'Employee Master', path: '/employees', category: 'Quality & SOW' },
  { icon: ShieldAlert, label: 'Complaint Tracker', path: '/complaints', category: 'Quality & SOW' },
  { icon: Layers, label: 'Client Report Center', path: '/client-report-center', category: 'Operations' },
  { icon: Bell, label: 'Reminder Center', path: '/reminders', category: 'Operations' },
  { icon: MessageSquare, label: 'Customer Feedback', path: '/feedback', category: 'Quality & SOW' },
  { icon: GraduationCap, label: 'Cleaner Training', path: '/training', category: 'Quality & SOW' },
  { icon: Lightbulb, label: 'System Improvement', path: '/system-improvement', category: 'Quality & SOW' },
  { icon: UserCheck, label: 'Cleaner Profiles', path: '/cleaner-profile', category: 'Quality & SOW' },
  { icon: FileBarChart, label: 'Monthly Report', path: '/monthly-report', category: 'Operations' },
  { icon: BarChart3, label: 'Reports Hub', path: '/reports', category: 'Operations' },

  // Standard Operations
  { icon: ClipboardList, label: 'Request Management', path: '/request-management', category: 'Operations' },
  { icon: Users, label: 'Daily Client Attendance', path: '/customer-attendance', category: 'Client Portal' },
  { icon: CalendarDays, label: 'Monthly Work Plan', path: '/monthly-work-plan', category: 'Client Portal' },
  { icon: FileText, label: 'Customer Weekly Report', path: '/customer-weekly-report', category: 'Operations' },
  { icon: FileText, label: 'Client Issue Report', path: '/client-issue-report', category: 'Operations' },
  { icon: NotebookPen, label: 'Worker Notes', path: '/worker-notes', category: 'Operations' },
  { icon: CheckCircle2, label: 'Toilet Inspection', path: '/toilet-inspection', category: 'Operations' },
  { icon: MapPin, label: 'Area Inspection', path: '/supervisor-check', category: 'Operations' },
  { icon: FileSignature, label: 'Service Card', path: '/service-card', category: 'Operations' },

  // Tasks
  { icon: Users, label: 'Worker Task Portal', path: '/worker-tasks', category: 'Tasks' },
  { icon: ClipboardCheck, label: 'Ad-Hoc Tasks', path: '/ad-hoq', category: 'Tasks' },
  { icon: CalendarDays, label: 'Weekend Tasks', path: '/weekend-tasks', category: 'Tasks' },

  // Equipment
  { icon: Wrench, label: 'Machine Tracker', path: '/machines', category: 'Equipment' },
  { icon: ShieldCheck, label: 'Visual Machine Inspection', path: '/visual-machine-inspection', category: 'Equipment' },
  { icon: Monitor, label: 'Machine Logbook', path: '/machine-logbook', category: 'Equipment' },
  { icon: Wrench, label: 'Machine Repair Logs', path: '/machine-repair', category: 'Equipment' },
  { icon: QrCode, label: 'Worker QR Portal', path: '/worker-logbook', category: 'Equipment' },

  // Administration
  { icon: FileSignature, label: 'Leave Application', path: '/leave-application', category: 'Admin' },
  { icon: CreditCard, label: 'Access Card Name List', path: '/access-cards', category: 'Admin' },
  { icon: Settings, label: 'Settings', path: '/settings', category: 'Admin' }
];

export const NAV_ITEMS = PRIMARY_NAV_ITEMS;
