export interface DefaultTrainingTopicItem {
  id: string;
  code: string;
  title: string;
  category: 'Safety' | 'Technical' | 'Operations' | 'Soft Skills' | 'Compliance';
  durationMinutes: number;
  description: string;
}

export const INITIAL_TRAINING_TOPICS: DefaultTrainingTopicItem[] = [
  {
    id: 'TOPIC-01',
    code: 'GEN-CLN',
    title: 'General Cleaning',
    category: 'Operations',
    durationMinutes: 45,
    description: 'Standard cleaning procedures, dust mopping, damp wiping, and waste disposal protocols.'
  },
  {
    id: 'TOPIC-02',
    code: 'GLS-CLN',
    title: 'Glass Cleaning',
    category: 'Operations',
    durationMinutes: 30,
    description: 'Streak-free window and glass partition cleaning techniques and squeegee safety.'
  },
  {
    id: 'TOPIC-03',
    code: 'TOI-CLN',
    title: 'Toilet Cleaning',
    category: 'Operations',
    durationMinutes: 60,
    description: 'Restroom sanitation standard operating procedure, bowl descaling, and odor mitigation.'
  },
  {
    id: 'TOPIC-04',
    code: 'CHM-HDL',
    title: 'Chemical Handling',
    category: 'Safety',
    durationMinutes: 45,
    description: 'Safe dilution, SDS compliance, color-coded chemical usage, and spill response.'
  },
  {
    id: 'TOPIC-05',
    code: 'PPE-STD',
    title: 'PPE',
    category: 'Safety',
    durationMinutes: 30,
    description: 'Proper donning, doffing, inspection, and maintenance of Personal Protective Equipment.'
  },
  {
    id: 'TOPIC-06',
    code: 'MCH-OPR',
    title: 'Machine Operation',
    category: 'Technical',
    durationMinutes: 60,
    description: 'Operating principles for industrial scrubbers, burnishers, and pressure equipment.'
  },
  {
    id: 'TOPIC-07',
    code: 'MCH-SFT',
    title: 'Machine Safety',
    category: 'Safety',
    durationMinutes: 45,
    description: 'Pre-operational check, trailing cable management, emergency shut-off, and warning signage.'
  },
  {
    id: 'TOPIC-08',
    code: 'WET-VAC',
    title: 'Wet & Dry Vacuum',
    category: 'Technical',
    durationMinutes: 40,
    description: 'Correct switchover between wet extraction and dry suction, float valve verification.'
  },
  {
    id: 'TOPIC-09',
    code: 'SCR-MCH',
    title: 'Scrubbing Machine',
    category: 'Technical',
    durationMinutes: 60,
    description: 'Walk-behind and single-disk floor scrubber operation, pad selection, and chemical dosing.'
  },
  {
    id: 'TOPIC-10',
    code: 'HPW-JET',
    title: 'High Pressure Water Jet',
    category: 'Technical',
    durationMinutes: 45,
    description: 'High pressure safety distance, nozzle attachments, surface protection, and splash control.'
  },
  {
    id: 'TOPIC-11',
    code: 'ELC-SFT',
    title: 'ELCB Safety',
    category: 'Safety',
    durationMinutes: 30,
    description: 'Earth Leakage Circuit Breaker testing, trip testing protocol, and electrical fault detection.'
  },
  {
    id: 'TOPIC-12',
    code: 'EXT-WIR',
    title: 'Extension Wire Safety',
    category: 'Safety',
    durationMinutes: 30,
    description: 'Industrial heavy-duty reel inspection, unwinding rules, cable trip hazard prevention.'
  },
  {
    id: 'TOPIC-13',
    code: 'CLN-ROM',
    title: 'Cleanroom Cleaning',
    category: 'Operations',
    durationMinutes: 90,
    description: 'Class 100/1000 cleanroom protocol, lint-free mops, unidirectional wiping, and airlock procedures.'
  },
  {
    id: 'TOPIC-14',
    code: 'IPA-DIW',
    title: 'IPA / DI Water Handling',
    category: 'Safety',
    durationMinutes: 45,
    description: 'Safe handling of Isopropyl Alcohol and Deionized Water in semiconductor manufacturing environments.'
  },
  {
    id: 'TOPIC-15',
    code: 'HIR-ARC',
    title: 'HIRARC',
    category: 'Compliance',
    durationMinutes: 60,
    description: 'Hazard Identification, Risk Assessment, and Risk Control on site.'
  },
  {
    id: 'TOPIC-16',
    code: 'EMG-PRC',
    title: 'Emergency Procedure',
    category: 'Compliance',
    durationMinutes: 45,
    description: 'Evacuation drills, fire alarm response, assembly points, and supervisor incident escalation.'
  },
  {
    id: 'TOPIC-17',
    code: 'MNL-HDL',
    title: 'Manual Handling',
    category: 'Safety',
    durationMinutes: 30,
    description: 'Ergonomic lifting techniques, team lifting standards, and kinetic spine protection.'
  },
  {
    id: 'TOPIC-18',
    code: 'WKP-SFT',
    title: 'Workplace Safety',
    category: 'Safety',
    durationMinutes: 45,
    description: 'Slip and trip prevention, wet floor cone discipline, and ladder safety.'
  },
  {
    id: 'TOPIC-19',
    code: 'CST-SVC',
    title: 'Customer Service',
    category: 'Soft Skills',
    durationMinutes: 30,
    description: 'Professional courtesy, client staff greetings, problem reporting, and confidentiality.'
  },
  {
    id: 'TOPIC-20',
    code: 'WRK-DIS',
    title: 'Work Discipline',
    category: 'Soft Skills',
    durationMinutes: 30,
    description: 'Punctuality, dress code and uniform standards, mobile phone usage rules on shift.'
  }
];
