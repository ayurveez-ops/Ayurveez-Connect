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
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AMOUNT_LOCK_HOURS,
  AYURVEEZ_PAY_CONFIG,
  AYURVEEZ_PAYMENT_DETAILS,
  buildLockId,
  slugifyDoctorName,
  type AiSuggestionDraft,
  type AmountLock,
  type Appointment,
  type AppointmentStatus,
  type ApprovalStatus,
  type CatalogProduct,
  type CatalogProductCategory,
  type ClinicInfo,
  type DoctorPrivate,
  type DoctorPublic,
  type MedicineItem,
  type PaymentQuote,
  type PayoutStatus,
  type PlatformSettings,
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
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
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
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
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
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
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

// -----------------------------------------------------------------------------
// Platform Fee Settings & 48-Hour Unique-Paise Locks
// -----------------------------------------------------------------------------
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const defaults: PlatformSettings = {
    platformFeePct: AYURVEEZ_PAYMENT_DETAILS.defaultPlatformFeePct,
    upiId: AYURVEEZ_PAYMENT_DETAILS.upiId,
    accountName: AYURVEEZ_PAYMENT_DETAILS.accountName,
    bankName: AYURVEEZ_PAYMENT_DETAILS.bankName,
    accountNumber: AYURVEEZ_PAYMENT_DETAILS.accountNumber,
    ifscCode: AYURVEEZ_PAYMENT_DETAILS.ifscCode,
    businessName: AYURVEEZ_PAY_CONFIG.businessName,
    businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
    websiteUrl: AYURVEEZ_PAY_CONFIG.websiteUrl,
    supportEmail: AYURVEEZ_PAYMENT_DETAILS.supportEmail,
    gatewayBaseUrl: AYURVEEZ_PAY_CONFIG.baseUrl,
    verificationMode: 'manual_bank',
  };
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (!snap.exists()) return defaults;
    const data = snap.data() as Partial<PlatformSettings>;
    return {
      ...defaults,
      ...data,
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      verificationMode: 'manual_bank',
      platformFeePct:
        typeof data.platformFeePct === 'number' && Number.isFinite(data.platformFeePct)
          ? data.platformFeePct
          : defaults.platformFeePct,
    };
  } catch {
    return defaults;
  }
}

export async function adminUpdatePlatformFeePct(
  platformFeePct: number,
  adminEmail: string
): Promise<void> {
  const existing = await getPlatformSettings();
  await adminUpdatePlatformSettings({ ...existing, platformFeePct }, adminEmail);
}

export async function adminUpdatePlatformSettings(
  updates: {
    platformFeePct: number;
    upiId?: string;
    accountName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    businessName?: string;
    websiteUrl?: string;
    supportEmail?: string;
    gatewayBaseUrl?: string;
  },
  adminEmail: string
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const pct = Math.max(0, Math.min(50, Math.round(Number(updates.platformFeePct) * 100) / 100));
  const path = 'settings/platform';
  try {
    await setDoc(doc(db, 'settings', 'platform'), {
      platformFeePct: pct,
      upiId: (updates.upiId ?? AYURVEEZ_PAYMENT_DETAILS.upiId).trim().slice(0, 100),
      accountName: (updates.accountName ?? AYURVEEZ_PAYMENT_DETAILS.accountName).trim().slice(0, 120),
      bankName: (updates.bankName ?? AYURVEEZ_PAYMENT_DETAILS.bankName).trim().slice(0, 120),
      accountNumber: (updates.accountNumber ?? AYURVEEZ_PAYMENT_DETAILS.accountNumber).trim().slice(0, 40),
      ifscCode: (updates.ifscCode ?? AYURVEEZ_PAYMENT_DETAILS.ifscCode).trim().toUpperCase().slice(0, 20),
      businessName: (updates.businessName ?? AYURVEEZ_PAY_CONFIG.businessName).trim().slice(0, 120),
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      websiteUrl: (updates.websiteUrl ?? AYURVEEZ_PAY_CONFIG.websiteUrl).trim().slice(0, 240),
      supportEmail: (updates.supportEmail ?? AYURVEEZ_PAYMENT_DETAILS.supportEmail).trim().slice(0, 200),
      gatewayBaseUrl: (updates.gatewayBaseUrl ?? AYURVEEZ_PAY_CONFIG.baseUrl)
        .trim()
        .replace(/\/+$/, '')
        .slice(0, 240),
      verificationMode: 'manual_bank',
      updatedBy: adminEmail.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// -----------------------------------------------------------------------------
// Ayurveez Connect Catalog Products (/catalog_products/{productId})
// -----------------------------------------------------------------------------
export async function listAllCatalogProductsForAdmin(): Promise<CatalogProduct[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'catalog_products';
  try {
    const q = query(
      collection(db, path),
      where('businessSlug', '==', AYURVEEZ_PAY_CONFIG.businessSlug),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CatalogProduct)
      .sort((a, b) => a.title.localeCompare(b.title));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listActiveCatalogProducts(): Promise<CatalogProduct[]> {
  const path = 'catalog_products';
  try {
    const q = query(
      collection(db, path),
      where('businessSlug', '==', AYURVEEZ_PAY_CONFIG.businessSlug),
      where('active', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CatalogProduct);
  } catch {
    return [];
  }
}

export async function adminSaveCatalogProduct(input: {
  productId: string;
  title: string;
  description?: string;
  category: CatalogProductCategory;
  priceInr: number;
  active: boolean;
  isNew: boolean;
}): Promise<CatalogProduct> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const cleanId = input.productId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  if (cleanId.length < 2) {
    throw new Error('Product ID must be at least 2 characters (letters, numbers, _ or -).');
  }
  const cleanTitle = input.title.trim().slice(0, 140);
  if (cleanTitle.length < 2) {
    throw new Error('Product title must be at least 2 characters.');
  }
  const cleanPrice = Math.round(Number(input.priceInr) * 100) / 100;
  if (!Number.isFinite(cleanPrice) || cleanPrice < 1 || cleanPrice > 500000) {
    throw new Error('Price must be between ₹1 and ₹5,00,000.');
  }
  const cleanDesc = (input.description || '').trim().slice(0, 600);
  const path = `catalog_products/${cleanId}`;
  const ref = doc(db, 'catalog_products', cleanId);

  try {
    if (!input.isNew) {
      await updateDoc(ref, {
        title: cleanTitle,
        description: cleanDesc,
        category: input.category,
        priceInr: cleanPrice,
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        productId: cleanId,
        businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
        title: cleanTitle,
        description: cleanDesc,
        category: input.category,
        priceInr: cleanPrice,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      productId: cleanId,
      businessSlug: AYURVEEZ_PAY_CONFIG.businessSlug,
      title: cleanTitle,
      description: cleanDesc,
      category: input.category,
      priceInr: cleanPrice,
      active: Boolean(input.active),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminToggleCatalogProductActive(
  productId: string,
  active: boolean
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = `catalog_products/${productId}`;
  try {
    await updateDoc(doc(db, 'catalog_products', productId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminDeleteCatalogProduct(productId: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = `catalog_products/${productId}`;
  try {
    await deleteDoc(doc(db, 'catalog_products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function getActiveLockedPaiseForBase(roundedRupees: number): Promise<number[]> {
  try {
    const q = query(
      collection(db, 'amount_locks'),
      where('roundedRupees', '==', roundedRupees),
      limit(100)
    );
    const snap = await getDocs(q);
    const nowMs = Date.now();
    const used: number[] = [];
    snap.docs.forEach((d) => {
      const data = d.data() as AmountLock;
      const exp = data.expiresAt as { toMillis?: () => number } | undefined;
      const expMs = exp && typeof exp.toMillis === 'function' ? exp.toMillis() : 0;
      if (expMs > nowMs && Number.isInteger(data.paise) && data.paise >= 1 && data.paise <= 99) {
        used.push(data.paise);
      }
    });
    return used;
  } catch {
    return [];
  }
}

export async function requestServerPaymentQuote(input: {
  doctorId: string;
  consultationFeeEstimate?: number;
  date: string;
  slot: string;
}): Promise<PaymentQuote> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in before continuing to payment.');
  }
  const idToken = await currentUser.getIdToken();
  const settings = await getPlatformSettings();
  const estFee = Number(input.consultationFeeEstimate ?? 0);
  const estBase =
    estFee > 0
      ? Math.ceil((Math.round(estFee * 100) + Math.round((estFee * 100 * settings.platformFeePct) / 100)) / 100)
      : 0;
  const excludePaise = estBase >= 0 ? await getActiveLockedPaiseForBase(estBase) : [];

  const res = await fetch('/api/payment-quote', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      doctorId: input.doctorId,
      date: input.date,
      slot: input.slot,
      excludePaise,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<PaymentQuote> & { error?: string };
  if (!res.ok || !data.bookingId || !data.quoteToken) {
    throw new Error(data.error || 'Could not calculate payment amount from server.');
  }
  return data as PaymentQuote;
}

export async function verifyServerPaymentQuote(quoteToken: string): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser) return false;
  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/verify-payment-quote', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ quoteToken }),
  });
  const data = (await res.json().catch(() => ({}))) as { valid?: boolean };
  return Boolean(res.ok && data.valid);
}

// -----------------------------------------------------------------------------
// YouPI-PG Gateway Client Helpers (server-proxied; no keys in browser)
// -----------------------------------------------------------------------------
export interface YoupiGatewayStatus {
  configured: boolean;
  webhookConfigured: boolean;
  gatewayHost: string;
}

export interface YoupiPaymentSession {
  configured: boolean;
  bookingId: string;
  sessionId: string;
  checkoutUrl: string;
  amountPaise: number;
  status: string;
}

export async function getYoupiGatewayStatus(): Promise<YoupiGatewayStatus> {
  try {
    const res = await fetch('/api/youpi/status');
    if (!res.ok) {
      return { configured: false, webhookConfigured: false, gatewayHost: '' };
    }
    const data = (await res.json()) as Partial<YoupiGatewayStatus>;
    return {
      configured: Boolean(data.configured),
      webhookConfigured: Boolean(data.webhookConfigured),
      gatewayHost: typeof data.gatewayHost === 'string' ? data.gatewayHost : '',
    };
  } catch {
    return { configured: false, webhookConfigured: false, gatewayHost: '' };
  }
}

export async function createYoupiPaymentSession(input: {
  quoteToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
}): Promise<YoupiPaymentSession> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in before starting YouPI checkout.');
  }
  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/youpi/create-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<YoupiPaymentSession> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not start YouPI-PG payment session.');
  }
  return {
    configured: Boolean(data.configured),
    bookingId: String(data.bookingId || ''),
    sessionId: String(data.sessionId || ''),
    checkoutUrl: String(data.checkoutUrl || ''),
    amountPaise: Number(data.amountPaise || 0),
    status: String(data.status || 'PENDING'),
  };
}

export async function getYoupiPaymentStatus(
  bookingId: string
): Promise<{ found: boolean; status: string; utr?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { found: false, status: 'UNKNOWN' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch(`/api/youpi/payment/${encodeURIComponent(bookingId)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return { found: false, status: 'UNKNOWN' };
    const data = (await res.json()) as { found?: boolean; status?: string; utr?: string };
    return {
      found: Boolean(data.found),
      status: String(data.status || 'UNKNOWN'),
      utr: data.utr,
    };
  } catch {
    return { found: false, status: 'UNKNOWN' };
  }
}

export interface GatewayEventItem {
  bookingId: string;
  ownerUid?: string;
  sessionId?: string;
  event?: string;
  deliveryId?: string;
  status: string;
  utr?: string;
  amountPaise?: number;
  amountMismatch?: boolean;
  updatedAtMs: number;
}

export interface GatewayEventsResponse {
  events: GatewayEventItem[];
  redisConfigured: boolean;
  webhookConfigured: boolean;
  gatewayConfigured: boolean;
  gatewayHost: string;
  syncConfigured: boolean;
  syncHost: string;
}

export async function listGatewayEventsForAdmin(): Promise<GatewayEventsResponse> {
  const empty: GatewayEventsResponse = {
    events: [],
    redisConfigured: false,
    webhookConfigured: false,
    gatewayConfigured: false,
    gatewayHost: '',
    syncConfigured: false,
    syncHost: '',
  };
  const currentUser = auth.currentUser;
  if (!currentUser) return empty;
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/youpi/events', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return empty;
    const data = (await res.json()) as Partial<GatewayEventsResponse>;
    return {
      events: Array.isArray(data.events) ? data.events : [],
      redisConfigured: Boolean(data.redisConfigured),
      webhookConfigured: Boolean(data.webhookConfigured),
      gatewayConfigured: Boolean(data.gatewayConfigured),
      gatewayHost: typeof data.gatewayHost === 'string' ? data.gatewayHost : '',
      syncConfigured: Boolean(data.syncConfigured),
      syncHost: typeof data.syncHost === 'string' ? data.syncHost : '',
    };
  } catch {
    return empty;
  }
}

export async function pushGatewaySyncEvent(
  event: string,
  data: Record<string, unknown>
): Promise<{ synced: boolean; configured: boolean; message: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) return { synced: false, configured: false, message: 'Not signed in.' };
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/gateway/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ event, data }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      synced?: boolean;
      configured?: boolean;
      message?: string;
    };
    return {
      synced: Boolean(res.ok && json.synced),
      configured: Boolean(json.configured),
      message: typeof json.message === 'string' ? json.message : 'Sync completed.',
    };
  } catch {
    return { synced: false, configured: false, message: 'Network error during sync.' };
  }
}

export interface BookAppointmentInput {
  doctor: DoctorPublic;
  clinic: ClinicInfo | null;
  consultationMode: 'online' | 'clinic';
  patientId: string;
  patientName: string;
  patientEmail: string;
  patientMobile: string;
  whatsappNumber: string;
  messageConsent: boolean;
  patientAge: number;
  patientHeightCm?: number;
  patientWeightKg?: number;
  patientBmi?: number;
  patientGender: 'Female' | 'Male' | 'Other';
  symptoms: string;
  medicalHistory: string;
  date: string;
  slot: string;
  consentGiven: boolean;
  paymentQuote: PaymentQuote;
}

export async function bookAppointmentAtomic(input: BookAppointmentInput): Promise<Appointment> {
  const quote = input.paymentQuote;
  const bookingId = quote.bookingId;
  const appointmentId = bookingId;
  const lockId = buildLockId(input.doctor.doctorId, input.date, input.slot);
  const amountLockId = quote.amountLockId || `${quote.roundedBaseRupees}_${quote.uniquePaise}`;
  const lockRef = doc(db, 'slot_locks', lockId);
  const amountLockRef = doc(db, 'amount_locks', amountLockId);
  const aptRef = doc(db, 'appointments', appointmentId);
  const cleanWhatsapp = input.whatsappNumber.replace(/\D/g, '').slice(-10);

  if (cleanWhatsapp.length !== 10) {
    throw new Error('Please enter a valid 10-digit WhatsApp number.');
  }
  if (!input.messageConsent) {
    throw new Error('Please agree to receive booking updates on email and WhatsApp.');
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number, msg: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(msg)), ms);
      promise.then(
        (val) => {
          window.clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          window.clearTimeout(timer);
          reject(err);
        }
      );
    });

  try {
    return await withTimeout(
      runTransaction(db, async (tx) => {
        // Sequential reads inside transaction for maximum compatibility across Firestore editions
        const existingApt = await tx.get(aptRef);
        if (existingApt.exists()) {
          const aptData = existingApt.data() as Appointment;
          if (aptData.patientId === input.patientId) {
            return aptData;
          }
          throw new Error(
            'This booking ID has already been submitted. Please go back and request a new payment amount.'
          );
        }

        const existingLock = await tx.get(lockRef);
        if (existingLock.exists()) {
          throw new Error('This slot has just been booked. Please pick another time.');
        }

        const existingAmountLock = await tx.get(amountLockRef);
        if (existingAmountLock.exists()) {
          const amtData = existingAmountLock.data() as AmountLock;
          const exp = amtData.expiresAt as { toMillis?: () => number } | undefined;
          const expMs = exp && typeof exp.toMillis === 'function' ? exp.toMillis() : 0;
          if (amtData.bookingId !== bookingId && expMs > Date.now()) {
            throw new Error(
              'Another booking just claimed this exact paise amount. Please go back and continue to payment again to get a new amount.'
            );
          }
        }

        const now = serverTimestamp();
        const nowMs = Date.now();
        const minExpMs = nowMs + 60 * 1000;
        const maxExpMs = nowMs + AMOUNT_LOCK_HOURS * 60 * 60 * 1000;
        const serverExpMs = Number(quote.expiresAtMs);
        const targetExpMs =
          Number.isFinite(serverExpMs) && serverExpMs > minExpMs
            ? Math.min(serverExpMs, maxExpMs)
            : maxExpMs;
        const expiresAt = Timestamp.fromMillis(targetExpMs);

        const safeRoundedRupees = Math.max(
          0,
          Math.min(100000, Math.round(Number(quote.roundedBaseRupees) || 0))
        );
        const safeUniquePaise = Math.max(
          1,
          Math.min(99, Math.round(Number(quote.uniquePaise) || 1))
        );
        const safeAmountPaise = Math.max(
          1,
          Math.min(
            10000099,
            Math.round(Number(quote.amountPaise) || safeRoundedRupees * 100 + safeUniquePaise)
          )
        );
        const safeConsultationFee = Math.max(
          0,
          Math.min(50000, Number(quote.consultationFee) || 0)
        );
        const safePlatformFeePct = Math.max(
          0,
          Math.min(50, Number(quote.platformFeePct) || 0)
        );
        const safePlatformFee = Math.max(0, Math.min(25000, Number(quote.platformFee) || 0));
        const safeRoundUpDiff = Math.max(0, Math.min(1, Number(quote.roundUpDiff) || 0));
        const safeMatchingAmount = Math.max(
          0,
          Math.min(2, Number(quote.matchingAmount) || safeUniquePaise / 100)
        );
        const safeTotalPayable = Math.max(
          0,
          Math.min(100000, Number(quote.totalPayable) || safeAmountPaise / 100)
        );

        tx.set(lockRef, {
          doctorId: input.doctor.doctorId,
          date: input.date,
          slot: input.slot.trim().slice(0, 30),
          active: true,
          createdAt: now,
        });

        tx.set(amountLockRef, {
          roundedRupees: safeRoundedRupees,
          paise: safeUniquePaise,
          amountPaise: safeAmountPaise,
          bookingId,
          expiresAt,
          createdAt: now,
        });

        const isClinic = input.consultationMode === 'clinic' && input.clinic;
        const record: Record<string, unknown> = {
          appointmentId,
          bookingId,
          lockId,
          amountLockId: amountLockId.slice(0, 64),
          doctorId: input.doctor.doctorId,
          doctorName: input.doctor.name.trim().slice(0, 120),
          doctorSlug: input.doctor.slug,
          consultationMode: input.consultationMode,
          clinicName: isClinic ? input.clinic!.name.trim().slice(0, 160) : '',
          clinicAddress: isClinic ? input.clinic!.address.trim().slice(0, 300) : '',
          clinicPhone: isClinic ? (input.clinic!.phone || '').trim().slice(0, 40) : '',
          patientId: input.patientId,
          patientName: input.patientName.trim().slice(0, 120),
          patientEmail: input.patientEmail.trim().toLowerCase().slice(0, 200),
          patientMobile: (input.patientMobile || cleanWhatsapp).trim().slice(0, 25),
          whatsappNumber: cleanWhatsapp,
          messageConsent: true,
          patientAge: Math.max(0, Math.min(120, Math.round(input.patientAge))),
          patientGender: input.patientGender,
          symptoms: input.symptoms.trim().slice(0, 1000),
          medicalHistory: input.medicalHistory.trim().slice(0, 1000),
          consentGiven: true,
          date: input.date,
          slot: input.slot.trim().slice(0, 30),
          status: 'payment_pending' as AppointmentStatus,
          consultationLink: '',
          paymentStatus: 'pending',
          consultationFee: safeConsultationFee,
          platformFeePct: safePlatformFeePct,
          platformFee: safePlatformFee,
          roundUpDiff: safeRoundUpDiff,
          uniquePaise: safeUniquePaise,
          matchingAmount: safeMatchingAmount,
          totalPayable: safeTotalPayable,
          amountPaise: safeAmountPaise,
          paymentSubmittedAt: now,
          verificationEmailStatus: 'not_sent',
          rejectionEmailStatus: 'not_sent',
          payoutStatus: 'unpaid',
          payoutAmount: safeConsultationFee,
          payoutReference: '',
          payoutDate: '',
          createdAt: now,
          updatedAt: now,
        };
        if (
          input.patientHeightCm !== undefined &&
          Number.isFinite(input.patientHeightCm) &&
          input.patientHeightCm > 0
        ) {
          record.patientHeightCm = Math.max(
            0,
            Math.min(300, Math.round(input.patientHeightCm * 10) / 10)
          );
        }
        if (
          input.patientWeightKg !== undefined &&
          Number.isFinite(input.patientWeightKg) &&
          input.patientWeightKg > 0
        ) {
          record.patientWeightKg = Math.max(
            0,
            Math.min(400, Math.round(input.patientWeightKg * 10) / 10)
          );
        }
        if (
          input.patientBmi !== undefined &&
          Number.isFinite(input.patientBmi) &&
          input.patientBmi > 0
        ) {
          record.patientBmi = Math.max(0, Math.min(150, Math.round(input.patientBmi * 10) / 10));
        }
        tx.set(aptRef, record);
        return record as unknown as Appointment;
      }),
      20000,
      'Submitting your booking timed out. Please check your internet connection and tap "Pay Now" again.'
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('just been booked') ||
        err.message.includes('exact paise amount') ||
        err.message.includes('already been submitted') ||
        err.message.includes('timed out'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `appointments/${appointmentId}`);
  }
}

// -----------------------------------------------------------------------------
// Admin Payments Console: List, Verify, Reject, Resend Email & Doctor Payouts
// -----------------------------------------------------------------------------
export async function listAllAppointmentsForAdmin(): Promise<Appointment[]> {
  if (!auth.currentUser) {
    throw new Error('Admin sign-in required.');
  }
  const path = 'appointments';
  try {
    const q = query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Appointment)
      .sort((a, b) => {
        const getMs = (x: Appointment) => {
          const raw = (x.paymentSubmittedAt || x.createdAt) as
            | { toMillis?: () => number; seconds?: number }
            | undefined;
          if (raw && typeof raw.toMillis === 'function') return raw.toMillis();
          if (raw && typeof raw.seconds === 'number') return raw.seconds * 1000;
          return 0;
        };
        return getMs(b) - getMs(a);
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function sendAdminPaymentEmail(
  type: 'verified' | 'rejected',
  apt: Appointment,
  meetingLink = '',
  rejectionReason = ''
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { sent: false, configured: true, message: 'Admin session expired. Please sign in again.' };
  }
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/admin/send-payment-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        type,
        patientEmail: apt.patientEmail || '',
        patientName: apt.patientName,
        bookingId: apt.bookingId || apt.appointmentId,
        doctorName: apt.doctorName,
        date: apt.date,
        slot: apt.slot,
        consultationMode: apt.consultationMode || 'online',
        clinicName: apt.clinicName || '',
        clinicAddress: apt.clinicAddress || '',
        meetingLink,
        totalPayable: apt.totalPayable,
        rejectionReason,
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
      message: data.message || (res.ok ? 'Email processed.' : 'Email failed to send.'),
    };
  } catch {
    return {
      sent: false,
      configured: true,
      message: 'Network error while sending email.',
    };
  }
}

export async function adminVerifyAppointmentPayment(
  apt: Appointment,
  meetingLink: string
): Promise<{
  updated: Appointment;
  emailResult: { sent: boolean; configured: boolean; message: string };
}> {
  const path = `appointments/${apt.appointmentId}`;
  const cleanLink = meetingLink.trim().slice(0, 400);
  const payoutAmount = Number(apt.consultationFee ?? 0);
  try {
    await updateDoc(doc(db, 'appointments', apt.appointmentId), {
      status: 'confirmed',
      paymentStatus: 'verified',
      consultationLink: cleanLink,
      paymentVerifiedAt: serverTimestamp(),
      payoutAmount,
      payoutStatus: apt.payoutStatus || 'unpaid',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const nextApt: Appointment = {
    ...apt,
    status: 'confirmed',
    paymentStatus: 'verified',
    consultationLink: cleanLink,
    payoutAmount,
    payoutStatus: apt.payoutStatus || 'unpaid',
  };
  const emailResult = await sendAdminPaymentEmail('verified', nextApt, cleanLink);
  await updateDoc(doc(db, 'appointments', apt.appointmentId), {
    verificationEmailStatus: emailResult.sent ? 'sent' : 'failed',
    verificationEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);

  return {
    updated: {
      ...nextApt,
      verificationEmailStatus: emailResult.sent ? 'sent' : 'failed',
      verificationEmailError: emailResult.sent ? '' : emailResult.message,
    },
    emailResult,
  };
}

export async function adminRejectAppointmentPayment(
  apt: Appointment,
  reason = ''
): Promise<{
  updated: Appointment;
  emailResult: { sent: boolean; configured: boolean; message: string };
}> {
  const path = `appointments/${apt.appointmentId}`;
  const cleanReason = reason.trim().slice(0, 400);
  try {
    await updateDoc(doc(db, 'appointments', apt.appointmentId), {
      status: 'cancelled',
      paymentStatus: 'rejected',
      paymentRejectedAt: serverTimestamp(),
      paymentRejectionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const nextApt: Appointment = {
    ...apt,
    status: 'cancelled',
    paymentStatus: 'rejected',
    paymentRejectionReason: cleanReason,
  };
  const emailResult = await sendAdminPaymentEmail('rejected', nextApt, '', cleanReason);
  await updateDoc(doc(db, 'appointments', apt.appointmentId), {
    rejectionEmailStatus: emailResult.sent ? 'sent' : 'failed',
    rejectionEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);

  return {
    updated: {
      ...nextApt,
      rejectionEmailStatus: emailResult.sent ? 'sent' : 'failed',
      rejectionEmailError: emailResult.sent ? '' : emailResult.message,
    },
    emailResult,
  };
}

export async function adminResendPaymentEmail(
  apt: Appointment,
  type: 'verified' | 'rejected'
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const emailResult = await sendAdminPaymentEmail(
    type,
    apt,
    apt.consultationLink || '',
    apt.paymentRejectionReason || ''
  );
  await updateDoc(doc(db, 'appointments', apt.appointmentId), {
    ...(type === 'verified'
      ? {
          verificationEmailStatus: emailResult.sent ? 'sent' : 'failed',
          verificationEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
        }
      : {
          rejectionEmailStatus: emailResult.sent ? 'sent' : 'failed',
          rejectionEmailError: emailResult.sent ? '' : emailResult.message.slice(0, 400),
        }),
    updatedAt: serverTimestamp(),
  }).catch(() => undefined);
  return emailResult;
}

export async function adminUpdateDoctorPayout(
  appointmentId: string,
  updates: {
    payoutStatus: PayoutStatus;
    payoutAmount?: number;
    payoutReference: string;
    payoutDate: string;
  }
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      payoutStatus: updates.payoutStatus,
      ...(updates.payoutAmount !== undefined
        ? { payoutAmount: Math.max(0, Math.min(50000, Number(updates.payoutAmount) || 0)) }
        : {}),
      payoutReference: updates.payoutReference.trim().slice(0, 120),
      payoutDate: updates.payoutDate.trim().slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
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
  prakriti?: string;
  agni?: string;
  kostha?: string;
  selectedAcharya?: string;
  medicosData?: string;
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

  const safeMedicosFields: Record<string, string> = {};
  if (typeof payload.prakriti === 'string' && payload.prakriti.trim()) {
    safeMedicosFields.prakriti = payload.prakriti.trim().slice(0, 120);
  }
  if (typeof payload.agni === 'string' && payload.agni.trim()) {
    safeMedicosFields.agni = payload.agni.trim().slice(0, 80);
  }
  if (typeof payload.kostha === 'string' && payload.kostha.trim()) {
    safeMedicosFields.kostha = payload.kostha.trim().slice(0, 80);
  }
  if (typeof payload.selectedAcharya === 'string' && payload.selectedAcharya.trim()) {
    safeMedicosFields.selectedAcharya = payload.selectedAcharya.trim().slice(0, 60);
  }
  if (typeof payload.medicosData === 'string' && payload.medicosData.length > 0 && payload.medicosData.length <= 120000) {
    safeMedicosFields.medicosData = payload.medicosData;
  }

  try {
    if (payload.existingId) {
      await updateDoc(rxRef, {
        notes: payload.notes.trim().slice(0, 2500),
        diagnosis: payload.diagnosis.trim().slice(0, 400),
        medicines: cleanMeds,
        dietAdvice: payload.dietAdvice.trim().slice(0, 1500),
        lifestyleAdvice: payload.lifestyleAdvice.trim().slice(0, 1500),
        aiDraftUsed: payload.aiDraftUsed,
        ...safeMedicosFields,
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
      ...safeMedicosFields,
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
