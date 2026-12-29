/**
 * DEVICE IDENTIFICATION ENGINE
 * =========================================================================
 * Identifies whether current client environment is 'Mobile' or 'Laptop'
 * for centralized audit logging and cross-device conflict prevention.
 *
 * CRITICAL RULE:
 * Device identification is ONLY used for tracking audit attribution
 * and concurrency conflict notices. Device NEVER fragments data or
 * creates device-specific documents.
 * =========================================================================
 */

import { BRAND } from '../constants/brand';
import { getSystemToday, getSystemTime, APP_TIMEZONE } from './timezone';

export type DeviceType = 'Mobile' | 'Laptop';

/**
 * Accurately detects whether current client is Mobile (phone/small tablet)
 * or Laptop/Desktop PC.
 */
export const getDeviceType = (): DeviceType => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'Laptop';
  }

  // Check manual override if user toggled in session
  const override = sessionStorage.getItem('NETTOYAGE_DEVICE_OVERRIDE');
  if (override === 'Mobile' || override === 'Laptop') {
    return override;
  }

  const userAgent = navigator.userAgent || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const isSmallScreen = window.innerWidth < 768;

  if (isMobileUA || (isTouchDevice && isSmallScreen)) {
    return 'Mobile';
  }

  return 'Laptop';
};

/**
 * Helper to manually override detected device for testing both roles on one machine
 */
export const setDeviceOverride = (type: DeviceType | null) => {
  if (typeof window === 'undefined') return;
  if (type) {
    sessionStorage.setItem('NETTOYAGE_DEVICE_OVERRIDE', type);
  } else {
    sessionStorage.removeItem('NETTOYAGE_DEVICE_OVERRIDE');
  }
};

/**
 * Returns audit device attribution payload
 */
export const getAuditDeviceInfo = (user?: string) => {
  return {
    device: getDeviceType(),
    user: user || BRAND.supervisorName,
    timezone: APP_TIMEZONE,
    currentDateKL: getSystemToday(),
    currentTimeKL: getSystemTime()
  };
};
