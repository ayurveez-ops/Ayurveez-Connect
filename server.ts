import dotenv from 'dotenv';
import express from 'express';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AiSuggestionInput {
  patientAge?: number | string;
  patientGender?: string;
  symptoms?: string;
  medicalHistory?: string;
  doctorNotes?: string;
}

export interface AiSuggestionMedicine {
  name: string;
  dose: string;
  timing: string;
  duration: string;
}

export interface AiSuggestionOutput {
  isSampleData: boolean;
  label: string;
  disclaimer: string;
  suggestedDiagnosis: string;
  suggestedNotes: string;
  medicines: AiSuggestionMedicine[];
  dietAdvice: string;
  lifestyleAdvice: string;
}

/**
 * Single server-side AI suggestion hook for Ayurveez Connect.
 *
 * Currently returns clearly labelled SAMPLE draft data so you can plug in
 * your own AI model / clinical logic later without changing frontend code.
 * Never expose private API keys in browser code.
 */
export async function getAiSuggestion(
  input: AiSuggestionInput
): Promise<AiSuggestionOutput> {
  const symptomsText = (input.symptoms || '').toLowerCase();

  let suggestedDiagnosis = 'Agnimandya / Sama Dosha (Sample Draft)';
  let medicines: AiSuggestionMedicine[] = [
    {
      name: 'Trikatu Churna',
      dose: '1/2 tsp with warm water',
      timing: 'Before meals (BD)',
      duration: '14 days',
    },
    {
      name: 'Avipattikar Churna',
      dose: '1 tsp with lukewarm water',
      timing: 'After dinner (HS)',
      duration: '14 days',
    },
    {
      name: 'Guduchi Ghan Vati',
      dose: '2 tablets',
      timing: 'After breakfast & dinner (BD)',
      duration: '21 days',
    },
  ];
  let dietAdvice =
    'Prefer warm, freshly cooked moong dal khichdi, ginger-infused warm water, cumin-coriander-fennel tea, and steamed seasonal vegetables. Avoid cold drinks, curd at night, fried snacks, and heavy refined flour.';
  let lifestyleAdvice =
    'Maintain fixed meal timings, take a gentle 15-minute walk after lunch and dinner (Shatapavali), sleep before 10:30 PM, and practice 10 minutes of Anulom Vilom pranayama each morning.';

  if (
    symptomsText.includes('joint') ||
    symptomsText.includes('pain') ||
    symptomsText.includes('stiff') ||
    symptomsText.includes('arthritis') ||
    symptomsText.includes('knee')
  ) {
    suggestedDiagnosis = 'Sandhivata / Amavata Consideration (Sample Draft)';
    medicines = [
      {
        name: 'Yogaraj Guggulu',
        dose: '2 tablets with lukewarm water',
        timing: 'After meals (BD)',
        duration: '21 days',
      },
      {
        name: 'Rasna Saptaka Kwatha',
        dose: '20 ml diluted with warm water',
        timing: 'Empty stomach morning & evening',
        duration: '15 days',
      },
      {
        name: 'Mahanarayan Taila (External)',
        dose: 'Gentle warm Abhyanga',
        timing: 'Once daily before warm bath',
        duration: '21 days',
      },
    ];
    dietAdvice =
      'Warm light diet with ginger, garlic, turmeric, and moong soup. Strictly avoid cold fermented foods, curd, chilled water, and daytime sleep.';
    lifestyleAdvice =
      'Apply dry warm fomentation if morning stiffness is present; avoid direct cold draft or sitting on damp floors.';
  } else if (
    symptomsText.includes('skin') ||
    symptomsText.includes('itch') ||
    symptomsText.includes('rash') ||
    symptomsText.includes('eczema') ||
    symptomsText.includes('acne')
  ) {
    suggestedDiagnosis = 'Kshudra Kushtha / Rakta-Pitta Dusti (Sample Draft)';
    medicines = [
      {
        name: 'Khadirarishta',
        dose: '15 ml with equal warm water',
        timing: 'After meals (BD)',
        duration: '28 days',
      },
      {
        name: 'Kaishore Guggulu',
        dose: '2 tablets',
        timing: 'After meals (BD)',
        duration: '21 days',
      },
      {
        name: 'Mahatikta Ghrita',
        dose: '1/2 tsp with warm water',
        timing: 'Early morning empty stomach',
        duration: '14 days',
      },
    ];
    dietAdvice =
      'Favor bitter vegetables (karela, neem shoots, methi), bottle gourd, coconut water, and pomegranate. Avoid sour, salty, spicy, seafood, and milk-with-salt combinations.';
    lifestyleAdvice =
      'Wear breathable cotton clothing, avoid harsh chemical soaps, and keep stress low with evening cooling Sheetali breathing.';
  } else if (
    symptomsText.includes('cough') ||
    symptomsText.includes('cold') ||
    symptomsText.includes('breath') ||
    symptomsText.includes('asthma') ||
    symptomsText.includes('fever')
  ) {
    suggestedDiagnosis = 'Kasa / Pratishyaya / Pranavaha Srotas Dushti (Sample Draft)';
    medicines = [
      {
        name: 'Sitopaladi Churna',
        dose: '1/2 tsp mixed with honey',
        timing: '3 times daily (TDS)',
        duration: '10 days',
      },
      {
        name: 'Talisadi Churna',
        dose: '1/2 tsp with warm water',
        timing: 'After meals (BD)',
        duration: '10 days',
      },
      {
        name: 'Sudarshan Ghan Vati',
        dose: '1 tablet',
        timing: 'After breakfast & dinner (BD)',
        duration: '7 days',
      },
    ];
    dietAdvice =
      'Sip tulsi-ginger-black pepper warm decoction, light vegetable soups, and warm gruel. Avoid cold beverages, ice cream, bananas, and curd.';
    lifestyleAdvice =
      'Warm saline gargles twice daily, gentle steam inhalation, adequate rest, and protect chest and neck from cold wind.';
  }

  return {
    isSampleData: true,
    label: 'SAMPLE AI DRAFT — Doctor review required',
    disclaimer:
      'Placeholder sample output generated by server function getAiSuggestion(). Nothing is saved or shown to the patient until the doctor edits and approves.',
    suggestedDiagnosis,
    suggestedNotes: `Sample clinical draft based on reported symptoms: "${(
      input.symptoms || 'general wellness consultation'
    ).slice(0, 180)}". Review patient age (${input.patientAge || 'N/A'}), gender (${
      input.patientGender || 'N/A'
    }), allergies, and medical history before approving.`,
    medicines,
    dietAdvice,
    lifestyleAdvice,
  };
}

const WELCOME_SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://ayurveez-connect.vercel.app').replace(/\/+$/, '');
const WELCOME_FROM_EMAIL = process.env.SMTP_FROM || 'ayurveez@gmail.com';
const sentWelcomeKeys = new Set<string>();

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

export async function sendWelcomeEmail(input: {
  uid?: string;
  email: string;
  name: string;
  role: 'patient' | 'doctor';
}): Promise<{ sent: boolean; configured: boolean; skipped?: boolean; message: string }> {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    return { sent: false, configured: false, message: 'Invalid recipient email.' };
  }

  const dedupeKey = `${input.uid || email}:${input.role}`;
  if (sentWelcomeKeys.has(dedupeKey)) {
    return { sent: true, configured: true, skipped: true, message: 'Welcome email already triggered.' };
  }

  const smtpUser = (process.env.SMTP_USER || 'ayurveez@gmail.com').trim();
  const smtpPass = (process.env.SMTP_APP_PASSWORD || '').trim();

  if (!smtpPass) {
    console.warn(
      `[welcome-email] SMTP_APP_PASSWORD not configured. Skipping email to ${email} (${input.role}). Add Gmail App Password for ${smtpUser} in environment variables to enable live delivery.`
    );
    return {
      sent: false,
      configured: false,
      message: 'SMTP_APP_PASSWORD is not configured on the server yet.',
    };
  }

  const safeName = escapeHtml(input.name.trim() || 'User');
  const isDoctor = input.role === 'doctor';
  const subject = isDoctor
    ? 'Welcome to Ayurveez Connect — Doctor Application Received'
    : 'Welcome to Ayurveez Connect — Ayurvedic Care, From Home';

  const bodyLead = isDoctor
    ? 'Thank you for registering as an Ayurvedic doctor on Ayurveez Connect. Your registration credentials and certificate have been received and will be reviewed by our admin team before your profile goes live.'
    : 'Welcome to Ayurveez Connect! Your account is ready. You can now browse verified Ayurvedic doctors, book teleconsultation slots online, and receive digital prescriptions from home.';

  const ctaLabel = isDoctor ? 'Open Ayurveez Connect' : 'Book Your First Consultation';

  const text = [
    `Namaste ${input.name.trim() || 'User'},`,
    '',
    bodyLead,
    '',
    `Visit Ayurveez Connect: ${WELCOME_SITE_URL}`,
    '',
    'Warm regards,',
    'Ayurveez Connect Team',
    'ayurveez@gmail.com',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAF6EE;font-family:Arial,Helvetica,sans-serif;color:#102A22;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;background:#FAF6EE;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#FDFBF6;border:1px solid #E4D9BE;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0D3B2E;padding:24px 28px;color:#FAF6EE;border-bottom:3px solid #C49A3B;">
                <div style="font-size:22px;font-weight:700;letter-spacing:-0.01em;">Ayurveez Connect</div>
                <div style="font-size:12px;color:#D8B45F;margin-top:4px;letter-spacing:0.12em;text-transform:uppercase;">Ayurvedic care, from home.</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:20px;color:#0D3B2E;">Namaste ${safeName},</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#2C4A3F;">${escapeHtml(bodyLead)}</p>
                <p style="margin:0 0 24px;">
                  <a href="${WELCOME_SITE_URL}" style="display:inline-block;padding:12px 24px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">${ctaLabel}</a>
                </p>
                <p style="margin:0 0 8px;font-size:13px;color:#355248;">Website link: <a href="${WELCOME_SITE_URL}" style="color:#0D3B2E;font-weight:600;">${WELCOME_SITE_URL}</a></p>
                <p style="margin:24px 0 0;font-size:12px;color:#5A736A;border-top:1px solid #E4D9BE;padding-top:16px;">
                  Warm regards,<br/>
                  <strong style="color:#0D3B2E;">Ayurveez Connect Team</strong><br/>
                  <a href="mailto:ayurveez@gmail.com" style="color:#9E7420;text-decoration:none;">ayurveez@gmail.com</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from: `"Ayurveez Connect" <${WELCOME_FROM_EMAIL}>`,
    to: email,
    replyTo: 'ayurveez@gmail.com',
    subject,
    text,
    html,
  });

  sentWelcomeKeys.add(dedupeKey);
  return { sent: true, configured: true, message: `Welcome email sent to ${email}.` };
}

export interface PrescriptionEmailInput {
  patientEmail: string;
  prescriptionId: string;
  patientName: string;
  patientAge: number | string;
  patientGender: string;
  doctorName: string;
  doctorDegree: string;
  doctorRegNumber: string;
  doctorStateCouncil?: string;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  date: string;
  diagnosis: string;
  notes?: string;
  medicines: { name: string; dose: string; timing: string; duration: string }[];
  dietAdvice?: string;
  lifestyleAdvice?: string;
  patientMessage?: string;
}

export async function sendPrescriptionEmail(
  input: PrescriptionEmailInput
): Promise<{ sent: boolean; configured: boolean; message: string }> {
  const email = input.patientEmail.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    return { sent: false, configured: true, message: 'Patient email address is missing or invalid.' };
  }

  const smtpUser = (process.env.SMTP_USER || 'ayurveez@gmail.com').trim();
  const smtpPass = (process.env.SMTP_APP_PASSWORD || '').trim();

  if (!smtpPass) {
    console.warn(
      `[prescription-email] SMTP_APP_PASSWORD not configured. Skipping email for ${input.prescriptionId} to ${email}.`
    );
    return {
      sent: false,
      configured: false,
      message: 'SMTP_APP_PASSWORD is not configured on the server yet.',
    };
  }

  const safe = (v: unknown) => escapeHtml(String(v ?? '').trim());
  const meds = Array.isArray(input.medicines) ? input.medicines.slice(0, 20) : [];

  const medRowsHtml = meds.length
    ? meds
        .map(
          (m, idx) => `
          <tr style="border-top:1px solid #E4D9BE;background:${idx % 2 === 0 ? '#FFFFFF' : '#FAF6EE'};">
            <td style="padding:8px 10px;font-size:12px;color:#9E7420;font-weight:700;">${idx + 1}</td>
            <td style="padding:8px 10px;font-size:13px;color:#0D3B2E;font-weight:700;">${safe(m.name)}</td>
            <td style="padding:8px 10px;font-size:12px;color:#243E35;">${safe(m.dose || '—')}</td>
            <td style="padding:8px 10px;font-size:12px;color:#243E35;">${safe(m.timing || '—')}</td>
            <td style="padding:8px 10px;font-size:12px;color:#243E35;">${safe(m.duration || '—')}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" style="padding:10px;font-size:12px;color:#4A645B;">No medicines listed.</td></tr>`;

  const medLinesText = meds.length
    ? meds.map((m, i) => `${i + 1}. ${m.name} | ${m.dose || '-'} | ${m.timing || '-'} | ${m.duration || '-'}`).join('\n')
    : 'No medicines listed.';

  const safeRxId = String(input.prescriptionId || '').trim();
  const prescriptionUrl = safeRxId
    ? `${WELCOME_SITE_URL}/rx/${encodeURIComponent(safeRxId)}`
    : WELCOME_SITE_URL;
  const defaultPatientMessage = `Your Ayurvedic prescription from ${input.doctorName || 'your doctor'} has been approved and is ready. Please follow the prescribed medicines, diet, and lifestyle guidance below. You can view, save as PDF/image, or print your official prescription anytime by clicking the link below.`;
  const customMessage = String(input.patientMessage || '').trim();
  const displayMessage = customMessage || defaultPatientMessage;

  const subject = `Your Ayurvedic Prescription (${input.prescriptionId}) — ${input.doctorName}`;
  const text = [
    `Namaste ${input.patientName},`,
    '',
    displayMessage,
    customMessage
      ? 'Click the link below anytime to view, download as PDF/image, or print your official prescription.'
      : '',
    '',
    `View Prescription Link: ${prescriptionUrl}`,
    '(Please sign in with your registered Google account to open it securely.)',
    '',
    `Doctor: ${input.doctorName} (${input.doctorDegree}, Reg: ${input.doctorRegNumber})`,
    `Prescription ID: ${input.prescriptionId}`,
    `Date: ${input.date}`,
    input.clinicName ? `Clinic: ${input.clinicName}${input.clinicAddress ? ` — ${input.clinicAddress}` : ''}` : '',
    '',
    `Diagnosis: ${input.diagnosis}`,
    input.notes ? `Notes: ${input.notes}` : '',
    '',
    'Medicines:',
    medLinesText,
    '',
    input.dietAdvice ? `Diet Advice (Pathya): ${input.dietAdvice}` : '',
    input.lifestyleAdvice ? `Lifestyle Advice (Vihara): ${input.lifestyleAdvice}` : '',
    '',
    `Open directly: ${prescriptionUrl}`,
    '',
    'Warm regards,',
    'Ayurveez Connect Team (ayurveez@gmail.com)',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAF6EE;font-family:Arial,Helvetica,sans-serif;color:#102A22;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 14px;background:#FAF6EE;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#FFFFFF;border:1px solid #E4D9BE;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="background:#0D3B2E;padding:22px 26px;color:#FAF6EE;border-bottom:3px solid #C49A3B;">
                <div style="font-size:21px;font-weight:700;">Ayurveez Connect</div>
                <div style="font-size:11px;color:#D8B45F;margin-top:3px;letter-spacing:0.14em;text-transform:uppercase;">Approved Ayurvedic Prescription</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 26px;">
                <div style="background:#FDFBF6;border:1px solid #E4D9BE;border-left:4px solid #C49A3B;border-radius:10px;padding:16px 18px;margin-bottom:20px;">
                  <div style="font-size:16px;font-weight:700;color:#0D3B2E;margin-bottom:6px;">Namaste ${safe(input.patientName)},</div>
                  <div style="font-size:13.5px;color:#243E35;line-height:1.6;white-space:pre-line;">${safe(displayMessage)}</div>
                  ${
                    customMessage
                      ? `<div style="font-size:12.5px;color:#4A645B;line-height:1.55;margin-top:8px;">Click the button or link below anytime to view, download as PDF/image, or print your official prescription.</div>`
                      : ''
                  }
                  <div style="margin-top:14px;">
                    <a href="${prescriptionUrl}" style="display:inline-block;padding:11px 22px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">View Prescription Online</a>
                  </div>
                  <div style="margin-top:10px;font-size:12px;color:#4A645B;word-break:break-all;">
                    Prescription link: <a href="${prescriptionUrl}" style="color:#0D3B2E;font-weight:600;text-decoration:underline;">${prescriptionUrl}</a>
                  </div>
                  <div style="margin-top:4px;font-size:11px;color:#6A8078;">
                    Please sign in with your registered Google account to open your prescription securely.
                  </div>
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-bottom:2px solid #0D3B2E;padding-bottom:14px;margin-bottom:16px;">
                  <tr>
                    <td valign="top" style="font-size:12px;color:#355248;line-height:1.5;">
                      <strong style="color:#0D3B2E;font-size:14px;">${safe(input.clinicName || `${input.doctorName} Clinic`)}</strong><br/>
                      ${input.clinicAddress ? `${safe(input.clinicAddress)}<br/>` : ''}
                      ${input.clinicPhone ? `<span style="color:#1B6650;font-weight:600;">Tel: ${safe(input.clinicPhone)}</span>` : ''}
                    </td>
                    <td valign="top" align="right" style="font-size:12px;color:#355248;line-height:1.5;">
                      <strong style="color:#0D3B2E;font-size:15px;">${safe(input.doctorName)}</strong><br/>
                      <span style="color:#1B6650;font-weight:600;">${safe(input.doctorDegree)}</span><br/>
                      Reg No: <strong>${safe(input.doctorRegNumber)}</strong><br/>
                      Date: <strong>${safe(input.date)}</strong>
                    </td>
                  </tr>
                </table>

                <div style="background:#FAF6EE;border:1px solid #E4D9BE;border-radius:10px;padding:12px 14px;margin-bottom:18px;font-size:12px;">
                  <strong>Patient:</strong> ${safe(input.patientName)} &nbsp;|&nbsp;
                  <strong>Age/Gender:</strong> ${safe(input.patientAge)} yrs · ${safe(input.patientGender)} &nbsp;|&nbsp;
                  <strong>Rx ID:</strong> <span style="font-family:monospace;">${safe(input.prescriptionId)}</span>
                </div>

                <div style="margin-bottom:14px;">
                  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#9E7420;">Diagnosis (Nidana)</div>
                  <div style="font-size:15px;font-weight:700;color:#0D3B2E;margin-top:4px;">${safe(input.diagnosis)}</div>
                </div>

                ${
                  input.notes
                    ? `<div style="margin-bottom:16px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#9E7420;">Clinical Notes</div>
                        <div style="font-size:13px;color:#243E35;line-height:1.55;margin-top:4px;white-space:pre-line;">${safe(input.notes)}</div>
                      </div>`
                    : ''
                }

                <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#9E7420;margin-bottom:6px;">Rx — Prescribed Medicines</div>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E4D9BE;border-collapse:collapse;margin-bottom:18px;">
                  <thead>
                    <tr style="background:#0D3B2E;color:#FAF6EE;font-size:11px;text-transform:uppercase;">
                      <th align="left" style="padding:8px 10px;">#</th>
                      <th align="left" style="padding:8px 10px;">Medicine</th>
                      <th align="left" style="padding:8px 10px;">Dose</th>
                      <th align="left" style="padding:8px 10px;">Timing</th>
                      <th align="left" style="padding:8px 10px;">Duration</th>
                    </tr>
                  </thead>
                  <tbody>${medRowsHtml}</tbody>
                </table>

                ${
                  input.dietAdvice
                    ? `<div style="background:#FAF6EE;border:1px solid #E4D9BE;border-radius:10px;padding:12px 14px;margin-bottom:12px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1B6650;">Diet Advice (Pathya)</div>
                        <div style="font-size:13px;color:#243E35;line-height:1.55;margin-top:4px;">${safe(input.dietAdvice)}</div>
                      </div>`
                    : ''
                }
                ${
                  input.lifestyleAdvice
                    ? `<div style="background:#FAF6EE;border:1px solid #E4D9BE;border-radius:10px;padding:12px 14px;margin-bottom:18px;">
                        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#1B6650;">Lifestyle Advice (Vihara)</div>
                        <div style="font-size:13px;color:#243E35;line-height:1.55;margin-top:4px;">${safe(input.lifestyleAdvice)}</div>
                      </div>`
                    : ''
                }

                <p style="margin:18px 0 6px;">
                  <a href="${prescriptionUrl}" style="display:inline-block;padding:11px 22px;background:#0D3B2E;color:#FAF6EE;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">View &amp; Download Prescription</a>
                </p>
                <p style="margin:0;font-size:11.5px;color:#4A645B;word-break:break-all;">
                  Or copy this link: <a href="${prescriptionUrl}" style="color:#0D3B2E;font-weight:600;">${prescriptionUrl}</a>
                </p>

                <p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #E4D9BE;font-size:11px;color:#5A736A;line-height:1.5;">
                  Sent from <a href="mailto:ayurveez@gmail.com" style="color:#9E7420;text-decoration:none;font-weight:600;">ayurveez@gmail.com</a> · For urgent or emergency symptoms, please visit the nearest hospital.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from: `"Ayurveez Connect" <${WELCOME_FROM_EMAIL}>`,
    to: email,
    replyTo: 'ayurveez@gmail.com',
    subject,
    text,
    html,
  });

  return { sent: true, configured: true, message: `Prescription emailed to ${email}.` };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '2mb' }));

  app.post('/api/send-welcome-email', async (req, res) => {
    try {
      const body = req.body || {};
      const email = typeof body.email === 'string' ? body.email : '';
      const name = typeof body.name === 'string' ? body.name.slice(0, 120) : 'User';
      const role = body.role === 'doctor' ? 'doctor' : 'patient';
      const uid = typeof body.uid === 'string' ? body.uid.slice(0, 128) : undefined;

      const result = await sendWelcomeEmail({ uid, email, name, role });
      res.status(result.configured || result.message !== 'Invalid recipient email.' ? 200 : 400).json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to send welcome email.';
      console.error('[welcome-email] Send failed:', message);
      res.status(500).json({ sent: false, configured: true, message });
    }
  });

  app.post('/api/send-prescription-email', async (req, res) => {
    try {
      const body = req.body || {};
      const result = await sendPrescriptionEmail({
        patientEmail: typeof body.patientEmail === 'string' ? body.patientEmail : '',
        prescriptionId: typeof body.prescriptionId === 'string' ? body.prescriptionId.slice(0, 128) : '',
        patientName: typeof body.patientName === 'string' ? body.patientName.slice(0, 120) : 'Patient',
        patientAge: body.patientAge ?? '',
        patientGender: typeof body.patientGender === 'string' ? body.patientGender.slice(0, 30) : '',
        doctorName: typeof body.doctorName === 'string' ? body.doctorName.slice(0, 120) : '',
        doctorDegree: typeof body.doctorDegree === 'string' ? body.doctorDegree.slice(0, 120) : '',
        doctorRegNumber: typeof body.doctorRegNumber === 'string' ? body.doctorRegNumber.slice(0, 80) : '',
        doctorStateCouncil: typeof body.doctorStateCouncil === 'string' ? body.doctorStateCouncil.slice(0, 120) : '',
        clinicName: typeof body.clinicName === 'string' ? body.clinicName.slice(0, 160) : '',
        clinicAddress: typeof body.clinicAddress === 'string' ? body.clinicAddress.slice(0, 300) : '',
        clinicPhone: typeof body.clinicPhone === 'string' ? body.clinicPhone.slice(0, 40) : '',
        date: typeof body.date === 'string' ? body.date.slice(0, 20) : '',
        diagnosis: typeof body.diagnosis === 'string' ? body.diagnosis.slice(0, 400) : '',
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 2500) : '',
        medicines: Array.isArray(body.medicines) ? body.medicines : [],
        dietAdvice: typeof body.dietAdvice === 'string' ? body.dietAdvice.slice(0, 1500) : '',
        lifestyleAdvice: typeof body.lifestyleAdvice === 'string' ? body.lifestyleAdvice.slice(0, 1500) : '',
        patientMessage: typeof body.patientMessage === 'string' ? body.patientMessage.slice(0, 1000) : '',
      });
      res.status(result.sent || !result.configured ? 200 : 400).json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to send prescription email.';
      console.error('[prescription-email] Send failed:', message);
      res.status(500).json({ sent: false, configured: true, message });
    }
  });

  app.post('/api/ai-suggest', async (req, res) => {
    try {
      const body = req.body || {};
      const suggestion = await getAiSuggestion({
        patientAge: body.patientAge,
        patientGender: typeof body.patientGender === 'string' ? body.patientGender : undefined,
        symptoms: typeof body.symptoms === 'string' ? body.symptoms.slice(0, 1000) : undefined,
        medicalHistory:
          typeof body.medicalHistory === 'string' ? body.medicalHistory.slice(0, 1000) : undefined,
        doctorNotes:
          typeof body.doctorNotes === 'string' ? body.doctorNotes.slice(0, 1000) : undefined,
      });
      res.json(suggestion);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to generate sample suggestion.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    // Serve a clean no-WebSocket /@vite/client module in middleware dev mode
    // so Vite 8 does not attempt failing ws:// connections to port 24678.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ayurveez Connect server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
