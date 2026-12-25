import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  Printer,
  History,
  AlertTriangle,
  User,
  CalendarDays,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  listDoctorPrescriptions,
  requestAiSuggestion,
  savePrescriptionRecord,
  triggerPrescriptionEmail,
} from '../lib/firestoreService';
import {
  isAppointmentConfirmed,
  stripSampleDraftLabel,
  type Appointment,
  type DoctorPublic,
  type MedicineItem,
  type Prescription,
} from '../lib/types';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

interface ConsultationViewProps {
  appointment: Appointment;
  pastVisits: Appointment[];
  doctor: DoctorPublic;
  onBack: () => void;
  onApproved: () => void;
}

const EMPTY_MED: MedicineItem = { name: '', dose: '', timing: '', duration: '' };

export const ConsultationView: React.FC<ConsultationViewProps> = ({
  appointment,
  pastVisits,
  doctor,
  onBack,
  onApproved,
}) => {
  const [loading, setLoading] = useState(true);
  const [existingRx, setExistingRx] = useState<Prescription | null>(null);
  const [notes, setNotes] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [medicines, setMedicines] = useState<MedicineItem[]>([{ ...EMPTY_MED }]);
  const [dietAdvice, setDietAdvice] = useState('');
  const [lifestyleAdvice, setLifestyleAdvice] = useState('');
  const [patientMessage, setPatientMessage] = useState('');
  const [aiDraftUsed, setAiDraftUsed] = useState(false);
  const [aiBanner, setAiBanner] = useState<{ label: string; disclaimer: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [savingMode, setSavingMode] = useState<'draft' | 'approved' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showPastVisits, setShowPastVisits] = useState(false);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  const previousVisits = pastVisits.filter(
    (v) => v.appointmentId !== appointment.appointmentId
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    listDoctorPrescriptions(doctor.doctorId)
      .then((list) => {
        if (!active) return;
        const match = list.find((rx) => rx.appointmentId === appointment.appointmentId) || null;
        if (match) {
          setExistingRx(match);
          setNotes(match.notes || '');
          setDiagnosis(match.diagnosis || '');
          setMedicines(match.medicines.length > 0 ? match.medicines : [{ ...EMPTY_MED }]);
          setDietAdvice(match.dietAdvice || '');
          setLifestyleAdvice(match.lifestyleAdvice || '');
          setAiDraftUsed(Boolean(match.aiDraftUsed));
        }
      })
      .catch(() => {
        if (active) setError('Could not check existing prescription for this visit.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctor.doctorId, appointment.appointmentId]);

  const isApproved = existingRx?.status === 'approved';

  const handleAiSuggest = async () => {
    setError(null);
    setNotice(null);
    setAiLoading(true);
    try {
      const draft = await requestAiSuggestion({
        patientAge: appointment.patientAge,
        patientGender: appointment.patientGender,
        symptoms: appointment.symptoms,
        medicalHistory: appointment.medicalHistory || '',
        doctorNotes: notes,
      });
      setDiagnosis(stripSampleDraftLabel(draft.suggestedDiagnosis || '') || diagnosis);
      setNotes((prev) =>
        prev.trim()
          ? `${prev.trim()}\n\n${draft.suggestedNotes}`
          : draft.suggestedNotes || ''
      );
      setMedicines(draft.medicines.length > 0 ? draft.medicines : [{ ...EMPTY_MED }]);
      setDietAdvice(draft.dietAdvice || '');
      setLifestyleAdvice(draft.lifestyleAdvice || '');
      setAiDraftUsed(true);
      setAiBanner({
        label: draft.label || 'SAMPLE AI DRAFT — Doctor review required',
        disclaimer:
          draft.disclaimer ||
          'Sample placeholder data only. Nothing is saved or shown to the patient until you approve.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch sample AI suggestion.');
    } finally {
      setAiLoading(false);
    }
  };

  const updateMed = (index: number, field: keyof MedicineItem, value: string) => {
    setMedicines((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m))
    );
  };

  const handleSave = async (status: 'draft' | 'approved') => {
    setError(null);
    setNotice(null);

    if (status === 'approved' && !diagnosis.trim()) {
      setError('Please enter a diagnosis before approving and sending to the patient.');
      return;
    }

    const filledMeds = medicines.filter((m) => m.name.trim());
    if (status === 'approved' && filledMeds.length === 0) {
      setError('Please add at least one medicine before approving the prescription.');
      return;
    }

    setSavingMode(status);
    try {
      const saved = await savePrescriptionRecord({
        existingId: existingRx?.prescriptionId,
        appointment,
        doctor,
        notes,
        diagnosis: diagnosis.trim() || 'Draft Consultation Note',
        medicines: filledMeds,
        dietAdvice,
        lifestyleAdvice,
        aiDraftUsed,
        status,
      });
      setExistingRx(saved);
      if (status === 'draft') {
        setNotice('Draft saved privately. It is not visible to the patient yet.');
      } else {
        setAiBanner(null);
        onApproved();
        const recipient = (appointment.patientEmail || '').trim();
        if (!recipient) {
          setNotice(
            'Prescription approved and saved in patient portal. No email address was found on this appointment.'
          );
        } else {
          const emailResult = await triggerPrescriptionEmail(recipient, saved, patientMessage);
          if (emailResult.sent) {
            setNotice(
              `Prescription approved, saved, and emailed to ${recipient} from ayurveez@gmail.com.`
            );
          } else if (!emailResult.configured) {
            setNotice(
              'Prescription approved and saved for the patient in the app. Email delivery requires SMTP_APP_PASSWORD to be configured on the server.'
            );
          } else {
            setNotice(
              `Prescription approved and saved in the app, but email could not be sent: ${emailResult.message}`
            );
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save prescription.');
    } finally {
      setSavingMode(null);
    }
  };

  const openPrintPreview = () => {
    const preview: Prescription = existingRx
      ? {
          ...existingRx,
          notes,
          diagnosis: diagnosis || existingRx.diagnosis,
          medicines: medicines.filter((m) => m.name.trim()),
          dietAdvice,
          lifestyleAdvice,
        }
      : {
          prescriptionId: 'PREVIEW-UNSAVED',
          appointmentId: appointment.appointmentId,
          doctorId: doctor.doctorId,
          doctorName: doctor.name,
          doctorDegree: doctor.degree,
          doctorRegNumber: doctor.registrationNumber,
          doctorStateCouncil: doctor.stateCouncil,
          clinicName: appointment.clinicName || doctor.clinics[0]?.name || '',
          clinicAddress: appointment.clinicAddress || doctor.clinics[0]?.address || '',
          clinicPhone: appointment.clinicPhone || doctor.clinics[0]?.phone || '',
          patientId: appointment.patientId,
          patientName: appointment.patientName,
          patientAge: appointment.patientAge,
          patientGender: appointment.patientGender,
          date: appointment.date,
          notes,
          diagnosis: diagnosis || 'Draft Diagnosis',
          medicines: medicines.filter((m) => m.name.trim()),
          dietAdvice,
          lifestyleAdvice,
          aiDraftUsed,
          status: 'draft',
        };
    setPrintRx(preview);
  };

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E] disabled:opacity-70 disabled:bg-[#F2EBD9]/50';

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-4">
        <div className="h-10 w-40 rounded-xl bg-[#F2EBD9] animate-pulse" />
        <div className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
        <div className="h-72 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
      </div>
    );
  }

  if (!isAppointmentConfirmed(appointment)) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#0D3B2E]">
          Booking not confirmed yet
        </h1>
        <p className="text-sm text-[#355248]">
          Consultation and prescription open only after payment is verified by the Ayurveez admin team.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-6 py-3 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
        >
          Back to queue
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Header & Back */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6650] hover:text-[#0D3B2E] cursor-pointer mb-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to queue</span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            Consultation &amp; Prescription
          </h1>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9E7420]">
            {isApproved ? 'Approved & visible to patient' : existingRx ? 'Draft (private)' : 'New consultation'}
          </p>
        </div>

        <button
          type="button"
          onClick={openPrintPreview}
          className="self-start inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>{existingRx ? 'Print / PDF' : 'Preview PDF'}</span>
        </button>
      </div>

      {/* Patient Details Card */}
      <section className="p-6 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#134E3C] border border-[#C49A3B]/50 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-[#D8B45F]" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold">{appointment.patientName}</h2>
              <p className="text-xs text-[#D8B45F] tabular-nums">
                {appointment.patientAge} yrs · {appointment.patientGender}
                {appointment.patientMobile ? ` · ${appointment.patientMobile}` : ''}
                {appointment.consultationMode === 'clinic' ? ' · Clinic Visit' : ' · Online'}
              </p>
              {(appointment.patientWeightKg || appointment.patientHeightCm || appointment.patientBmi) && (
                <p className="text-[11px] text-[#FAF6EE]/85 tabular-nums mt-0.5">
                  {appointment.patientWeightKg ? `Weight: ${appointment.patientWeightKg} kg` : ''}
                  {appointment.patientWeightKg && appointment.patientHeightCm ? ' · ' : ''}
                  {appointment.patientHeightCm ? `Height: ${appointment.patientHeightCm} cm` : ''}
                  {appointment.patientBmi ? ` · BMI: ${appointment.patientBmi}` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FAF6EE]/90 tabular-nums">
            <CalendarDays className="w-4 h-4 text-[#D8B45F]" />
            <span>
              {appointment.date} · {appointment.slot}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#FAF6EE]/15 text-sm">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D8B45F]">
              Symptoms
            </div>
            <p className="mt-1 text-[#FAF6EE]/95 leading-relaxed">{appointment.symptoms}</p>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D8B45F]">
              Medical History
            </div>
            <p className="mt-1 text-[#FAF6EE]/85 leading-relaxed">
              {appointment.medicalHistory || 'None provided'}
            </p>
          </div>
        </div>
      </section>

      {/* Past Visits with this Doctor */}
      <section className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPastVisits((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAF6EE]"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D3B2E]">
            <History className="w-4 h-4 text-[#9E7420]" />
            <span>Past visits with you ({previousVisits.length})</span>
          </span>
          {showPastVisits ? (
            <ChevronUp className="w-4 h-4 text-[#4A645B]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#4A645B]" />
          )}
        </button>
        {showPastVisits && (
          <div className="px-5 pb-4 pt-1 border-t border-[#E4D9BE] space-y-2.5">
            {previousVisits.length === 0 ? (
              <p className="text-xs text-[#4A645B] py-2">
                First recorded visit for this patient with you.
              </p>
            ) : (
              previousVisits.map((visit) => (
                <div
                  key={visit.appointmentId}
                  className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] text-xs space-y-1"
                >
                  <div className="font-semibold text-[#0D3B2E] tabular-nums">
                    {visit.date} · {visit.slot} · {visit.status}
                  </div>
                  <p className="text-[#355248]">{visit.symptoms}</p>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Status & Error Banners */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-4 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B6650] shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Sample AI Draft Banner */}
      {aiBanner && (
        <div className="p-4 rounded-2xl bg-[#FDF4DF] border-2 border-[#C49A3B] text-[#5E440C] space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4 text-[#9E7420] shrink-0" />
            <span>{aiBanner.label}</span>
          </div>
          <p className="text-xs leading-relaxed">
            {aiBanner.disclaimer} Nothing is saved or shown to the patient until you review, edit as needed, and click <strong>Approve &amp; Send to Patient</strong>.
          </p>
        </div>
      )}

      {/* Prescription Form */}
      <section className="p-6 sm:p-8 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E4D9BE]">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
              Clinical Prescription
            </h2>
            <p className="text-xs text-[#4A645B]">
              Edit every field freely before approving.
            </p>
          </div>
          {!isApproved && (
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleAiSuggest()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>{aiLoading ? 'Loading sample...' : 'AI Suggest'}</span>
            </button>
          )}
        </div>

        {/* Diagnosis & Notes */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5">
              Diagnosis (Nidana)
            </label>
            <input
              type="text"
              disabled={isApproved}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="e.g., Amlapitta (Hyperacidity) / Vata-Pitta imbalance"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5">
              Clinical Notes
            </label>
            <textarea
              rows={3}
              disabled={isApproved}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observations, Agni/Koshtha/Prakriti notes, follow-up instructions..."
              className={inputCls}
            />
          </div>
        </div>

        {/* Medicines */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-[#355248]">
              Medicines (Name, Dose, Timing, Duration)
            </label>
            {!isApproved && (
              <button
                type="button"
                onClick={() => setMedicines((prev) => [...prev, { ...EMPTY_MED }])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D3B2E] hover:text-[#1B6650] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add medicine</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            {medicines.map((med, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#9E7420] tabular-nums">
                    Medicine {idx + 1}
                  </span>
                  {!isApproved && medicines.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setMedicines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove medicine ${idx + 1}`}
                      className="text-rose-700 hover:text-rose-900 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    disabled={isApproved}
                    value={med.name}
                    onChange={(e) => updateMed(idx, 'name', e.target.value)}
                    placeholder="Medicine name (e.g., Avipattikar Churna)"
                    className={inputCls}
                  />
                  <input
                    disabled={isApproved}
                    value={med.dose}
                    onChange={(e) => updateMed(idx, 'dose', e.target.value)}
                    placeholder="Dose (e.g., 1 tsp / 2 tablets)"
                    className={inputCls}
                  />
                  <input
                    disabled={isApproved}
                    value={med.timing}
                    onChange={(e) => updateMed(idx, 'timing', e.target.value)}
                    placeholder="Timing (e.g., Before meals with warm water)"
                    className={inputCls}
                  />
                  <input
                    disabled={isApproved}
                    value={med.duration}
                    onChange={(e) => updateMed(idx, 'duration', e.target.value)}
                    placeholder="Duration (e.g., 14 days)"
                    className={inputCls}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Diet & Lifestyle Advice */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5">
              Diet Advice (Pathya)
            </label>
            <textarea
              rows={3}
              disabled={isApproved}
              value={dietAdvice}
              onChange={(e) => setDietAdvice(e.target.value)}
              placeholder="Warm cooked meals, avoid spicy/sour late dinners..."
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5">
              Lifestyle Advice (Vihara)
            </label>
            <textarea
              rows={3}
              disabled={isApproved}
              value={lifestyleAdvice}
              onChange={(e) => setLifestyleAdvice(e.target.value)}
              placeholder="Sleep schedule, gentle walk, pranayama..."
              className={inputCls}
            />
          </div>
        </div>

        {/* Optional Email Message to Patient */}
        {!isApproved && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1.5">
              Personal Message for Patient Email (Optional)
            </label>
            <textarea
              rows={2}
              value={patientMessage}
              onChange={(e) => setPatientMessage(e.target.value)}
              placeholder="e.g., Wishing you a speedy recovery. Please take medicines with warm water and share an update after 7 days."
              maxLength={1000}
              className={inputCls}
            />
            <p className="text-[11px] text-[#4A645B] mt-1">
              Sent along with a direct link to view and download the prescription. Leave blank to send a standard warm message.
            </p>
          </div>
        )}

        {/* Action Buttons */}
        {isApproved ? (
          <div className="pt-4 border-t border-[#E4D9BE] flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#1B6650]">
              <CheckCircle2 className="w-5 h-5" />
              Approved &amp; shared with {appointment.patientName}
            </span>
            <button
              type="button"
              onClick={openPrintPreview}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-sm font-semibold cursor-pointer hover:bg-[#134E3C]"
            >
              <Printer className="w-4 h-4 text-[#D8B45F]" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        ) : (
          <div className="pt-4 border-t border-[#E4D9BE] flex flex-col sm:flex-row gap-3 sm:justify-end">
            <button
              type="button"
              disabled={savingMode !== null}
              onClick={() => void handleSave('draft')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{savingMode === 'draft' ? 'Saving...' : 'Save Draft'}</span>
            </button>
            <button
              type="button"
              disabled={savingMode !== null}
              onClick={() => void handleSave('approved')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4 text-[#D8B45F]" />
              <span>
                {savingMode === 'approved' ? 'Approving...' : 'Approve & Send to Patient'}
              </span>
            </button>
          </div>
        )}
      </section>

      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
    </div>
  );
};
