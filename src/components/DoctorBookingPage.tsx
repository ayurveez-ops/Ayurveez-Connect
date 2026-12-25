import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  AlertCircle,
  Video,
  Building2,
  Copy,
  Check,
  Smartphone,
  Landmark,
  ShieldCheck,
  Zap,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  bookAppointmentAtomic,
  createYoupiPaymentSession,
  getBookedSlotsForDate,
  getDoctorBySlug,
  getYoupiGatewayStatus,
  requestServerPaymentQuote,
  type YoupiGatewayStatus,
  type YoupiPaymentSession,
} from '../lib/firestoreService';
import {
  AYURVEEZ_PAYMENT_DETAILS,
  calculateBmi,
  formatDisplayDate,
  formatInr,
  getMaxBookingIso,
  getTodayIso,
  getWeekdayShort,
  isAfterMaxBookingDate,
  isPastDate,
  isSlotBookable,
  isSlotInPast,
  isSlotWithinLeadWindow,
  MIN_BOOKING_LEAD_HOURS,
  toIsoDate,
  type Appointment,
  type DoctorPublic,
  type PaymentQuote,
} from '../lib/types';
import type { AppRoute } from './ShellHeader';

interface DoctorBookingPageProps {
  slug: string;
  navigate: (next: AppRoute) => void;
}

export const DoctorBookingPage: React.FC<DoctorBookingPageProps> = ({ slug, navigate }) => {
  const { user, profile, signInWithGoogle } = useAuth();
  const [doctor, setDoctor] = useState<DoctorPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const datePickerRef = useRef<HTMLDivElement | null>(null);
  const initializedDefaultDateRef = useRef(false);
  const [takenSlots, setTakenSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationMode, setConsultationMode] = useState<'online' | 'clinic'>('online');
  const [selectedClinicIdx, setSelectedClinicIdx] = useState(0);

  const [patientName, setPatientName] = useState(profile?.displayName || user?.displayName || '');
  const [patientEmail, setPatientEmail] = useState(profile?.email || user?.email || '');
  const [whatsappNumber, setWhatsappNumber] = useState(() =>
    (profile?.mobile || '').replace(/\D/g, '').slice(-10)
  );
  const [patientAge, setPatientAge] = useState(profile?.age ? String(profile.age) : '');
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>('cm');
  const [patientHeightCm, setPatientHeightCm] = useState('');
  const [patientHeightFt, setPatientHeightFt] = useState('');
  const [patientHeightIn, setPatientHeightIn] = useState('');
  const [patientWeightKg, setPatientWeightKg] = useState('');
  const [patientGender, setPatientGender] = useState<'Female' | 'Male' | 'Other'>(
    (profile?.gender as 'Female' | 'Male' | 'Other') || 'Female'
  );
  const [symptoms, setSymptoms] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [messageConsent, setMessageConsent] = useState(false);

  // Payment step state
  const [step, setStep] = useState<'form' | 'payment'>('form');
  const [paymentTab, setPaymentTab] = useState<'upi' | 'bank' | 'youpi'>('upi');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [youpiStatus, setYoupiStatus] = useState<YoupiGatewayStatus | null>(null);
  const [youpiSession, setYoupiSession] = useState<YoupiPaymentSession | null>(null);
  const [youpiBusy, setYoupiBusy] = useState(false);

  const [booking, setBooking] = useState(false);
  const [submittedApt, setSubmittedApt] = useState<Appointment | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDoctorBySlug(slug)
      .then((d) => {
        if (!active) return;
        if (!d || d.approvalStatus !== 'approved') {
          setDoctor(null);
          setError('This doctor profile is not currently accepting public bookings.');
        } else {
          setDoctor(d);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError('Could not load doctor profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!doctor) return;
    let active = true;
    setLoadingSlots(true);
    setSelectedSlot('');
    getBookedSlotsForDate(doctor.doctorId, selectedDate)
      .then((slots) => {
        if (active) setTakenSlots(slots);
      })
      .catch(() => {
        if (active) setTakenSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [doctor, selectedDate]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!calendarOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [calendarOpen]);

  // Automatically pick the first upcoming date with a slot at least 6 hours ahead
  useEffect(() => {
    if (!doctor || initializedDefaultDateRef.current) return;
    initializedDefaultDateRef.current = true;
    const currentNow = new Date();
    const maxIso = getMaxBookingIso(currentNow);
    for (let offset = 0; offset < 32; offset++) {
      const candidate = new Date(
        currentNow.getFullYear(),
        currentNow.getMonth(),
        currentNow.getDate() + offset
      );
      const iso = toIsoDate(candidate.getFullYear(), candidate.getMonth(), candidate.getDate());
      if (iso > maxIso) break;
      const wd = getWeekdayShort(iso);
      const dayOk = !doctor.availableDays.length || doctor.availableDays.includes(wd);
      if (!dayOk) continue;
      const hasOpenSlot = doctor.timeSlots.some((s) => isSlotBookable(iso, s, currentNow));
      if (hasOpenSlot) {
        setSelectedDate(iso);
        setCalendarMonth({ year: candidate.getFullYear(), month: candidate.getMonth() });
        break;
      }
    }
  }, [doctor]);

  useEffect(() => {
    if (step === 'form' && selectedSlot && !isSlotBookable(selectedDate, selectedSlot, now)) {
      setSelectedSlot('');
    }
  }, [now, selectedDate, selectedSlot, step]);

  useEffect(() => {
    if (profile?.displayName && !patientName) setPatientName(profile.displayName);
    if ((profile?.email || user?.email) && !patientEmail) {
      setPatientEmail(profile?.email || user?.email || '');
    }
    if (profile?.mobile && !whatsappNumber) {
      setWhatsappNumber(profile.mobile.replace(/\D/g, '').slice(-10));
    }
    if (profile?.age && !patientAge) setPatientAge(String(profile.age));
  }, [profile, user, patientName, patientEmail, whatsappNumber, patientAge]);

  // Generate QR code locally (no third-party image leak)
  useEffect(() => {
    if (!paymentQuote?.upiUri) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(paymentQuote.upiUri, {
      width: 260,
      margin: 2,
      color: {
        dark: '#0D3B2E',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [paymentQuote]);

  // Check whether self-hosted YouPI-PG gateway is configured on the server
  useEffect(() => {
    if (step !== 'payment') return;
    let active = true;
    getYoupiGatewayStatus().then((status) => {
      if (active) setYoupiStatus(status);
    });
    return () => {
      active = false;
    };
  }, [step]);

  const switchHeightUnit = (next: 'cm' | 'ft') => {
    if (next === heightUnit) return;
    if (next === 'ft') {
      const cm = Number(patientHeightCm);
      if (Number.isFinite(cm) && cm > 0) {
        const totalInches = cm / 2.54;
        const ft = Math.floor(totalInches / 12);
        const inches = Math.round((totalInches - ft * 12) * 10) / 10;
        setPatientHeightFt(String(ft));
        setPatientHeightIn(inches > 0 ? String(inches) : '0');
      } else {
        setPatientHeightFt('');
        setPatientHeightIn('');
      }
    } else {
      const ft = Number(patientHeightFt) || 0;
      const inches = Number(patientHeightIn) || 0;
      if (ft > 0 || inches > 0) {
        const cm = Math.round((ft * 12 + inches) * 2.54 * 10) / 10;
        setPatientHeightCm(String(cm));
      } else {
        setPatientHeightCm('');
      }
    }
    setHeightUnit(next);
  };

  const getEffectiveHeightCm = (): string => {
    if (heightUnit === 'cm') return patientHeightCm;
    const ft = patientHeightFt.trim() ? Number(patientHeightFt) : 0;
    const inches = patientHeightIn.trim() ? Number(patientHeightIn) : 0;
    if (!Number.isFinite(ft) || !Number.isFinite(inches) || (ft <= 0 && inches <= 0)) return '';
    return String(Math.round((ft * 12 + inches) * 2.54 * 10) / 10);
  };

  const handleStartYoupiCheckout = async () => {
    if (!paymentQuote) return;
    setYoupiBusy(true);
    setError(null);
    try {
      const cleanWhatsapp = whatsappNumber.replace(/\D/g, '').slice(-10);
      const session = await createYoupiPaymentSession({
        quoteToken: paymentQuote.quoteToken,
        customerName: patientName.trim() || 'Patient',
        customerEmail: patientEmail.trim().toLowerCase(),
        customerPhone: cleanWhatsapp,
      });
      setYoupiSession(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start YouPI-PG checkout session.'
      );
    } finally {
      setYoupiBusy(false);
    }
  };

  const copyValue = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const validateForm = (): string | null => {
    const freshNow = new Date();
    if (isPastDate(selectedDate, freshNow)) {
      return 'Cannot book a date in the past. Please choose an upcoming date.';
    }
    if (isAfterMaxBookingDate(selectedDate, freshNow)) {
      return 'Bookings are only open up to 1 upcoming month.';
    }
    if (!selectedSlot) {
      return 'Please pick an available time slot.';
    }
    if (isSlotInPast(selectedDate, selectedSlot, freshNow)) {
      setNow(freshNow);
      setSelectedSlot('');
      return 'That time slot has already passed. Please pick an upcoming time slot.';
    }
    if (isSlotWithinLeadWindow(selectedDate, selectedSlot, freshNow, MIN_BOOKING_LEAD_HOURS)) {
      setNow(freshNow);
      setSelectedSlot('');
      return `Only slots at least ${MIN_BOOKING_LEAD_HOURS} hours ahead can be booked. Please pick a later time slot.`;
    }
    if (!patientName.trim() || !patientAge || Number(patientAge) <= 0) {
      return 'Please enter your name and valid age.';
    }
    const cleanEmail = patientEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return 'Please enter a valid email address to receive your booking ID and meeting link.';
    }
    const cleanWhatsapp = whatsappNumber.replace(/\D/g, '');
    if (cleanWhatsapp.length !== 10) {
      return 'Please enter a valid 10-digit WhatsApp number.';
    }
    if (symptoms.trim().length < 2) {
      return 'Please describe your main symptoms.';
    }
    if (!consentGiven) {
      return 'Please confirm teleconsultation consent before continuing.';
    }
    if (!messageConsent) {
      return 'Please give consent to receive your booking ID and meeting link via email and WhatsApp.';
    }
    return null;
  };

  const fetchQuoteAndProceed = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!doctor || !user) return;
    const validationErr = validateForm();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setQuoteLoading(true);
    setError(null);
    try {
      const quote = await requestServerPaymentQuote({
        doctorId: doctor.doctorId,
        consultationFeeEstimate: doctor.consultationFee ?? 0,
        date: selectedDate,
        slot: selectedSlot,
      });
      setPaymentQuote(quote);
      setStep('payment');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to calculate payment amount right now.'
      );
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleConfirmPaid = async () => {
    if (!doctor || !user || !paymentQuote) return;
    setBooking(true);
    setError(null);
    try {
      const isClinicVisit = consultationMode === 'clinic';
      const clinic = isClinicVisit
        ? doctor.clinics[selectedClinicIdx] || doctor.clinics[0] || null
        : null;
      const effectiveHeightStr = getEffectiveHeightCm();
      const computedBmi = calculateBmi(patientWeightKg, effectiveHeightStr);
      const parsedHeight = effectiveHeightStr.trim() ? Number(effectiveHeightStr) : undefined;
      const parsedWeight = patientWeightKg.trim() ? Number(patientWeightKg) : undefined;
      const cleanWhatsapp = whatsappNumber.replace(/\D/g, '').slice(-10);

      const apt = await bookAppointmentAtomic({
        doctor,
        clinic,
        consultationMode,
        patientId: user.uid,
        patientName: patientName.trim(),
        patientEmail: patientEmail.trim().toLowerCase(),
        patientMobile: cleanWhatsapp,
        whatsappNumber: cleanWhatsapp,
        messageConsent: true,
        patientAge: Number(patientAge),
        patientHeightCm: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : undefined,
        patientWeightKg: parsedWeight && Number.isFinite(parsedWeight) ? parsedWeight : undefined,
        patientBmi: computedBmi ? computedBmi.value : undefined,
        patientGender,
        symptoms: symptoms.trim(),
        medicalHistory: medicalHistory.trim(),
        date: selectedDate,
        slot: selectedSlot,
        consentGiven: true,
        paymentQuote,
      });
      setSubmittedApt(apt);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit booking payment.');
      if (err instanceof Error && err.message.includes('just been booked')) {
        const refreshed = await getBookedSlotsForDate(doctor.doctorId, selectedDate).catch(() => []);
        setTakenSlots(refreshed);
        setStep('form');
      }
    } finally {
      setBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="h-64 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      </div>
    );
  }

  if (!doctor) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">Doctor unavailable</h1>
        <p className="text-sm text-[#4A645B]">{error || 'No verified doctor matches this link.'}</p>
        <button
          type="button"
          onClick={() => navigate({ view: 'find_doctor' })}
          className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Browse verified doctors
        </button>
      </div>
    );
  }

  if (submittedApt) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-[#FDF4DF] border border-[#C49A3B]/50 flex items-center justify-center mx-auto">
            <Clock className="w-7 h-7 text-[#9E7420]" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Payment submitted
          </h1>
          <p className="text-sm text-[#2C4A3F] leading-relaxed bg-[#E3EFEA] border border-[#1B6650]/30 p-4 rounded-xl font-medium">
            We are verifying your payment. This generally takes 3-4 hours. Your booking ID and
            meeting link will be sent to your email and WhatsApp.
          </p>

          <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-sm text-[#2C4A3F] space-y-1.5 text-left">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E4D9BE]">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                Booking ID
              </span>
              <span className="font-mono font-bold text-[#0D3B2E]">
                {submittedApt.bookingId || submittedApt.appointmentId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Doctor</span>
              <span className="font-semibold text-[#0D3B2E]">{submittedApt.doctorName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Date &amp; Time</span>
              <span className="tabular-nums font-medium">
                {formatDisplayDate(submittedApt.date)} · {submittedApt.slot}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Mode</span>
              <span className="font-semibold text-[#1B6650]">
                {submittedApt.consultationMode === 'clinic' ? 'Clinic Visit' : 'Online Consultation'}
              </span>
            </div>
            {submittedApt.consultationMode === 'clinic' && submittedApt.clinicName && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#4A645B]">Clinic</span>
                <span className="text-right font-medium">{submittedApt.clinicName}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E4D9BE]">
              <span className="text-xs font-semibold text-[#0D3B2E]">Total Paid</span>
              <span className="font-mono font-bold text-[#0D3B2E] tabular-nums">
                {formatInr(submittedApt.totalPayable)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#4A645B]">Updates sent to</span>
              <span className="text-xs text-right text-[#0D3B2E]">
                {submittedApt.patientEmail} · +91 {submittedApt.whatsappNumber}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate({ view: 'my_appointments' })}
            className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer"
          >
            View My Appointments
          </button>
        </div>
      </div>
    );
  }

  const todayIso = getTodayIso(now);
  const maxBookingIso = getMaxBookingIso(now);
  const [maxYear, maxMonth] = maxBookingIso.split('-').map((n) => Number(n));
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const canGoPrevMonth =
    calendarMonth.year > currentYear ||
    (calendarMonth.year === currentYear && calendarMonth.month > currentMonth);
  const canGoNextMonth =
    calendarMonth.year < maxYear ||
    (calendarMonth.year === maxYear && calendarMonth.month < maxMonth - 1);

  const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(
    'en-IN',
    { month: 'long', year: 'numeric' }
  );

  const firstDay = new Date(calendarMonth.year, calendarMonth.month, 1).getDay();
  const daysInMonth = new Date(calendarMonth.year, calendarMonth.month + 1, 0).getDate();
  const calendarCells: ({ iso: string; day: number } | null)[] = [];
  for (let i = 0; i < firstDay; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push({ iso: toIsoDate(calendarMonth.year, calendarMonth.month, d), day: d });
  }

  const weekday = getWeekdayShort(selectedDate);
  const isDayAvailable = !doctor.availableDays.length || doctor.availableDays.includes(weekday);
  const noBookableSlotsToday =
    selectedDate === todayIso &&
    doctor.timeSlots.length > 0 &&
    doctor.timeSlots.every((slot) => !isSlotBookable(selectedDate, slot, now));

  const goPrevMonth = () => {
    if (!canGoPrevMonth) return;
    setCalendarMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNextMonth = () => {
    if (!canGoNextMonth) return;
    setCalendarMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const inputCls =
    'w-full px-4 py-3 rounded-xl bg-white border border-[#E4D9BE] text-base text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';
  const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <button
        type="button"
        onClick={() => (step === 'payment' ? setStep('form') : navigate({ view: 'find_doctor' }))}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D3B2E] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        {step === 'payment' ? 'Back to booking details' : 'All verified doctors'}
      </button>

      {/* Doctor Profile Card */}
      <section className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] p-6 sm:p-8 flex flex-col sm:flex-row gap-5 items-start">
        {doctor.photoURL ? (
          <img
            src={doctor.photoURL}
            alt={doctor.name}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-[#C49A3B] shrink-0"
          />
        ) : (
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[#134E3C] text-[#D8B45F] flex items-center justify-center font-display text-4xl font-semibold shrink-0 border border-[#C49A3B]/50">
            {doctor.name.charAt(0)}
          </div>
        )}
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#D8B45F]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Verified Ayurvedic Doctor
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">{doctor.name}</h1>
          <p className="text-sm text-[#D6E4DE]">
            {doctor.degree}
            {doctor.specialization ? ` · ${doctor.specialization}` : ''}
          </p>
          <p className="text-xs text-[#B6CFC5] tabular-nums">
            {doctor.experienceYears} years exp · Reg: {doctor.registrationNumber} ({doctor.stateCouncil})
          </p>
          {doctor.consultationFee !== undefined && doctor.consultationFee > 0 && (
            <p className="text-sm font-semibold text-[#D8B45F] tabular-nums pt-1">
              Consultation fee: ₹{doctor.consultationFee}
            </p>
          )}
          {doctor.bio && (
            <p className="text-sm text-[#E9F2EE] pt-2 leading-relaxed">{doctor.bio}</p>
          )}
        </div>
      </section>

      {/* Sign-in gate */}
      {!user ? (
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-4">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0D3B2E]">
            Sign in to book your consultation
          </h2>
          <p className="text-sm text-[#355248] max-w-md mx-auto">
            Use your Google account to reserve a private time slot with {doctor.name} and receive your digital prescription.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle('patient')}
            className="w-full sm:w-auto px-8 py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer"
          >
            Continue with Google
          </button>
        </div>
      ) : step === 'payment' && paymentQuote ? (
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E4D9BE] pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9E7420]">
                Step 2 of 2 · Complete Payment
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0D3B2E]">
                Pay exact amount to confirm
              </h2>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-[11px] uppercase tracking-wider text-[#5A736A]">Booking ID</div>
              <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-[#0D3B2E] bg-[#F2EBD9] px-2.5 py-1 rounded-lg">
                <span>{paymentQuote.bookingId}</span>
                <button
                  type="button"
                  onClick={() => copyValue('bookingId', paymentQuote.bookingId)}
                  aria-label="Copy booking ID"
                  className="text-[#1B6650] cursor-pointer"
                >
                  {copiedKey === 'bookingId' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Server-Calculated Amount Breakdown */}
          <div className="rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#D6E4DE]">Consultation fee</span>
              <span className="font-mono tabular-nums">{formatInr(paymentQuote.consultationFee)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#D6E4DE]">
                Platform fee ({paymentQuote.platformFeePct}%)
              </span>
              <span className="font-mono tabular-nums">{formatInr(paymentQuote.platformFee)}</span>
            </div>
            {paymentQuote.roundUpDiff > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#D6E4DE]">Round-off to next rupee</span>
                <span className="font-mono tabular-nums">+{formatInr(paymentQuote.roundUpDiff)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#D6E4DE]">
                Matching amount <span className="text-[11px] text-[#B6CFC5]">(unique paise)</span>
              </span>
              <span className="font-mono tabular-nums text-[#D8B45F]">
                +{formatInr(paymentQuote.matchingAmount)}
              </span>
            </div>
            <div className="pt-3 border-t border-[#FAF6EE]/20 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#D8B45F] font-semibold">
                  Total Payable
                </div>
                <div className="text-[11px] text-[#B6CFC5]">
                  Please pay this exact amount so we can match it in 3-4 hours
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#FAF6EE] tabular-nums">
                  {formatInr(paymentQuote.totalPayable)}
                </span>
                <button
                  type="button"
                  onClick={() => copyValue('amount', paymentQuote.totalPayable.toFixed(2))}
                  aria-label="Copy exact amount"
                  className="p-2 rounded-lg bg-[#134E3C] text-[#D8B45F] hover:bg-[#1B6650] cursor-pointer"
                >
                  {copiedKey === 'amount' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Payment Method Tabs */}
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F2EBD9] border border-[#E4D9BE]">
              <button
                type="button"
                onClick={() => setPaymentTab('upi')}
                className={`py-2.5 px-2 rounded-lg text-[11px] sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  paymentTab === 'upi'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                    : 'text-[#0D3B2E] hover:bg-white/60'
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span className="truncate">UPI / QR</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentTab('bank')}
                className={`py-2.5 px-2 rounded-lg text-[11px] sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  paymentTab === 'bank'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                    : 'text-[#0D3B2E] hover:bg-white/60'
                }`}
              >
                <Landmark className="w-4 h-4 shrink-0" />
                <span className="truncate">Bank Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentTab('youpi')}
                className={`py-2.5 px-2 rounded-lg text-[11px] sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  paymentTab === 'youpi'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                    : 'text-[#0D3B2E] hover:bg-white/60'
                }`}
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span className="truncate">YouPI PG</span>
              </button>
            </div>

            {paymentTab === 'upi' ? (
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E4D9BE] flex flex-col sm:flex-row items-center gap-6">
                <div className="shrink-0 p-3 rounded-2xl bg-white border-2 border-[#0D3B2E]/15 shadow-xs">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`UPI QR code to pay ${formatInr(paymentQuote.totalPayable)} to ${AYURVEEZ_PAYMENT_DETAILS.upiId}`}
                      className="w-44 h-44 sm:w-48 sm:h-48 block"
                    />
                  ) : (
                    <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-xl bg-[#F2EBD9] animate-pulse" />
                  )}
                </div>

                <div className="flex-1 space-y-4 w-full text-center sm:text-left">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                      Ayurveez UPI ID
                    </div>
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE]">
                      <span className="font-mono text-base font-bold text-[#0D3B2E]">
                        {AYURVEEZ_PAYMENT_DETAILS.upiId}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue('upi', AYURVEEZ_PAYMENT_DETAILS.upiId)}
                        className="text-xs font-semibold text-[#1B6650] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'upi' ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-[#4A645B]">
                      Scan this QR with GPay, PhonePe, Paytm, or any UPI app. The exact amount{' '}
                      <strong>{formatInr(paymentQuote.totalPayable)}</strong> is prefilled.
                    </p>
                  </div>

                  <a
                    href={paymentQuote.upiUri}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-sm font-bold transition-colors"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Pay {formatInr(paymentQuote.totalPayable)} via UPI App</span>
                  </a>
                </div>
              </div>
            ) : paymentTab === 'bank' ? (
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E4D9BE] space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                  Direct Bank Account Transfer (IMPS / NEFT / RTGS)
                </div>
                <div className="divide-y divide-[#ECE6D8] text-sm">
                  <BankRow
                    label="Account Name"
                    value={AYURVEEZ_PAYMENT_DETAILS.accountName}
                    copyKey="name"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                  />
                  <BankRow
                    label="Bank Name"
                    value={AYURVEEZ_PAYMENT_DETAILS.bankName}
                    copyKey="bank"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                  />
                  <BankRow
                    label="Account Number"
                    value={AYURVEEZ_PAYMENT_DETAILS.accountNumber}
                    copyKey="acc"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                    mono
                  />
                  <BankRow
                    label="IFSC Code"
                    value={AYURVEEZ_PAYMENT_DETAILS.ifscCode}
                    copyKey="ifsc"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                    mono
                  />
                  <BankRow
                    label="Exact Amount"
                    value={paymentQuote.totalPayable.toFixed(2)}
                    displayValue={formatInr(paymentQuote.totalPayable)}
                    copyKey="bankAmt"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                    mono
                  />
                  <BankRow
                    label="Remark / Note"
                    value={paymentQuote.bookingId}
                    copyKey="remark"
                    copiedKey={copiedKey}
                    onCopy={copyValue}
                    mono
                  />
                </div>
              </div>
            ) : (
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E4D9BE] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                    YouPI-PG Payment Gateway
                  </div>
                  <a
                    href="https://github.com/youpi-pg/YouPI-PG"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-[#1B6650] hover:underline inline-flex items-center gap-1"
                  >
                    <span>YouPI-PG docs</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {youpiStatus?.configured ? (
                  <div className="space-y-4">
                    <p className="text-xs text-[#355248] leading-relaxed">
                      Connected to <strong className="font-mono">{youpiStatus.gatewayHost}</strong>. Start a secure YouPI-PG checkout session for the exact amount{' '}
                      <strong>{formatInr(paymentQuote.totalPayable)}</strong> (booking ID{' '}
                      <strong className="font-mono">{paymentQuote.bookingId}</strong>).
                    </p>

                    {!youpiSession ? (
                      <button
                        type="button"
                        disabled={youpiBusy}
                        onClick={() => void handleStartYoupiCheckout()}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Zap className="w-4 h-4 text-[#D8B45F]" />
                        <span>
                          {youpiBusy
                            ? 'Creating YouPI session...'
                            : `Pay ${formatInr(paymentQuote.totalPayable)} with YouPI-PG`}
                        </span>
                      </button>
                    ) : (
                      <div className="p-4 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 space-y-3 text-xs text-[#0D3B2E]">
                        <div>
                          Session created for <strong className="font-mono">{youpiSession.bookingId}</strong>
                          {youpiSession.sessionId ? ` (ID: ${youpiSession.sessionId})` : ''}.
                        </div>
                        {youpiSession.checkoutUrl ? (
                          <a
                            href={youpiSession.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] font-semibold"
                          >
                            <span>Open YouPI Checkout</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <p className="text-[#2C4A3F]">
                            Complete the transfer using the UPI / QR tab and click &ldquo;I have paid&rdquo; below.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/40 space-y-2 text-xs text-[#5E440C]">
                    <p className="font-semibold text-[#0D3B2E]">
                      YouPI-PG gateway is ready to connect
                    </p>
                    <p className="leading-relaxed">
                      Deploy your self-hosted YouPI-PG server and add{' '}
                      <strong className="font-mono">YOUPI_BASE_URL</strong>,{' '}
                      <strong className="font-mono">YOUPI_MERCHANT_ID</strong>,{' '}
                      <strong className="font-mono">YOUPI_MERCHANT_KEY</strong>, and{' '}
                      <strong className="font-mono">YOUPI_WEBHOOK_SECRET</strong> in server
                      environment secrets to enable one-click gateway checkout. In the meantime,
                      please pay using the <strong>UPI / QR</strong> or{' '}
                      <strong>Bank Transfer</strong> tab above.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/40 flex items-start gap-2.5 text-xs text-[#5E440C]">
            <ShieldCheck className="w-4 h-4 text-[#9E7420] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Do not round off the amount. Your unique paise amount (
              <strong>{formatInr(paymentQuote.matchingAmount)}</strong>) is reserved exclusively for
              this booking for 48 hours so our team can verify your transfer directly from the bank
              statement.
            </p>
          </div>

          <div>
            <button
              type="button"
              disabled={booking || quoteLoading}
              onClick={() => void handleConfirmPaid()}
              className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer disabled:opacity-50 transition-colors"
            >
              {booking ? 'Submitting booking...' : 'I have paid'}
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={fetchQuoteAndProceed}
          className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
              Reserve your slot
            </h2>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9E7420]">
              Step 1 of 2
            </span>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Consultation Mode Selector */}
          <div>
            <label className={labelCls}>Consultation type</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConsultationMode('online')}
                className={`p-4 rounded-xl border text-left cursor-pointer transition-colors flex items-start gap-3 ${
                  consultationMode === 'online'
                    ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]'
                    : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E]'
                }`}
              >
                <Video
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    consultationMode === 'online' ? 'text-[#D8B45F]' : 'text-[#1B6650]'
                  }`}
                />
                <div>
                  <div className="text-sm font-semibold">Online consultation</div>
                  <div
                    className={`text-xs mt-0.5 ${
                      consultationMode === 'online' ? 'text-[#D6E4DE]' : 'text-[#4A645B]'
                    }`}
                  >
                    Video or phone call from home
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={!doctor.clinics.length}
                onClick={() => setConsultationMode('clinic')}
                className={`p-4 rounded-xl border text-left transition-colors flex items-start gap-3 ${
                  !doctor.clinics.length
                    ? 'bg-[#EFEBE0] text-[#9A9385] border-[#DED7C6] opacity-60 cursor-not-allowed'
                    : consultationMode === 'clinic'
                      ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E] cursor-pointer'
                      : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E] cursor-pointer'
                }`}
              >
                <Building2
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    consultationMode === 'clinic' ? 'text-[#D8B45F]' : 'text-[#1B6650]'
                  }`}
                />
                <div>
                  <div className="text-sm font-semibold">Clinic visit</div>
                  <div
                    className={`text-xs mt-0.5 ${
                      consultationMode === 'clinic' ? 'text-[#D6E4DE]' : 'text-[#4A645B]'
                    }`}
                  >
                    {doctor.clinics.length ? 'Visit the doctor in person' : 'No clinic listed'}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Clinic Selection — ONLY for Clinic Visit */}
          {consultationMode === 'clinic' && doctor.clinics.length > 0 && (
            <div>
              <label className={labelCls}>Choose clinic / location</label>
              <div className="space-y-2">
                {doctor.clinics.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedClinicIdx(idx)}
                    className={`w-full text-left p-4 rounded-xl border cursor-pointer transition-colors ${
                      selectedClinicIdx === idx
                        ? 'bg-[#E3EFEA] border-[#0D3B2E]'
                        : 'bg-white border-[#E4D9BE]'
                    }`}
                  >
                    <div className="text-sm font-semibold text-[#0D3B2E]">{c.name}</div>
                    <div className="text-xs text-[#4A645B] inline-flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {c.address} {c.timings ? `· ${c.timings}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Date Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div ref={datePickerRef} className="relative">
              <label className={labelCls}>
                <CalendarDays className="w-3.5 h-3.5 inline mr-1" />
                Pick date
              </label>
              <button
                type="button"
                aria-expanded={calendarOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  const [sy, sm] = selectedDate.split('-').map(Number);
                  if (!calendarOpen && sy && sm) {
                    setCalendarMonth({ year: sy, month: sm - 1 });
                  }
                  setCalendarOpen((prev) => !prev);
                }}
                className={`${inputCls} tabular-nums flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#0D3B2E]`}
              >
                <span className="font-medium text-[#0D3B2E]">
                  {formatDisplayDate(selectedDate)}
                </span>
                <CalendarDays className="w-4 h-4 text-[#1B6650] shrink-0" />
              </button>

              {calendarOpen && (
                <div
                  role="dialog"
                  aria-label="Choose appointment date"
                  className="absolute left-0 top-full mt-2 z-30 w-[300px] sm:w-[320px] max-w-[calc(100vw-3rem)] rounded-2xl bg-white border border-[#E4D9BE] shadow-xl p-4"
                >
                  <div className="flex items-center justify-between mb-3">
                    <button
                      type="button"
                      onClick={goPrevMonth}
                      disabled={!canGoPrevMonth}
                      aria-label="Previous month"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                        canGoPrevMonth
                          ? 'border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer'
                          : 'border-[#ECE6D8] text-[#B8B1A2] opacity-40 cursor-not-allowed'
                      }`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm font-semibold text-[#0D3B2E]">{monthLabel}</span>
                    <button
                      type="button"
                      onClick={goNextMonth}
                      disabled={!canGoNextMonth}
                      aria-label="Next month"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                        canGoNextMonth
                          ? 'border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#FAF6EE] cursor-pointer'
                          : 'border-[#ECE6D8] text-[#B8B1A2] opacity-40 cursor-not-allowed'
                      }`}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 mb-1 text-center">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                      <div
                        key={d}
                        className="text-[11px] font-semibold uppercase tracking-wide text-[#5A736A] py-1"
                      >
                        {d}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarCells.map((cell, idx) => {
                      if (!cell) return <div key={`empty-${idx}`} />;
                      const past = isPastDate(cell.iso, now);
                      const beyondMax = isAfterMaxBookingDate(cell.iso, now);
                      const wd = getWeekdayShort(cell.iso);
                      const doctorOff =
                        doctor.availableDays.length > 0 && !doctor.availableDays.includes(wd);
                      const isToday = cell.iso === todayIso;
                      const isSelected = cell.iso === selectedDate;
                      const disabled = past || beyondMax || doctorOff;

                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setError(null);
                            setSelectedDate(cell.iso);
                            setCalendarOpen(false);
                          }}
                          title={
                            past
                              ? 'Past date (unavailable)'
                              : beyondMax
                                ? 'Bookings open up to 1 upcoming month only'
                                : doctorOff
                                  ? `Doctor unavailable on ${wd}`
                                  : formatDisplayDate(cell.iso)
                          }
                          className={`h-9 rounded-lg text-xs tabular-nums transition-all border ${
                            past
                              ? 'bg-[#F2EDE1] text-[#9A9385] border-transparent opacity-35 blur-[0.45px] line-through cursor-not-allowed'
                              : beyondMax
                                ? 'bg-[#F5F2EA] text-[#A8A194] border-transparent opacity-35 blur-[0.35px] cursor-not-allowed'
                                : doctorOff
                                  ? 'bg-[#FAF6EE] text-[#9E9789] border-dashed border-[#DFD8C8] opacity-45 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E] font-bold ring-2 ring-[#C49A3B]/60 cursor-pointer'
                                    : isToday
                                      ? 'bg-[#FDF4DF] text-[#0D3B2E] border-[#C49A3B] font-bold hover:bg-[#0D3B2E]/10 cursor-pointer'
                                      : 'bg-white text-[#0D3B2E] border-[#E4D9BE] font-semibold hover:border-[#0D3B2E] hover:bg-[#E3EFEA] cursor-pointer'
                          }`}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-xs text-[#4A645B] mt-1">
                Available days: {doctor.availableDays.join(', ')} · Up to{' '}
                {formatDisplayDate(maxBookingIso)}
              </p>
            </div>
          </div>

          {/* Slot Picker (strictly >= 6 hours ahead) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={labelCls}>
                <Clock className="w-3.5 h-3.5 inline mr-1" />
                Pick time slot (at least {MIN_BOOKING_LEAD_HOURS} hours ahead)
              </label>
              <span className="text-[11px] font-medium text-[#5A736A] tabular-nums">
                Now: {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            {!isDayAvailable ? (
              <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-sm text-[#7A3E1D]">
                Doctor is not available on {weekday}. Please choose another day.
              </div>
            ) : loadingSlots ? (
              <div className="h-12 rounded-xl bg-[#F2EBD9] animate-pulse" />
            ) : (
              <>
                {noBookableSlotsToday && (
                  <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-xs font-medium text-[#7A3E1D]">
                    No slots remain at least {MIN_BOOKING_LEAD_HOURS} hours ahead today. Please choose tomorrow or an upcoming date.
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {doctor.timeSlots.map((slot) => {
                    const taken = takenSlots.includes(slot);
                    const past = isSlotInPast(selectedDate, slot, now);
                    const tooSoon = !past && isSlotWithinLeadWindow(selectedDate, slot, now, MIN_BOOKING_LEAD_HOURS);
                    const disabled = taken || past || tooSoon;
                    const active = !disabled && selectedSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setError(null);
                          setSelectedSlot(slot);
                        }}
                        title={
                          past
                            ? 'This time slot has already passed'
                            : tooSoon
                              ? `Requires at least ${MIN_BOOKING_LEAD_HOURS} hours notice`
                              : taken
                                ? 'Already booked'
                                : `Select ${slot}`
                        }
                        className={`py-2.5 px-2 rounded-xl border tabular-nums transition-all flex flex-col items-center justify-center ${
                          past || tooSoon
                            ? 'bg-[#EFEBE0] text-[#9A9385] border-[#DED7C6] opacity-40 blur-[0.4px] cursor-not-allowed'
                            : taken
                              ? 'bg-[#EAE4D6] text-[#7D7668] border-[#DCD4C2] opacity-60 cursor-not-allowed'
                              : active
                                ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E] cursor-pointer shadow-xs'
                                : 'bg-white text-[#0D3B2E] border-[#E4D9BE] hover:border-[#0D3B2E] cursor-pointer'
                        }`}
                      >
                        <span className={`text-sm font-semibold ${disabled ? 'line-through' : ''}`}>
                          {slot}
                        </span>
                        {past && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">Passed</span>
                        )}
                        {tooSoon && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">&lt; 6h notice</span>
                        )}
                        {!past && !tooSoon && taken && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">Booked</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Patient Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Patient name *</label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Email ID *</label>
              <input
                type="email"
                value={patientEmail}
                onChange={(e) => setPatientEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>WhatsApp number (10 digits) *</label>
              <div className="flex items-center">
                <span className="px-3 py-3 rounded-l-xl bg-[#F2EBD9] border border-r-0 border-[#E4D9BE] text-sm font-semibold text-[#0D3B2E]">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className={`${inputCls} rounded-l-none tabular-nums`}
                  required
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Age (years) *</label>
              <input
                type="number"
                min={0}
                max={120}
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                className={`${inputCls} tabular-nums`}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Gender</label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value as 'Female' | 'Male' | 'Other')}
                className={inputCls}
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Weight (kg)</label>
                <input
                  type="number"
                  min={1}
                  max={400}
                  step="0.1"
                  value={patientWeightKg}
                  onChange={(e) => setPatientWeightKg(e.target.value)}
                  placeholder="68"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#355248]">
                    Height ({heightUnit})
                  </label>
                  <div className="inline-flex rounded-lg border border-[#E4D9BE] bg-[#F2EBD9] p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => switchHeightUnit('cm')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                        heightUnit === 'cm'
                          ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                          : 'text-[#355248] hover:text-[#0D3B2E]'
                      }`}
                    >
                      cm
                    </button>
                    <button
                      type="button"
                      onClick={() => switchHeightUnit('ft')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                        heightUnit === 'ft'
                          ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                          : 'text-[#355248] hover:text-[#0D3B2E]'
                      }`}
                    >
                      ft
                    </button>
                  </div>
                </div>
                {heightUnit === 'cm' ? (
                  <input
                    type="number"
                    min={30}
                    max={300}
                    step="0.1"
                    value={patientHeightCm}
                    onChange={(e) => setPatientHeightCm(e.target.value)}
                    placeholder="170"
                    className={`${inputCls} tabular-nums`}
                  />
                ) : (
                  <div className="space-y-1">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="relative">
                        <input
                          type="number"
                          min={1}
                          max={9}
                          step="1"
                          value={patientHeightFt}
                          onChange={(e) => setPatientHeightFt(e.target.value)}
                          placeholder="5"
                          aria-label="Height in feet"
                          className={`${inputCls} pr-8 tabular-nums`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#5A736A]">
                          ft
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={11.9}
                          step="0.5"
                          value={patientHeightIn}
                          onChange={(e) => setPatientHeightIn(e.target.value)}
                          placeholder="7"
                          aria-label="Height in inches"
                          className={`${inputCls} pr-8 tabular-nums`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#5A736A]">
                          in
                        </span>
                      </div>
                    </div>
                    {getEffectiveHeightCm() && (
                      <div className="text-[10px] text-[#5A736A] tabular-nums">
                        = {getEffectiveHeightCm()} cm
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {(() => {
            const bmi = calculateBmi(patientWeightKg, getEffectiveHeightCm());
            if (!bmi) return null;
            return (
              <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0D3B2E]">
                  Calculated BMI: <span className="text-sm tabular-nums">{bmi.value}</span> kg/m²
                </span>
                <span className="font-semibold text-[#1B6650]">{bmi.category}</span>
              </div>
            );
          })()}

          <div>
            <label className={labelCls}>Main symptoms *</label>
            <textarea
              rows={3}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="Describe what brings you in for consultation..."
              className={inputCls}
              required
            />
          </div>

          <div>
            <label className={labelCls}>Past medical history &amp; allergies (optional)</label>
            <textarea
              rows={2}
              value={medicalHistory}
              onChange={(e) => setMedicalHistory(e.target.value)}
              placeholder="Ongoing medicines, diabetes, BP, allergies..."
              className={inputCls}
            />
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-3 p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] cursor-pointer text-xs text-[#2C4A3F] leading-relaxed">
              <input
                type="checkbox"
                checked={messageConsent}
                onChange={(e) => setMessageConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] cursor-pointer"
              />
              <span>
                I consent to receive my booking ID, payment verification status, and consultation
                meeting link on my email and WhatsApp number.
              </span>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] cursor-pointer text-xs text-[#2C4A3F] leading-relaxed">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] cursor-pointer"
              />
              <span>
                I consent to an Ayurvedic consultation with {doctor.name} and understand that
                emergency conditions require immediate in-person hospital care.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={quoteLoading || !selectedSlot}
            className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer disabled:opacity-50 transition-colors"
          >
            {quoteLoading ? 'Calculating exact amount...' : 'Continue to Payment'}
          </button>
        </form>
      )}
    </div>
  );
};

const BankRow: React.FC<{
  label: string;
  value: string;
  displayValue?: string;
  copyKey: string;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
  mono?: boolean;
}> = ({ label, value, displayValue, copyKey, copiedKey, onCopy, mono }) => (
  <div className="py-3 flex items-center justify-between gap-3">
    <span className="text-xs font-medium text-[#5A736A]">{label}</span>
    <div className="flex items-center gap-2 min-w-0">
      <span
        className={`text-[#0D3B2E] font-semibold truncate ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      >
        {displayValue || value}
      </span>
      <button
        type="button"
        onClick={() => onCopy(copyKey, value)}
        aria-label={`Copy ${label}`}
        className="text-xs font-semibold text-[#1B6650] hover:text-[#0D3B2E] shrink-0 cursor-pointer"
      >
        {copiedKey === copyKey ? (
          <Check className="w-4 h-4" />
        ) : (
          <Copy className="w-4 h-4" />
        )}
      </button>
    </div>
  </div>
);
