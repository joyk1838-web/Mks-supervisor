export interface ManagementContact {
  id: string;
  roleTitle: string;
  name: string;
  phone?: string;
  position: string;
  responsibility: string;
  escalationLevel: 'HOD' | 'OE' | 'SUPERVISOR';
  canReceiveClientExposure: boolean;
}

export const COMPANY_SITE_INFO = {
  companyName: 'NETTOYAGE STATION',
  clientSite: 'MKS Instruments, Batu Kawan',
  siteSupervisor: 'MD JOY HOSSEN',
  timezone: 'Asia/Kuala_Lumpur',
  teamTarget: {
    maleCleaners: 9,
    femaleCleaners: 2,
    supervisor: 1,
    totalManpower: 12
  }
} as const;

export const MANAGEMENT_DIRECTORY: ManagementContact[] = [
  {
    id: 'MGMT-HOD',
    roleTitle: 'HEAD OF DEPARTMENT',
    name: 'RAYMOND YEAP',
    phone: '0122577623',
    position: 'Head of Department',
    responsibility: 'Company-wide management oversight, escalations & executive approvals',
    escalationLevel: 'HOD',
    canReceiveClientExposure: true
  },
  {
    id: 'MGMT-OE',
    roleTitle: 'OPERATION EXECUTIVE',
    name: 'MUHD SUFYAN',
    phone: '01156571437',
    position: 'Operation Executive',
    responsibility: 'Internal operations, worker replacements, manpower & issue follow-ups',
    escalationLevel: 'OE',
    canReceiveClientExposure: true
  },
  {
    id: 'MGMT-SUP',
    roleTitle: 'SITE SUPERVISOR',
    name: 'MD JOY HOSSEN',
    position: 'Site Supervisor',
    responsibility: 'Daily Site Operations at MKS Instruments, Batu Kawan',
    escalationLevel: 'SUPERVISOR',
    canReceiveClientExposure: true
  }
];

export function formatWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) return `6${digits}`;
  if (digits.startsWith('60')) return digits;
  return `60${digits}`;
}

export function getManagementWhatsAppUrl(phone?: string, message?: string): string {
  const formatted = formatWhatsAppPhone(phone);
  if (!formatted) return '';
  const base = `https://wa.me/${formatted}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function getManagementTelUrl(phone?: string): string {
  if (!phone) return '';
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `tel:${cleaned}`;
}
