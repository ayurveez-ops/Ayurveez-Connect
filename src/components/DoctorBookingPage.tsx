import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  bookAppointmentAtomic,
  getBookedSlotsForDate,
  getDoctorBySlug,
} from '../lib/firestoreService';
import {
  formatDisplayDate,
  getMaxBookingIso,
  getTodayIso,
  getWeekdayShort,
  isAfterMaxBookingDate,
  isPastDate,
  isSlotInPast,
  toIsoDate,
  type Appointment,
  type DoctorPublic,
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
  const [selectedClinicIdx, setSelectedClinicIdx] = useState(0);

  const [patientName, setPatientName] = useState(profile?.displayName || user?.displayName || '');
  const [patientMobile, setPatientMobile] = useState(profile?.mobile || '');
  const [patientAge, setPatientAge] = useState(profile?.age ? String(profile.age) : '');
  const [patientGender, setPatientGender] = useState<'Female' | 'Male' | 'Other'>(
    (profile?.gender as 'Female' | 'Male' | 'Other') || 'Female'
  );
  const [symptoms, setSymptoms] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [booking, setBooking] = useState(false);
  const [confirmedApt, setConfirmedApt] = useState<Appointment | null>(null);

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

  // Keep current time fresh so slots automatically fade if the clock passes them
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Close date picker popover on outside click or Escape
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

  // Automatically pick the next upcoming available date if today has no remaining open slots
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
      const hasFutureSlot = doctor.timeSlots.some((s) => !isSlotInPast(iso, s, currentNow));
      if (hasFutureSlot) {
        setSelectedDate(iso);
        setCalendarMonth({ year: candidate.getFullYear(), month: candidate.getMonth() });
        break;
      }
    }
  }, [doctor]);

  // Clear selected slot if it becomes past due while waiting on the page
  useEffect(() => {
    if (selectedSlot && isSlotInPast(selectedDate, selectedSlot, now)) {
      setSelectedSlot('');
    }
  }, [now, selectedDate, selectedSlot]);

  useEffect(() => {
    if (profile && !patientName) setPatientName(profile.displayName || '');
    if (profile?.mobile && !patientMobile) setPatientMobile(profile.mobile);
    if (profile?.age && !patientAge) setPatientAge(String(profile.age));
  }, [profile, patientName, patientMobile, patientAge]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctor || !user) return;
    const freshNow = new Date();
    if (isPastDate(selectedDate, freshNow)) {
      setError('Cannot book a date in the past. Please choose today or an upcoming date.');
      return;
    }
    if (isAfterMaxBookingDate(selectedDate, freshNow)) {
      setError('Bookings are only open up to 1 upcoming month.');
      return;
    }
    if (!selectedSlot) {
      setError('Please pick an available time slot.');
      return;
    }
    if (isSlotInPast(selectedDate, selectedSlot, freshNow)) {
      setNow(freshNow);
      setSelectedSlot('');
      setError('That time slot has already passed. Please pick an upcoming time slot.');
      return;
    }
    if (!patientName.trim() || !patientAge || Number(patientAge) <= 0) {
      setError('Please enter your name and valid age.');
      return;
    }
    if (symptoms.trim().length < 2) {
      setError('Please describe your main symptoms.');
      return;
    }
    if (!consentGiven) {
      setError('Please confirm teleconsultation consent before booking.');
      return;
    }

    setBooking(true);
    setError(null);
    try {
      const clinic = doctor.clinics[selectedClinicIdx] || doctor.clinics[0] || {
        name: 'Online Teleconsultation',
        address: 'Ayurveez Connect',
        timings: '',
      };
      const apt = await bookAppointmentAtomic({
        doctor,
        clinic,
        patientId: user.uid,
        patientName: patientName.trim(),
        patientEmail: user.email || '',
        patientMobile: patientMobile.trim(),
        patientAge: Number(patientAge),
        patientGender,
        symptoms: symptoms.trim(),
        medicalHistory: medicalHistory.trim(),
        date: selectedDate,
        slot: selectedSlot,
        consentGiven: true,
      });
      setConfirmedApt(apt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book this slot.');
      // Refresh slots immediately in case of race condition
      const refreshed = await getBookedSlotsForDate(doctor.doctorId, selectedDate).catch(() => []);
      setTakenSlots(refreshed);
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

  if (confirmedApt) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-5">
          <CheckCircle2 className="w-12 h-12 text-[#1B6650] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
            Appointment booked
          </h1>
          <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-sm text-[#2C4A3F] space-y-1">
            <p className="font-semibold text-[#0D3B2E]">{confirmedApt.doctorName}</p>
            <p className="tabular-nums">{confirmedApt.date} · {confirmedApt.slot}</p>
            {confirmedApt.clinicName && <p>{confirmedApt.clinicName}</p>}
          </div>
          <p className="text-xs text-[#4A645B]">
            Your doctor will add the video or phone consultation link inside My appointments before your slot.
          </p>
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
  const allTodaySlotsPassed =
    selectedDate === todayIso &&
    doctor.timeSlots.length > 0 &&
    doctor.timeSlots.every((slot) => isSlotInPast(selectedDate, slot, now));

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
        onClick={() => navigate({ view: 'find_doctor' })}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D3B2E] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        All verified doctors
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

      {/* Sign-in gate before booking */}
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
      ) : (
        <form onSubmit={handleBook} className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-6 sm:p-8 space-y-6">
          <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
            Reserve your slot
          </h2>

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Clinic Selection */}
          {doctor.clinics.length > 0 && (
            <div>
              <label className={labelCls}>Clinic / Location</label>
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

          {/* Date & Slot Picker */}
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

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 pt-2.5 border-t border-[#ECE6D8] text-[10px] text-[#4A645B]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-[#0D3B2E] inline-block" /> Selected
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-[#FDF4DF] border border-[#C49A3B] inline-block" /> Today
                    </span>
                    <span className="inline-flex items-center gap-1 opacity-55">
                      <span className="w-2 h-2 rounded-xs bg-[#E7E1D3] inline-block" /> Unavailable
                    </span>
                  </div>
                </div>
              )}

              <p className="text-xs text-[#4A645B] mt-1">
                Available days: {doctor.availableDays.join(', ')} · Up to{' '}
                {formatDisplayDate(maxBookingIso)}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={labelCls}>
                <Clock className="w-3.5 h-3.5 inline mr-1" />
                Pick time slot
              </label>
              {selectedDate === todayIso && (
                <span className="text-[11px] font-medium text-[#5A736A] tabular-nums">
                  Current time:{' '}
                  {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
            {!isDayAvailable ? (
              <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-sm text-[#7A3E1D]">
                Doctor is not available on {weekday}. Please choose another day.
              </div>
            ) : loadingSlots ? (
              <div className="h-12 rounded-xl bg-[#F2EBD9] animate-pulse" />
            ) : (
              <>
                {allTodaySlotsPassed && (
                  <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-xs font-medium text-[#7A3E1D]">
                    All time slots for today have passed. Please choose an upcoming date above.
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {doctor.timeSlots.map((slot) => {
                    const taken = takenSlots.includes(slot);
                    const past = isSlotInPast(selectedDate, slot, now);
                    const disabled = taken || past;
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
                            : taken
                              ? 'Already booked'
                              : `Select ${slot}`
                        }
                        className={`py-2.5 px-2 rounded-xl border tabular-nums transition-all flex flex-col items-center justify-center ${
                          past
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
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">
                            Passed
                          </span>
                        )}
                        {!past && taken && (
                          <span className="text-[10px] uppercase tracking-wider mt-0.5">
                            Booked
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#4A645B] pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-white border border-[#E4D9BE] inline-block" /> Available
                  </span>
                  <span className="inline-flex items-center gap-1.5 opacity-55">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#EFEBE0] border border-[#DED7C6] inline-block" /> Passed
                  </span>
                  <span className="inline-flex items-center gap-1.5 opacity-70">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#EAE4D6] border border-[#DCD4C2] inline-block" /> Booked
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Patient Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Patient name</label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Mobile number</label>
              <input
                type="tel"
                value={patientMobile}
                onChange={(e) => setPatientMobile(e.target.value)}
                placeholder="+91..."
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Age (years)</label>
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
          </div>

          <div>
            <label className={labelCls}>Main symptoms</label>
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

          <label className="flex items-start gap-3 p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] cursor-pointer text-xs text-[#2C4A3F] leading-relaxed">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-[#0D3B2E] cursor-pointer"
            />
            <span>
              I consent to an Ayurvedic teleconsultation with {doctor.name} via video or phone link, and understand that emergency conditions require immediate in-person hospital care.
            </span>
          </label>

          <button
            type="submit"
            disabled={booking || !selectedSlot}
            className="w-full py-4 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-base font-semibold cursor-pointer disabled:opacity-50 transition-colors"
          >
            {booking ? 'Confirming slot...' : 'Confirm Appointment'}
          </button>
        </form>
      )}
    </div>
  );
};
