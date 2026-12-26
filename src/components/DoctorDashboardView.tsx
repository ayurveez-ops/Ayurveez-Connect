import React, { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  Share2,
  Clock,
  Users,
  Video,
  Plus,
  Trash2,
  Save,
  Stethoscope,
  Lock,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  listDoctorAppointments,
  listDoctorPrescriptions,
  updateAppointmentByDoctor,
  updateDoctorScheduleAndClinics,
} from '../lib/firestoreService';
import {
  ALL_DAYS,
  DEFAULT_SLOTS,
  formatInr,
  getDoctorFacingStatusLabel,
  getTodayIso,
  isAppointmentConfirmed,
  type Appointment,
  type AppointmentStatus,
  type ClinicInfo,
  type Prescription,
} from '../lib/types';
import type { AppRoute } from './ShellHeader';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

interface DoctorDashboardViewProps {
  tab: 'dashboard' | 'queue' | 'prescriptions' | 'clinics' | 'link';
  navigate: (next: AppRoute) => void;
  onOpenConsultation: (appointment: Appointment, allForPatient: Appointment[]) => void;
}

export const DoctorDashboardView: React.FC<DoctorDashboardViewProps> = ({
  tab,
  navigate,
  onOpenConsultation,
}) => {
  const { doctorProfile, refreshProfile } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkInputs, setLinkInputs] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  // Clinics & Schedule State
  const [clinics, setClinics] = useState<ClinicInfo[]>(doctorProfile?.clinics || []);
  const [availableDays, setAvailableDays] = useState<string[]>(doctorProfile?.availableDays || []);
  const [timeSlots, setTimeSlots] = useState<string[]>(doctorProfile?.timeSlots || []);
  const [fee, setFee] = useState(String(doctorProfile?.consultationFee ?? 500));

  useEffect(() => {
    if (!doctorProfile) return;
    setClinics(doctorProfile.clinics || []);
    setAvailableDays(doctorProfile.availableDays || []);
    setTimeSlots(doctorProfile.timeSlots || []);
    setFee(String(doctorProfile.consultationFee ?? 500));
  }, [doctorProfile]);

  useEffect(() => {
    if (!doctorProfile || doctorProfile.approvalStatus !== 'approved') {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      listDoctorAppointments(doctorProfile.doctorId),
      listDoctorPrescriptions(doctorProfile.doctorId),
    ])
      .then(([apts, rxs]) => {
        if (!active) return;
        setAppointments(apts);
        setPrescriptions(rxs);
        const initLinks: Record<string, string> = {};
        apts.forEach((a) => {
          initLinks[a.appointmentId] = a.consultationLink || '';
        });
        setLinkInputs(initLinks);
        setError(null);
      })
      .catch(() => {
        if (active) setError('Could not load clinic queue right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctorProfile]);

  if (!doctorProfile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          Complete doctor registration
        </h1>
        <p className="text-sm text-[#355248]">
          Submit your BAMS credentials and clinic details to activate your doctor dashboard.
        </p>
        <button
          type="button"
          onClick={() => navigate({ view: 'join_doctor' })}
          className="px-6 py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Start 3-Step Registration
        </button>
      </div>
    );
  }

  if (doctorProfile.approvalStatus !== 'approved') {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center space-y-4">
        <Clock className="w-10 h-10 text-[#C49A3B] mx-auto" />
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          {doctorProfile.approvalStatus === 'pending'
            ? 'Approval pending'
            : 'Application needs attention'}
        </h1>
        <p className="text-sm text-[#355248]">
          {doctorProfile.approvalStatus === 'pending'
            ? 'Unapproved doctors cannot view patients or appear publicly. Once an admin approves your certificate, your dashboard and booking link will open automatically.'
            : doctorProfile.rejectionReason || 'Please update and resubmit your doctor registration.'}
        </p>
        {doctorProfile.approvalStatus === 'rejected' && (
          <button
            type="button"
            onClick={() => navigate({ view: 'join_doctor' })}
            className="px-6 py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
          >
            Update Application
          </button>
        )}
      </div>
    );
  }

  const today = getTodayIso();
  const todayApts = appointments.filter((a) => a.date === today && a.status !== 'cancelled');
  const waitingCount = todayApts.filter((a) => a.status === 'waiting').length;
  const bookingUrl = `${window.location.origin}/dr/${doctorProfile.slug}`;

  const copyLink = () => {
    navigator.clipboard?.writeText(bookingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareLink = async () => {
    if (navigator.share) {
      await navigator
        .share({
          title: `${doctorProfile.name} — Ayurveez Connect`,
          text: `Book an Ayurvedic teleconsultation with ${doctorProfile.name}`,
          url: bookingUrl,
        })
        .catch(() => copyLink());
    } else {
      copyLink();
    }
  };

  const handleStatusChange = async (aptId: string, status: AppointmentStatus) => {
    setSavingId(aptId);
    try {
      await updateAppointmentByDoctor(aptId, { status });
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === aptId ? { ...a, status } : a))
      );
    } catch {
      setError('Could not update status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveLink = async (aptId: string) => {
    setSavingId(aptId);
    try {
      const link = (linkInputs[aptId] || '').trim();
      await updateAppointmentByDoctor(aptId, { consultationLink: link });
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === aptId ? { ...a, consultationLink: link } : a))
      );
      setSavedMsg('Consultation link saved for patient.');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch {
      setError('Could not save consultation link.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveClinics = async () => {
    setSavingId('clinics');
    try {
      await updateDoctorScheduleAndClinics(doctorProfile.doctorId, {
        clinics: clinics.filter((c) => c.name.trim() && c.address.trim()),
        availableDays,
        timeSlots,
        consultationFee: Number(fee) || 0,
      });
      await refreshProfile();
      setSavedMsg('Clinics, days, and slots saved.');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch {
      setError('Could not save clinic schedule.');
    } finally {
      setSavingId(null);
    }
  };

  const queueToShow = tab === 'queue' ? todayApts : appointments.filter((a) => a.status !== 'cancelled');
  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
          {doctorProfile.name} · {doctorProfile.degree}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
          {tab === 'dashboard'
            ? 'Doctor Dashboard'
            : tab === 'queue'
              ? "Today's queue"
              : tab === 'prescriptions'
                ? 'Prescriptions'
                : tab === 'clinics'
                  ? 'My clinics & slots'
                  : 'My booking link'}
        </h1>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium">
          {savedMsg}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Dashboard KPIs & Booking Link */}
      {(tab === 'dashboard' || tab === 'link') && (
        <div className="space-y-5">
          {tab === 'dashboard' && (
            <div className="grid grid-cols-2 gap-4">
              <div className="p-6 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE]">
                <div className="text-xs uppercase tracking-wider text-[#D8B45F] font-semibold">
                  Today's total
                </div>
                <div className="font-display text-5xl font-semibold tabular-nums mt-1">
                  {todayApts.length}
                </div>
              </div>
              <div className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E]">
                <div className="text-xs uppercase tracking-wider text-[#9E7420] font-semibold">
                  Waiting now
                </div>
                <div className="font-display text-5xl font-semibold tabular-nums mt-1">
                  {waitingCount}
                </div>
              </div>
            </div>
          )}

          <section className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#9E7420]">
                Your unique booking link
              </div>
              <p className="font-mono text-sm sm:text-base text-[#0D3B2E] break-all">
                {bookingUrl}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
              >
                {copied ? <Check className="w-4 h-4 text-[#D8B45F]" /> : <Copy className="w-4 h-4 text-[#D8B45F]" />}
                <span>{copied ? 'Copied' : 'Copy link'}</span>
              </button>
              <button
                type="button"
                onClick={() => void shareLink()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-sm font-semibold cursor-pointer hover:bg-[#0D3B2E]/5"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Queue List */}
      {(tab === 'dashboard' || tab === 'queue') && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E] inline-flex items-center gap-2">
              <Users className="w-5 h-5 text-[#9E7420]" />
              {tab === 'queue' ? `Queue for ${today}` : 'Upcoming & recent queue'}
            </h2>
            <p className="text-[11px] text-[#5A736A]">
              View only · Payment verification is managed by Ayurveez admin
            </p>
          </div>

          {loading ? (
            <div className="h-36 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ) : queueToShow.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center text-sm text-[#4A645B]">
              No appointments booked yet. Share your booking link with patients.
            </div>
          ) : (
            <div className="space-y-3">
              {queueToShow.map((apt) => {
                const confirmed = isAppointmentConfirmed(apt);
                const statusBadge = getDoctorFacingStatusLabel(apt);
                return (
                  <article
                    key={apt.appointmentId}
                    className={`p-5 rounded-2xl border space-y-4 ${
                      confirmed
                        ? 'bg-[#FDFBF6] border-[#E4D9BE]'
                        : 'bg-[#FDFBF6]/80 border-[#C49A3B]/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[#0D3B2E]">
                            {apt.patientName}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                              confirmed
                                ? 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                                : 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                            }`}
                          >
                            {statusBadge}
                          </span>
                          <span className="text-xs text-[#4A645B] tabular-nums">
                            {apt.patientAge}y · {apt.patientGender}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#1B6650] tabular-nums">
                          {apt.bookingId ? (
                            <span className="font-mono text-[#0D3B2E] mr-1.5">{apt.bookingId} ·</span>
                          ) : null}
                          {apt.date} · {apt.slot} ·{' '}
                          {apt.consultationMode === 'clinic' ? 'Clinic visit' : 'Online'}
                          {apt.consultationFee !== undefined && apt.consultationFee > 0
                            ? ` · Fee: ${formatInr(apt.consultationFee)}`
                            : ''}
                        </div>
                        {(apt.patientBmi || apt.patientWeightKg || apt.patientHeightCm) && (
                          <p className="text-[11px] text-[#5A736A] tabular-nums">
                            {apt.patientWeightKg ? `${apt.patientWeightKg} kg` : ''}
                            {apt.patientWeightKg && apt.patientHeightCm ? ' / ' : ''}
                            {apt.patientHeightCm ? `${apt.patientHeightCm} cm` : ''}
                            {apt.patientBmi ? ` · BMI ${apt.patientBmi}` : ''}
                          </p>
                        )}
                        <p className="text-xs text-[#4A645B]">
                          <span className="font-semibold text-[#0D3B2E]">Chief complaint &amp; duration: </span>
                          {apt.symptoms}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {confirmed ? (
                          <>
                            <select
                              value={apt.status === 'booked' ? 'confirmed' : apt.status}
                              disabled={savingId === apt.appointmentId || apt.status === 'done'}
                              onChange={(e) =>
                                void handleStatusChange(
                                  apt.appointmentId,
                                  e.target.value as AppointmentStatus
                                )
                              }
                              className="px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer"
                            >
                              <option value="confirmed">Confirmed</option>
                              <option value="waiting">Waiting</option>
                              <option value="in_consultation">In consultation</option>
                              <option value="done">Done</option>
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                onOpenConsultation(
                                  apt,
                                  appointments.filter((a) => a.patientId === apt.patientId)
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                            >
                              <Stethoscope className="w-3.5 h-3.5 text-[#D8B45F]" />
                              <span>Consult / Rx</span>
                            </button>
                          </>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F2EBD9] border border-[#E4D9BE] text-xs font-semibold text-[#7A570F] cursor-not-allowed">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Locked until confirmed</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Consultation link field — ONLY available after booking is confirmed */}
                    {confirmed ? (
                      <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#E4D9BE]">
                        <div className="relative flex-1">
                          <Video className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={linkInputs[apt.appointmentId] || ''}
                            onChange={(e) =>
                              setLinkInputs((prev) => ({
                                ...prev,
                                [apt.appointmentId]: e.target.value,
                              }))
                            }
                            placeholder="Add video call link (Meet/Zoom) or phone number..."
                            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs text-[#102A22]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={savingId === apt.appointmentId}
                          onClick={() => void handleSaveLink(apt.appointmentId)}
                          className="px-4 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#0D3B2E]/5 shrink-0"
                        >
                          Save link
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#7A570F] pt-3 border-t border-[#E4D9BE]/80">
                        Payment verification is pending with Ayurveez admin. Consultation and
                        prescription open automatically once confirmed.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Prescriptions Tab */}
      {tab === 'prescriptions' && (
        <section className="space-y-3">
          {prescriptions.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center text-sm text-[#4A645B]">
              No prescriptions saved yet. Open a patient from your queue to write one.
            </div>
          ) : (
            prescriptions.map((rx) => (
              <div
                key={rx.prescriptionId}
                className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-[#0D3B2E]">{rx.patientName}</h3>
                    <span
                      className={`text-xs font-semibold uppercase ${
                        rx.status === 'approved' ? 'text-[#1B6650]' : 'text-[#9E7420]'
                      }`}
                    >
                      {rx.status === 'approved' ? 'Approved' : 'Draft (hidden from patient)'}
                    </span>
                  </div>
                  <p className="text-sm text-[#355248]">{rx.diagnosis}</p>
                  <p className="text-xs text-[#4A645B] tabular-nums">{rx.date}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPrintRx(rx)}
                  className="px-4 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0"
                >
                  View / Print
                </button>
              </div>
            ))
          )}
        </section>
      )}

      {/* Clinics & Availability Tab */}
      {tab === 'clinics' && (
        <section className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#355248]">
                Clinics
              </h2>
              <button
                type="button"
                onClick={() =>
                  setClinics((prev) => [...prev, { name: '', address: '', timings: '', phone: '' }])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D3B2E] cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add clinic
              </button>
            </div>
            {clinics.map((c, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] space-y-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold text-[#0D3B2E]">Clinic {idx + 1}</span>
                  {clinics.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setClinics((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <input
                  value={c.name}
                  onChange={(e) =>
                    setClinics((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                  }
                  placeholder="Clinic name"
                  className={inputCls}
                />
                <input
                  value={c.address}
                  onChange={(e) =>
                    setClinics((prev) => prev.map((x, i) => (i === idx ? { ...x, address: e.target.value } : x)))
                  }
                  placeholder="Clinic address"
                  className={inputCls}
                />
                <input
                  value={c.timings}
                  onChange={(e) =>
                    setClinics((prev) => prev.map((x, i) => (i === idx ? { ...x, timings: e.target.value } : x)))
                  }
                  placeholder="Timings"
                  className={inputCls}
                />
                <input
                  type="tel"
                  value={c.phone || ''}
                  onChange={(e) =>
                    setClinics((prev) => prev.map((x, i) => (i === idx ? { ...x, phone: e.target.value } : x)))
                  }
                  placeholder="Clinic contact number (shown on prescriptions)"
                  className={inputCls}
                />
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248]">
              Available days
            </label>
            <div className="flex flex-wrap gap-2">
              {ALL_DAYS.map((day) => {
                const active = availableDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() =>
                      setAvailableDays((prev) =>
                        prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                      )
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      active ? 'bg-[#0D3B2E] text-[#FAF6EE] border-[#0D3B2E]' : 'bg-white text-[#0D3B2E] border-[#E4D9BE]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248]">
              Time slots
            </label>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_SLOTS.map((slot) => {
                const active = timeSlots.includes(slot);
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() =>
                      setTimeSlots((prev) =>
                        prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
                      )
                    }
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border tabular-nums cursor-pointer ${
                      active ? 'bg-[#C49A3B] text-[#09261E] border-[#C49A3B]' : 'bg-white text-[#355248] border-[#E4D9BE]'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="max-w-xs">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5">
              Consultation fee (₹)
            </label>
            <input
              type="number"
              min={0}
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>

          <button
            type="button"
            disabled={savingId === 'clinics'}
            onClick={() => void handleSaveClinics()}
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
          >
            <Save className="w-4 h-4 text-[#D8B45F]" />
            <span>{savingId === 'clinics' ? 'Saving...' : 'Save clinics & schedule'}</span>
          </button>
        </section>
      )}

      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
    </div>
  );
};
