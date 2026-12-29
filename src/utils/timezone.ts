/**
 * CENTRAL TIMEZONE ENGINE - NETTOYAGE STATION
 * =========================================================================
 * SINGLE SOURCE OF TRUTH FOR ALL BUSINESS DATES AND TIMES.
 *
 * TIMEZONE: Asia/Kuala_Lumpur (UTC+8, Malaysia / Singapore Time)
 *
 * RULE: Phone and Laptop must NEVER independently decide the business date
 * using device-local clocks or disparate browser timezones.
 * All calculations (Today, Yesterday, Tomorrow, Week, Month, Quarter)
 * MUST be derived using this central module.
 * =========================================================================
 */

export const APP_TIMEZONE = 'Asia/Kuala_Lumpur';
export const APP_LOCALE = 'en-MY';

/**
 * Returns the current date formatted as 'YYYY-MM-DD' in Asia/Kuala_Lumpur.
 * This guarantees Phone and Laptop always see the identical business day.
 */
export const getSystemToday = (): string => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
};

/**
 * Returns the current time in Asia/Kuala_Lumpur (e.g. '08:15 AM' or '20:15')
 */
export const getSystemTime = (format24Hour: boolean = false): string => {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: !format24Hour
  }).format(new Date());
};

export const getCurrentTimeKL = (format24Hour: boolean = true): string =>
  getSystemTime(format24Hour);

/**
 * Normalizes any timestamp, Date, or string into a strict 'YYYY-MM-DD'
 * businessDate evaluated in Asia/Kuala_Lumpur.
 */
export const getBusinessDate = (dateInput?: any): string => {
  if (!dateInput) return getSystemToday();

  // If already a clean YYYY-MM-DD string
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }

  // Handle Firestore Timestamp or Date object or ISO string
  let d: Date;
  if (typeof dateInput?.toDate === 'function') {
    d = dateInput.toDate();
  } else if (dateInput instanceof Date) {
    d = dateInput;
  } else {
    d = new Date(dateInput);
  }

  if (isNaN(d.getTime())) {
    return getSystemToday();
  }

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
};

/**
 * Returns yesterday's business date (YYYY-MM-DD) in Asia/Kuala_Lumpur
 */
export const getYesterdayKL = (): string => {
  const today = getSystemToday();
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - 1, 12, 0, 0));
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
};

/**
 * Returns tomorrow's business date (YYYY-MM-DD) in Asia/Kuala_Lumpur
 */
export const getTomorrowKL = (): string => {
  const today = getSystemToday();
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
};

/**
 * Safely creates a JavaScript Date positioned at 12:00:00 UTC for a YYYY-MM-DD string.
 * This guarantees that client-side date operations never roll backwards/forwards
 * across day boundaries regardless of local device timezone.
 */
export const parseBusinessDateToDate = (dateStr: string): Date => {
  const clean = getBusinessDate(dateStr);
  const [year, month, day] = clean.split('-').map(Number);
  return new Date(Date.UTC(year, (month || 1) - 1, day || 1, 12, 0, 0));
};

/**
 * Format date in Asia/Kuala_Lumpur
 * Examples:
 * - 'display': '24 September 2026'
 * - 'full': 'Thursday, 24 September 2026'
 * - 'medium': '24 Sep 2026'
 * - 'short': '24/09/2026'
 * - 'dateTime': '24 Sep 2026, 08:15 AM'
 * - 'timeOnly': '08:15 AM'
 */
export const formatDateKL = (
  dateInput?: any, 
  style: 'display' | 'full' | 'medium' | 'short' | 'dateTime' | 'timeOnly' = 'display'
): string => {
  if (!dateInput) return '';

  let d: Date;
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    d = parseBusinessDateToDate(dateInput.trim());
  } else if (typeof dateInput?.toDate === 'function') {
    d = dateInput.toDate();
  } else if (dateInput instanceof Date) {
    d = dateInput;
  } else {
    d = new Date(dateInput);
  }

  if (isNaN(d.getTime())) return '';

  switch (style) {
    case 'full':
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(d);

    case 'display':
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(d);

    case 'medium':
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }).format(d);

    case 'short':
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }).format(d);

    case 'dateTime':
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(d);

    case 'timeOnly':
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(d);

    default:
      return new Intl.DateTimeFormat(APP_LOCALE, {
        timeZone: APP_TIMEZONE,
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(d);
  }
};

/**
 * Returns formatted Last Updated line compliant with requirement 10:
 * "Last Updated: 24 Sep 2026, 08:15 AM | Updated By: MD JOY HOSSEN [Laptop]"
 */
export const formatAuditLastUpdated = (
  updatedAt: any,
  updatedBy?: string,
  device?: string
): string => {
  const timeStr = formatDateKL(updatedAt, 'dateTime') || 'Just now';
  const userStr = updatedBy ? ` | By ${updatedBy}` : '';
  const devStr = device ? ` [${device}]` : '';
  return `Last Updated: ${timeStr} (MYT)${userStr}${devStr}`;
};

/**
 * Get start and end dates of the week in Asia/Kuala_Lumpur
 */
export const getWeekRangeKL = (targetDate?: string): { start: string; end: string } => {
  const ref = parseBusinessDateToDate(targetDate || getSystemToday());
  const dayOfWeek = ref.getUTCDay(); // 0 is Sunday, 1 is Monday
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  
  const monday = new Date(ref.getTime() + diffToMonday * 24 * 60 * 60 * 1000);
  const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);

  return {
    start: getBusinessDate(monday),
    end: getBusinessDate(sunday)
  };
};

/**
 * Get start and end dates of the month in Asia/Kuala_Lumpur
 */
export const getMonthRangeKL = (targetMonth?: string): { start: string; end: string; monthLabel: string } => {
  const current = targetMonth || getSystemToday().slice(0, 7); // 'YYYY-MM'
  const [yearStr, monthStr] = current.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  const startDate = `${yearStr}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const endDate = `${yearStr}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const monthDate = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  const monthLabel = new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: APP_TIMEZONE,
    month: 'long',
    year: 'numeric'
  }).format(monthDate);

  return {
    start: startDate,
    end: endDate,
    monthLabel
  };
};

/**
 * Get start and end dates of the quarter in Asia/Kuala_Lumpur
 */
export const getQuarterRangeKL = (targetDate?: string): { start: string; end: string; quarter: number; year: number } => {
  const clean = getBusinessDate(targetDate || getSystemToday());
  const [yearStr, monthStr] = clean.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const quarter = Math.ceil(month / 3);

  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = quarter * 3;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();

  return {
    start: `${year}-${String(startMonth).padStart(2, '0')}-01`,
    end: `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    quarter,
    year
  };
};
