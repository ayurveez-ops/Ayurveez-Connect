import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MessageCircle,
  Mail,
  RefreshCw,
  Search,
  X,
  IndianRupee,
  Save,
  Video,
  AlertTriangle,
  Clock,
  Settings,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { auth } from '../lib/firebase';
import {
  adminRejectAppointmentPayment,
  adminResendPaymentEmail,
  adminUpdateDoctorPayout,
  adminUpdatePlatformFeePct,
  adminVerifyAppointmentPayment,
  getPlatformSettings,
  listAllAppointmentsForAdmin,
} from '../lib/firestoreService';
import {
  AYURVEEZ_PAYMENT_DETAILS,
  buildWhatsAppVerifyUrl,
  formatDisplayDate,
  formatInr,
  formatTimestampDisplay,
  getTodayIso,
  type Appointment,
  type PayoutStatus,
} from '../lib/types';

type PaymentTab = 'pending' | 'verified' | 'rejected';

export const AdminPaymentsView: React.FC = () => {
  const { user, profile, authReady } = useAuth();
  const isAuthorizedAdmin = Boolean(
    authReady && user && profile?.role === 'admin' && auth.currentUser?.uid === user.uid
  );
  const [tab, setTab] = useState<PaymentTab>('pending');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Platform fee percentage (default 2%)
  const [platformFeePct, setPlatformFeePct] = useState<string>(
    String(AYURVEEZ_PAYMENT_DETAILS.defaultPlatformFeePct)
  );
  const [savingFee, setSavingFee] = useState(false);

  // Per-booking inputs
  const [meetingLinks, setMeetingLinks] = useState<Record<string, string>>({});
  const [payoutDrafts, setPayoutDrafts] = useState<
    Record<string, { status: PayoutStatus; reference: string; date: string }>
  >({});

  // Latest verified booking banner (shows prominent WhatsApp button right after Verify)
  const [lastVerified, setLastVerified] = useState<{
    apt: Appointment;
    emailSent: boolean;
    emailMessage: string;
  } | null>(null);

  // Reject confirmation modal
  const [rejectTarget, setRejectTarget] = useState<Appointment | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = async (isActive?: () => boolean) => {
    if (!auth.currentUser || !isAuthorizedAdmin) {
      if (!isActive || isActive()) {
        setLoading(false);
        setAppointments([]);
      }
      return;
    }
    setLoading(true);
    try {
      const [apts, settings] = await Promise.all([
        listAllAppointmentsForAdmin(),
        getPlatformSettings(),
      ]);
      if (isActive && !isActive()) return;
      setAppointments(apts);
      setPlatformFeePct(String(settings.platformFeePct));

      const links: Record<string, string> = {};
      const payouts: Record<string, { status: PayoutStatus; reference: string; date: string }> = {};
      apts.forEach((a) => {
        links[a.appointmentId] = a.consultationLink || '';
        payouts[a.appointmentId] = {
          status: a.payoutStatus || 'unpaid',
          reference: a.payoutReference || '',
          date: a.payoutDate || getTodayIso(),
        };
      });
      setMeetingLinks(links);
      setPayoutDrafts(payouts);
      setError(null);
    } catch {
      if (!isActive || isActive()) {
        setError('Could not load payments. Ensure you are signed in with ayurveez@gmail.com.');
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
    void loadData(() => active);
    return () => {
      active = false;
    };
  }, [isAuthorizedAdmin, user?.uid]);

  useEffect(() => {
    if (!rejectTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRejectTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rejectTarget]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 4000);
  };

  const handleSavePlatformFee = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(platformFeePct);
    if (!Number.isFinite(num) || num < 0 || num > 50) {
      setError('Platform fee percentage must be between 0% and 50%.');
      return;
    }
    setSavingFee(true);
    setError(null);
    try {
      await adminUpdatePlatformFeePct(num, user?.email || AYURVEEZ_PAYMENT_DETAILS.supportEmail);
      flashNotice(`Platform fee updated to ${num}%. New bookings will use this percentage.`);
    } catch {
      setError('Could not save platform fee percentage.');
    } finally {
      setSavingFee(false);
    }
  };

  const handleVerify = async (apt: Appointment) => {
    setBusyId(apt.appointmentId);
    setError(null);
    setLastVerified(null);
    try {
      const link = (meetingLinks[apt.appointmentId] || '').trim();
      const { updated, emailResult } = await adminVerifyAppointmentPayment(apt, link);
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === updated.appointmentId ? updated : a))
      );
      setLastVerified({
        apt: updated,
        emailSent: emailResult.sent,
        emailMessage: emailResult.message,
      });
      if (emailResult.sent) {
        flashNotice(
          `Booking ${updated.bookingId || updated.appointmentId} verified and confirmation emailed.`
        );
      } else {
        setError(
          `Booking verified, but confirmation email failed: ${emailResult.message} Use Resend below.`
        );
      }
      setTab('verified');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.appointmentId);
    setError(null);
    try {
      const { updated, emailResult } = await adminRejectAppointmentPayment(
        rejectTarget,
        rejectReason
      );
      setAppointments((prev) =>
        prev.map((a) => (a.appointmentId === updated.appointmentId ? updated : a))
      );
      setRejectTarget(null);
      setRejectReason('');
      if (emailResult.sent) {
        flashNotice(
          `Payment ${updated.bookingId || updated.appointmentId} rejected and patient emailed.`
        );
      } else {
        setError(
          `Payment rejected, but email failed: ${emailResult.message} Use Resend in the Rejected tab.`
        );
      }
      setTab('rejected');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResendEmail = async (apt: Appointment, type: 'verified' | 'rejected') => {
    setBusyId(`resend_${apt.appointmentId}`);
    setError(null);
    try {
      const res = await adminResendPaymentEmail(apt, type);
      setAppointments((prev) =>
        prev.map((a) => {
          if (a.appointmentId !== apt.appointmentId) return a;
          return type === 'verified'
            ? {
                ...a,
                verificationEmailStatus: res.sent ? 'sent' : 'failed',
                verificationEmailError: res.sent ? '' : res.message,
              }
            : {
                ...a,
                rejectionEmailStatus: res.sent ? 'sent' : 'failed',
                rejectionEmailError: res.sent ? '' : res.message,
              };
        })
      );
      if (lastVerified?.apt.appointmentId === apt.appointmentId && type === 'verified') {
        setLastVerified({
          apt: {
            ...apt,
            verificationEmailStatus: res.sent ? 'sent' : 'failed',
            verificationEmailError: res.sent ? '' : res.message,
          },
          emailSent: res.sent,
          emailMessage: res.message,
        });
      }
      if (res.sent) {
        flashNotice(`Email resent successfully to ${apt.patientEmail}.`);
      } else {
        setError(`Resend failed: ${res.message}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePayout = async (apt: Appointment) => {
    const draft = payoutDrafts[apt.appointmentId] || {
      status: apt.payoutStatus || 'unpaid',
      reference: apt.payoutReference || '',
      date: apt.payoutDate || getTodayIso(),
    };
    const payoutAmount = Number(apt.payoutAmount ?? apt.consultationFee ?? 0);
    setBusyId(`payout_${apt.appointmentId}`);
    setError(null);
    try {
      await adminUpdateDoctorPayout(apt.appointmentId, {
        payoutStatus: draft.status,
        payoutAmount,
        payoutReference: draft.reference,
        payoutDate: draft.date,
      });
      setAppointments((prev) =>
        prev.map((a) =>
          a.appointmentId === apt.appointmentId
            ? {
                ...a,
                payoutStatus: draft.status,
                payoutAmount,
                payoutReference: draft.reference,
                payoutDate: draft.date,
              }
            : a
        )
      );
      flashNotice(`Payout status saved for ${apt.doctorName} (${apt.bookingId || apt.appointmentId}).`);
    } catch {
      setError('Could not save doctor payout status.');
    } finally {
      setBusyId(null);
    }
  };

  // Bucket appointments by payment state
  const pendingList = appointments.filter(
    (a) => a.paymentStatus === 'pending' || a.status === 'payment_pending'
  );
  const verifiedList = appointments.filter(
    (a) =>
      a.paymentStatus === 'verified' ||
      (!a.paymentStatus && a.status !== 'payment_pending' && a.status !== 'cancelled')
  );
  const rejectedList = appointments.filter((a) => a.paymentStatus === 'rejected');

  const q = searchText.trim().toLowerCase();
  const filterBySearch = (list: Appointment[]) =>
    !q
      ? list
      : list.filter((a) => {
          const id = (a.bookingId || a.appointmentId || '').toLowerCase();
          const amt = a.totalPayable !== undefined ? a.totalPayable.toFixed(2) : '';
          const fee = a.consultationFee !== undefined ? String(a.consultationFee) : '';
          return (
            id.includes(q) ||
            a.patientName.toLowerCase().includes(q) ||
            (a.patientEmail || '').toLowerCase().includes(q) ||
            (a.whatsappNumber || a.patientMobile || '').toLowerCase().includes(q) ||
            a.doctorName.toLowerCase().includes(q) ||
            amt.includes(q) ||
            fee.includes(q) ||
            (a.payoutReference || '').toLowerCase().includes(q) ||
            (a.payoutStatus || '').toLowerCase().includes(q) ||
            (a.paymentStatus || '').toLowerCase().includes(q) ||
            (a.consultationMode || '').toLowerCase().includes(q) ||
            (a.clinicName || '').toLowerCase().includes(q) ||
            a.date.toLowerCase().includes(q) ||
            a.slot.toLowerCase().includes(q)
          );
        });

  const filteredPending = filterBySearch(pendingList);
  const filteredVerified = filterBySearch(verifiedList);
  const filteredRejected = filterBySearch(rejectedList);
  const activeList =
    tab === 'pending' ? filteredPending : tab === 'verified' ? filteredVerified : filteredRejected;

  const totalCollected = verifiedList.reduce((sum, a) => sum + Number(a.totalPayable ?? 0), 0);
  const unpaidDoctorPayouts = verifiedList
    .filter((a) => (a.payoutStatus || 'unpaid') === 'unpaid')
    .reduce((sum, a) => sum + Number(a.payoutAmount ?? a.consultationFee ?? 0), 0);
  const paidDoctorPayouts = verifiedList
    .filter((a) => a.payoutStatus === 'paid')
    .reduce((sum, a) => sum + Number(a.payoutAmount ?? a.consultationFee ?? 0), 0);

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E4D9BE] pb-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            Admin Console · Manual Bank &amp; UPI Verification
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            Payments &amp; Doctor Payouts
          </h1>
          <p className="text-xs text-[#4A645B] font-mono">
            UPI: {AYURVEEZ_PAYMENT_DETAILS.upiId} · {AYURVEEZ_PAYMENT_DETAILS.accountName} ·{' '}
            {AYURVEEZ_PAYMENT_DETAILS.bankName} · A/C {AYURVEEZ_PAYMENT_DETAILS.accountNumber} ·
            IFSC {AYURVEEZ_PAYMENT_DETAILS.ifscCode}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="self-start inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#0D3B2E]/5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDF4DF] border border-[#C49A3B]/40">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E7420]">
            Pending Verification
          </div>
          <div className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E] tabular-nums mt-1">
            {pendingList.length}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D8B45F]">
            Verified Total
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums mt-1">
            {formatInr(totalCollected)}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-800">
            Unpaid Doctor Payouts
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold text-[#0D3B2E] tabular-nums mt-1">
            {formatInr(unpaidDoctorPayouts)}
          </div>
        </div>
        <div className="p-4 sm:p-5 rounded-2xl bg-[#E3EFEA] border border-[#1B6650]/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1B6650]">
            Paid Doctor Payouts
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold text-[#0D3B2E] tabular-nums mt-1">
            {formatInr(paidDoctorPayouts)}
          </div>
        </div>
      </div>

      {/* Platform Fee Settings Card */}
      <form
        onSubmit={handleSavePlatformFee}
        className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-end justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#9E7420]">
            <Settings className="w-3.5 h-3.5" />
            <span>Platform Fee Setting (Admin Only)</span>
          </div>
          <p className="text-xs text-[#4A645B]">
            Applied on top of the doctor&apos;s consultation fee before rounding up and adding 1–99 unique paise. Default is 2%.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative w-28">
            <input
              type="number"
              min={0}
              max={50}
              step="0.1"
              value={platformFeePct}
              onChange={(e) => setPlatformFeePct(e.target.value)}
              aria-label="Platform fee percentage"
              className="w-full pr-7 pl-3 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm font-mono font-bold text-[#0D3B2E] tabular-nums"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#5A736A]">
              %
            </span>
          </div>
          <button
            type="submit"
            disabled={savingFee}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-[#D8B45F]" />
            <span>{savingFee ? 'Saving...' : 'Save fee %'}</span>
          </button>
        </div>
      </form>

      {/* Banners */}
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

      {/* Post-Verification WhatsApp Banner */}
      {lastVerified && (() => {
        const waUrl = buildWhatsAppVerifyUrl(lastVerified.apt);
        return (
          <div className="p-5 rounded-2xl bg-[#E3EFEA] border-2 border-[#1B6650] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#0D3B2E] inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1B6650]" />
                <span>
                  Verified: {lastVerified.apt.bookingId || lastVerified.apt.appointmentId} (
                  {lastVerified.apt.patientName})
                </span>
              </div>
              <p className="text-xs text-[#2C4A3F]">
                {lastVerified.emailSent
                  ? 'Confirmation email sent successfully from ayurveez@gmail.com.'
                  : `Email failed: ${lastVerified.emailMessage}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!lastVerified.emailSent && (
                <button
                  type="button"
                  disabled={busyId === `resend_${lastVerified.apt.appointmentId}`}
                  onClick={() => void handleResendEmail(lastVerified.apt, 'verified')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Resend Email</span>
                </button>
              )}
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-white text-xs font-bold"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Send on WhatsApp</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setLastVerified(null)}
                aria-label="Dismiss banner"
                className="p-2 rounded-lg text-[#0D3B2E] hover:bg-[#0D3B2E]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
              tab === 'pending'
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            Pending ({q ? `${filteredPending.length}/${pendingList.length}` : pendingList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('verified')}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
              tab === 'verified'
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            Verified ({q ? `${filteredVerified.length}/${verifiedList.length}` : verifiedList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('rejected')}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
              tab === 'rejected'
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            Rejected ({q ? `${filteredRejected.length}/${rejectedList.length}` : rejectedList.length})
          </button>
        </div>

        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-[#9E7420] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search booking ID, amount, patient, doctor, payout ref..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4A645B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Booking Payment Cards */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ))}
        </div>
      ) : activeList.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-2">
          <Clock className="w-8 h-8 text-[#9E7420] mx-auto" />
          <p className="font-display text-2xl font-semibold text-[#0D3B2E]">
            No {tab} payments
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activeList.map((apt) => {
            const bookingId = apt.bookingId || apt.appointmentId;
            const waUrl = buildWhatsAppVerifyUrl(apt);
            const payout = payoutDrafts[apt.appointmentId] || {
              status: apt.payoutStatus || 'unpaid',
              reference: apt.payoutReference || '',
              date: apt.payoutDate || getTodayIso(),
            };
            const consultationFee = Number(apt.consultationFee ?? 0);
            const platformFee = Number(apt.platformFee ?? 0);
            const totalPayable = Number(apt.totalPayable ?? consultationFee);

            return (
              <article
                key={apt.appointmentId}
                className="p-5 sm:p-6 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4"
              >
                {/* Top Summary */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0D3B2E] bg-[#F2EBD9] px-2.5 py-1 rounded-lg">
                        {bookingId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                          tab === 'verified'
                            ? 'text-[#1B6650] bg-[#E3EFEA] border-[#1B6650]/30'
                            : tab === 'rejected'
                              ? 'text-rose-800 bg-rose-50 border-rose-200'
                              : 'text-[#9E7420] bg-[#FDF4DF] border-[#C49A3B]/40'
                        }`}
                      >
                        {tab}
                      </span>
                      <span className="text-xs font-medium text-[#1B6650]">
                        {apt.consultationMode === 'clinic' ? 'Clinic Visit' : 'Online Consultation'}
                      </span>
                    </div>

                    <div className="text-sm text-[#102A22]">
                      <strong>Patient:</strong> {apt.patientName}
                      {apt.patientEmail ? ` · ${apt.patientEmail}` : ''}
                      {(apt.whatsappNumber || apt.patientMobile)
                        ? ` · WA: +91 ${(apt.whatsappNumber || apt.patientMobile || '').replace(/\D/g, '').slice(-10)}`
                        : ''}
                    </div>
                    <div className="text-sm text-[#2C4A3F]">
                      <strong>Doctor:</strong> {apt.doctorName} ·{' '}
                      <span className="tabular-nums font-semibold">
                        {formatDisplayDate(apt.date)} at {apt.slot}
                      </span>
                    </div>
                    <div className="text-xs text-[#5A736A] tabular-nums">
                      Payment submitted: {formatTimestampDisplay(apt.paymentSubmittedAt || apt.createdAt)}
                    </div>
                  </div>

                  {/* Exact Amount Box */}
                  <div className="p-4 rounded-xl bg-white border border-[#E4D9BE] min-w-[230px] space-y-1 text-xs shrink-0">
                    <div className="flex justify-between gap-4">
                      <span className="text-[#5A736A]">Consultation fee</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatInr(consultationFee)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#5A736A]">
                        Platform fee ({apt.platformFeePct ?? 2}%)
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatInr(platformFee)}
                      </span>
                    </div>
                    {Number(apt.matchingAmount ?? 0) > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-[#5A736A]">Matching paise</span>
                        <span className="font-mono font-semibold tabular-nums text-[#9E7420]">
                          +{formatInr(apt.matchingAmount)}
                        </span>
                      </div>
                    )}
                    <div className="pt-1.5 mt-1 border-t border-[#ECE6D8] flex justify-between items-baseline gap-4">
                      <span className="font-bold text-[#0D3B2E] uppercase tracking-wider text-[11px]">
                        Exact Amount
                      </span>
                      <span className="font-mono text-lg font-bold text-[#0D3B2E] tabular-nums">
                        {formatInr(totalPayable)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* PENDING TAB ACTIONS */}
                {tab === 'pending' && (
                  <div className="pt-4 border-t border-[#E4D9BE] space-y-3">
                    <div className="relative">
                      <Video className="w-4 h-4 text-[#9E7420] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={meetingLinks[apt.appointmentId] || ''}
                        onChange={(e) =>
                          setMeetingLinks((prev) => ({
                            ...prev,
                            [apt.appointmentId]: e.target.value,
                          }))
                        }
                        placeholder="Add meeting link (Google Meet / Zoom) or clinic note before verifying..."
                        className={`${inputCls} pl-10`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 justify-end">
                      <button
                        type="button"
                        disabled={busyId === apt.appointmentId}
                        onClick={() => {
                          setRejectTarget(apt);
                          setRejectReason('');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === apt.appointmentId}
                        onClick={() => void handleVerify(apt)}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#D8B45F]" />
                        <span>
                          {busyId === apt.appointmentId ? 'Verifying & emailing...' : 'Verify & Confirm'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* VERIFIED TAB: Email status, WhatsApp, & Doctor Payout Tracker */}
                {tab === 'verified' && (
                  <div className="pt-4 border-t border-[#E4D9BE] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 text-xs">
                        {apt.consultationLink && (
                          <p className="text-[#0D3B2E] break-all">
                            <strong>Meeting link:</strong> {apt.consultationLink}
                          </p>
                        )}
                        <p
                          className={`font-medium ${
                            apt.verificationEmailStatus === 'failed'
                              ? 'text-rose-700'
                              : apt.verificationEmailStatus === 'sent'
                                ? 'text-[#1B6650]'
                                : 'text-[#5A736A]'
                          }`}
                        >
                          Email:{' '}
                          {apt.verificationEmailStatus === 'sent'
                            ? 'Sent from ayurveez@gmail.com'
                            : apt.verificationEmailStatus === 'failed'
                              ? `Failed (${apt.verificationEmailError || 'unknown error'})`
                              : 'Not sent'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === `resend_${apt.appointmentId}`}
                          onClick={() => void handleResendEmail(apt, 'verified')}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                            apt.verificationEmailStatus === 'failed'
                              ? 'bg-rose-700 hover:bg-rose-800 text-white'
                              : 'border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5'
                          }`}
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>
                            {busyId === `resend_${apt.appointmentId}`
                              ? 'Sending...'
                              : apt.verificationEmailStatus === 'failed'
                                ? 'Resend Email'
                                : 'Resend'}
                          </span>
                        </button>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6650] hover:bg-[#0D3B2E] text-white text-xs font-semibold"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Doctor Payout Tracking */}
                    <div className="p-4 rounded-xl bg-white border border-[#E4D9BE] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#9E7420]">
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>Doctor Payout ({formatInr(apt.payoutAmount ?? consultationFee)})</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider ${
                            payout.status === 'paid'
                              ? 'bg-[#E3EFEA] text-[#1B6650] border-[#1B6650]/30'
                              : 'bg-[#FDF4DF] text-[#9E7420] border-[#C49A3B]/40'
                          }`}
                        >
                          {payout.status === 'paid' ? 'Paid' : 'Unpaid'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <select
                          value={payout.status}
                          onChange={(e) =>
                            setPayoutDrafts((prev) => ({
                              ...prev,
                              [apt.appointmentId]: {
                                ...payout,
                                status: e.target.value as PayoutStatus,
                              },
                            }))
                          }
                          className={inputCls}
                        >
                          <option value="unpaid">Unpaid</option>
                          <option value="paid">Paid</option>
                        </select>
                        <input
                          type="text"
                          value={payout.reference}
                          onChange={(e) =>
                            setPayoutDrafts((prev) => ({
                              ...prev,
                              [apt.appointmentId]: { ...payout, reference: e.target.value },
                            }))
                          }
                          placeholder="Payout reference / UTR"
                          className={inputCls}
                        />
                        <input
                          type="date"
                          value={payout.date}
                          onChange={(e) =>
                            setPayoutDrafts((prev) => ({
                              ...prev,
                              [apt.appointmentId]: { ...payout, date: e.target.value },
                            }))
                          }
                          className={inputCls}
                        />
                        <button
                          type="button"
                          disabled={busyId === `payout_${apt.appointmentId}`}
                          onClick={() => void handleSavePayout(apt)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5 text-[#D8B45F]" />
                          <span>
                            {busyId === `payout_${apt.appointmentId}` ? 'Saving...' : 'Save payout'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* REJECTED TAB */}
                {tab === 'rejected' && (
                  <div className="pt-4 border-t border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs space-y-1">
                      {apt.paymentRejectionReason && (
                        <p className="text-rose-800">
                          <strong>Reason:</strong> {apt.paymentRejectionReason}
                        </p>
                      )}
                      <p
                        className={`font-medium ${
                          apt.rejectionEmailStatus === 'failed'
                            ? 'text-rose-700'
                            : apt.rejectionEmailStatus === 'sent'
                              ? 'text-[#1B6650]'
                              : 'text-[#5A736A]'
                        }`}
                      >
                        Rejection email:{' '}
                        {apt.rejectionEmailStatus === 'sent'
                          ? 'Sent'
                          : apt.rejectionEmailStatus === 'failed'
                            ? `Failed (${apt.rejectionEmailError || 'unknown error'})`
                            : 'Not sent'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === `resend_${apt.appointmentId}`}
                      onClick={() => void handleResendEmail(apt, 'rejected')}
                      className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>
                        {busyId === `resend_${apt.appointmentId}`
                          ? 'Sending...'
                          : 'Resend Rejection Email'}
                      </span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Reject Confirmation Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#09261E]/75 flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Reject payment?
                </h2>
                <p className="text-xs text-[#4A645B] leading-relaxed">
                  Reject booking{' '}
                  <strong className="font-mono">
                    {rejectTarget.bookingId || rejectTarget.appointmentId}
                  </strong>{' '}
                  for <strong>{rejectTarget.patientName}</strong> (
                  {formatInr(rejectTarget.totalPayable)})? An email will be sent from{' '}
                  <strong>ayurveez@gmail.com</strong> asking the patient to contact us.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#355248] mb-1">
                Reason / note (optional)
              </label>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Transfer of exact matching amount not found in bank statement."
                className={inputCls}
              />
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.appointmentId}
                onClick={() => void handleConfirmReject()}
                className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyId === rejectTarget.appointmentId ? 'Rejecting...' : 'Confirm Reject & Email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
