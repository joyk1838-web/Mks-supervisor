import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  onSnapshot,
  Timestamp
} from 'firebase/firestore';
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  addDays,
  addWeeks,
  addMonths,
  addYears,
  isSameDay,
  isBefore,
  isAfter,
  parseISO,
  getQuarter,
  eachDayOfInterval,
  isValid,
  subDays
} from 'date-fns';
import { db } from '../lib/firebase';
import { cleanFirestoreData, triggerGlobalSyncRefresh } from './db';
import { logAuditEvent } from './auditService';
import { BRAND } from '../constants/brand';
import { getSystemToday, formatDateKL, parseBusinessDateToDate, getSystemTime } from '../utils/timezone';
import { getDeviceType } from '../utils/device';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  TaskTemplate,
  TaskOccurrence,
  ExactFrequency,
  CustomFrequencyRule,
  OccurrenceStatus,
  TaskFilterOptions,
  TaskAuditLog,
  TaskPriority,
  AreaItem,
  CategoryItem,
  TeamItem,
  FREQUENCY_LABELS
} from '../types/taskMaster';
import {
  OFFICIAL_MKS_SOW_TASKS,
  OFFICIAL_MKS_TASK_TEMPLATES,
  validateOfficialSowMaster,
  PREDEFINED_ADHOC_AIR_FRESHENER_LOCATIONS,
  OFFICIAL_SOW_AREAS
} from '../constants/mksSowTasks';

const TEMPLATES_COLLECTION = 'taskTemplates';
const OCCURRENCES_COLLECTION = 'taskOccurrences';
const AUDIT_LOGS_COLLECTION = 'taskAuditLogs';
const TASK_LOGS_COLLECTION = 'taskLogs';
const SYSTEM_CONFIG_COLLECTION = 'systemConfig';
const AREAS_COLLECTION = 'operationalAreas';
const CATEGORIES_COLLECTION = 'taskCategories';
const TEAMS_COLLECTION = 'operationalTeams';

/**
 * Merges official MKS SOW task templates with Firestore templates.
 * 1. Preserves all 43 official templates by default.
 * 2. Overlays any customizations/updates to official templates saved in Firestore.
 * 3. Appends any newly created custom tasks saved in Firestore.
 */
export function mergeTemplatesWithOfficial(firestoreTemplates: TaskTemplate[] = []): TaskTemplate[] {
  const map = new Map<string, TaskTemplate>();

  // 1. Seed with all official SOW templates
  for (const official of OFFICIAL_MKS_TASK_TEMPLATES) {
    map.set(official.id, {
      ...official,
      isActive: true,
      isArchived: false,
      isFrequencyUnspecified: official.isFrequencyUnspecified || false
    } as TaskTemplate);
  }

  // 2. Overlay Firestore documents (custom tasks, edits, or deactivations)
  if (Array.isArray(firestoreTemplates)) {
    for (const doc of firestoreTemplates) {
      if (!doc || !doc.id) continue;
      const existing = map.get(doc.id);
      if (existing) {
        map.set(doc.id, { ...existing, ...doc });
      } else {
        map.set(doc.id, doc);
      }
    }
  }

  return Array.from(map.values());
}

export class TaskMasterService {
  /**
   * Helper to format date as YYYY-MM-DD
   */
  public static formatDate(date: Date): string {
    return format(date, 'yyyy-MM-dd');
  }

  /**
   * Helper to format human timestamp
   */
  public static formatHumanDateTime(date: Date = new Date()): { formattedDate: string; formattedTime: string } {
    return {
      formattedDate: format(date, 'dd MMM yyyy'),
      formattedTime: format(date, 'HH:mm')
    };
  }

  /**
   * Calculate dynamic status based on due date and completed status.
   * Tasks never silently disappear if due date passed; they remain visible as 'overdue'.
   */
  public static calculateStatus(dueDate: string, currentStatus: OccurrenceStatus): OccurrenceStatus {
    if (['completed', 'verified', 'returned', 'skipped', 'cancelled', 'missed', 'archived', 'inactive'].includes(currentStatus)) {
      return currentStatus;
    }
    const today = getSystemToday();
    if (dueDate < today) {
      return 'overdue';
    }
    if (dueDate === today) {
      return currentStatus === 'in_progress' ? 'in_progress' : 'due_today';
    }
    return currentStatus === 'in_progress' ? 'in_progress' : 'upcoming';
  }

  /**
   * Calculate Next Due Date according to frequency and custom interval rules
   */
  public static calculateNextDueDate(
    baseDateStr: string = getSystemToday(),
    frequency: ExactFrequency = 'weekly',
    customRule?: CustomFrequencyRule
  ): string {
    let baseDate: Date;
    try {
      baseDate = parseISO(baseDateStr);
      if (!isValid(baseDate)) baseDate = new Date();
    } catch {
      baseDate = new Date();
    }

    switch (frequency) {
      case 'when_required':
      case 'ad_hoc':
      case 'not_specified':
        return baseDateStr; // On-demand, no auto recurring date needed
      case 'daily':
        return format(addDays(baseDate, 1), 'yyyy-MM-dd');
      case '2x_daily':
        return format(addDays(baseDate, 1), 'yyyy-MM-dd');
      case 'weekly':
        return format(addDays(baseDate, 7), 'yyyy-MM-dd');
      case '2x_weekly':
        return format(addDays(baseDate, 3), 'yyyy-MM-dd');
      case 'fortnightly':
        return format(addDays(baseDate, 14), 'yyyy-MM-dd');
      case 'monthly':
        return format(addMonths(baseDate, 1), 'yyyy-MM-dd');
      case '2_monthly':
        return format(addMonths(baseDate, 2), 'yyyy-MM-dd');
      case 'quarterly':
        return format(addMonths(baseDate, 3), 'yyyy-MM-dd');
      case 'half_yearly':
        return format(addMonths(baseDate, 6), 'yyyy-MM-dd');
      case 'yearly':
        return format(addYears(baseDate, 1), 'yyyy-MM-dd');
      case 'custom':
        if (customRule && customRule.interval > 0) {
          if (customRule.unit === 'weeks') {
            return format(addWeeks(baseDate, customRule.interval), 'yyyy-MM-dd');
          } else if (customRule.unit === 'months') {
            return format(addMonths(baseDate, customRule.interval), 'yyyy-MM-dd');
          } else {
            return format(addDays(baseDate, customRule.interval), 'yyyy-MM-dd');
          }
        }
        return format(addDays(baseDate, 7), 'yyyy-MM-dd');
      default:
        return format(addDays(baseDate, 7), 'yyyy-MM-dd');
    }
  }

  /**
   * Log an audit trail entry permanently
   */
  public static async recordAuditLog(params: {
    templateId: string;
    taskName: string;
    area?: string;
    action: TaskAuditLog['action'];
    changedBy: string;
    userRole?: string;
    fieldName?: string;
    previousValue?: string;
    newValue?: string;
    details?: string;
  }): Promise<void> {
    try {
      const logId = `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const now = new Date();
      const { formattedDate, formattedTime } = this.formatHumanDateTime(now);

      const auditData: TaskAuditLog = {
        id: logId,
        templateId: params.templateId,
        taskName: params.taskName,
        area: params.area || '',
        action: params.action,
        changedBy: params.changedBy || 'System Supervisor',
        userRole: params.userRole || 'Supervisor',
        fieldName: params.fieldName || '',
        previousValue: params.previousValue || '',
        newValue: params.newValue || '',
        details: params.details || `${params.action} performed by ${params.changedBy}`,
        timestamp: serverTimestamp(),
        formattedDate,
        formattedTime
      };

      await setDoc(doc(db, AUDIT_LOGS_COLLECTION, logId), cleanFirestoreData(auditData));
    } catch (error) {
      console.warn('Could not write audit log:', error);
    }
  }

  /**
   * Initial Database Seeding & SOW Alignment
   */
  public static async initializeMasterDatabase(forceReseed = false): Promise<{
    success: boolean;
    added: number;
    seededTemplatesCount: number;
    seededOccurrencesCount: number;
    validation: ReturnType<typeof validateOfficialSowMaster>;
  }> {
    try {
      const configRef = doc(db, SYSTEM_CONFIG_COLLECTION, 'mks_sow_v3_master');
      const configSnap = await getDoc(configRef);

      if (configSnap.exists() && !forceReseed) {
        const templates = await this.getAllTemplates();
        const validation = validateOfficialSowMaster(templates);
        return {
          success: true,
          added: templates.length,
          seededTemplatesCount: templates.length,
          seededOccurrencesCount: 0,
          validation
        };
      }

      console.log('Initializing MKS Official SOW Master Database...');
      const batch = writeBatch(db);
      let opCount = 0;

      // 1. Fetch existing templates
      const existingTemplatesSnap = await getDocs(collection(db, TEMPLATES_COLLECTION));
      const existingMap = new Map<string, any>();
      existingTemplatesSnap.forEach(d => {
        existingMap.set(d.id, d.data());
      });

      const todayStr = getSystemToday();
      let createdOccurrencesCount = 0;

      // 2. Upsert each official task template
      for (const tpl of OFFICIAL_MKS_TASK_TEMPLATES) {
        const docRef = doc(db, TEMPLATES_COLLECTION, tpl.id);
        const existingData = existingMap.get(tpl.id);

        const nextDueDate = this.calculateNextDueDate(todayStr, tpl.frequency);

        const templateData: TaskTemplate = {
          id: tpl.id,
          sowCode: tpl.sowCode,
          name: tpl.name,
          area: tpl.area,
          location: tpl.location || tpl.area,
          category: tpl.category || 'General Routine',
          frequency: tpl.frequency,
          taskType: tpl.taskType,
          priority: (tpl.priority as TaskPriority) || 'medium',
          scheduleRule: tpl.scheduleRule,
          startDate: todayStr,
          nextDueDate: nextDueDate,
          isActive: true,
          isArchived: false,
          defaultAssignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
          assignedTeam: 'MKS General Operations',
          description: tpl.description || `${tpl.name} (${tpl.area})`,
          isFrequencyUnspecified: tpl.isFrequencyUnspecified || false,
          createdBy: 'System Master Initializer',
          createdAt: existingData?.createdAt || serverTimestamp(),
          modifiedBy: 'System Master Initializer',
          lastModifiedDate: todayStr,
          updatedAt: serverTimestamp()
        };

        batch.set(docRef, cleanFirestoreData(templateData), { merge: true });
        opCount++;

        // 3. Generate initial occurrences if none exist for this template
        if (!existingData && tpl.frequency !== 'when_required' && tpl.frequency !== 'not_specified') {
          if (tpl.frequency === '2x_weekly') {
            // Occurrence 1: Early Week
            const occ1Id = `occ_${tpl.id}_init_1`;
            const occ1Ref = doc(db, OCCURRENCES_COLLECTION, occ1Id);
            const occ1Data: TaskOccurrence = {
              id: occ1Id,
              templateId: tpl.id,
              sowCode: tpl.sowCode,
              name: tpl.name,
              area: tpl.area,
              location: tpl.location || tpl.area,
              category: tpl.category || 'General Routine',
              frequency: tpl.frequency,
              taskType: tpl.taskType,
              priority: 'medium',
              dueDate: todayStr,
              dueSlot: 'Occurrence 1 (Early Week)',
              status: 'pending',
              assignedTo: 'MKS Cleaning Team',
              assignedTeam: 'MKS General Operations',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            };
            batch.set(occ1Ref, cleanFirestoreData(occ1Data));
            opCount++;
            createdOccurrencesCount++;

            // Occurrence 2: Late Week (+3 days)
            const occ2Id = `occ_${tpl.id}_init_2`;
            const occ2Ref = doc(db, OCCURRENCES_COLLECTION, occ2Id);
            const occ2Data: TaskOccurrence = {
              id: occ2Id,
              templateId: tpl.id,
              sowCode: tpl.sowCode,
              name: tpl.name,
              area: tpl.area,
              location: tpl.location || tpl.area,
              category: tpl.category || 'General Routine',
              frequency: tpl.frequency,
              taskType: tpl.taskType,
              priority: 'medium',
              dueDate: format(addDays(parseISO(todayStr), 3), 'yyyy-MM-dd'),
              dueSlot: 'Occurrence 2 (Late Week)',
              status: 'pending',
              assignedTo: 'MKS Cleaning Team',
              assignedTeam: 'MKS General Operations',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            };
            batch.set(occ2Ref, cleanFirestoreData(occ2Data));
            opCount++;
            createdOccurrencesCount++;
          } else {
            const occId = `occ_${tpl.id}_init`;
            const occRef = doc(db, OCCURRENCES_COLLECTION, occId);
            const occData: TaskOccurrence = {
              id: occId,
              templateId: tpl.id,
              sowCode: tpl.sowCode,
              name: tpl.name,
              area: tpl.area,
              location: tpl.location || tpl.area,
              category: tpl.category || 'General Routine',
              frequency: tpl.frequency,
              taskType: tpl.taskType,
              priority: 'medium',
              dueDate: todayStr,
              dueSlot: 'Regular Cycle',
              status: 'pending',
              assignedTo: 'MKS Cleaning Team',
              assignedTeam: 'MKS General Operations',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            };
            batch.set(occRef, cleanFirestoreData(occData));
            opCount++;
            createdOccurrencesCount++;
          }
        }
      }

      // Mark database version
      batch.set(configRef, cleanFirestoreData({
        initializedAt: serverTimestamp(),
        version: '3.5.0_CONFIGURABLE_TASK_MASTER',
        totalTemplates: OFFICIAL_MKS_TASK_TEMPLATES.length,
        status: 'ACTIVE'
      }));
      opCount++;

      await batch.commit();
      console.log(`Database seeded with ${OFFICIAL_MKS_TASK_TEMPLATES.length} official templates and initial occurrences.`);

      const allTemplates = await this.getAllTemplates();
      const validation = validateOfficialSowMaster(allTemplates);

      return {
        success: true,
        added: OFFICIAL_MKS_TASK_TEMPLATES.length,
        seededTemplatesCount: allTemplates.length,
        seededOccurrencesCount: createdOccurrencesCount,
        validation
      };
    } catch (error) {
      console.error('Error seeding Master Task Database:', error);
      throw error;
    }
  }

  /**
   * Get all task templates (merging official SOW with Firestore documents)
   */
  public static async getAllTemplates(includeArchived = false): Promise<TaskTemplate[]> {
    try {
      const snap = await getDocs(collection(db, TEMPLATES_COLLECTION));
      const list: TaskTemplate[] = [];
      snap.forEach(d => {
        list.push({ id: d.id, ...d.data() } as TaskTemplate);
      });
      const merged = mergeTemplatesWithOfficial(list);
      return merged.filter(t => includeArchived || (!t.isArchived && t.isActive !== false));
    } catch (error) {
      console.error('Error getting templates:', error);
      const fallback = mergeTemplatesWithOfficial([]);
      return fallback.filter(t => includeArchived || (!t.isArchived && t.isActive !== false));
    }
  }

  /**
   * Subscribe to task templates (realtime)
   */
  public static subscribeToTemplates(callback: (templates: TaskTemplate[]) => void): () => void {
    return onSnapshot(collection(db, TEMPLATES_COLLECTION), (snap) => {
      const list: TaskTemplate[] = [];
      snap.forEach(d => {
        list.push({ id: d.id, ...d.data() } as TaskTemplate);
      });
      callback(list);
    }, (error) => {
      console.error('Error in templates subscription:', error);
    });
  }

  /**
   * ADD NEW TASK (Task Master)
   * Supervisor/Admin can add a new task anytime.
   * Auto-computes next due date, stores template, generates initial occurrence, logs audit.
   */
  public static async addNewTask(
    params: {
      name: string;
      area: string;
      category?: string;
      frequency: ExactFrequency;
      customFrequency?: CustomFrequencyRule;
      startDate?: string;
      priority?: TaskPriority;
      assignedTo?: string;
      assignedTeam?: string;
      notes?: string;
      description?: string;
      isActive?: boolean;
    },
    user = 'Supervisor'
  ): Promise<string> {
    const customId = `TM-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
    const templateId = customId;
    const startDate = params.startDate || getSystemToday();
    const priority = params.priority || 'medium';
    const category = params.category || 'General Maintenance';
    const assignedTo = params.assignedTo || 'MKS Cleaning Team';
    const assignedTeam = params.assignedTeam || 'MKS General Operations';
    const isActive = params.isActive !== false;

    const nextDueDate = this.calculateNextDueDate(startDate, params.frequency, params.customFrequency);

    const templateData: TaskTemplate = {
      id: templateId,
      sowCode: `SOW-USR-${templateId.slice(-4)}`,
      name: params.name.trim(),
      area: params.area.trim(),
      location: params.area.trim(),
      category,
      frequency: params.frequency,
      customFrequency: params.customFrequency,
      taskType: 'custom',
      priority,
      startDate,
      nextDueDate,
      isActive,
      isArchived: false,
      defaultAssignedTo: assignedTo,
      assignedTeam,
      notes: params.notes || '',
      description: params.description || params.notes || `${params.name} at ${params.area}`,
      createdBy: user,
      createdAt: serverTimestamp(),
      modifiedBy: user,
      lastModifiedDate: getSystemToday(),
      updatedAt: serverTimestamp()
    };

    const batch = writeBatch(db);
    batch.set(doc(db, TEMPLATES_COLLECTION, templateId), cleanFirestoreData(templateData));

    // Generate initial occurrence if active and recurring
    if (isActive && params.frequency !== 'when_required' && params.frequency !== 'not_specified') {
      const occurrenceId = `occ_${templateId}_${Date.now()}`;
      const occData: TaskOccurrence = {
        id: occurrenceId,
        templateId,
        sowCode: templateData.sowCode,
        name: params.name.trim(),
        area: params.area.trim(),
        location: params.area.trim(),
        category,
        frequency: params.frequency,
        customFrequency: params.customFrequency,
        taskType: 'custom',
        priority,
        dueDate: startDate,
        dueSlot: 'Initial Scheduled Cycle',
        status: this.calculateStatus(startDate, 'pending'),
        assignedTo,
        assignedTeam,
        notes: params.notes || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      batch.set(doc(db, OCCURRENCES_COLLECTION, occurrenceId), cleanFirestoreData(occData));
    }

    await batch.commit();
    triggerGlobalSyncRefresh();

    // Audit Log
    await this.recordAuditLog({
      templateId,
      taskName: params.name,
      area: params.area,
      action: 'CREATE',
      changedBy: user,
      details: `Created new task "${params.name}" in area "${params.area}" with frequency ${FREQUENCY_LABELS[params.frequency] || params.frequency}`
    });

    return templateId;
  }

  /**
   * EDIT EXISTING TASK
   * Editing a task NEVER modifies or deletes previous completion history.
   * Old completed records remain untouched.
   * Only future scheduling uses the new settings.
   */
  public static async editTaskTemplate(
    templateId: string,
    updates: Partial<TaskTemplate>,
    user = 'Supervisor'
  ): Promise<void> {
    const tplRef = doc(db, TEMPLATES_COLLECTION, templateId);
    const snap = await getDoc(tplRef);
    let oldData: TaskTemplate;

    if (!snap.exists()) {
      // Find from official template catalog so official tasks can be edited seamlessly
      const official = OFFICIAL_MKS_TASK_TEMPLATES.find(t => t.id === templateId) || 
                       OFFICIAL_MKS_SOW_TASKS.find(t => t.id === templateId) ||
                       OFFICIAL_MKS_TASK_TEMPLATES.find(t => t.name === updates.name && t.area === updates.area);
      if (!official) {
        throw new Error(`Task template ${templateId} not found.`);
      }
      oldData = {
        id: official.id,
        sowCode: official.sowCode,
        name: official.name,
        area: official.area,
        category: official.category,
        frequency: official.frequency,
        priority: 'medium',
        defaultAssignedTo: 'MKS Cleaning Team',
        assignedTeam: 'MKS General Operations',
        taskType: 'sow',
        isActive: true,
        startDate: format(new Date(), 'yyyy-MM-dd')
      } as TaskTemplate;
    } else {
      oldData = snap.data() as TaskTemplate;
    }

    const now = new Date();
    const todayStr = format(now, 'yyyy-MM-dd');

    const frequencyChanged = updates.frequency && updates.frequency !== oldData.frequency;
    const oldFreqLabel = FREQUENCY_LABELS[oldData.frequency] || oldData.frequency;
    const newFreqLabel = updates.frequency ? (FREQUENCY_LABELS[updates.frequency] || updates.frequency) : oldFreqLabel;

    // Compute updated next due date
    const targetFreq = updates.frequency || oldData.frequency;
    const targetCustom = updates.customFrequency !== undefined ? updates.customFrequency : oldData.customFrequency;
    const baseDate = oldData.lastCompletedDate || oldData.startDate || todayStr;
    const nextDueDate = this.calculateNextDueDate(baseDate, targetFreq, targetCustom);

    const mergedData: Partial<TaskTemplate> = {
      ...oldData,
      ...updates,
      id: templateId,
      nextDueDate,
      modifiedBy: user,
      lastModifiedDate: todayStr,
      updatedAt: serverTimestamp()
    };

    // Use setDoc with merge so even unseeded official templates can be updated smoothly
    await setDoc(tplRef, cleanFirestoreData(mergedData), { merge: true });

    // Update pending / future occurrences only (NEVER touch completed/verified logs)
    try {
      const qPending = query(
        collection(db, OCCURRENCES_COLLECTION),
        where('templateId', '==', templateId),
        where('status', 'in', ['pending', 'upcoming', 'due_today', 'overdue', 'in_progress'])
      );
      const pendingSnap = await getDocs(qPending);
      if (!pendingSnap.empty) {
        const batch = writeBatch(db);
        pendingSnap.forEach(d => {
          const occUpdates: any = {
            updatedAt: serverTimestamp()
          };
          if (updates.name) occUpdates.name = updates.name;
          if (updates.area) {
            occUpdates.area = updates.area;
            occUpdates.location = updates.area;
          }
          if (updates.category) occUpdates.category = updates.category;
          if (updates.priority) occUpdates.priority = updates.priority;
          if (updates.defaultAssignedTo) occUpdates.assignedTo = updates.defaultAssignedTo;
          if (updates.assignedTeam) occUpdates.assignedTeam = updates.assignedTeam;
          if (updates.frequency) occUpdates.frequency = updates.frequency;
          if (updates.customFrequency !== undefined) occUpdates.customFrequency = updates.customFrequency;

          batch.update(d.ref, cleanFirestoreData(occUpdates));
        });
        await batch.commit();
      }
    } catch (e) {
      console.warn('Non-blocking: Failed to update pending occurrences for template:', e);
    }

    // Audit Log for changes (non-blocking)
    try {
      if (frequencyChanged) {
        await this.recordAuditLog({
          templateId,
          taskName: updates.name || oldData.name,
          area: updates.area || oldData.area,
          action: 'CHANGE_FREQUENCY',
          changedBy: user,
          fieldName: 'frequency',
          previousValue: oldFreqLabel,
          newValue: newFreqLabel,
          details: `Frequency changed: ${oldFreqLabel} → ${newFreqLabel}`
        });
      } else {
        await this.recordAuditLog({
          templateId,
          taskName: updates.name || oldData.name,
          area: updates.area || oldData.area,
          action: 'UPDATE',
          changedBy: user,
          details: `Updated task settings (Name: "${updates.name || oldData.name}", Area: "${updates.area || oldData.area}")`
        });
      }
    } catch (e) {
      console.warn('Non-blocking: Failed to record audit log:', e);
    }

    triggerGlobalSyncRefresh();
  }

  /**
   * Directly edit a task occurrence (date, time, assigned worker, team, name, area, priority, remarks)
   */
  public static async editTaskOccurrence(
    occurrenceId: string,
    updates: Partial<TaskOccurrence>,
    user = 'Supervisor'
  ): Promise<void> {
    const occRef = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
    const snap = await getDoc(occRef);
    let baseData: Partial<TaskOccurrence> = {};
    if (snap.exists()) {
      baseData = snap.data() as TaskOccurrence;
    }

    const merged = {
      ...baseData,
      ...updates,
      id: occurrenceId,
      modifiedBy: user,
      lastModifiedDate: format(new Date(), 'yyyy-MM-dd'),
      updatedAt: serverTimestamp()
    };

    await setDoc(occRef, cleanFirestoreData(merged), { merge: true });
    triggerGlobalSyncRefresh();
  }

  /**
   * DUPLICATE TASK
   * Clones template and creates a new independent task.
   */
  public static async duplicateTask(
    sourceTemplateId: string,
    overrides: {
      newName?: string;
      newArea?: string;
      newAssignee?: string;
      newFrequency?: ExactFrequency;
      newCustomFrequency?: CustomFrequencyRule;
      newPriority?: TaskPriority;
    },
    user = 'Supervisor'
  ): Promise<string> {
    const srcRef = doc(db, TEMPLATES_COLLECTION, sourceTemplateId);
    const snap = await getDoc(srcRef);
    if (!snap.exists()) {
      throw new Error(`Source task ${sourceTemplateId} not found.`);
    }
    const src = snap.data() as TaskTemplate;

    const newTemplateId = `TM-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
    const todayStr = getSystemToday();

    const taskName = overrides.newName || src.name;
    const taskArea = overrides.newArea || src.area;
    const frequency = overrides.newFrequency || src.frequency;
    const customFrequency = overrides.newCustomFrequency || src.customFrequency;
    const priority = overrides.newPriority || src.priority || 'medium';
    const assignedTo = overrides.newAssignee || src.defaultAssignedTo || 'MKS Cleaning Team';

    const nextDueDate = this.calculateNextDueDate(todayStr, frequency, customFrequency);

    const newTemplateData: TaskTemplate = {
      id: newTemplateId,
      sowCode: `SOW-DUP-${newTemplateId.slice(-4)}`,
      name: taskName,
      area: taskArea,
      location: taskArea,
      category: src.category || 'General Routine',
      frequency,
      customFrequency,
      taskType: 'custom',
      priority,
      startDate: todayStr,
      nextDueDate,
      isActive: true,
      isArchived: false,
      defaultAssignedTo: assignedTo,
      assignedTeam: src.assignedTeam || 'MKS General Operations',
      description: `Duplicated from ${src.name} (${src.area})`,
      createdBy: user,
      createdAt: serverTimestamp(),
      modifiedBy: user,
      lastModifiedDate: todayStr,
      updatedAt: serverTimestamp()
    };

    const batch = writeBatch(db);
    batch.set(doc(db, TEMPLATES_COLLECTION, newTemplateId), cleanFirestoreData(newTemplateData));

    // Initial occurrence
    const occId = `occ_${newTemplateId}_${Date.now()}`;
    const occData: TaskOccurrence = {
      id: occId,
      templateId: newTemplateId,
      sowCode: newTemplateData.sowCode,
      name: taskName,
      area: taskArea,
      location: taskArea,
      category: src.category || 'General Routine',
      frequency,
      customFrequency,
      taskType: 'custom',
      priority,
      dueDate: todayStr,
      dueSlot: 'Initial Scheduled Cycle',
      status: this.calculateStatus(todayStr, 'pending'),
      assignedTo,
      assignedTeam: src.assignedTeam || 'MKS General Operations',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    batch.set(doc(db, OCCURRENCES_COLLECTION, occId), cleanFirestoreData(occData));

    await batch.commit();

    await this.recordAuditLog({
      templateId: newTemplateId,
      taskName,
      area: taskArea,
      action: 'DUPLICATE',
      changedBy: user,
      details: `Duplicated from "${src.name}" (${src.area}) → Created "${taskName}" (${taskArea})`
    });

    return newTemplateId;
  }

  /**
   * ARCHIVE TASK — NEVER DELETE HISTORY
   * Archived tasks disappear from active schedules, remain in historical records & reports,
   * and can be restored later.
   */
  public static async archiveTask(templateId: string, user = 'Supervisor'): Promise<void> {
    const tplRef = doc(db, TEMPLATES_COLLECTION, templateId);
    const snap = await getDoc(tplRef);
    if (!snap.exists()) return;
    const tpl = snap.data() as TaskTemplate;

    await updateDoc(tplRef, cleanFirestoreData({
      isArchived: true,
      isActive: false,
      modifiedBy: user,
      lastModifiedDate: getSystemToday(),
      updatedAt: serverTimestamp()
    }));

    // Mark pending occurrences as archived so they don't clutter active dashboard
    const qPending = query(
      collection(db, OCCURRENCES_COLLECTION),
      where('templateId', '==', templateId),
      where('status', 'in', ['pending', 'upcoming', 'due_today', 'overdue'])
    );
    const snapPending = await getDocs(qPending);
    const batch = writeBatch(db);
    snapPending.forEach(d => {
      batch.update(d.ref, cleanFirestoreData({ status: 'archived', updatedAt: serverTimestamp() }));
    });
    await batch.commit();

    await this.recordAuditLog({
      templateId,
      taskName: tpl.name,
      area: tpl.area,
      action: 'ARCHIVE',
      changedBy: user,
      details: `Archived task "${tpl.name}". Historical records preserved.`
    });
  }

  /**
   * RESTORE ARCHIVED TASK
   * Restores task to active schedule, resuming recurring generation according to current frequency.
   */
  public static async restoreTask(templateId: string, user = 'Supervisor'): Promise<void> {
    const tplRef = doc(db, TEMPLATES_COLLECTION, templateId);
    const snap = await getDoc(tplRef);
    if (!snap.exists()) return;
    const tpl = snap.data() as TaskTemplate;

    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const nextDueDate = this.calculateNextDueDate(todayStr, tpl.frequency, tpl.customFrequency);

    await updateDoc(tplRef, cleanFirestoreData({
      isArchived: false,
      isActive: true,
      nextDueDate,
      modifiedBy: user,
      lastModifiedDate: todayStr,
      updatedAt: serverTimestamp()
    }));

    // Create fresh occurrence for today / next cycle
    const occId = `occ_${templateId}_restore_${Date.now()}`;
    const occData: TaskOccurrence = {
      id: occId,
      templateId,
      sowCode: tpl.sowCode,
      name: tpl.name,
      area: tpl.area,
      location: tpl.location || tpl.area,
      category: tpl.category || 'General Routine',
      frequency: tpl.frequency,
      customFrequency: tpl.customFrequency,
      taskType: tpl.taskType || 'custom',
      priority: tpl.priority || 'medium',
      dueDate: todayStr,
      dueSlot: 'Restored Schedule Cycle',
      status: 'pending',
      assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
      assignedTeam: tpl.assignedTeam || 'MKS General Operations',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(doc(db, OCCURRENCES_COLLECTION, occId), cleanFirestoreData(occData));

    await this.recordAuditLog({
      templateId,
      taskName: tpl.name,
      area: tpl.area,
      action: 'RESTORE',
      changedBy: user,
      details: `Restored task "${tpl.name}" to active schedule.`
    });
  }

  /**
   * ACTIVATE / DEACTIVATE TASK
   */
  public static async toggleActive(templateId: string, isActive: boolean, user = 'Supervisor'): Promise<void> {
    const tplRef = doc(db, TEMPLATES_COLLECTION, templateId);
    const snap = await getDoc(tplRef);
    if (!snap.exists()) return;
    const tpl = snap.data() as TaskTemplate;

    await updateDoc(tplRef, cleanFirestoreData({
      isActive,
      modifiedBy: user,
      lastModifiedDate: getSystemToday(),
      updatedAt: serverTimestamp()
    }));

    await this.recordAuditLog({
      templateId,
      taskName: tpl.name,
      area: tpl.area,
      action: isActive ? 'ACTIVATE' : 'DEACTIVATE',
      changedBy: user,
      details: `${isActive ? 'Activated' : 'Deactivated'} task "${tpl.name}"`
    });
  }

  /**
   * RESCHEDULE OCCURRENCE
   */
  public static async rescheduleOccurrence(
    occurrenceId: string,
    newDueDate: string,
    reason: string = 'Supervisor operational reschedule',
    user = 'Supervisor'
  ): Promise<void> {
    const occRef = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
    const snap = await getDoc(occRef);
    if (!snap.exists()) return;
    const occ = snap.data() as TaskOccurrence;

    const oldDate = occ.dueDate;
    const newStatus = this.calculateStatus(newDueDate, 'rescheduled');

    await updateDoc(occRef, cleanFirestoreData({
      dueDate: newDueDate,
      status: newStatus,
      rescheduledDate: newDueDate,
      rescheduledReason: reason,
      remarks: `Rescheduled from ${oldDate} to ${newDueDate}: ${reason}`,
      updatedAt: serverTimestamp()
    }));

    if (occ.templateId) {
      await this.recordAuditLog({
        templateId: occ.templateId,
        taskName: occ.name,
        area: occ.area,
        action: 'RESCHEDULE',
        changedBy: user,
        fieldName: 'dueDate',
        previousValue: oldDate,
        newValue: newDueDate,
        details: `Rescheduled occurrence from ${oldDate} to ${newDueDate}. Reason: ${reason}`
      });
    }
  }

  /**
   * Check if a task has completion history
   */
  public static async getTaskHistoryCount(templateId: string): Promise<number> {
    try {
      const q = query(
        collection(db, TASK_LOGS_COLLECTION),
        where('templateId', '==', templateId)
      );
      const snap = await getDocs(q);
      return snap.size;
    } catch {
      return 0;
    }
  }

  /**
   * DELETE UNUSED TASK (Zero-history only)
   * If history exists, rejects deletion and recommends Archive.
   */
  public static async deleteTaskSafe(templateId: string, user = 'Supervisor'): Promise<{ success: boolean; message: string }> {
    const historyCount = await this.getTaskHistoryCount(templateId);
    if (historyCount > 0) {
      return {
        success: false,
        message: `Task has ${historyCount} historical completion record(s). Permanent deletion blocked for data safety. Please use "Archive Task" instead.`
      };
    }

    const tplRef = doc(db, TEMPLATES_COLLECTION, templateId);
    const snap = await getDoc(tplRef);
    const tpl = snap.exists() ? (snap.data() as TaskTemplate) : null;

    // Delete pending occurrences
    const qOcc = query(collection(db, OCCURRENCES_COLLECTION), where('templateId', '==', templateId));
    const occSnap = await getDocs(qOcc);
    const batch = writeBatch(db);
    occSnap.forEach(d => batch.delete(d.ref));
    batch.delete(tplRef);
    await batch.commit();

    if (tpl) {
      await this.recordAuditLog({
        templateId,
        taskName: tpl.name,
        area: tpl.area,
        action: 'DELETE',
        changedBy: user,
        details: `Permanently deleted unused task "${tpl.name}" (0 historical logs)`
      });
    }

    return { success: true, message: 'Unused task permanently deleted.' };
  }

  /**
   * ONE-TAP TASK COMPLETION WITH WORKER NOTES
   * Stores completed record permanently, generates next recurring occurrence(s) automatically.
   */
  public static async completeTaskOccurrence(
    occurrenceIdOrOcc: string | TaskOccurrence,
    workerNote: string = 'Cleaning completed.',
    completedBy: string = 'MD JOY HOSSEN'
  ): Promise<{ nextOccurrences: TaskOccurrence[] }> {
    try {
      const occurrenceId = typeof occurrenceIdOrOcc === 'string' ? occurrenceIdOrOcc : occurrenceIdOrOcc.id;
      const occRef = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
      let occData: TaskOccurrence;

      if (typeof occurrenceIdOrOcc === 'object' && occurrenceIdOrOcc.templateId) {
        occData = occurrenceIdOrOcc;
      } else {
        const occSnap = await getDoc(occRef);
        if (!occSnap.exists()) {
          throw new Error(`Occurrence ${occurrenceId} not found`);
        }
        occData = occSnap.data() as TaskOccurrence;
      }

      const now = new Date();
      const completedDate = format(now, 'yyyy-MM-dd');
      const completedTime = format(now, 'HH:mm');

      // Update current occurrence to 'completed'
      await setDoc(occRef, cleanFirestoreData({
        ...occData,
        id: occurrenceId,
        status: 'completed',
        completedAt: serverTimestamp(),
        completedDate,
        completedTime,
        completedBy,
        workerNote: workerNote || 'Cleaning completed.',
        remarks: workerNote || 'Cleaning completed and verified to SOW standard.',
        updatedAt: serverTimestamp()
      }), { merge: true });

      // Store in taskLogs for permanent customer audit trail
      const logRef = doc(collection(db, TASK_LOGS_COLLECTION));
      await setDoc(logRef, cleanFirestoreData({
        occurrenceId,
        templateId: occData.templateId || '',
        sowCode: occData.sowCode || '',
        taskName: occData.name,
        area: occData.area,
        category: occData.category || 'General Routine',
        frequency: occData.frequency,
        dueDate: occData.dueDate,
        completedAt: serverTimestamp(),
        completedDate,
        completedTime,
        completedBy,
        workerNote: workerNote || 'Cleaning completed.',
        status: 'completed',
        remarks: workerNote || 'Cleaning completed per SOW standard'
      }));

      // Calculate next due date for template
      const nextDueDate = this.calculateNextDueDate(completedDate, occData.frequency, occData.customFrequency);

      // Update template's lastCompletedDate & nextDueDate
      if (occData.templateId) {
        const tplRef = doc(db, TEMPLATES_COLLECTION, occData.templateId);
        await updateDoc(tplRef, cleanFirestoreData({
          lastCompletedDate: completedDate,
          nextDueDate,
          currentStatus: 'completed',
          updatedAt: serverTimestamp()
        })).catch(() => {});
      }

      // Generate NEXT occurrence based on official frequency rules (if recurring)
      const nextOccurrences: TaskOccurrence[] = [];

      if (['when_required', 'ad_hoc', 'not_specified'].includes(occData.frequency)) {
        // Do not automatically generate recurring occurrences for WR / AD-HOC
        return { nextOccurrences };
      }

      const baseDueDate = occData.dueDate || completedDate;

      if (occData.frequency === '2x_weekly') {
        const isSlot1 = occData.dueSlot?.includes('1') || !occData.dueSlot?.includes('2');
        const nextDate1 = format(addDays(parseISO(baseDueDate), isSlot1 ? 3 : 4), 'yyyy-MM-dd');

        const nextId1 = `occ_${occData.templateId}_${Date.now()}`;
        const nextData1: TaskOccurrence = {
          id: nextId1,
          templateId: occData.templateId,
          sowCode: occData.sowCode || '',
          name: occData.name,
          area: occData.area,
          location: occData.location || occData.area,
          category: occData.category || 'General Routine',
          frequency: occData.frequency,
          customFrequency: occData.customFrequency,
          taskType: occData.taskType || 'sow',
          priority: occData.priority || 'medium',
          dueDate: nextDate1,
          dueSlot: isSlot1 ? 'Occurrence 2 (Late Week)' : 'Occurrence 1 (Early Week)',
          status: 'pending',
          assignedTo: occData.assignedTo || 'MKS Cleaning Team',
          assignedTeam: occData.assignedTeam || 'MKS General Operations',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        };
        await setDoc(doc(db, OCCURRENCES_COLLECTION, nextId1), cleanFirestoreData(nextData1));
        nextOccurrences.push(nextData1);
      } else {
        const nextDue = this.calculateNextDueDate(baseDueDate, occData.frequency, occData.customFrequency);
        const nextId = `occ_${occData.templateId}_${Date.now()}`;
        const nextData: TaskOccurrence = {
          id: nextId,
          templateId: occData.templateId,
          sowCode: occData.sowCode || '',
          name: occData.name,
          area: occData.area,
          location: occData.location || occData.area,
          category: occData.category || 'General Routine',
          frequency: occData.frequency,
          customFrequency: occData.customFrequency,
          taskType: occData.taskType || 'sow',
          priority: occData.priority || 'medium',
          dueDate: nextDue,
          dueSlot: `${FREQUENCY_LABELS[occData.frequency] || 'Standard'} Cycle`,
          status: 'pending',
          assignedTo: occData.assignedTo || 'MKS Cleaning Team',
          assignedTeam: occData.assignedTeam || 'MKS General Operations',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        };
        await setDoc(doc(db, OCCURRENCES_COLLECTION, nextId), cleanFirestoreData(nextData));
        nextOccurrences.push(nextData);
      }

      return { nextOccurrences };
    } catch (error) {
      console.error('Error completing task occurrence:', error);
      throw error;
    }
  }

  /**
   * AREA MANAGEMENT: Fetch all configured areas (combines official SOW defaults + custom additions)
   */
  public static async getAreas(): Promise<string[]> {
    try {
      const snap = await getDocs(collection(db, AREAS_COLLECTION));
      const customAreas: string[] = [];
      snap.forEach(d => {
        const data = d.data() as AreaItem;
        if (!data.isArchived) customAreas.push(data.name);
      });
      const combined = Array.from(new Set([...OFFICIAL_SOW_AREAS, ...customAreas]));
      return combined.sort((a, b) => a.localeCompare(b));
    } catch {
      return OFFICIAL_SOW_AREAS;
    }
  }

  /**
   * AREA MANAGEMENT: Add new area
   */
  public static async addArea(areaName: string, user = 'Supervisor'): Promise<void> {
    const areaId = `area_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const areaData: AreaItem = {
      id: areaId,
      name: areaName.trim(),
      isArchived: false,
      createdAt: serverTimestamp()
    };
    await setDoc(doc(db, AREAS_COLLECTION, areaId), cleanFirestoreData(areaData));
    await this.recordAuditLog({
      templateId: 'AREA_CONFIG',
      taskName: 'Area Configuration',
      action: 'CREATE',
      changedBy: user,
      details: `Added new operational area: "${areaName}"`
    });
  }

  /**
   * CATEGORY MANAGEMENT: Get all categories
   */
  public static async getCategories(): Promise<string[]> {
    const defaultCategories = [
      'Washroom Sanitation',
      'Floor Care & Auto Scrubbing',
      'Office & Suite Maintenance',
      'Glass & Facade Cleaning',
      'High Dusting & Vents',
      'Production & Cleanroom',
      'Corridor & Lift Lobby',
      'Waste & Bin Management',
      'Consumables & Refills',
      'AD-HOC Special Order',
      'General Routine'
    ];
    try {
      const snap = await getDocs(collection(db, CATEGORIES_COLLECTION));
      const custom: string[] = [];
      snap.forEach(d => {
        const data = d.data() as CategoryItem;
        if (!data.isArchived) custom.push(data.name);
      });
      return Array.from(new Set([...defaultCategories, ...custom])).sort();
    } catch {
      return defaultCategories;
    }
  }

  /**
   * CATEGORY MANAGEMENT: Add Category
   */
  public static async addCategory(categoryName: string, user = 'Supervisor'): Promise<void> {
    const catId = `cat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const catData: CategoryItem = {
      id: catId,
      name: categoryName.trim(),
      isArchived: false,
      createdAt: serverTimestamp()
    };
    await setDoc(doc(db, CATEGORIES_COLLECTION, catId), cleanFirestoreData(catData));
    await this.recordAuditLog({
      templateId: 'CATEGORY_CONFIG',
      taskName: 'Category Configuration',
      action: 'CREATE',
      changedBy: user,
      details: `Added new task category: "${categoryName}"`
    });
  }

  /**
   * Trigger On-Demand Occurrence (WR / AD-HOC)
   */
  public static async triggerOnDemandOccurrence(
    templateOrId: string | TaskTemplate,
    dueDate: string = getSystemToday(),
    assignedTo: string = 'MKS Cleaning Team',
    notes: string = ''
  ): Promise<string> {
    let tpl: TaskTemplate;
    if (typeof templateOrId === 'string') {
      const tplRef = doc(db, TEMPLATES_COLLECTION, templateOrId);
      const tplSnap = await getDoc(tplRef);
      if (!tplSnap.exists()) {
        throw new Error(`Template ${templateOrId} not found`);
      }
      tpl = tplSnap.data() as TaskTemplate;
    } else {
      tpl = templateOrId;
    }

    const occId = `occ_ondemand_${tpl.id}_${Date.now()}`;
    const occData: TaskOccurrence = {
      id: occId,
      templateId: tpl.id,
      sowCode: tpl.sowCode || '',
      name: tpl.name,
      area: tpl.area,
      location: tpl.location || tpl.area,
      category: tpl.category || 'On-Demand Service',
      frequency: tpl.frequency,
      taskType: tpl.taskType,
      priority: tpl.priority || 'medium',
      dueDate,
      dueSlot: tpl.frequency === 'when_required' ? 'When Required' : 'AD-HOC Order',
      status: this.calculateStatus(dueDate, 'pending'),
      assignedTo,
      assignedTeam: tpl.assignedTeam || 'MKS General Operations',
      notes,
      remarks: notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, OCCURRENCES_COLLECTION, occId), cleanFirestoreData(occData));
    return occId;
  }

  /**
   * Create AD-HOC Task with Predefined or Custom Area
   */
  public static async createAdHocTask(params: {
    name: string;
    area: string;
    category?: string;
    dueDate?: string;
    priority?: TaskPriority;
    assignedTo?: string;
    remarks?: string;
  }, user = 'Supervisor'): Promise<string> {
    const templateId = `TM-ADHOC-${Date.now().toString().slice(-4)}`;
    const occurrenceId = `occ_adhoc_${Date.now()}`;
    const dueDate = params.dueDate || getSystemToday();
    const priority = params.priority || 'high';

    const tplData: TaskTemplate = {
      id: templateId,
      name: params.name,
      area: params.area,
      location: params.area,
      frequency: 'ad_hoc',
      taskType: 'ad_hoc',
      category: params.category || 'AD-HOC Request',
      priority,
      scheduleRule: 'MANUAL_TRIGGER',
      isActive: true,
      isArchived: false,
      defaultAssignedTo: params.assignedTo || 'MKS Cleaning Team',
      assignedTeam: 'MKS General Operations',
      description: `AD-HOC: ${params.name} (${params.area})`,
      createdBy: user,
      createdAt: serverTimestamp(),
      modifiedBy: user,
      lastModifiedDate: dueDate,
      updatedAt: serverTimestamp()
    };

    const occData: TaskOccurrence = {
      id: occurrenceId,
      templateId,
      name: params.name,
      area: params.area,
      location: params.area,
      frequency: 'ad_hoc',
      taskType: 'ad_hoc',
      category: params.category || 'AD-HOC Request',
      priority,
      dueDate,
      dueSlot: 'AD-HOC Work Order',
      status: this.calculateStatus(dueDate, 'pending'),
      assignedTo: params.assignedTo || 'MKS Cleaning Team',
      assignedTeam: 'MKS General Operations',
      remarks: params.remarks || 'Supervisor on-demand work order created.',
      notes: params.remarks || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const batch = writeBatch(db);
    batch.set(doc(db, TEMPLATES_COLLECTION, templateId), cleanFirestoreData(tplData));
    batch.set(doc(db, OCCURRENCES_COLLECTION, occurrenceId), cleanFirestoreData(occData));
    await batch.commit();

    await this.recordAuditLog({
      templateId,
      taskName: params.name,
      area: params.area,
      action: 'CREATE',
      changedBy: user,
      details: `Created AD-HOC work order "${params.name}" in area "${params.area}"`
    });

    return occurrenceId;
  }

  /**
   * Get Task History for specific template
   */
  public static async getTemplateHistory(templateId: string): Promise<TaskOccurrence[]> {
    try {
      const q = query(
        collection(db, TASK_LOGS_COLLECTION),
        where('templateId', '==', templateId),
        orderBy('completedDate', 'desc')
      );
      const snap = await getDocs(q);
      const list: TaskOccurrence[] = [];
      snap.forEach(d => {
        list.push({ id: d.id, ...d.data() } as TaskOccurrence);
      });
      return list;
    } catch (error) {
      console.error('Error fetching template history:', error);
      return [];
    }
  }

  /**
   * Get all Audit Logs
   */
  public static async getAuditLogs(limitCount = 100): Promise<TaskAuditLog[]> {
    try {
      const q = query(
        collection(db, AUDIT_LOGS_COLLECTION),
        orderBy('timestamp', 'desc'),
        limit(limitCount)
      );
      const snap = await getDocs(q);
      const list: TaskAuditLog[] = [];
      snap.forEach(d => {
        list.push({ id: d.id, ...d.data() } as TaskAuditLog);
      });
      return list;
    } catch (error) {
      console.error('Error fetching audit logs:', error);
      return [];
    }
  }
}

/**
 * GENERATE OCCURRENCES FOR ACTIVE DATE RANGE
 * Generates expected occurrences for calendar and task list views,
 * retaining overdue and missed tasks so nothing disappears.
 */
export function generateOccurrencesForRange(
  templates: TaskTemplate[] = [],
  startDate: Date = startOfMonth(new Date()),
  endDate: Date = endOfMonth(new Date()),
  persistedOccurrences: Record<string, Partial<TaskOccurrence>> = {},
  keepOverdueVisible = true
): TaskOccurrence[] {
  const result: TaskOccurrence[] = [];
  const startStr = format(startDate, 'yyyy-MM-dd');
  const endStr = format(endDate, 'yyyy-MM-dd');
  const todayStr = getSystemToday();

  // Map of persisted occurrences
  const persistedList = Object.values(persistedOccurrences) as TaskOccurrence[];

  // 1. First add all persisted occurrences that fall within the range OR are overdue/missed
  const seenOccIds = new Set<string>();
  persistedList.forEach(occ => {
    if (!occ || !occ.id) return;
    const effectiveStatus = TaskMasterService.calculateStatus(occ.dueDate, occ.status);
    const inRange = occ.dueDate >= startStr && occ.dueDate <= endStr;
    const isOverdueRetained = keepOverdueVisible && effectiveStatus === 'overdue';

    if (inRange || isOverdueRetained) {
      seenOccIds.add(occ.id);
      result.push({
        ...occ,
        status: effectiveStatus
      });
    }
  });

  // 2. Generate recurring occurrences for active templates if not already stored
  templates.forEach(tpl => {
    if (tpl.isActive === false || tpl.isArchived === true) return;
    if (tpl.frequency === 'when_required' || tpl.frequency === 'ad_hoc' || tpl.frequency === 'not_specified') return;

    if (tpl.frequency === 'daily') {
      let current = startDate;
      while (isBefore(current, endDate) || isSameDay(current, endDate)) {
        const dStr = format(current, 'yyyy-MM-dd');
        const occId = `occ_${tpl.id}_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          const status = TaskMasterService.calculateStatus(dStr, 'pending');
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: 'Daily Routine',
            status,
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
        current = addDays(current, 1);
      }
    } else if (tpl.frequency === 'weekly') {
      let current = startOfWeek(startDate, { weekStartsOn: 1 });
      while (isBefore(current, endDate) || isSameDay(current, endDate)) {
        const dStr = format(current, 'yyyy-MM-dd');
        const occId = `occ_${tpl.id}_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          const status = TaskMasterService.calculateStatus(dStr, 'pending');
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: 'Weekly Cycle',
            status,
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
        current = addWeeks(current, 1);
      }
    } else if (tpl.frequency === '2x_weekly') {
      let currentWeek = startOfWeek(startDate, { weekStartsOn: 1 });
      while (isBefore(currentWeek, endDate) || isSameDay(currentWeek, endDate)) {
        const slot1Date = addDays(currentWeek, 1); // Tuesday
        const slot2Date = addDays(currentWeek, 4); // Friday

        const dStr1 = format(slot1Date, 'yyyy-MM-dd');
        const occId1 = `occ_${tpl.id}_${dStr1}_1`;
        if (!seenOccIds.has(occId1) && dStr1 >= startStr && dStr1 <= endStr) {
          const status = TaskMasterService.calculateStatus(dStr1, 'pending');
          result.push({
            id: occId1,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr1,
            dueSlot: 'Occurrence 1 (Early Week)',
            status,
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId1);
        }

        const dStr2 = format(slot2Date, 'yyyy-MM-dd');
        const occId2 = `occ_${tpl.id}_${dStr2}_2`;
        if (!seenOccIds.has(occId2) && dStr2 >= startStr && dStr2 <= endStr) {
          const status = TaskMasterService.calculateStatus(dStr2, 'pending');
          result.push({
            id: occId2,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr2,
            dueSlot: 'Occurrence 2 (Late Week)',
            status,
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId2);
        }

        currentWeek = addWeeks(currentWeek, 1);
      }
    } else if (tpl.frequency === 'fortnightly') {
      let current = startOfMonth(startDate);
      const dStr1 = format(addDays(current, 7), 'yyyy-MM-dd');
      const dStr2 = format(addDays(current, 21), 'yyyy-MM-dd');
      [dStr1, dStr2].forEach((dStr, idx) => {
        const occId = `occ_${tpl.id}_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          const status = TaskMasterService.calculateStatus(dStr, 'pending');
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: `14-Day Cycle (${idx === 0 ? 'Week 2' : 'Week 4'})`,
            status,
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
      });
    } else if (tpl.frequency === 'monthly') {
      const dStr = format(addDays(startOfMonth(startDate), 14), 'yyyy-MM-dd');
      const occId = `occ_${tpl.id}_${dStr}`;
      if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
        const status = TaskMasterService.calculateStatus(dStr, 'pending');
        result.push({
          id: occId,
          templateId: tpl.id,
          sowCode: tpl.sowCode,
          name: tpl.name,
          area: tpl.area,
          location: tpl.location || tpl.area,
          category: tpl.category || 'General Routine',
          frequency: tpl.frequency,
          taskType: tpl.taskType,
          priority: tpl.priority || 'medium',
          dueDate: dStr,
          dueSlot: 'Monthly Deep Cycle',
          status,
          assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
          assignedTeam: tpl.assignedTeam || 'MKS General Operations'
        });
        seenOccIds.add(occId);
      }
    } else if (tpl.frequency === '2_monthly') {
      const monthNum = startDate.getMonth() + 1;
      if (monthNum % 2 === 0) {
        const dStr = format(addDays(startOfMonth(startDate), 20), 'yyyy-MM-dd');
        const occId = `occ_${tpl.id}_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          const status = TaskMasterService.calculateStatus(dStr, 'pending');
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: 'Two Monthly Cycle',
            status,
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
      }
    } else if (tpl.frequency === 'quarterly') {
      const quarter = getQuarter(startDate);
      const dStr = format(addDays(startOfMonth(startDate), 10), 'yyyy-MM-dd');
      const occId = `occ_${tpl.id}_q${quarter}_${dStr}`;
      if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
        const status = TaskMasterService.calculateStatus(dStr, 'pending');
        result.push({
          id: occId,
          templateId: tpl.id,
          sowCode: tpl.sowCode,
          name: tpl.name,
          area: tpl.area,
          location: tpl.location || tpl.area,
          category: tpl.category || 'General Routine',
          frequency: tpl.frequency,
          taskType: tpl.taskType,
          priority: tpl.priority || 'medium',
          dueDate: dStr,
          dueSlot: `Quarterly Deep Cycle (Q${quarter})`,
          status,
          assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
          assignedTeam: tpl.assignedTeam || 'MKS General Operations'
        });
        seenOccIds.add(occId);
      }
    } else if (tpl.frequency === 'half_yearly') {
      const monthNum = startDate.getMonth(); // 0..11
      if (monthNum === 5 || monthNum === 11) {
        const dStr = format(addDays(startOfMonth(startDate), 15), 'yyyy-MM-dd');
        const occId = `occ_${tpl.id}_h_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: 'Half-Yearly Cycle',
            status: TaskMasterService.calculateStatus(dStr, 'pending'),
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
      }
    } else if (tpl.frequency === 'yearly') {
      const monthNum = startDate.getMonth();
      if (monthNum === 11) { // December
        const dStr = format(addDays(startOfMonth(startDate), 15), 'yyyy-MM-dd');
        const occId = `occ_${tpl.id}_y_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: 'Annual Service Cycle',
            status: TaskMasterService.calculateStatus(dStr, 'pending'),
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
      }
    } else if (tpl.frequency === 'custom' && tpl.customFrequency) {
      const intervalDays = tpl.customFrequency.unit === 'weeks' 
        ? tpl.customFrequency.interval * 7 
        : tpl.customFrequency.unit === 'months'
        ? tpl.customFrequency.interval * 30
        : tpl.customFrequency.interval;

      let current = startDate;
      while (isBefore(current, endDate) || isSameDay(current, endDate)) {
        const dStr = format(current, 'yyyy-MM-dd');
        const occId = `occ_${tpl.id}_cust_${dStr}`;
        if (!seenOccIds.has(occId) && dStr >= startStr && dStr <= endStr) {
          result.push({
            id: occId,
            templateId: tpl.id,
            sowCode: tpl.sowCode,
            name: tpl.name,
            area: tpl.area,
            location: tpl.location || tpl.area,
            category: tpl.category || 'General Routine',
            frequency: tpl.frequency,
            customFrequency: tpl.customFrequency,
            taskType: tpl.taskType,
            priority: tpl.priority || 'medium',
            dueDate: dStr,
            dueSlot: tpl.customFrequency.customLabel || `Custom ${tpl.customFrequency.interval} ${tpl.customFrequency.unit}`,
            status: TaskMasterService.calculateStatus(dStr, 'pending'),
            assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
            assignedTeam: tpl.assignedTeam || 'MKS General Operations'
          });
          seenOccIds.add(occId);
        }
        current = addDays(current, Math.max(1, intervalDays));
      }
    }
  });

  return result.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

// Functional wrappers for direct export
export const seedOfficialMksTaskMaster = async (
  existingTemplates?: any,
  workerName?: string
) => {
  const result = await TaskMasterService.initializeMasterDatabase(true);
  return {
    success: true,
    added: result.added,
    seededTemplatesCount: result.seededTemplatesCount,
    seededOccurrencesCount: result.seededOccurrencesCount,
    validation: result.validation
  };
};

export const startTaskOccurrence = async (occurrenceId: string, workerName = 'MD JOY HOSSEN') => {
  const ref = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
  await updateDoc(ref, cleanFirestoreData({
    status: 'in_progress',
    startedAt: serverTimestamp(),
    assignedTo: workerName,
    updatedAt: serverTimestamp()
  }));
};

export const completeTaskOccurrence = async (
  occurrenceIdOrOcc: string | TaskOccurrence,
  workerNote = 'Cleaning completed.',
  completedBy = 'MD JOY HOSSEN'
) => {
  return TaskMasterService.completeTaskOccurrence(occurrenceIdOrOcc, workerNote, completedBy);
};

export const verifyTaskOccurrence = async (
  occurrenceId: string,
  verifiedBy = 'Supervisor',
  supervisorNote = 'Verified satisfactory by Supervisor.'
) => {
  const ref = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
  await updateDoc(ref, cleanFirestoreData({
    status: 'verified',
    verifiedAt: serverTimestamp(),
    verifiedDate: getSystemToday(),
    verifiedBy,
    supervisorNote,
    updatedAt: serverTimestamp()
  }));
};

export const returnTaskOccurrence = async (
  occurrenceId: string,
  supervisorName = 'Supervisor',
  reason = 'Please re-clean and check corners.'
) => {
  const ref = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
  await updateDoc(ref, cleanFirestoreData({
    status: 'returned',
    remarks: `RETURNED by ${supervisorName}: ${reason}`,
    supervisorNote: reason,
    updatedAt: serverTimestamp()
  }));
};

export const reassignTaskOccurrence = async (
  occurrenceId: string,
  assignedTo: string,
  assignedWorkers: string[] = [assignedTo],
  assignedBy = 'Supervisor'
) => {
  const ref = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
  await updateDoc(ref, cleanFirestoreData({
    assignedTo,
    assignedWorkers,
    assignedBy,
    assignedDate: getSystemToday(),
    updatedAt: serverTimestamp()
  }));
};

export const addWorkerNoteToOccurrence = async (occurrenceId: string, note: string) => {
  const ref = doc(db, OCCURRENCES_COLLECTION, occurrenceId);
  await updateDoc(ref, cleanFirestoreData({
    workerNote: note,
    updatedAt: serverTimestamp()
  }));
};

export const activateWhenRequiredTask = async (
  templateOrId: string | TaskTemplate,
  dueDate: string = getSystemToday(),
  assignee = 'MKS Cleaning Team',
  notes = ''
) => {
  return TaskMasterService.triggerOnDemandOccurrence(templateOrId, dueDate, assignee, notes);
};

export const createAdHocTaskOccurrence = async (
  nameOrParams: any,
  area?: string,
  dueDate?: string,
  category?: string,
  assignee?: string,
  notes?: string
) => {
  if (typeof nameOrParams === 'object') {
    return TaskMasterService.createAdHocTask(nameOrParams);
  }
  return TaskMasterService.createAdHocTask({
    name: nameOrParams,
    area: area || 'General Area',
    dueDate: dueDate || getSystemToday(),
    category: category || 'Special Work Order',
    assignedTo: assignee || 'MKS Cleaning Team',
    remarks: notes || ''
  });
};

export const calculateTaskMetrics = (occurrences: TaskOccurrence[] = []) => {
  const total = occurrences.length;
  const todayStr = getSystemToday();

  const completed = occurrences.filter(o => o.status === 'completed' || o.status === 'verified').length;
  const verified = occurrences.filter(o => o.status === 'verified').length;
  const overdue = occurrences.filter(o => o.status === 'overdue' || (o.dueDate < todayStr && !['completed', 'verified'].includes(o.status))).length;
  const dueToday = occurrences.filter(o => o.dueDate === todayStr && !['completed', 'verified'].includes(o.status)).length;
  const upcoming = occurrences.filter(o => o.dueDate > todayStr && !['completed', 'verified'].includes(o.status)).length;
  const inProgress = occurrences.filter(o => o.status === 'in_progress').length;
  const missed = occurrences.filter(o => o.status === 'missed').length;
  const pending = occurrences.filter(o => ['pending', 'not_started', 'upcoming', 'due_today'].includes(o.status)).length;
  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    total,
    completed,
    verified,
    pending,
    inProgress,
    overdue,
    dueToday,
    upcoming,
    missed,
    completionRate,
    rate: completionRate
  };
};

export const calculateMissedProtectionMetrics = (
  templates: TaskTemplate[] = [],
  persistedOccurrences: Record<string, Partial<TaskOccurrence>> = {}
) => {
  const occList = Object.values(persistedOccurrences) as TaskOccurrence[];
  const todayStr = getSystemToday();
  const overdueList = occList.filter(o => o.status === 'overdue' || (o.dueDate < todayStr && !['completed', 'verified'].includes(o.status)));
  const missedList = occList.filter(o => o.status === 'missed');
  
  const currentQ = getQuarter(new Date());
  const quarterlyTemplates = templates.filter(t => t.frequency === 'quarterly' && t.isActive !== false && !t.isArchived);
  const pendingQuarterly = quarterlyTemplates.filter(t => t.currentStatus !== 'completed');

  return {
    overdueCount: overdueList.length,
    missedCount: missedList.length,
    protectedTasksCount: overdueList.length + missedList.length,
    pendingQuarterlyCount: pendingQuarterly.length,
    currentQuarter: currentQ
  };
};

export interface BulkAssignParams {
  taskIds: string[];
  assignedTo: string;
  assignedTeam?: string;
  assignedWorkers?: string[];
  dueDate?: string;
  dueTime?: string;
  priority?: TaskPriority;
  supervisorNote?: string;
  instructions?: string;
  assignedBy?: string;
}

export const bulkAssignTaskOccurrences = async (params: BulkAssignParams) => {
  const {
    taskIds,
    assignedTo,
    assignedTeam = 'MKS General Operations',
    assignedWorkers = [assignedTo],
    dueDate,
    dueTime,
    priority,
    supervisorNote,
    instructions,
    assignedBy = 'Supervisor'
  } = params;

  if (!taskIds || taskIds.length === 0) return { updated: 0 };

  const batch = writeBatch(db);
  const now = new Date();
  const assignedDate = format(now, 'yyyy-MM-dd');

  for (const id of taskIds) {
    const ref = doc(db, OCCURRENCES_COLLECTION, id);
    const updatePayload: any = {
      assignedTo,
      assignedTeam,
      assignedWorkers,
      assignedBy,
      assignedDate,
      updatedAt: serverTimestamp()
    };

    if (dueDate) {
      updatePayload.dueDate = dueDate;
      updatePayload.status = TaskMasterService.calculateStatus(dueDate, 'pending');
    }
    if (dueTime) updatePayload.dueTime = dueTime;
    if (priority) updatePayload.priority = priority;
    if (supervisorNote !== undefined) updatePayload.supervisorNote = supervisorNote;
    if (instructions !== undefined) updatePayload.instructions = instructions;

    batch.update(ref, cleanFirestoreData(updatePayload));
  }

  await batch.commit();

  // Audit log
  await TaskMasterService.recordAuditLog({
    templateId: 'BULK_ASSIGNMENT',
    taskName: `Bulk Assignment of ${taskIds.length} Tasks`,
    action: 'UPDATE',
    changedBy: assignedBy,
    details: `Assigned ${taskIds.length} tasks to ${assignedTo} (${assignedTeam}). Due: ${dueDate || 'As scheduled'}`
  });

  return { updated: taskIds.length };
};

export const recordTaskShareHistory = async (params: {
  sharedBy: string;
  sharedTo: string;
  targetType?: 'worker' | 'team' | 'multiple';
  tasks: TaskOccurrence[];
  shareMethod: 'whatsapp' | 'native_share' | 'copy' | 'pdf';
  supervisorNote?: string;
  priority?: TaskPriority;
}) => {
  try {
    const { sharedBy, sharedTo, targetType = 'worker', tasks, shareMethod, supervisorNote, priority } = params;
    const now = new Date();
    const shareDate = format(now, 'yyyy-MM-dd');
    const shareTime = format(now, 'HH:mm');

    const historyId = `share_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const historyData = {
      id: historyId,
      sharedBy: sharedBy || 'Supervisor',
      sharedTo: sharedTo || 'Worker',
      targetType,
      taskCount: tasks.length,
      taskIds: tasks.map(t => t.id),
      taskNames: tasks.map(t => `${t.area}: ${t.name}`),
      shareMethod,
      shareDate,
      shareTime,
      supervisorNote: supervisorNote || '',
      priority: priority || 'medium',
      status: 'shared',
      timestamp: serverTimestamp()
    };

    await setDoc(doc(db, 'taskShareHistory', historyId), cleanFirestoreData(historyData));
    return historyId;
  } catch (err) {
    console.warn('Failed to record task share history:', err);
    return null;
  }
};

export const formatTaskAssignmentShareMessage = (params: {
  tasks: TaskOccurrence[];
  assignedTo: string;
  assignedTeam?: string;
  supervisorName: string;
  supervisorNote?: string;
  customDueDate?: string;
  customDueTime?: string;
  portalUrl?: string;
}): string => {
  const {
    tasks,
    assignedTo,
    assignedTeam,
    supervisorName,
    supervisorNote,
    customDueDate,
    customDueTime,
    portalUrl
  } = params;

  const dateStr = formatDateKL(customDueDate || getSystemToday(), 'short');

  let msg = `━━━━━━━━━━━━━━━━━━\n`;
  msg += `TASK ASSIGNMENT\n`;
  msg += `NETTOYAGE STATION\n`;
  msg += `━━━━━━━━━━━━━━━━━━\n\n`;

  msg += `Date: ${dateStr}\n`;
  msg += `Assigned To: ${assignedTo || 'Cleaning Team'}\n`;
  if (assignedTeam && assignedTeam !== 'MKS General Operations') {
    msg += `Team: ${assignedTeam}\n`;
  }
  if (customDueTime) {
    msg += `Due Time: ${customDueTime}\n`;
  }
  msg += `\nTASKS (${tasks.length} Total):\n\n`;

  tasks.forEach((t, idx) => {
    msg += `${idx + 1}. ${t.area}\n`;
    msg += `   ${t.name}\n`;
    if (t.dueTime || customDueTime) {
      msg += `   Time: ${t.dueTime || customDueTime}\n`;
    }
    if (t.priority && t.priority !== 'medium') {
      msg += `   Priority: ${t.priority.toUpperCase()}\n`;
    }
    if (t.instructions) {
      msg += `   Instructions: ${t.instructions}\n`;
    }
    msg += `\n`;
  });

  const overallPriority = tasks.some(t => t.priority === 'urgent')
    ? 'URGENT'
    : tasks.some(t => t.priority === 'high')
    ? 'HIGH'
    : 'Normal';

  msg += `Priority: ${overallPriority}\n\n`;

  if (supervisorNote) {
    msg += `Supervisor Note:\n${supervisorNote}\n\n`;
  }

  msg += `Please complete the assigned tasks\n`;
  msg += `according to the schedule.\n\n`;

  msg += `Supervisor:\n${supervisorName || 'MD JOY HOSSEN'}\n`;
  msg += `━━━━━━━━━━━━━━━━━━\n`;

  const appLink = portalUrl || `${window.location.origin}/?worker=${encodeURIComponent(assignedTo)}`;
  msg += `📱 Worker Task Portal:\n${appLink}`;

  return msg;
};

export const exportTaskAssignmentPDF = (params: {
  tasks: TaskOccurrence[];
  assignedTo: string;
  assignedTeam?: string;
  supervisorName: string;
  supervisorNote?: string;
  dueDate?: string;
  dueTime?: string;
}) => {
  const {
    tasks,
    assignedTo,
    assignedTeam,
    supervisorName,
    supervisorNote,
    dueDate,
    dueTime
  } = params;

  const doc = new jsPDF('p', 'mm', 'a4');
  const now = new Date();
  const dateStr = dueDate ? format(parseISO(dueDate), 'dd/MM/yyyy') : format(now, 'dd/MM/yyyy');

  // Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, 210, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('NETTOYAGE STATION — TASK ASSIGNMENT', 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text('MKS INSTRUMENTS FACILITY MANAGEMENT & CLEANING SERVICE', 14, 19);
  doc.text(`Issued: ${format(now, 'dd MMM yyyy, HH:mm')}`, 145, 19);

  // Assignment Info Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 34, 182, 28, 2, 2, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Assigned Worker / Team:`, 18, 41);
  doc.setFont('helvetica', 'normal');
  doc.text(`${assignedTo || 'Unassigned'} ${assignedTeam ? `(${assignedTeam})` : ''}`, 68, 41);

  doc.setFont('helvetica', 'bold');
  doc.text(`Assignment Date:`, 18, 48);
  doc.setFont('helvetica', 'normal');
  doc.text(`${dateStr} ${dueTime ? `| Due: ${dueTime}` : ''}`, 68, 48);

  doc.setFont('helvetica', 'bold');
  doc.text(`Total Assigned Tasks:`, 18, 55);
  doc.setFont('helvetica', 'normal');
  doc.text(`${tasks.length} Tasks Scheduled`, 68, 55);

  doc.setFont('helvetica', 'bold');
  doc.text(`Issuing Supervisor:`, 120, 48);
  doc.setFont('helvetica', 'normal');
  doc.text(`${supervisorName || 'MD JOY HOSSEN'}`, 158, 48);

  // Table of Tasks
  const tableData = tasks.map((t, idx) => [
    `[  ]`,
    idx + 1,
    t.area,
    t.name,
    t.dueTime || dueTime || 'As Scheduled',
    (t.priority || 'medium').toUpperCase(),
    t.instructions || t.supervisorNote || supervisorNote || 'Standard Cleaning SOW'
  ]);

  (autoTable as any)(doc, {
    head: [['Done', '#', 'Area / Zone', 'Task Description', 'Due Time', 'Priority', 'Instructions / Note']],
    body: tableData,
    startY: 68,
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 8, halign: 'center' },
      2: { cellWidth: 32 },
      3: { cellWidth: 50 },
      4: { cellWidth: 20 },
      5: { cellWidth: 18 },
      6: { cellWidth: 'auto' }
    },
    alternateRowStyles: { fillColor: [248, 250, 252] }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 180;

  // Supervisor Note Box if provided
  if (supervisorNote) {
    doc.setFillColor(254, 243, 199); // amber-100
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(14, finalY + 6, 182, 18, 2, 2, 'FD');

    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Supervisor Instructions / Note:', 18, finalY + 12);
    doc.setFont('helvetica', 'normal');
    doc.text(supervisorNote, 18, finalY + 18);
  }

  // Signature Block
  const sigY = Math.max(finalY + (supervisorNote ? 32 : 12), 245);
  doc.setDrawColor(203, 213, 225);
  doc.line(18, sigY + 15, 85, sigY + 15);
  doc.line(125, sigY + 15, 192, sigY + 15);

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Worker Signature: ${assignedTo}`, 18, sigY + 20);
  doc.text(`Supervisor Signature: ${supervisorName}`, 125, sigY + 20);

  doc.save(`Task_Assignment_${(assignedTo || 'Team').replace(/\s+/g, '_')}_${format(now, 'yyyyMMdd_HHmm')}.pdf`);
};

/**
 * Finds all eligible task occurrences scheduled strictly BEFORE the current business date.
 * Excludes future tasks (>= today), archived templates/occurrences, and already completed/verified/cancelled/skipped tasks.
 */
export function findEligiblePreviousTaskOccurrences(
  activeTemplates: TaskTemplate[] = [],
  persistedOccurrences: Record<string, Partial<TaskOccurrence>> = {},
  lookbackDays = 90
): TaskOccurrence[] {
  const todayStr = getSystemToday();
  const todayDate = parseBusinessDateToDate(todayStr);
  const yesterdayDate = subDays(todayDate, 1);
  const startDate = subDays(todayDate, Math.max(1, lookbackDays));

  const archivedTemplateIds = new Set(
    activeTemplates.filter(t => t.isArchived || t.isActive === false).map(t => t.id)
  );
  const liveTemplates = activeTemplates.filter(t => !t.isArchived && t.isActive !== false);

  const generated = generateOccurrencesForRange(
    liveTemplates,
    startDate,
    yesterdayDate,
    persistedOccurrences,
    true
  );

  const map = new Map<string, TaskOccurrence>();
  const excludedStatuses = new Set(['completed', 'verified', 'cancelled', 'skipped', 'archived', 'inactive']);

  const consider = (occ: TaskOccurrence) => {
    if (!occ || !occ.id || !occ.dueDate) return;
    if (occ.dueDate >= todayStr) return; // Exclude today & future tasks
    if (occ.templateId && archivedTemplateIds.has(occ.templateId)) return; // Exclude archived templates
    const persisted = persistedOccurrences[occ.id];
    const effectiveStatus = (persisted?.status || occ.status || 'pending') as string;
    if (excludedStatuses.has(effectiveStatus)) return;
    map.set(occ.id, { ...occ, ...(persisted || {}), status: effectiveStatus as OccurrenceStatus });
  };

  generated.forEach(consider);
  (Object.values(persistedOccurrences) as TaskOccurrence[]).forEach(consider);

  return Array.from(map.values()).sort((a, b) => {
    const dateDiff = b.dueDate.localeCompare(a.dueDate);
    if (dateDiff !== 0) return dateDiff;
    return (a.area || '').localeCompare(b.area || '');
  });
}

/**
 * One-time controlled bulk completion of previous tasks.
 * Does NOT invent historical completion dates: records LEGACY BULK COMPLETION with bulk update date & responsible user.
 * Preserves original task names, areas, frequencies, assigned workers, and creates an audit record.
 */
export async function bulkCompletePreviousTasks(
  occurrences: TaskOccurrence[],
  completedBy: string = BRAND.supervisorName
): Promise<{ updatedCount: number; bulkUpdatedDate: string; updatedDateTime: string; taskIds: string[] }> {
  const todayStr = getSystemToday();
  const nowTime = getSystemTime();
  const updatedDateTime = `${todayStr} ${nowTime} MYT`;

  const excludedStatuses = new Set(['completed', 'verified', 'cancelled', 'skipped', 'archived', 'inactive']);
  const eligible = occurrences.filter(
    occ => occ && occ.id && occ.dueDate && occ.dueDate < todayStr && !excludedStatuses.has(occ.status)
  );

  if (eligible.length === 0) {
    return { updatedCount: 0, bulkUpdatedDate: todayStr, updatedDateTime, taskIds: [] };
  }

  const chunkSize = 400;
  const previousStatusSet = new Set<string>();
  const taskIds: string[] = [];

  for (let i = 0; i < eligible.length; i += chunkSize) {
    const chunk = eligible.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach(occ => {
      previousStatusSet.add(occ.status || 'pending');
      taskIds.push(occ.id);
      const ref = doc(db, OCCURRENCES_COLLECTION, occ.id);
      batch.set(
        ref,
        cleanFirestoreData({
          ...occ,
          id: occ.id,
          status: 'completed',
          legacyBulkCompletion: true,
          workerNote: occ.workerNote
            ? `${occ.workerNote} | LEGACY BULK COMPLETION`
            : 'LEGACY BULK COMPLETION',
          remarks: `LEGACY BULK COMPLETION (${todayStr} by ${completedBy})`,
          bulkUpdatedDate: todayStr,
          bulkUpdatedBy: completedBy,
          previousStatus: occ.status || 'pending',
          completedBy,
          updatedAt: serverTimestamp()
        }),
        { merge: true }
      );
    });
    await batch.commit();
  }

  const prevStatusesSummary = Array.from(previousStatusSet).join(', ');
  const auditDetails = `LEGACY BULK COMPLETION: ${eligible.length} previous task(s) updated on ${updatedDateTime} by ${completedBy}. Previous status(es): [${prevStatusesSummary}] -> New status: completed. Task IDs: ${taskIds.slice(0, 25).join(', ')}${taskIds.length > 25 ? ` (+${taskIds.length - 25} more)` : ''}`;

  await TaskMasterService.recordAuditLog({
    templateId: 'LEGACY_BULK_COMPLETION',
    taskName: `Bulk Complete Previous Tasks (${eligible.length})`,
    area: 'Multiple Areas',
    action: 'COMPLETE',
    changedBy: completedBy,
    fieldName: 'status',
    previousValue: prevStatusesSummary,
    newValue: 'completed',
    details: auditDetails
  });

  await logAuditEvent({
    recordId: `BULK-${todayStr}-${Date.now().toString().slice(-4)}`,
    module: 'TaskMaster',
    action: 'COMPLETE',
    user: completedBy,
    status: 'SUCCESS',
    details: auditDetails,
    oldValue: { previousStatuses: Array.from(previousStatusSet), count: eligible.length },
    newValue: { status: 'completed', legacyBulkCompletion: true, bulkUpdatedDate: todayStr, taskIds }
  });

  triggerGlobalSyncRefresh();

  return {
    updatedCount: eligible.length,
    bulkUpdatedDate: todayStr,
    updatedDateTime,
    taskIds
  };
}

