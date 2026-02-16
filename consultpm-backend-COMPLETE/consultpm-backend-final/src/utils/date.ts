import {
  addDays,
  addHours,
  addMinutes,
  subDays,
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  isAfter,
  isBefore,
  format,
  parseISO,
} from 'date-fns';

/**
 * Add days to a date
 */
export function addDaysToDate(date: Date, days: number): Date {
  return addDays(date, days);
}

/**
 * Add hours to a date
 */
export function addHoursToDate(date: Date, hours: number): Date {
  return addHours(date, hours);
}

/**
 * Add minutes to a date
 */
export function addMinutesToDate(date: Date, minutes: number): Date {
  return addMinutes(date, minutes);
}

/**
 * Subtract days from a date
 */
export function subtractDaysFromDate(date: Date, days: number): Date {
  return subDays(date, days);
}

/**
 * Calculate days between two dates
 */
export function daysBetween(startDate: Date, endDate: Date): number {
  return differenceInDays(endDate, startDate);
}

/**
 * Calculate hours between two dates
 */
export function hoursBetween(startDate: Date, endDate: Date): number {
  return differenceInHours(endDate, startDate);
}

/**
 * Calculate minutes between two dates
 */
export function minutesBetween(startDate: Date, endDate: Date): number {
  return differenceInMinutes(endDate, startDate);
}

/**
 * Check if a date is in the past
 */
export function isDatePast(date: Date): boolean {
  return isBefore(date, new Date());
}

/**
 * Check if a date is in the future
 */
export function isDateFuture(date: Date): boolean {
  return isAfter(date, new Date());
}

/**
 * Format date to ISO string
 */
export function formatDateISO(date: Date): string {
  return date.toISOString();
}

/**
 * Format date with custom pattern
 */
export function formatDate(date: Date, pattern: string): string {
  return format(date, pattern);
}

/**
 * Parse ISO string to date
 */
export function parseDateISO(dateString: string): Date {
  return parseISO(dateString);
}

/**
 * Get current date/time
 */
export function now(): Date {
  return new Date();
}

/**
 * Calculate deadline proximity category
 */
export function getDeadlineProximity(deadline: Date): {
  category: 'overdue' | 'urgent' | 'soon' | 'distant';
  daysRemaining: number;
} {
  const daysRemaining = daysBetween(new Date(), deadline);
  
  let category: 'overdue' | 'urgent' | 'soon' | 'distant';
  if (daysRemaining < 0) {
    category = 'overdue';
  } else if (daysRemaining <= 3) {
    category = 'urgent';
  } else if (daysRemaining <= 7) {
    category = 'soon';
  } else {
    category = 'distant';
  }
  
  return { category, daysRemaining };
}
