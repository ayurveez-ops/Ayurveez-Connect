export type UserRole = 'patient' | 'doctor' | 'admin';
export type Language = 'en' | 'hi';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'locked';
export type AppointmentStatus =
  | 'payment_pending'
  | 'confirmed'
  | 'booked'
  | 'waiting'
  | 'in_consultation'
  | 'done'
  | 'cancelled';
export type PaymentStatus = 'pending' | 'verified' | 'rejected';
export type PayoutStatus = 'unpaid' | 'paid';
export type EmailDeliveryStatus = 'not_sent' | 'sent' | 'failed';

export const AYURVEEZ_PAYMENT_DETAILS = {
  payeeName: 'Ayurveez Connect',
  accountName: 'Ravi Shankar Kumar',
  upiId: 'thersk@axl',
  bankName: 'State Bank Of India',
  accountNumber: '41139275178',
  ifscCode: 'SBIN0061746',
  defaultPlatformFeePct: 2,
  supportEmail: 'ayurveez@gmail.com',
} as const;

export const AYURVEEZ_PAY_CONFIG = {
  baseUrl: 'https://ayurveez-pg.vercel.app',
  businessName: 'Ayurveez Connect',
  businessSlug: 'ayurveez-connect',
  websiteUrl: 'https://ayurveez-connect.vercel.app',
  consoleUrl: 'https://ayurveez-pg.vercel.app/?business=ayurveez-connect',
  defaultReturnUrl: 'https://ayurveez-connect.vercel.app',
  workshopProductId: 'prod_connect_workshop',
  workshopPriceInr: 999,
} as const;

export function buildAyurveezPayCheckoutUrl(params: {
  title?: string;
  amount?: number;
  product?: string;
  returnUrl?: string;
  gatewayBaseUrl?: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('business', AYURVEEZ_PAY_CONFIG.businessSlug);
  if (params.product) {
    qs.set('product', params.product);
  } else {
    if (params.title) qs.set('title', params.title);
    if (typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount > 0) {
      qs.set('amount', params.amount.toFixed(2).replace(/\.00$/, ''));
    }
  }
  const safeReturnUrl =
    params.returnUrl ||
    (typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : AYURVEEZ_PAY_CONFIG.defaultReturnUrl);
  qs.set('returnUrl', safeReturnUrl);
  const rawBase = (params.gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl).trim().replace(/\/+$/, '');
  const safeBase = /^https?:\/\//i.test(rawBase) ? rawBase : AYURVEEZ_PAY_CONFIG.baseUrl;
  return `${safeBase}/checkout?${qs.toString()}`;
}

export const MIN_BOOKING_LEAD_HOURS = 6;
export const AMOUNT_LOCK_HOURS = 48;

export interface PlatformSettings {
  platformFeePct: number;
  upiId?: string;
  accountName?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  businessName?: string;
  businessSlug?: 'ayurveez-connect';
  websiteUrl?: string;
  supportEmail?: string;
  gatewayBaseUrl?: string;
  verificationMode?: 'manual_bank';
  updatedAt?: unknown;
  updatedBy?: string;
}

export type CatalogProductCategory = 'workshop' | 'consultation' | 'package' | 'other';

export interface CatalogProduct {
  productId: string;
  businessSlug: 'ayurveez-connect';
  title: string;
  description?: string;
  category: CatalogProductCategory;
  priceInr: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AmountLock {
  roundedRupees: number;
  paise: number;
  amountPaise: number;
  bookingId: string;
  expiresAt?: unknown;
  createdAt?: unknown;
}

export interface PaymentQuote {
  bookingId: string;
  doctorId: string;
  doctorName: string;
  date: string;
  slot: string;
  consultationFee: number;
  platformFeePct: number;
  platformFee: number;
  roundUpDiff: number;
  roundedBaseRupees: number;
  uniquePaise: number;
  matchingAmount: number;
  totalPayable: number;
  amountPaise: number;
  amountLockId: string;
  upiUri: string;
  expiresAtMs: number;
  quoteToken: string;
}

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
  bookingId?: string;
  lockId: string;
  amountLockId?: string;
  doctorId: string;
  doctorName: string;
  doctorSlug: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  consultationMode?: 'online' | 'clinic';
  patientId: string;
  patientName: string;
  patientEmail?: string;
  patientMobile?: string;
  whatsappNumber?: string;
  messageConsent?: boolean;
  patientAge: number;
  patientHeightCm?: number;
  patientWeightKg?: number;
  patientBmi?: number;
  patientGender: 'Female' | 'Male' | 'Other';
  symptoms: string;
  medicalHistory?: string;
  consentGiven: boolean;
  date: string;
  slot: string;
  status: AppointmentStatus;
  consultationLink?: string;
  paymentStatus?: PaymentStatus;
  consultationFee?: number;
  platformFeePct?: number;
  platformFee?: number;
  roundUpDiff?: number;
  uniquePaise?: number;
  matchingAmount?: number;
  totalPayable?: number;
  amountPaise?: number;
  paymentSubmittedAt?: unknown;
  paymentVerifiedAt?: unknown;
  paymentRejectedAt?: unknown;
  paymentRejectionReason?: string;
  verificationEmailStatus?: EmailDeliveryStatus;
  verificationEmailError?: string;
  rejectionEmailStatus?: EmailDeliveryStatus;
  rejectionEmailError?: string;
  payoutStatus?: PayoutStatus;
  payoutAmount?: number;
  payoutReference?: string;
  payoutDate?: string;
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
  prakriti?: string;
  agni?: string;
  kostha?: string;
  selectedAcharya?: string;
  medicosData?: string;
  status: 'draft' | 'approved';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicosPrescriptionSnapshot {
  result: unknown;
  patientAddress?: string;
  patientContact?: string;
  diseaseInput: string;
  selectedAcharya: string;
  confirmedMedicines: Record<string, boolean>;
  confirmedShodhana: Record<string, boolean>;
  confirmedInvestigations: Record<string, boolean>;
  confirmedModernMedicines: Record<string, boolean>;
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

export function getSlotDateTime(isoDate: string, slot: string): Date | null {
  const [y, m, d] = isoDate.split('-').map(Number);
  const slotMins = parseSlotToMinutes(slot);
  if (!y || !m || !d || slotMins === null) return null;
  const hours = Math.floor(slotMins / 60);
  const minutes = slotMins % 60;
  return new Date(y, m - 1, d, hours, minutes, 0, 0);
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

export function isSlotWithinLeadWindow(
  isoDate: string,
  slot: string,
  now = new Date(),
  minHours = MIN_BOOKING_LEAD_HOURS
): boolean {
  const dt = getSlotDateTime(isoDate, slot);
  if (!dt) return false;
  return dt.getTime() - now.getTime() < minHours * 60 * 60 * 1000;
}

export function isSlotBookable(isoDate: string, slot: string, now = new Date()): boolean {
  return !isSlotInPast(isoDate, slot, now) && !isSlotWithinLeadWindow(isoDate, slot, now);
}

export function formatInr(amount: number | undefined | null): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return `₹${num.toFixed(2)}`;
}

export function isAppointmentConfirmed(apt: Appointment): boolean {
  if (apt.paymentStatus === 'pending' || apt.paymentStatus === 'rejected') return false;
  if (apt.status === 'payment_pending' || apt.status === 'cancelled') return false;
  return true;
}

export function getDoctorFacingStatusLabel(apt: Appointment): 'Payment pending' | 'Confirmed' | 'Cancelled' {
  if (apt.paymentStatus === 'rejected' || apt.status === 'cancelled') return 'Cancelled';
  if (apt.paymentStatus === 'pending' || apt.status === 'payment_pending') return 'Payment pending';
  return 'Confirmed';
}

export function formatTimestampDisplay(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string' || typeof ts === 'number') {
    const dt = new Date(ts);
    return Number.isNaN(dt.getTime())
      ? '—'
      : dt.toLocaleString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
  }
  const maybeTs = ts as { toDate?: () => Date; seconds?: number };
  if (typeof maybeTs.toDate === 'function') {
    const dt = maybeTs.toDate();
    return dt.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (typeof maybeTs.seconds === 'number') {
    const dt = new Date(maybeTs.seconds * 1000);
    return dt.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

export function buildWhatsAppVerifyUrl(apt: Appointment): string | null {
  const digits = (apt.whatsappNumber || apt.patientMobile || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  const bookingId = apt.bookingId || apt.appointmentId;
  const lines = [
    `Namaste ${apt.patientName},`,
    '',
    'Your payment has been verified and your consultation is CONFIRMED on Ayurveez Connect!',
    '',
    `Booking ID: ${bookingId}`,
    `Doctor: ${apt.doctorName}`,
    `Date & Time: ${formatDisplayDate(apt.date)} at ${apt.slot}`,
    apt.consultationMode === 'clinic'
      ? `Mode: Clinic Visit${apt.clinicName ? ` (${apt.clinicName})` : ''}`
      : 'Mode: Online Consultation',
    apt.consultationLink ? `Meeting Link: ${apt.consultationLink}` : '',
    apt.totalPayable !== undefined ? `Amount Paid: ${formatInr(apt.totalPayable)}` : '',
    '',
    'For any help, contact ayurveez@gmail.com',
    '— Ayurveez Connect Team',
  ].filter(Boolean);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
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
    payment_pending: 'Payment pending',
    confirmed: 'Confirmed',
    booked: 'Confirmed',
    waiting: 'Waiting',
    in_consultation: 'In consultation',
    done: 'Done',
    cancelled: 'Cancelled',
  };
  return map[status] || status;
}

export function stripSampleDraftLabel(text: string): string {
  return (text || '').replace(/\s*\(sample draft\)\s*/gi, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function calculateBmi(
  weightKgRaw?: number | string,
  heightCmRaw?: number | string
): { value: number; category: string } | null {
  const w = Number(weightKgRaw);
  const h = Number(heightCmRaw);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  if (h < 30 || h > 300 || w < 1 || w > 400) return null;
  const meters = h / 100;
  const bmi = Math.round((w / (meters * meters)) * 10) / 10;
  if (!Number.isFinite(bmi) || bmi <= 0) return null;
  let category = 'Normal weight';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi >= 30) category = 'Obese';
  else if (bmi >= 25) category = 'Overweight';
  return { value: bmi, category };
}
