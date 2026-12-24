export type UserRole = 'patient' | 'doctor' | 'admin';
export type Language = 'en' | 'hi';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'locked';
export type AppointmentStatus = 'booked' | 'waiting' | 'in_consultation' | 'done' | 'cancelled';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  mobile?: string;
  age?: number;
  gender?: '' | 'Female' | 'Male' | 'Other';
  preferredLanguage?: Language;
  blocked?: boolean;
  blockedReason?: string;
  welcomeEmailSent?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClinicInfo {
  name: string;
  address: string;
  timings: string;
  phone?: string;
}

export interface DoctorPublic {
  doctorId: string;
  slug: string;
  name: string;
  photoURL?: string;
  degree: string;
  experienceYears: number;
  registrationNumber: string;
  stateCouncil: string;
  specialization?: string;
  bio?: string;
  consultationFee?: number;
  clinics: ClinicInfo[];
  availableDays: string[];
  timeSlots: string[];
  languages?: string[];
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  blocked?: boolean;
  blockedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DoctorPrivate {
  doctorId: string;
  email: string;
  mobile: string;
  homeAddress: string;
  certificateName?: string;
  certificateDataUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  appointmentId: string;
  lockId: string;
  doctorId: string;
  doctorName: string;
  doctorSlug: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  patientId: string;
  patientName: string;
  patientEmail?: string;
  patientMobile?: string;
  patientAge: number;
  patientGender: 'Female' | 'Male' | 'Other';
  symptoms: string;
  medicalHistory?: string;
  consentGiven: boolean;
  date: string;
  slot: string;
  status: AppointmentStatus;
  consultationLink?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicineItem {
  name: string;
  dose: string;
  timing: string;
  duration: string;
}

export interface Prescription {
  prescriptionId: string;
  appointmentId: string;
  doctorId: string;
  doctorName: string;
  doctorDegree: string;
  doctorRegNumber: string;
  doctorStateCouncil?: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  patientId: string;
  patientName: string;
  patientAge: number;
  patientGender: 'Female' | 'Male' | 'Other';
  date: string;
  notes?: string;
  diagnosis: string;
  medicines: MedicineItem[];
  dietAdvice?: string;
  lifestyleAdvice?: string;
  aiDraftUsed?: boolean;
  status: 'draft' | 'approved';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiSuggestionDraft {
  isSampleData: boolean;
  label: string;
  disclaimer: string;
  suggestedDiagnosis: string;
  suggestedNotes: string;
  medicines: MedicineItem[];
  dietAdvice: string;
  lifestyleAdvice: string;
}

export const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DEFAULT_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
  '05:30 PM',
  '06:00 PM',
  '06:30 PM',
  '07:00 PM',
];

export function slugifyDoctorName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/^dr\.?\s+/i, 'dr-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'ayurveda-doctor';
}

export function buildLockId(doctorId: string, date: string, slot: string): string {
  const cleanSlot = slot.replace(/[^a-zA-Z0-9]+/g, '').toLowerCase();
  return `${doctorId.slice(0, 48)}_${date}_${cleanSlot}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function toIsoDate(year: number, monthIndex: number, day: number): string {
  const y = year;
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIso(now = new Date()): string {
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isPastDate(isoDate: string, now = new Date()): boolean {
  return isoDate < getTodayIso(now);
}

export function getMaxBookingIso(now = new Date()): string {
  const year = now.getFullYear();
  const targetMonth = now.getMonth() + 1;
  const maxDayInTargetMonth = new Date(year, targetMonth + 1, 0).getDate();
  const day = Math.min(now.getDate(), maxDayInTargetMonth);
  const dt = new Date(year, targetMonth, day);
  return toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export function isAfterMaxBookingDate(isoDate: string, now = new Date()): boolean {
  return isoDate > getMaxBookingIso(now);
}

/**
 * Parses common time slot strings like "09:00 AM", "2:30 pm", "14:00", or "10 AM"
 * into minutes since local midnight (0..1439). Returns null if unparseable.
 */
export function parseSlotToMinutes(slot: string): number | null {
  const clean = slot.trim().toUpperCase();
  const match = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3];
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'AM') {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

export function isSlotInPast(isoDate: string, slot: string, now = new Date()): boolean {
  const today = getTodayIso(now);
  if (isoDate < today) return true;
  if (isoDate > today) return false;
  const slotMins = parseSlotToMinutes(slot);
  if (slotMins === null) return false;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return slotMins <= nowMins;
}

export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getWeekdayShort(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()];
}

export function formatStatusLabel(status: AppointmentStatus): string {
  const map: Record<AppointmentStatus, string> = {
    booked: 'Booked',
    waiting: 'Waiting',
    in_consultation: 'In consultation',
    done: 'Done',
    cancelled: 'Cancelled',
  };
  return map[status] || status;
}
