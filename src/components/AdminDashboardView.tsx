import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  FileText,
  Eye,
  ShieldCheck,
  Lock,
  Unlock,
  Trash2,
  Search,
  Users,
  X,
  AlertTriangle,
  CalendarDays,
  IndianRupee,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../lib/firebase';
import {
  adminDeleteDoctorData,
  adminDeletePatientData,
  adminSetDoctorApproval,
  adminSetDoctorBlocked,
  adminSetUserBlocked,
  getDoctorPrivate,
  getPrescriptionByIdForAdmin,
  listAllAppointmentsForAdmin,
  listAllDoctorsForAdmin,
  listAllPrescriptionsForAdmin,
  listAllUsersForAdmin,
  listDoctorAppointments,
  listDoctorPrescriptions,
  listPatientApprovedPrescriptions,
  listPatientAppointments,
} from '../lib/firestoreService';
import {
  formatInr,
  type Appointment,
  type DoctorPrivate,
  type DoctorPublic,
  type Prescription,
  type UserProfile,
} from '../lib/types';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';

export type AdminMode = 'pending' | 'all' | 'patients';

interface AdminDashboardViewProps {
  mode: AdminMode;
  onSwitchMode: (mode: AdminMode) => void;
  onOpenPayments?: () => void;
}

interface DeleteTarget {
  type: 'doctor' | 'patient';
  id: string;
  name: string;
  slug?: string;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  mode,
  onSwitchMode,
  onOpenPayments,
}) => {
  const { user, profile, authReady } = useAuth();
  const isAuthorizedAdmin = Boolean(
    authReady && user && profile?.role === 'admin' && auth.currentUser?.uid === user.uid
  );

  const [doctors, setDoctors] = useState<DoctorPublic[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupNotFound, setLookupNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [queryText, setQueryText] = useState('');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modals
  const [certPreview, setCertPreview] = useState<{ name: string; url: string } | null>(null);
  const [doctorDetail, setDoctorDetail] = useState<{
    doctor: DoctorPublic;
    priv: DoctorPrivate | null;
    appointments: Appointment[];
    prescriptions: Prescription[];
    loading: boolean;
  } | null>(null);
  const [patientDetail, setPatientDetail] = useState<{
    patient: UserProfile;
    appointments: Appointment[];
    prescriptions: Prescription[];
    loading: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  const loadAll = async (isActive?: () => boolean) => {
    if (!auth.currentUser || !isAuthorizedAdmin) {
      if (!isActive || isActive()) {
        setLoading(false);
        setDoctors([]);
        setUsers([]);
        setPrescriptions([]);
        setAppointments([]);
      }
      return;
    }
    setLoading(true);
    try {
      const [docList, userList, rxList, aptList] = await Promise.all([
        listAllDoctorsForAdmin(),
        listAllUsersForAdmin(),
        listAllPrescriptionsForAdmin().catch(() => []),
        listAllAppointmentsForAdmin().catch(() => []),
      ]);
      if (isActive && !isActive()) return;
      setDoctors(docList);
      setUsers(userList);
      setPrescriptions(rxList);
      setAppointments(aptList);
      setError(null);
    } catch {
      if (!isActive || isActive()) {
        setError('Could not load database records. Ensure you are signed in with ayurveez@gmail.com.');
      }
    } finally {
      if (!isActive || isActive()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    if (!isAuthorizedAdmin) {
      setLoading(false);
      return () => {
        active = false;
      };
    }
    void loadAll(() => active);
    return () => {
      active = false;
    };
  }, [isAuthorizedAdmin, user?.uid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (printRx) return;
        if (certPreview) setCertPreview(null);
        else if (deleteTarget) setDeleteTarget(null);
        else if (doctorDetail) setDoctorDetail(null);
        else if (patientDetail) setPatientDetail(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printRx, certPreview, deleteTarget, doctorDetail, patientDetail]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3200);
  };

  const patients = users.filter((u) => u.role === 'patient');
  const rawQuery = queryText.trim();
  const q = rawQuery.toLowerCase();

  const matchesDoctor = (d: DoctorPublic) =>
    !q ||
    d.name.toLowerCase().includes(q) ||
    d.registrationNumber.toLowerCase().includes(q) ||
    d.stateCouncil.toLowerCase().includes(q) ||
    d.slug.toLowerCase().includes(q) ||
    d.doctorId.toLowerCase().includes(q) ||
    (d.specialization || '').toLowerCase().includes(q);

  const matchesPatient = (p: UserProfile) =>
    !q ||
    p.uid.toLowerCase().includes(q) ||
    p.displayName.toLowerCase().includes(q) ||
    p.email.toLowerCase().includes(q) ||
    (p.mobile || '').toLowerCase().includes(q);

  const matchesPrescription = (rx: Prescription) =>
    !q ||
    rx.prescriptionId.toLowerCase().includes(q) ||
    rx.patientId.toLowerCase().includes(q) ||
    rx.patientName.toLowerCase().includes(q) ||
    rx.doctorName.toLowerCase().includes(q) ||
    rx.doctorRegNumber.toLowerCase().includes(q) ||
    rx.diagnosis.toLowerCase().includes(q);

  const matchesPayment = (a: Appointment) => {
    if (!q) return true;
    const id = (a.bookingId || a.appointmentId || '').toLowerCase();
    const amt = a.totalPayable !== undefined ? a.totalPayable.toFixed(2) : '';
    const fee = a.consultationFee !== undefined ? String(a.consultationFee) : '';
    return (
      id.includes(q) ||
      a.patientName.toLowerCase().includes(q) ||
      (a.patientEmail || '').toLowerCase().includes(q) ||
      (a.whatsappNumber || a.patientMobile || '').toLowerCase().includes(q) ||
      a.patientId.toLowerCase().includes(q) ||
      a.doctorName.toLowerCase().includes(q) ||
      amt.includes(q) ||
      fee.includes(q) ||
      (a.paymentStatus || '').toLowerCase().includes(q) ||
      (a.payoutStatus || '').toLowerCase().includes(q) ||
      (a.payoutReference || '').toLowerCase().includes(q) ||
      a.date.toLowerCase().includes(q)
    );
  };

  const visibleDoctors = (
    mode === 'pending'
      ? doctors.filter((d) => d.approvalStatus === 'pending')
      : doctors
  ).filter(matchesDoctor);

  const visiblePatients = patients.filter(matchesPatient);
  const matchingAllDoctors = q ? doctors.filter(matchesDoctor) : [];
  const matchingAllPatients = q ? patients.filter(matchesPatient) : [];
  const matchingPrescriptions = q ? prescriptions.filter(matchesPrescription) : [];
  const matchingPayments = q ? appointments.filter(matchesPayment) : [];

  const handleExactRxLookup = async () => {
    if (!rawQuery) return;
    setLookupBusy(true);
    setLookupNotFound(false);
    try {
      const found = await getPrescriptionByIdForAdmin(rawQuery);
      if (found) {
        setPrescriptions((prev) =>
          prev.some((x) => x.prescriptionId === found.prescriptionId) ? prev : [found, ...prev]
        );
        setPrintRx(found);
      } else {
        setLookupNotFound(true);
      }
    } catch {
      setLookupNotFound(true);
    } finally {
      setLookupBusy(false);
    }
  };

  const pendingCount = doctors.filter((d) => d.approvalStatus === 'pending').length;
  const lockedCount =
    doctors.filter((d) => d.blocked || d.approvalStatus === 'locked').length +
    patients.filter((p) => p.blocked).length;

  const openDoctorDetail = async (doc: DoctorPublic) => {
    setDoctorDetail({ doctor: doc, priv: null, appointments: [], prescriptions: [], loading: true });
    try {
      const [priv, apts, rxs] = await Promise.all([
        getDoctorPrivate(doc.doctorId).catch(() => null),
        listDoctorAppointments(doc.doctorId).catch(() => []),
        listDoctorPrescriptions(doc.doctorId).catch(() => []),
      ]);
      setDoctorDetail({ doctor: doc, priv, appointments: apts, prescriptions: rxs, loading: false });
    } catch {
      setDoctorDetail((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const openPatientDetail = async (patient: UserProfile) => {
    setPatientDetail({ patient, appointments: [], prescriptions: [], loading: true });
    try {
      const [apts, rxs] = await Promise.all([
        listPatientAppointments(patient.uid).catch(() => []),
        listPatientApprovedPrescriptions(patient.uid).catch(() => []),
      ]);
      setPatientDetail({ patient, appointments: apts, prescriptions: rxs, loading: false });
    } catch {
      setPatientDetail((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const handleDoctorDecision = async (doctorId: string, status: 'approved' | 'rejected') => {
    setBusyId(doctorId);
    setError(null);
    const reason = rejectReasons[doctorId] || '';
    try {
      await adminSetDoctorApproval(doctorId, status, reason);
      setDoctors((prev) =>
        prev.map((d) =>
          d.doctorId === doctorId
            ? {
                ...d,
                approvalStatus: status,
                rejectionReason: reason.trim(),
                ...(status === 'approved' ? { blocked: false, blockedReason: '' } : {}),
              }
            : d
        )
      );
      await loadAll();
      flashNotice(`Doctor ${status === 'approved' ? 'approved' : 'rejected'}.`);
    } catch {
      setError('Could not update doctor approval status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleDoctorLock = async (doc: DoctorPublic) => {
    const isLocked = Boolean(doc.blocked || doc.approvalStatus === 'locked');
    setBusyId(doc.doctorId);
    setError(null);
    try {
      await adminSetDoctorBlocked(
        doc.doctorId,
        !isLocked,
        isLocked ? '' : rejectReasons[doc.doctorId] || 'Access locked by administrator.',
        'approved'
      );
      await loadAll();
      flashNotice(isLocked ? `Unlocked ${doc.name}.` : `Locked access for ${doc.name}.`);
    } catch {
      setError('Could not update doctor lock status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePatientLock = async (patient: UserProfile) => {
    const isLocked = Boolean(patient.blocked);
    setBusyId(patient.uid);
    setError(null);
    try {
      await adminSetUserBlocked(
        patient.uid,
        !isLocked,
        isLocked ? '' : 'Access locked by administrator.'
      );
      await loadAll();
      if (patientDetail?.patient.uid === patient.uid) {
        setPatientDetail((prev) =>
          prev ? { ...prev, patient: { ...prev.patient, blocked: !isLocked } } : null
        );
      }
      flashNotice(
        isLocked ? `Unlocked ${patient.displayName}.` : `Locked access for ${patient.displayName}.`
      );
    } catch {
      setError('Could not update patient lock status.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setError(null);
    try {
      if (deleteTarget.type === 'doctor') {
        await adminDeleteDoctorData(deleteTarget.id, deleteTarget.slug);
        if (doctorDetail?.doctor.doctorId === deleteTarget.id) setDoctorDetail(null);
        flashNotice(`Deleted doctor record for ${deleteTarget.name}.`);
      } else {
        await adminDeletePatientData(deleteTarget.id);
        if (patientDetail?.patient.uid === deleteTarget.id) setPatientDetail(null);
        flashNotice(`Deleted patient database record for ${deleteTarget.name}.`);
      }
      setDeleteTarget(null);
      await loadAll();
    } catch {
      setError(`Could not delete ${deleteTarget.type} data. Please try again.`);
    } finally {
      setBusyId(null);
    }
  };

  const statusTone = (status: DoctorPublic['approvalStatus'], blocked?: boolean) => {
    if (blocked || status === 'locked') return 'text-rose-800 bg-rose-50 border-rose-200';
    if (status === 'approved') return 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30';
    if (status === 'rejected') return 'text-rose-700 bg-rose-50 border-rose-200';
    return 'text-[#9E7420] bg-[#FDF4DF] border-[#C49A3B]/40';
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      {/* Header & Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E4D9BE] pb-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            Admin Console · ayurveez@gmail.com
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            {mode === 'pending'
              ? 'Pending doctors'
              : mode === 'patients'
                ? 'Patient database'
                : 'Doctor database'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSwitchMode('pending')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
              mode === 'pending'
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('all')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
              mode === 'all'
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            All Doctors ({doctors.length})
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('patients')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
              mode === 'patients'
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            Patients ({patients.length})
          </button>
        </div>
      </div>

      {/* Overview KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D8B45F]">
            Registered Doctors
          </div>
          <div className="font-display text-3xl sm:text-4xl font-semibold tabular-nums mt-1">
            {doctors.length}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E7420]">
            Pending Review
          </div>
          <div className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E] tabular-nums mt-1">
            {pendingCount}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B6650]">
            Registered Patients
          </div>
          <div className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E] tabular-nums mt-1">
            {patients.length}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-800">
            Locked Accounts
          </div>
          <div className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E] tabular-nums mt-1">
            {lockedCount}
          </div>
        </div>
      </div>

      {/* Universal Admin Search Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#9E7420] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => {
                setQueryText(e.target.value);
                setLookupNotFound(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && rawQuery.toLowerCase().startsWith('rx_')) {
                  void handleExactRxLookup();
                }
              }}
              placeholder="Search booking ID (AVZ-...), payment amount, Rx ID, patient, or doctor..."
              className="w-full pl-10 pr-10 py-3 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => {
                  setQueryText('');
                  setLookupNotFound(false);
                }}
                aria-label="Clear search"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#4A645B] hover:bg-[#F2EBD9] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {rawQuery.toLowerCase().startsWith('rx_') && matchingPrescriptions.length === 0 && (
            <button
              type="button"
              disabled={lookupBusy}
              onClick={() => void handleExactRxLookup()}
              className="px-5 py-3 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
            >
              {lookupBusy ? 'Looking up...' : 'Lookup Rx ID'}
            </button>
          )}
        </div>
        <p className="text-[11px] text-[#4A645B]">
          Searches across all payments &amp; bookings (booking ID, amount, status, payout ref), prescriptions (Rx ID), patients (UID, name, email, WhatsApp), and doctors (name, reg #, council, slug).
        </p>
        {lookupNotFound && (
          <p className="text-xs text-rose-700 font-medium">
            No prescription found with ID &ldquo;{rawQuery}&rdquo;.
          </p>
        )}
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-40 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ))}
        </div>
      ) : q ? (
        <div className="space-y-6">
          {/* Payments & Bookings Results */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#9E7420]">
              Payments &amp; Bookings ({matchingPayments.length})
            </h2>
            {matchingPayments.length === 0 ? (
              <p className="text-xs text-[#4A645B] p-4 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE]">
                No payments or bookings match &ldquo;{rawQuery}&rdquo;.
              </p>
            ) : (
              <div className="space-y-2.5">
                {matchingPayments.map((apt) => {
                  const payState =
                    apt.paymentStatus === 'verified'
                      ? 'verified'
                      : apt.paymentStatus === 'rejected'
                        ? 'rejected'
                        : 'pending';
                  return (
                    <article
                      key={apt.appointmentId}
                      className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0D3B2E] bg-[#F2EBD9] px-2 py-0.5 rounded-md">
                            {apt.bookingId || apt.appointmentId}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                              payState === 'verified'
                                ? 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                                : payState === 'rejected'
                                  ? 'text-rose-800 bg-rose-50 border-rose-200'
                                  : 'text-[#9E7420] bg-[#FDF4DF] border-[#C49A3B]/40'
                            }`}
                          >
                            {payState}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#0D3B2E] tabular-nums">
                            {formatInr(apt.totalPayable ?? apt.consultationFee ?? 0)}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[#0D3B2E]">
                          {apt.patientName} → {apt.doctorName}
                        </div>
                        <div className="text-xs text-[#4A645B] tabular-nums">
                          {apt.date} · {apt.slot}
                          {apt.patientEmail ? ` · ${apt.patientEmail}` : ''}
                          {apt.whatsappNumber ? ` · +91 ${apt.whatsappNumber}` : ''}
                        </div>
                        {apt.payoutReference && (
                          <div className="font-mono text-[11px] text-[#5A736A]">
                            Payout ref: {apt.payoutReference} ({apt.payoutStatus || 'unpaid'})
                          </div>
                        )}
                      </div>
                      {onOpenPayments && (
                        <button
                          type="button"
                          onClick={onOpenPayments}
                          className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0"
                        >
                          <IndianRupee className="w-3.5 h-3.5 text-[#D8B45F]" />
                          <span>Manage Payment</span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Prescriptions Results */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#9E7420]">
              Prescriptions ({matchingPrescriptions.length})
            </h2>
            {matchingPrescriptions.length === 0 ? (
              <p className="text-xs text-[#4A645B] p-4 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE]">
                No prescriptions match &ldquo;{rawQuery}&rdquo;.
              </p>
            ) : (
              <div className="space-y-2.5">
                {matchingPrescriptions.map((rx) => (
                  <article
                    key={rx.prescriptionId}
                    className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#0D3B2E] bg-[#F2EBD9] px-2 py-0.5 rounded-md break-all">
                          {rx.prescriptionId}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                            rx.status === 'approved'
                              ? 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                              : 'text-[#9E7420] bg-[#FDF4DF] border-[#C49A3B]/40'
                          }`}
                        >
                          {rx.status}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#0D3B2E]">
                        {rx.patientName} — {rx.diagnosis}
                      </div>
                      <div className="text-xs text-[#4A645B] tabular-nums">
                        {rx.doctorName} (Reg: {rx.doctorRegNumber}) · {rx.date} · {rx.medicines.length} medicines
                      </div>
                      <div className="font-mono text-[11px] text-[#5A736A] break-all">
                        Patient UID: {rx.patientId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintRx(rx)}
                      className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                      <span>View / Print</span>
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Patients Results */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#9E7420]">
              Patients ({matchingAllPatients.length})
            </h2>
            {matchingAllPatients.length === 0 ? (
              <p className="text-xs text-[#4A645B] p-4 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE]">
                No patients match &ldquo;{rawQuery}&rdquo;.
              </p>
            ) : (
              <div className="space-y-2.5">
                {matchingAllPatients.map((patient) => {
                  const isLocked = Boolean(patient.blocked);
                  return (
                    <article
                      key={patient.uid}
                      className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-2xl font-semibold text-[#0D3B2E] truncate">
                            {patient.displayName}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                              isLocked
                                ? 'text-rose-800 bg-rose-50 border-rose-200'
                                : 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                            }`}
                          >
                            {isLocked ? 'Locked' : 'Active'}
                          </span>
                        </div>
                        <p className="text-xs text-[#355248] truncate">{patient.email}</p>
                        <p className="font-mono text-[11px] text-[#5A736A] break-all">
                          UID: {patient.uid}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openPatientDetail(patient)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View info</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === patient.uid}
                          onClick={() => void handleTogglePatientLock(patient)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                            isLocked
                              ? 'border-[#1B6650] text-[#1B6650] hover:bg-[#E3EFEA]'
                              : 'border-[#C49A3B] text-[#7A570F] hover:bg-[#FDF4DF]'
                          }`}
                        >
                          {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          <span>{isLocked ? 'Unlock' : 'Block / Lock'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === patient.uid}
                          onClick={() =>
                            setDeleteTarget({
                              type: 'patient',
                              id: patient.uid,
                              name: patient.displayName,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Doctors Results */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#9E7420]">
              Doctors ({matchingAllDoctors.length})
            </h2>
            {matchingAllDoctors.length === 0 ? (
              <p className="text-xs text-[#4A645B] p-4 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE]">
                No doctors match &ldquo;{rawQuery}&rdquo;.
              </p>
            ) : (
              <div className="space-y-2.5">
                {matchingAllDoctors.map((doc) => {
                  const isLocked = Boolean(doc.blocked || doc.approvalStatus === 'locked');
                  return (
                    <article
                      key={doc.doctorId}
                      className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                            {doc.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${statusTone(
                              doc.approvalStatus,
                              doc.blocked
                            )}`}
                          >
                            {isLocked ? 'Locked' : doc.approvalStatus}
                          </span>
                        </div>
                        <p className="text-xs text-[#1B6650] font-medium">
                          {doc.degree} · Reg: {doc.registrationNumber} · {doc.stateCouncil}
                        </p>
                        <p className="text-xs text-[#4A645B]">/dr/{doc.slug}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openDoctorDetail(doc)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0D3B2E] text-xs font-semibold text-[#0D3B2E] cursor-pointer hover:bg-[#0D3B2E]/5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View data &amp; cert</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === doc.doctorId}
                          onClick={() => void handleToggleDoctorLock(doc)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                            isLocked
                              ? 'border-[#1B6650] text-[#1B6650] hover:bg-[#E3EFEA]'
                              : 'border-[#C49A3B] text-[#7A570F] hover:bg-[#FDF4DF]'
                          }`}
                        >
                          {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          <span>{isLocked ? 'Unlock' : 'Lock access'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === doc.doctorId}
                          onClick={() =>
                            setDeleteTarget({
                              type: 'doctor',
                              id: doc.doctorId,
                              name: doc.name,
                              slug: doc.slug,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : mode === 'patients' ? (
        visiblePatients.length === 0 ? (
          <div className="p-12 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-2">
            <Users className="w-8 h-8 text-[#1B6650] mx-auto" />
            <p className="font-display text-2xl font-semibold text-[#0D3B2E]">
              No matching patients found
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visiblePatients.map((patient) => {
              const isLocked = Boolean(patient.blocked);
              return (
                <article
                  key={patient.uid}
                  className="p-5 sm:p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    {patient.photoURL ? (
                      <img
                        src={patient.photoURL}
                        alt={patient.displayName}
                        className="w-12 h-12 rounded-xl object-cover border border-[#E4D9BE] shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#0D3B2E] text-[#D8B45F] flex items-center justify-center font-display text-xl font-semibold shrink-0">
                        {patient.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-semibold text-[#0D3B2E] truncate">
                          {patient.displayName}
                        </h2>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wider ${
                            isLocked
                              ? 'text-rose-800 bg-rose-50 border-rose-200'
                              : 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                          }`}
                        >
                          {isLocked ? 'Locked' : 'Active'}
                        </span>
                      </div>
                      <p className="text-sm text-[#355248] truncate">{patient.email}</p>
                      <p className="text-xs text-[#4A645B] tabular-nums">
                        {patient.mobile ? `Mobile: ${patient.mobile}` : 'No mobile saved'}
                        {patient.age ? ` · ${patient.age} yrs` : ''}
                        {patient.gender ? ` · ${patient.gender}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openPatientDetail(patient)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View info</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === patient.uid}
                      onClick={() => void handleTogglePatientLock(patient)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        isLocked
                          ? 'border-[#1B6650] text-[#1B6650] hover:bg-[#E3EFEA]'
                          : 'border-[#C49A3B] text-[#7A570F] hover:bg-[#FDF4DF]'
                      }`}
                    >
                      {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      <span>{isLocked ? 'Unlock' : 'Block / Lock'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === patient.uid}
                      onClick={() =>
                        setDeleteTarget({
                          type: 'patient',
                          id: patient.uid,
                          name: patient.displayName,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : visibleDoctors.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-[#1B6650] mx-auto" />
          <p className="font-display text-2xl font-semibold text-[#0D3B2E]">
            {mode === 'pending' ? 'No pending applications' : 'No matching doctors found'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDoctors.map((doc) => {
            const isLocked = Boolean(doc.blocked || doc.approvalStatus === 'locked');
            return (
              <article
                key={doc.doctorId}
                className="p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    {doc.photoURL ? (
                      <img
                        src={doc.photoURL}
                        alt={doc.name}
                        className="w-14 h-14 rounded-2xl object-cover border border-[#C49A3B]/40 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#0D3B2E] text-[#D8B45F] flex items-center justify-center font-display text-2xl font-semibold shrink-0">
                        {doc.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                          {doc.name}
                        </h2>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wider ${statusTone(
                            doc.approvalStatus,
                            doc.blocked
                          )}`}
                        >
                          {isLocked ? 'Locked' : doc.approvalStatus}
                        </span>
                      </div>
                      <p className="text-sm text-[#1B6650] font-medium">
                        {doc.degree} · {doc.experienceYears} yrs exp
                      </p>
                      <p className="text-xs text-[#4A645B]">
                        Reg: {doc.registrationNumber} · {doc.stateCouncil} · /dr/{doc.slug}
                      </p>
                      {doc.clinics[0] && (
                        <p className="text-xs text-[#4A645B]">
                          Clinic: {doc.clinics[0].name} — {doc.clinics[0].address}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openDoctorDetail(doc)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#0D3B2E] text-xs font-semibold text-[#0D3B2E] cursor-pointer hover:bg-[#0D3B2E]/5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View data &amp; cert</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === doc.doctorId}
                      onClick={() => void handleToggleDoctorLock(doc)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        isLocked
                          ? 'border-[#1B6650] text-[#1B6650] hover:bg-[#E3EFEA]'
                          : 'border-[#C49A3B] text-[#7A570F] hover:bg-[#FDF4DF]'
                      }`}
                    >
                      {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      <span>{isLocked ? 'Unlock' : 'Lock access'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === doc.doctorId}
                      onClick={() =>
                        setDeleteTarget({
                          type: 'doctor',
                          id: doc.doctorId,
                          name: doc.name,
                          slug: doc.slug,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {doc.approvalStatus === 'pending' && !isLocked ? (
                  <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#E4D9BE]">
                    <input
                      type="text"
                      value={rejectReasons[doc.doctorId] || ''}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({ ...prev, [doc.doctorId]: e.target.value }))
                      }
                      placeholder="Optional note if rejecting or locking..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-xs text-[#102A22]"
                    />
                    <button
                      type="button"
                      disabled={busyId === doc.doctorId}
                      onClick={() => void handleDoctorDecision(doc.doctorId, 'rejected')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === doc.doctorId}
                      onClick={() => void handleDoctorDecision(doc.doctorId, 'approved')}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#D8B45F]" />
                      <span>Approve</span>
                    </button>
                  </div>
                ) : doc.approvalStatus === 'approved' && !isLocked ? (
                  <div className="pt-3 border-t border-[#E4D9BE] flex items-center gap-2 text-xs font-semibold text-[#1B6650]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Approved — verified and accepting patient bookings</span>
                  </div>
                ) : doc.approvalStatus === 'rejected' && !isLocked ? (
                  <div className="pt-3 border-t border-[#E4D9BE] flex items-center gap-2 text-xs font-medium text-rose-800">
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>
                      Rejected
                      {doc.rejectionReason ? ` — ${doc.rejectionReason}` : ''}
                    </span>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {/* Doctor Detail Modal */}
      {doctorDetail && (
        <div
          className={`fixed inset-0 z-50 bg-[#09261E]/75 flex items-center justify-center p-4 ${printRx ? 'no-print' : ''}`}
          onClick={() => setDoctorDetail(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-3xl w-full max-h-[88vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold">{doctorDetail.doctor.name}</h2>
                <p className="text-xs text-[#D8B45F]">
                  {doctorDetail.doctor.degree} · Reg: {doctorDetail.doctor.registrationNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDoctorDetail(null)}
                aria-label="Close doctor details"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm text-[#243E35]">
              {doctorDetail.loading ? (
                <div className="h-32 rounded-xl bg-[#F2EBD9] animate-pulse" />
              ) : (
                <>
                  <section className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div><strong>State Council:</strong> {doctorDetail.doctor.stateCouncil}</div>
                    <div><strong>Experience:</strong> {doctorDetail.doctor.experienceYears} years</div>
                    <div><strong>Specialization:</strong> {doctorDetail.doctor.specialization || '—'}</div>
                    <div><strong>Consultation Fee:</strong> ₹{doctorDetail.doctor.consultationFee ?? 0}</div>
                    <div><strong>Booking Slug:</strong> /dr/{doctorDetail.doctor.slug}</div>
                    <div><strong>Available Days:</strong> {doctorDetail.doctor.availableDays.join(', ') || '—'}</div>
                    <div className="sm:col-span-2">
                      <strong>Time Slots:</strong> {doctorDetail.doctor.timeSlots.join(', ') || '—'}
                    </div>
                    {doctorDetail.doctor.bio && (
                      <div className="sm:col-span-2">
                        <strong>Bio:</strong> {doctorDetail.doctor.bio}
                      </div>
                    )}
                    <div><strong>Total Appointments:</strong> {doctorDetail.appointments.length}</div>
                    <div><strong>Total Prescriptions:</strong> {doctorDetail.prescriptions.length}</div>
                  </section>

                  <section className="p-4 rounded-xl bg-white border border-[#E4D9BE] space-y-2 text-xs">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7420]">
                      Private Contact &amp; Certificate
                    </h3>
                    {doctorDetail.priv ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div><strong>Email:</strong> {doctorDetail.priv.email}</div>
                          <div><strong>Mobile:</strong> {doctorDetail.priv.mobile}</div>
                          <div className="sm:col-span-2">
                            <strong>Home address:</strong> {doctorDetail.priv.homeAddress}
                          </div>
                        </div>
                        {doctorDetail.priv.certificateDataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setCertPreview({
                                name: doctorDetail.priv?.certificateName || 'Certificate',
                                url: doctorDetail.priv?.certificateDataUrl || '',
                              })
                            }
                            className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 rounded-lg bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                          >
                            <FileText className="w-4 h-4 text-[#D8B45F]" />
                            <span>Open Certificate ({doctorDetail.priv.certificateName || 'file'})</span>
                          </button>
                        ) : (
                          <p className="text-[#789087]">No certificate uploaded.</p>
                        )}
                      </>
                    ) : (
                      <p className="text-[#789087]">Private record unavailable.</p>
                    )}
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7420]">
                      Clinics ({doctorDetail.doctor.clinics.length})
                    </h3>
                    {doctorDetail.doctor.clinics.map((c, idx) => (
                      <div key={idx} className="p-3.5 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] text-xs space-y-0.5">
                        <div className="font-semibold text-[#0D3B2E]">{c.name}</div>
                        <div>{c.address}</div>
                        <div className="text-[#4A645B]">{c.timings}</div>
                      </div>
                    ))}
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7420]">
                      Approved Prescriptions ({doctorDetail.prescriptions.filter((r) => r.status === 'approved').length})
                    </h3>
                    {doctorDetail.prescriptions.filter((r) => r.status === 'approved').length === 0 ? (
                      <p className="text-xs text-[#4A645B]">No approved prescriptions issued yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {doctorDetail.prescriptions
                          .filter((r) => r.status === 'approved')
                          .map((rx) => (
                            <div
                              key={rx.prescriptionId}
                              className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="space-y-0.5">
                                <div className="font-semibold text-[#0D3B2E]">
                                  {rx.patientName} — {rx.diagnosis}
                                </div>
                                <div className="text-[#4A645B] tabular-nums">
                                  {rx.date} · {rx.medicines.length} medicines
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPrintRx(rx)}
                                className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0"
                              >
                                <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                                <span>View / Print</span>
                              </button>
                            </div>
                          ))}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Patient Detail Modal */}
      {patientDetail && (
        <div
          className={`fixed inset-0 z-50 bg-[#09261E]/75 flex items-center justify-center p-4 ${printRx ? 'no-print' : ''}`}
          onClick={() => setPatientDetail(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-3xl w-full max-h-[88vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold">
                  {patientDetail.patient.displayName}
                </h2>
                <p className="text-xs text-[#D8B45F]">{patientDetail.patient.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setPatientDetail(null)}
                aria-label="Close patient details"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm text-[#243E35]">
              <section className="p-4 rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div><strong>Status:</strong> {patientDetail.patient.blocked ? 'Locked (Blocked)' : 'Active'}</div>
                <div><strong>Mobile:</strong> {patientDetail.patient.mobile || '—'}</div>
                <div><strong>Age:</strong> {patientDetail.patient.age ?? '—'}</div>
                <div><strong>Gender:</strong> {patientDetail.patient.gender || '—'}</div>
                <div><strong>Language:</strong> {patientDetail.patient.preferredLanguage || 'en'}</div>
                <div className="font-mono break-all"><strong>UID:</strong> {patientDetail.patient.uid}</div>
              </section>

              {patientDetail.loading ? (
                <div className="h-28 rounded-xl bg-[#F2EBD9] animate-pulse" />
              ) : (
                <>
                  <section className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7420] inline-flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Appointments ({patientDetail.appointments.length})</span>
                    </h3>
                    {patientDetail.appointments.length === 0 ? (
                      <p className="text-xs text-[#4A645B]">No appointments booked by this patient.</p>
                    ) : (
                      <div className="space-y-2">
                        {patientDetail.appointments.map((apt) => (
                          <div
                            key={apt.appointmentId}
                            className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] text-xs space-y-0.5"
                          >
                            <div className="font-semibold text-[#0D3B2E]">
                              {apt.doctorName} · {apt.date} · {apt.slot} ({apt.status})
                            </div>
                            <div className="text-[#4A645B]">Symptoms: {apt.symptoms}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9E7420]">
                      Approved Prescriptions ({patientDetail.prescriptions.length})
                    </h3>
                    {patientDetail.prescriptions.length === 0 ? (
                      <p className="text-xs text-[#4A645B]">No approved prescriptions yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {patientDetail.prescriptions.map((rx) => (
                          <div
                            key={rx.prescriptionId}
                            className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="font-semibold text-[#0D3B2E]">
                                {rx.diagnosis} — {rx.doctorName}
                              </div>
                              <div className="text-[#4A645B] tabular-nums">
                                {rx.date} · {rx.medicines.length} medicines
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPrintRx(rx)}
                              className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer shrink-0"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#D8B45F]" />
                              <span>View / Print</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Certificate Viewer Modal */}
      {certPreview && (
        <div
          className="fixed inset-0 z-[60] bg-[#09261E]/80 flex items-center justify-center p-4"
          onClick={() => setCertPreview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full max-h-[88vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-[#E4D9BE] flex items-center justify-between">
              <span className="text-sm font-semibold text-[#0D3B2E] truncate">
                {certPreview.name}
              </span>
              <button
                type="button"
                onClick={() => setCertPreview(null)}
                className="px-3 py-1.5 rounded-lg bg-[#0D3B2E] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-[#FAF6EE] flex items-center justify-center">
              {certPreview.url.startsWith('data:application/pdf') ? (
                <iframe src={certPreview.url} title={certPreview.name} className="w-full h-[65vh]" />
              ) : (
                <img src={certPreview.url} alt={certPreview.name} className="max-h-[70vh] rounded-lg" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[#09261E]/75 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-[#FDFBF6] rounded-2xl border border-[#E4D9BE] max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Delete {deleteTarget.type} data?
                </h3>
                <p className="text-xs text-[#355248] leading-relaxed">
                  This permanently deletes <strong>{deleteTarget.name}</strong> from the Firestore database, including linked appointments, prescriptions
                  {deleteTarget.type === 'doctor' ? ', booking link, and certificate' : ''}. This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-[#0D3B2E] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => void confirmDelete()}
                className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyId === deleteTarget.id ? 'Deleting...' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {printRx && (
        <PrescriptionPrintModal prescription={printRx} onClose={() => setPrintRx(null)} />
      )}
    </div>
  );
};
