import { setDocument, getDocument, subscribeToDocument, serverTimestamp } from './db';
import { SystemConfig } from '../types';
import { BRAND } from '../constants/brand';

const CONFIG_ID = 'system_config';
const COLLECTION = 'configs';

const DEFAULT_AREAS = [
  'Canteen',
  'Production',
  'Office Area',
  'Toilet Area',
  'External Area',
  'DEPLOYMENT',
  'Other'
];

const DEFAULT_CONFIG: SystemConfig = {
  supervisorName: BRAND.supervisorName,
  supervisorDesignation: 'Supervisor',
  companyName: BRAND.name,
  siteName: 'MKS SITE OPERATIONS',
  logo: BRAND.logo,
  reportHeader: 'DAILY OPERATIONAL REPORT',
  areas: DEFAULT_AREAS,
  departments: ['Production', 'Logistics', 'Quality', 'Maintenance', 'HR', 'IT', 'Finance', 'Facility'],
  targetPax: 12,
  complaintList: [
    'Worker using phone',
    'Work not done',
    'Area dirty',
    'Late cleaning',
    'Machine not used properly',
    'Safety issue'
  ],
  reportSettings: {
    showStaffSummary: true,
    showMachineStatus: true,
    showAreaChecks: true,
    showComplaints: true
  }
};

export const getSystemConfig = async (): Promise<SystemConfig> => {
  const doc = await getDocument(COLLECTION, CONFIG_ID);
  if (!doc) {
    await setDocument(COLLECTION, CONFIG_ID, { ...DEFAULT_CONFIG, updatedAt: serverTimestamp() });
    return DEFAULT_CONFIG;
  }
  return { ...DEFAULT_CONFIG, ...doc } as SystemConfig;
};

export const updateSystemConfig = async (config: Partial<SystemConfig>) => {
  await setDocument(COLLECTION, CONFIG_ID, {
    ...config,
    updatedAt: serverTimestamp()
  });
};

export const subscribeToConfig = (callback: (config: SystemConfig) => void, onError?: (error: any) => void) => {
  return subscribeToDocument(COLLECTION, CONFIG_ID, (data) => {
    if (data) {
      // Deep merge for reportSettings to ensure nested keys exist
      const mergedConfig = {
        ...DEFAULT_CONFIG,
        ...data,
        reportSettings: {
          ...DEFAULT_CONFIG.reportSettings,
          ...(data.reportSettings || {})
        }
      } as SystemConfig;
      callback(mergedConfig);
    } else {
      // If not exists, initialize with defaults AND call back so app can render
      callback(DEFAULT_CONFIG);
      setDocument(COLLECTION, CONFIG_ID, { ...DEFAULT_CONFIG, updatedAt: serverTimestamp() });
    }
  }, onError);
};
