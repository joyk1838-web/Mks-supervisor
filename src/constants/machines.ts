import { VisualInspectionStatus } from '../types';

export interface MasterMachineItem {
  id: string;
  name: string;
  nameBn?: string;
  type: string;
  serialNumber?: string;
  category: 'Vacuum' | 'Scrubber' | 'Electrical' | 'Pressure Washer' | 'Other';
  location?: string;
}

export const CANONICAL_MACHINES: MasterMachineItem[] = [
  { id: 'MACH-09', name: 'Single disk scrubbing machine', nameBn: 'সিঙ্গেল ডিস্ক স্ক্রাবিং মেশিন', type: 'Single Disk Scrubber', serialNumber: 'SN-SDA400-04', category: 'Scrubber', location: 'Canteen Corridor' },
  { id: 'MACH-08', name: 'High pressure water jet', nameBn: 'হাই প্রেসার ওয়াটার জেট', type: 'Water Jet', serialNumber: 'SN-WPJ500-02', category: 'Pressure Washer', location: 'Wash Bay' },
  { id: 'MACH-04', name: 'ELCB (1)', nameBn: 'ইএলসিবি ১', type: 'ELCB', serialNumber: 'SN-ELCB-01', category: 'Electrical', location: 'Main Power Distribution 1' },
  { id: 'MACH-07', name: 'Walk-behind floor Scrubber', nameBn: 'ওয়াক-বিহাইন্ড ফ্লোর স্ক্রাবার', type: 'Walk-Behind Scrubber', serialNumber: 'SN-SC750-01', category: 'Scrubber', location: 'Production Store' },
  { id: 'MACH-05', name: 'ELCB (2)', nameBn: 'ইএলসিবি ২', type: 'ELCB', serialNumber: 'SN-ELCB-02', category: 'Electrical', location: 'Sub-switchboard 2' },
  { id: 'MACH-10', name: 'HEPA Filter vacuum', nameBn: 'হেপা ফিল্টার ভ্যাকুয়াম', type: 'HEPA Vacuum', serialNumber: 'SN-HEPA-V1', category: 'Vacuum', location: 'Cleanroom Airlock' },
  { id: 'MACH-01', name: 'Wet & dry vacuum', nameBn: 'ওয়েট অ্যান্ড ড্রাই ভ্যাকুয়াম', type: 'Wet & Dry Vacuum', serialNumber: 'SN-WNV-50L-01', category: 'Vacuum', location: 'Clean Store' },
  { id: 'MACH-03', name: 'Dry vacuum', nameBn: 'ড্রাই ভ্যাকুয়াম', type: 'Dry Vacuum', serialNumber: 'SN-DV-20L-02', category: 'Vacuum', location: 'Office Corridor' },
  { id: 'MACH-06', name: 'Extension wire', nameBn: 'এক্সটেনশন ওয়্যার', type: 'Extension Wire', serialNumber: 'SN-EXT-30M-01', category: 'Electrical', location: 'Mobile Trolley' },
  { id: 'MACH-02', name: 'Scrubbing machine', nameBn: 'স্ক্রাবিং মেশিন', type: 'Scrubber', serialNumber: 'SN-SDA400-03', category: 'Scrubber', location: 'Equipment Bay' },
];

export interface MachineChecklist {
  id: string;
  name: string;
  items: string[];
}

export const MACHINE_CHECKLISTS: Record<string, string[]> = {
  // 1. DRY VACUUM
  'Dry vacuum': [
    'Power cable',
    'Plug',
    'Filter',
    'Dust container',
    'Hose',
    'Suction',
    'Motor noise',
    'Wheels',
    'Body condition',
    'ON/OFF switch',
    'Overall working condition',
    'Damage / leakage'
  ],
  // 2. SCRUBBING MACHINE (Single disk or generic)
  'Scrubbing machine': [
    'Power cable',
    'Plug',
    'Brush / pad',
    'Water tank',
    'Recovery tank',
    'Squeegee',
    'Wheels',
    'Handle',
    'Motor',
    'Noise / vibration',
    'ON/OFF switch',
    'Overall condition',
    'Damage'
  ],
  // 3. ELCB (1)
  'ELCB (1)': [
    'Physical condition',
    'Switch condition',
    'Test function (Test button)',
    'Trip function',
    'Reset function',
    'Indicator light',
    'Cable / connection',
    'Housing',
    'Damage',
    'Overall safety condition'
  ],
  // 4. ELCB (2)
  'ELCB (2)': [
    'Physical condition',
    'Switch condition',
    'Test function (Test button)',
    'Trip function',
    'Reset function',
    'Indicator light',
    'Cable / connection',
    'Housing',
    'Damage',
    'Overall safety condition'
  ],
  // 5. EXTENSION WIRE
  'Extension wire': [
    'Plug',
    'Cable insulation',
    'Socket',
    'Earth pin',
    'Connector',
    'Switch if applicable',
    'Burn marks',
    'Cuts / damage',
    'Loose connection',
    'Overheating signs',
    'Continuity / operation',
    'Overall condition'
  ],
  // 6. WET & DRY VACUUM
  'Wet & dry vacuum': [
    'Power cable',
    'Plug',
    'Suction',
    'Float valve / Filter',
    'Tank condition & latches',
    'Hose & wand',
    'Drain plug / hose',
    'Motor noise',
    'Wheels',
    'ON/OFF switch',
    'Overall working condition',
    'Damage / leakage'
  ],
  // 7. WALK-BEHIND FLOOR SCRUBBER
  'Walk-behind floor Scrubber': [
    'Power cable / Battery status',
    'Plug / Charger port',
    'Brush / Pad driver',
    'Solution water tank',
    'Recovery tank & float shut-off',
    'Squeegee assembly & blades',
    'Vacuum suction hose',
    'Drive wheels & casters',
    'Handle & control panel',
    'Drive & brush motor',
    'Noise / vibration',
    'Emergency stop / ON-OFF switch',
    'Damage / water leakages'
  ],
  // 8. HIGH PRESSURE WATER JET
  'High pressure water jet': [
    'Power cable / Engine connection',
    'Plug & ON/OFF switch',
    'High pressure hose',
    'Spray gun & lance nozzle',
    'Water inlet hose & filter screen',
    'Pressure pump & unloader valve',
    'Water leaks & oil leaks',
    'Motor noise & vibration',
    'Overall working condition',
    'Body casing & wheels'
  ],
  // 9. SINGLE DISK SCRUBBING MACHINE
  'Single disk scrubbing machine': [
    'Power cable',
    'Plug & safety latch',
    'Brush / Pad drive mechanism',
    'Chemical / water solution tank',
    'Handle adjustment & locking lever',
    'Wheels & bumper ring',
    'Drive motor & gearbox',
    'Noise / vibration',
    'Power switch & dead-man switch',
    'Overall condition & cleanliness',
    'Damage / cable fraying'
  ],
  // 10. HEPA FILTER VACUUM
  'HEPA Filter vacuum': [
    'Power cable',
    'Plug',
    'HEPA filter seal & integrity',
    'Pre-filter & dust bag',
    'Vacuum hose & aluminum wand',
    'Suction power',
    'Motor noise / exhaust clean air',
    'Wheels & latch locks',
    'ON/OFF switch',
    'Body condition & static grounding',
    'Damage / particle leakage'
  ]
};

export const DEFAULT_CHECKLIST = [
  'Power cable',
  'Plug',
  'Body condition',
  'ON/OFF switch',
  'Motor noise',
  'Wheels / movement',
  'Damage / leakage',
  'Overall working condition'
];

export const getChecklistForMachine = (machineName: string): string[] => {
  if (!machineName) return DEFAULT_CHECKLIST;

  // Exact match
  if (MACHINE_CHECKLISTS[machineName]) return MACHINE_CHECKLISTS[machineName];

  // Normalized case-insensitive lookup
  const cleanTarget = machineName.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [key, checklist] of Object.entries(MACHINE_CHECKLISTS)) {
    const cleanKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanKey === cleanTarget || cleanTarget.includes(cleanKey) || cleanKey.includes(cleanTarget)) {
      return checklist;
    }
  }

  return DEFAULT_CHECKLIST;
};
