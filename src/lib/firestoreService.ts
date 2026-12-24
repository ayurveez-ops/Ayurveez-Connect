import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  buildLockId,
  slugifyDoctorName,
  type AiSuggestionDraft,
  type Appointment,
  type AppointmentStatus,
  type ApprovalStatus,
  type ClinicInfo,
  type DoctorPrivate,
  type DoctorPublic,
  type MedicineItem,
  type Prescription,
  type UserProfile,
} from './types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// -----------------------------------------------------------------------------
// User Profile
// -----------------------------------------------------------------------------
export async function updateUserProfileFields(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'mobile' | 'age' | 'gender' | 'preferredLanguage'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) clean.displayName = updates.displayName.trim().slice(0, 120);
    if (updates.mobile !== undefined) clean.mobile = updates.mobile.trim().slice(0, 25);
    if (updates.age !== undefined && Number.isFinite(updates.age)) clean.age = Math.max(0, Math.min(120, Math.round(updates.age)));
    if (updates.gender !== undefined) clean.gender = updates.gender;
    if (updates.preferredLanguage !== undefined) clean.preferredLanguage = updates.preferredLanguage;
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Doctors & Public Directory
// -----------------------------------------------------------------------------
export async function listApprovedDoctors(): Promise<DoctorPublic[]> {
  const path = 'doctors';
  try {
    const q = query(
      collection(db, path),
      where('approvalStatus', '==', 'approved'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DoctorPublic);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllDoctorsForAdmin(): Promise<DoctorPublic[]> {
  const path = 'doctors';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DoctorPublic);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getDoctorBySlug(slug: string): Promise<DoctorPublic | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(cleanSlug)) return null;
  try {
    const slugSnap = await getDoc(doc(db, 'slugs', cleanSlug));
    if (!slugSnap.exists()) return null;
    const doctorId = (slugSnap.data() as { doctorId?: string }).doctorId;
    if (!doctorId) return null;
    const docSnap = await getDoc(doc(db, 'doctors', doctorId));
    if (!docSnap.exists()) return null;
    return docSnap.data() as DoctorPublic;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `slugs/${cleanSlug}`);
  }
}

export async function getDoctorPublicById(doctorId: string): Promise<DoctorPublic | null> {
  const cleanId = doctorId.trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'doctors', cleanId));
    return snap.exists() ? (snap.data() as DoctorPublic) : null;
  } catch {
    return null;
  }
}

export async function getDoctorPrivate(doctorId: string): Promise<DoctorPrivate | null> {
  const path = `doctor_private/${doctorId}`;
  try {
    const snap = await getDoc(doc(db, 'doctor_private', doctorId));
    return snap.exists() ? (snap.data() as DoctorPrivate) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface RegisterDoctorPayload {
  doctorId: string;
  email: string;
  name: string;
  photoURL: string;
  mobile: string;
  degree: string;
  experienceYears: number;
  registrationNumber: string;
  stateCouncil: string;
  specialization: string;
  bio: string;
  consultationFee: number;
  homeAddress: string;
  certificateName: string;
  certificateDataUrl: string;
  clinics: ClinicInfo[];
  availableDays: string[];
  timeSlots: string[];
  languages: string[];
}

export async function registerDoctorApplication(payload: RegisterDoctorPayload): Promise<string> {
  const baseSlug = slugifyDoctorName(payload.name);
  let chosenSlug = baseSlug;

  // Find a unique slug
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? baseSlug : `${baseSlug}-${Math.random().toString(36).slice(2, 5)}`;
    const existingSlug = await getDoc(doc(db, 'slugs', candidate));
    if (!existingSlug.exists() || (existingSlug.data() as { doctorId?: string }).doctorId === payload.doctorId) {
      chosenSlug = candidate;
      break;
    }
  }

  try {
    const batch = writeBatch(db);
    const doctorRef = doc(db, 'doctors', payload.doctorId);
    const privateRef = doc(db, 'doctor_private', payload.doctorId);
    const slugRef = doc(db, 'slugs', chosenSlug);

    const existingDoc = await getDoc(doctorRef);
    const existingSlug = await getDoc(slugRef);

    const publicData = {
      doctorId: payload.doctorId,
      slug: chosenSlug,
      name: payload.name.trim().slice(0, 120),
      photoURL: (payload.photoURL || '').slice(0, 200000),
      degree: payload.degree.trim().slice(0, 120),
      experienceYears: Math.max(0, Math.min(80, Number(payload.experienceYears) || 0)),
      registrationNumber: payload.registrationNumber.trim().slice(0, 80),
      stateCouncil: payload.stateCouncil.trim().slice(0, 120),
      specialization: (payload.specialization || '').trim().slice(0, 160),
      bio: (payload.bio || '').trim().slice(0, 1000),
      consultationFee: Math.max(0, Math.min(50000, Number(payload.consultationFee) || 0)),
      clinics: payload.clinics.slice(0, 10).map((c) => ({
        name: c.name.trim().slice(0, 120),
        address: c.address.trim().slice(0, 240),
        timings: c.timings.trim().slice(0, 120),
        phone: (c.phone || '').trim().slice(0, 40),
      })),
      availableDays: payload.availableDays.slice(0, 7),
      timeSlots: payload.timeSlots.slice(0, 24),
      languages: payload.languages.slice(0, 6),
      approvalStatus: 'pending' as ApprovalStatus,
      createdAt: existingDoc.exists() ? (existingDoc.data() as DoctorPublic).createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const privateData = {
      doctorId: payload.doctorId,
      email: payload.email.trim().slice(0, 200),
      mobile: payload.mobile.trim().slice(0, 25),
      homeAddress: payload.homeAddress.trim().slice(0, 400),
      certificateName: (payload.certificateName || '').slice(0, 200),
      certificateDataUrl: (payload.certificateDataUrl || '').slice(0, 650000),
      createdAt: existingDoc.exists() ? (existingDoc.data() as DoctorPublic).createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(doctorRef, publicData);
    batch.set(privateRef, privateData);
    if (!existingSlug.exists()) {
      batch.set(slugRef, {
        slug: chosenSlug,
        doctorId: payload.doctorId,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    void triggerWelcomeEmail({
      uid: payload.doctorId,
      email: payload.email,
      name: payload.name,
      role: 'doctor',
    });
    return chosenSlug;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `doctors/${payload.doctorId}`);
  }
}

export async function updateDoctorScheduleAndClinics(
  doctorId: string,
  updates: {
    clinics: ClinicInfo[];
    availableDays: string[];
    timeSlots: string[];
    consultationFee?: number;
    bio?: string;
    specialization?: string;
  }
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    await updateDoc(doc(db, 'doctors', doctorId), {
      clinics: updates.clinics.slice(0, 10).map((c) => ({
        name: c.name.trim().slice(0, 120),
        address: c.address.trim().slice(0, 240),
        timings: c.timings.trim().slice(0, 120),
        phone: (c.phone || '').trim().slice(0, 40),
      })),
      availableDays: updates.availableDays.slice(0, 7),
      timeSlots: updates.timeSlots.slice(0, 24),
      ...(updates.consultationFee !== undefined ? { consultationFee: updates.consultationFee } : {}),
      ...(updates.bio !== undefined ? { bio: updates.bio.slice(0, 1000) } : {}),
      ...(updates.specialization !== undefined
        ? { specialization: updates.specialization.slice(0, 160) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminSetDoctorApproval(
  doctorId: string,
  status: ApprovalStatus,
  rejectionReason = ''
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'doctors', doctorId), {
      approvalStatus: status,
      rejectionReason: rejectionReason.trim().slice(0, 400),
      ...(status === 'approved' ? { blocked: false, blockedReason: '' } : {}),
      updatedAt: serverTimestamp(),
    });
    if (status === 'approved') {
      batch.update(doc(db, 'users', doctorId), {
        role: 'doctor',
        blocked: false,
        blockedReason: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin: User/Patient Database, Lock Access & Delete Data
// -----------------------------------------------------------------------------
export async function listAllUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllPrescriptionsForAdmin(): Promise<Prescription[]> {
  const path = 'prescriptions';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Prescription)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getPrescriptionByIdForAdmin(
  prescriptionId: string
): Promise<Prescription | null> {
  const cleanId = prescriptionId.trim();
  if (!/^[a-zA-Z0-9_-]{3,160}$/.test(cleanId)) return null;
  const path = `prescriptions/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'prescriptions', cleanId));
    return snap.exists() ? (snap.data() as Prescription) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function adminSetUserBlocked(
  uid: string,
  blocked: boolean,
  reason = ''
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      blocked,
      blockedReason: blocked ? reason.trim().slice(0, 400) || 'Account locked by administrator.' : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminSetDoctorBlocked(
  doctorId: string,
  blocked: boolean,
  reason = '',
  restoreStatus: ApprovalStatus = 'approved'
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const batch = writeBatch(db);
    const cleanReason = blocked ? reason.trim().slice(0, 400) || 'Access locked by administrator.' : '';
    batch.update(doc(db, 'doctors', doctorId), {
      blocked,
      blockedReason: cleanReason,
      approvalStatus: blocked ? 'locked' : restoreStatus,
      updatedAt: serverTimestamp(),
    });
    const userRef = doc(db, 'users', doctorId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      batch.update(userRef, {
        blocked,
        blockedReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

async function deleteQueryDocs(collectionName: string, field: string, value: string): Promise<void> {
  const q = query(collection(db, collectionName), where(field, '==', value), limit(200));
  const snap = await getDocs(q);
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

export async function adminDeletePatientData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteQueryDocs('appointments', 'patientId', uid);
    await deleteQueryDocs('prescriptions', 'patientId', uid);
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adminDeleteDoctorData(doctorId: string, slug?: string): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    await deleteQueryDocs('appointments', 'doctorId', doctorId);
    await deleteQueryDocs('prescriptions', 'doctorId', doctorId);
    await deleteQueryDocs('slot_locks', 'doctorId', doctorId);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'doctors', doctorId));
    batch.delete(doc(db, 'doctor_private', doctorId));
    if (slug) {
      batch.delete(doc(db, 'slugs', slug));
    }
    const userRef = doc(db, 'users', doctorId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      batch.delete(userRef);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function triggerWelcomeEmail(input: {
  uid: string;
  email: string;
  name: string;
  role: 'patient' | 'doctor';
}): Promise<boolean> {
  try {
    const res = await fetch('/api/send-welcome-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as { sent?: boolean };
    return Boolean(res.ok && data.sent);
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// Appointments & Atomic Double-Booking Prevention
// -----------------------------------------------------------------------------
export async function getBookedSlotsForDate(doctorId: string, date: string): Promise<string[]> {
  const path = 'slot_locks';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      where('date', '==', date),
      where('active', '==', true),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => (d.data() as { slot: string }).slot);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface BookAppointmentInput {
  doctor: DoctorPublic;
  clinic: ClinicInfo;
  patientId: string;
  patientName: string;
  patientEmail: string;
  patientMobile: string;
  patientAge: number;
  patientGender: 'Female' | 'Male' | 'Other';
  symptoms: string;
  medicalHistory: string;
  date: string;
  slot: string;
  consentGiven: boolean;
}

export async function bookAppointmentAtomic(input: BookAppointmentInput): Promise<Appointment> {
  const appointmentId = makeId('apt');
  const lockId = buildLockId(input.doctor.doctorId, input.date, input.slot);
  const lockRef = doc(db, 'slot_locks', lockId);
  const aptRef = doc(db, 'appointments', appointmentId);

  try {
    return await runTransaction(db, async (tx) => {
      const existingLock = await tx.get(lockRef);
      if (existingLock.exists()) {
        throw new Error('This slot has just been booked. Please pick another time.');
      }

      const now = serverTimestamp();
      tx.set(lockRef, {
        doctorId: input.doctor.doctorId,
        date: input.date,
        slot: input.slot,
        active: true,
        createdAt: now,
      });

      const record = {
        appointmentId,
        lockId,
        doctorId: input.doctor.doctorId,
        doctorName: input.doctor.name,
        doctorSlug: input.doctor.slug,
        clinicName: input.clinic.name.slice(0, 160),
        clinicAddress: input.clinic.address.slice(0, 300),
        clinicPhone: (input.clinic.phone || '').trim().slice(0, 40),
        patientId: input.patientId,
        patientName: input.patientName.trim().slice(0, 120),
        patientEmail: input.patientEmail.trim().slice(0, 200),
        patientMobile: input.patientMobile.trim().slice(0, 25),
        patientAge: Math.max(0, Math.min(120, Math.round(input.patientAge))),
        patientGender: input.patientGender,
        symptoms: input.symptoms.trim().slice(0, 1000),
        medicalHistory: input.medicalHistory.trim().slice(0, 1000),
        consentGiven: true,
        date: input.date,
        slot: input.slot,
        status: 'booked' as AppointmentStatus,
        consultationLink: '',
        createdAt: now,
        updatedAt: now,
      };
      tx.set(aptRef, record);
      return record as Appointment;
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('just been booked')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `appointments/${appointmentId}`);
  }
}

export async function listPatientAppointments(patientId: string): Promise<Appointment[]> {
  const path = 'appointments';
  try {
    const q = query(
      collection(db, path),
      where('patientId', '==', patientId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Appointment)
      .sort((a, b) => `${b.date} ${b.slot}`.localeCompare(`${a.date} ${a.slot}`));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listDoctorAppointments(doctorId: string): Promise<Appointment[]> {
  const path = 'appointments';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Appointment)
      .sort((a, b) => `${a.date} ${a.slot}`.localeCompare(`${b.date} ${b.slot}`));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateAppointmentByDoctor(
  appointmentId: string,
  updates: { status?: AppointmentStatus; consultationLink?: string }
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.status !== undefined) data.status = updates.status;
    if (updates.consultationLink !== undefined) {
      data.consultationLink = updates.consultationLink.trim().slice(0, 400);
    }
    await updateDoc(doc(db, 'appointments', appointmentId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cancelAppointmentByPatient(appointmentId: string): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Prescriptions & Consultation Drafts
// -----------------------------------------------------------------------------
export async function listDoctorPrescriptions(doctorId: string): Promise<Prescription[]> {
  const path = 'prescriptions';
  try {
    const q = query(
      collection(db, path),
      where('doctorId', '==', doctorId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Prescription)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getPrescriptionByIdForViewer(
  prescriptionId: string
): Promise<{ prescription: Prescription | null; denied: boolean }> {
  const cleanId = prescriptionId.trim();
  if (!/^[a-zA-Z0-9_-]{3,160}$/.test(cleanId)) {
    return { prescription: null, denied: false };
  }
  try {
    const snap = await getDoc(doc(db, 'prescriptions', cleanId));
    return {
      prescription: snap.exists() ? (snap.data() as Prescription) : null,
      denied: false,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'permission-denied') {
      return { prescription: null, denied: true };
    }
    throw err;
  }
}

export async function listPatientApprovedPrescriptions(patientId: string): Promise<Prescription[]> {
  const path = 'prescriptions';
  try {
    const q = query(
      collection(db, path),
      where('patientId', '==', patientId),
      where('status', '==', 'approved'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Prescription)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function savePrescriptionRecord(payload: {
  existingId?: string;
  appointment: Appointment;
  doctor: DoctorPublic;
  notes: string;
  diagnosis: string;
  medicines: MedicineItem[];
  dietAdvice: string;
  lifestyleAdvice: string;
  aiDraftUsed: boolean;
  status: 'draft' | 'approved';
}): Promise<Prescription> {
  const prescriptionId = payload.existingId || makeId('rx');
  const rxRef = doc(db, 'prescriptions', prescriptionId);
  const path = `prescriptions/${prescriptionId}`;

  const cleanMeds = payload.medicines
    .filter((m) => m.name.trim())
    .slice(0, 20)
    .map((m) => ({
      name: m.name.trim().slice(0, 120),
      dose: m.dose.trim().slice(0, 80),
      timing: m.timing.trim().slice(0, 80),
      duration: m.duration.trim().slice(0, 80),
    }));

  try {
    if (payload.existingId) {
      await updateDoc(rxRef, {
        notes: payload.notes.trim().slice(0, 2500),
        diagnosis: payload.diagnosis.trim().slice(0, 400),
        medicines: cleanMeds,
        dietAdvice: payload.dietAdvice.trim().slice(0, 1500),
        lifestyleAdvice: payload.lifestyleAdvice.trim().slice(0, 1500),
        aiDraftUsed: payload.aiDraftUsed,
        status: payload.status,
        clinicName: (payload.appointment.clinicName || payload.doctor.clinics[0]?.name || '').slice(0, 160),
        clinicAddress: (payload.appointment.clinicAddress || payload.doctor.clinics[0]?.address || '').slice(0, 300),
        clinicPhone: (payload.appointment.clinicPhone || payload.doctor.clinics[0]?.phone || '').trim().slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      if (payload.status === 'approved') {
        await updateAppointmentByDoctor(payload.appointment.appointmentId, { status: 'done' });
      }
      const updatedSnap = await getDoc(rxRef);
      return updatedSnap.data() as Prescription;
    }

    const record = {
      prescriptionId,
      appointmentId: payload.appointment.appointmentId,
      doctorId: payload.doctor.doctorId,
      doctorName: payload.doctor.name,
      doctorDegree: payload.doctor.degree,
      doctorRegNumber: payload.doctor.registrationNumber,
      doctorStateCouncil: payload.doctor.stateCouncil,
      clinicName: (payload.appointment.clinicName || payload.doctor.clinics[0]?.name || '').slice(0, 160),
      clinicAddress: (payload.appointment.clinicAddress || payload.doctor.clinics[0]?.address || '').slice(0, 300),
      clinicPhone: (payload.appointment.clinicPhone || payload.doctor.clinics[0]?.phone || '').trim().slice(0, 40),
      patientId: payload.appointment.patientId,
      patientName: payload.appointment.patientName,
      patientAge: payload.appointment.patientAge,
      patientGender: payload.appointment.patientGender,
      date: payload.appointment.date,
      notes: payload.notes.trim().slice(0, 2500),
      diagnosis: payload.diagnosis.trim().slice(0, 400),
      medicines: cleanMeds,
      dietAdvice: payload.dietAdvice.trim().slice(0, 1500),
      lifestyleAdvice: payload.lifestyleAdvice.trim().slice(0, 1500),
      aiDraftUsed: payload.aiDraftUsed,
      status: payload.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(rxRef, record);
    if (payload.status === 'approved') {
      await updateAppointmentByDoctor(payload.appointment.appointmentId, { status: 'done' });
    }
    return record as Prescription;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function requestAiSuggestion(input: {
  patientAge?: number | string;
  patientGender?: string;
  symptoms?: string;
  medicalHistory?: string;
  doctorNotes?: string;
}): Promise<AiSuggestionDraft> {
  const res = await fetch('/api/ai-suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Could not load sample AI suggestion.');
  }
  return (await res.json()) as AiSuggestionDraft;
}

export async function triggerPrescriptionEmail(
  patientEmail: string,
  prescription: Prescription,
  patientMessage = ''
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  try {
    const res = await fetch('/api/send-prescription-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientEmail,
        prescriptionId: prescription.prescriptionId,
        patientName: prescription.patientName,
        patientAge: prescription.patientAge,
        patientGender: prescription.patientGender,
        doctorName: prescription.doctorName,
        doctorDegree: prescription.doctorDegree,
        doctorRegNumber: prescription.doctorRegNumber,
        doctorStateCouncil: prescription.doctorStateCouncil || '',
        clinicName: prescription.clinicName || '',
        clinicAddress: prescription.clinicAddress || '',
        clinicPhone: prescription.clinicPhone || '',
        date: prescription.date,
        diagnosis: prescription.diagnosis,
        notes: prescription.notes || '',
        medicines: prescription.medicines,
        dietAdvice: prescription.dietAdvice || '',
        lifestyleAdvice: prescription.lifestyleAdvice || '',
        patientMessage: patientMessage.trim().slice(0, 1000),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      sent?: boolean;
      configured?: boolean;
      message?: string;
    };
    return {
      sent: Boolean(res.ok && data.sent),
      configured: data.configured !== false,
      message: data.message || (res.ok ? 'Prescription email processed.' : 'Unable to send email.'),
    };
  } catch {
    return {
      sent: false,
      configured: true,
      message: 'Network error while sending prescription email.',
    };
  }
}
