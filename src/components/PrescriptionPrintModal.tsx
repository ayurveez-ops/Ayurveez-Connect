import React, { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, X, Leaf, AlertTriangle, Loader2, Phone, MapPin } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { getDoctorPublicById } from '../lib/firestoreService';
import { stripSampleDraftLabel, type Prescription } from '../lib/types';

interface PrescriptionPrintModalProps {
  prescription: Prescription;
  onClose: () => void;
}

export const PrescriptionPrintModal: React.FC<PrescriptionPrintModalProps> = ({
  prescription,
  onClose,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [busyMode, setBusyMode] = useState<'image' | 'pdf' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const [fallbackClinic, setFallbackClinic] = useState<{
    name?: string;
    address?: string;
    phone?: string;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (
      !prescription.doctorId ||
      (prescription.clinicName && prescription.clinicAddress && prescription.clinicPhone)
    ) {
      return;
    }
    let active = true;
    getDoctorPublicById(prescription.doctorId)
      .then((docData) => {
        if (!active || !docData || !docData.clinics?.length) return;
        const matched =
          docData.clinics.find((c) => c.name === prescription.clinicName) || docData.clinics[0];
        if (matched) {
          setFallbackClinic({
            name: matched.name,
            address: matched.address,
            phone: matched.phone,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [
    prescription.doctorId,
    prescription.clinicName,
    prescription.clinicAddress,
    prescription.clinicPhone,
  ]);

  const clinicBrandName =
    prescription.clinicName || fallbackClinic?.name || `${prescription.doctorName} Clinic`;
  const clinicAddr = prescription.clinicAddress || fallbackClinic?.address || '';
  const clinicContact = prescription.clinicPhone || fallbackClinic?.phone || '';

  const isDraft = prescription.status === 'draft';
  const safeFileId = prescription.prescriptionId.replace(/[^a-zA-Z0-9_-]/g, '') || 'prescription';

  const renderCanvas = async (): Promise<HTMLCanvasElement> => {
    const node = sheetRef.current;
    if (!node) throw new Error('Prescription sheet is not ready.');
    if (document.fonts?.ready) {
      await document.fonts.ready.catch(() => undefined);
    }
    return html2canvas(node, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
      windowWidth: Math.max(820, node.scrollWidth),
      onclone: (clonedDoc) => {
        const clonedSheet = clonedDoc.querySelector('[data-rx-sheet="true"]') as HTMLElement | null;
        if (clonedSheet) {
          clonedSheet.style.width = '794px';
          clonedSheet.style.backgroundColor = '#FFFFFF';
        }
      },
    });
  };

  const handleDownloadImage = async () => {
    setBusyMode('image');
    setActionError(null);
    setActionNote(null);
    try {
      const canvas = await renderCanvas();
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const link = document.createElement('a');
      link.download = `Ayurveez-Prescription-${safeFileId}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setActionNote('Prescription image (PNG) downloaded.');
    } catch (err) {
      console.error('Prescription PNG download failed:', err);
      setActionError('Could not generate image. Please try again.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleDownloadPdf = async () => {
    setBusyMode('pdf');
    setActionError(null);
    setActionNote(null);
    try {
      const canvas = await renderCanvas();
      const imgData = canvas.toDataURL('image/jpeg', 0.96);
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const maxW = pageWidth - margin * 2;
      const maxH = pageHeight - margin * 2;

      const imgRatio = canvas.width / canvas.height;
      let renderW = maxW;
      let renderH = renderW / imgRatio;

      if (renderH <= maxH) {
        pdf.addImage(imgData, 'JPEG', margin, margin, renderW, renderH, undefined, 'FAST');
      } else {
        // Multi-page slice if prescription is very long
        const pxPerMm = canvas.width / maxW;
        const slicePxHeight = Math.floor(maxH * pxPerMm);
        let yOffset = 0;
        let pageIndex = 0;

        while (yOffset < canvas.height) {
          const currentSliceH = Math.min(slicePxHeight, canvas.height - yOffset);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = currentSliceH;
          const ctx = sliceCanvas.getContext('2d');
          if (!ctx) break;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            yOffset,
            canvas.width,
            currentSliceH,
            0,
            0,
            canvas.width,
            currentSliceH
          );
          const sliceData = sliceCanvas.toDataURL('image/jpeg', 0.96);
          const sliceMmH = currentSliceH / pxPerMm;
          if (pageIndex > 0) pdf.addPage();
          pdf.addImage(sliceData, 'JPEG', margin, margin, maxW, sliceMmH, undefined, 'FAST');
          yOffset += currentSliceH;
          pageIndex += 1;
        }
      }

      pdf.save(`Ayurveez-Prescription-${safeFileId}.pdf`);
      setActionNote('Prescription PDF downloaded.');
    } catch (err) {
      console.error('Prescription PDF download failed:', err);
      setActionError('Could not generate PDF. Try Download Image instead.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-[#09261E]/75 p-3 sm:p-6 backdrop-blur-xs print:static print:bg-white print:p-0 print:block"
      role="dialog"
      aria-modal="true"
      aria-label="Prescription Preview"
    >
      <div className="relative w-full max-w-3xl bg-white text-[#102A22] rounded-2xl shadow-2xl border border-[#E4D9BE] overflow-hidden print:max-w-none print:rounded-none print:shadow-none print:border-0">
        {/* Top Action Bar */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-[#0D3B2E] text-[#FAF6EE] border-b border-[#C49A3B]/40">
          <div className="flex items-center gap-2 min-w-0">
            <Leaf className="w-4 h-4 text-[#D8B45F] shrink-0" />
            <span className="text-sm font-semibold truncate">
              {isDraft ? 'Draft Prescription' : 'Ayurvedic Prescription'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => void handleDownloadImage()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#134E3C] hover:bg-[#1B6650] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
            >
              {busyMode === 'image' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8B45F]" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-[#D8B45F]" />
              )}
              <span>Download Image</span>
            </button>
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
            >
              {busyMode === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close prescription preview"
              className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[#134E3C] text-[#FAF6EE] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Status Messages (hidden when printing) */}
        {(actionError || actionNote) && (
          <div className="no-print px-5 py-2.5 bg-[#FAF6EE] border-b border-[#E4D9BE] text-xs">
            {actionError ? (
              <span className="text-rose-800 font-medium">{actionError}</span>
            ) : (
              <span className="text-[#1B6650] font-medium">{actionNote}</span>
            )}
          </div>
        )}

        {/* Printable / Downloadable A4 Sheet — explicit solid hex colors only for crisp html2canvas capture */}
        <div
          ref={sheetRef}
          data-rx-sheet="true"
          className="p-6 sm:p-10 space-y-6 bg-[#FFFFFF] text-[#102A22]"
        >
          {isDraft && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FDF4DF] border border-[#C49A3B] text-[#6B4E10] text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#9E7420]" />
              <span>
                DRAFT — Not yet approved or visible to the patient. Review and click &ldquo;Approve &amp; Send&rdquo; in the consultation screen to finalize.
              </span>
            </div>
          )}

          {/* Clinic Letterhead */}
          <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-[#0D3B2E]">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-start gap-2 text-[#0D3B2E]">
                <Leaf className="w-5 h-5 text-[#C49A3B] shrink-0 mt-1" />
                <span className="font-display text-2xl sm:text-[28px] font-bold tracking-tight leading-tight">
                  {clinicBrandName}
                </span>
              </div>
              {clinicAddr && (
                <p className="text-xs text-[#355248] max-w-md leading-relaxed flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#9E7420] shrink-0 mt-0.5" />
                  <span>{clinicAddr}</span>
                </p>
              )}
              {clinicContact && (
                <p className="text-xs font-semibold text-[#1B6650] tabular-nums flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#9E7420] shrink-0" />
                  <span>{clinicContact}</span>
                </p>
              )}
            </div>

            <div className="sm:text-right space-y-0.5 shrink-0">
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                {prescription.doctorName}
              </h2>
              <p className="text-xs font-semibold text-[#1B6650]">
                {prescription.doctorDegree}
              </p>
              <p className="text-xs text-[#355248] tabular-nums">
                Reg No: <span className="font-semibold text-[#0D3B2E]">{prescription.doctorRegNumber}</span>
              </p>
              {prescription.doctorStateCouncil && (
                <p className="text-xs text-[#4A645B]">{prescription.doctorStateCouncil}</p>
              )}
              <p className="text-xs text-[#4A645B] tabular-nums pt-1">
                Date: <span className="font-semibold text-[#0D3B2E]">{prescription.date}</span>
              </p>
            </div>
          </header>

          {/* Patient Metadata Band */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] text-xs">
            <div className="col-span-2">
              <div className="uppercase tracking-wider text-[10px] font-semibold text-[#9E7420]">
                Patient Name
              </div>
              <div className="text-sm font-semibold text-[#0D3B2E] mt-0.5">
                {prescription.patientName}
              </div>
            </div>
            <div>
              <div className="uppercase tracking-wider text-[10px] font-semibold text-[#9E7420]">
                Age / Gender
              </div>
              <div className="text-sm font-semibold text-[#0D3B2E] tabular-nums mt-0.5">
                {prescription.patientAge} yrs · {prescription.patientGender}
              </div>
            </div>
            <div>
              <div className="uppercase tracking-wider text-[10px] font-semibold text-[#9E7420]">
                Rx ID
              </div>
              <div className="font-mono text-[11px] font-medium text-[#355248] mt-1 break-all">
                {prescription.prescriptionId}
              </div>
            </div>
          </section>

          {/* Diagnosis & Clinical Notes */}
          <section className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9E7420]">
                Diagnosis (Nidana)
              </h3>
              <p className="text-base font-semibold text-[#0D3B2E] mt-1">
                {stripSampleDraftLabel(prescription.diagnosis) || '—'}
              </p>
            </div>

            {prescription.notes && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9E7420]">
                  Clinical Notes
                </h3>
                <p className="text-sm text-[#243E35] leading-relaxed whitespace-pre-line mt-1">
                  {prescription.notes}
                </p>
              </div>
            )}
          </section>

          {/* Medicines Table */}
          <section className="space-y-2.5">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-[#0D3B2E]">Rx</span>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9E7420]">
                Prescribed Medicines
              </h3>
            </div>

            {prescription.medicines.length === 0 ? (
              <p className="text-sm text-[#4A645B] italic">No medicines listed.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#E4D9BE]">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#0D3B2E] text-[#FAF6EE] text-xs uppercase tracking-wider">
                      <th className="py-2.5 px-3 font-semibold">#</th>
                      <th className="py-2.5 px-3 font-semibold">Medicine</th>
                      <th className="py-2.5 px-3 font-semibold">Dose</th>
                      <th className="py-2.5 px-3 font-semibold">Timing</th>
                      <th className="py-2.5 px-3 font-semibold">Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prescription.medicines.map((med, idx) => (
                      <tr
                        key={`${med.name}-${idx}`}
                        className="border-t border-[#E4D9BE] odd:bg-[#FFFFFF] even:bg-[#FAF6EE]"
                      >
                        <td className="py-2.5 px-3 text-xs font-semibold text-[#9E7420] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#0D3B2E]">
                          {med.name}
                        </td>
                        <td className="py-2.5 px-3 text-[#243E35]">{med.dose || '—'}</td>
                        <td className="py-2.5 px-3 text-[#243E35]">{med.timing || '—'}</td>
                        <td className="py-2.5 px-3 text-[#243E35]">{med.duration || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Diet & Lifestyle Advice */}
          {(prescription.dietAdvice || prescription.lifestyleAdvice) && (
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {prescription.dietAdvice && (
                <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#1B6650]">
                    Diet Advice (Pathya)
                  </h3>
                  <p className="text-sm text-[#243E35] leading-relaxed whitespace-pre-line">
                    {prescription.dietAdvice}
                  </p>
                </div>
              )}
              {prescription.lifestyleAdvice && (
                <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#E4D9BE] space-y-1">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#1B6650]">
                    Lifestyle Advice (Vihara)
                  </h3>
                  <p className="text-sm text-[#243E35] leading-relaxed whitespace-pre-line">
                    {prescription.lifestyleAdvice}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Signature & Ayurveez Connect Branding Footer */}
          <footer className="pt-8 mt-6 border-t border-[#E4D9BE] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <p className="text-[11px] text-[#4A645B] max-w-sm leading-relaxed">
                For urgent or emergency symptoms, please visit the nearest hospital. Follow medicines strictly as advised by your consulting physician.
              </p>
              <div className="sm:text-right space-y-0.5 shrink-0">
                <div className="w-44 sm:ml-auto border-b border-[#0D3B2E] mb-2" />
                <p className="font-display text-lg font-semibold text-[#0D3B2E]">
                  {prescription.doctorName}
                </p>
                <p className="text-xs text-[#355248]">{prescription.doctorDegree}</p>
                <p className="text-xs text-[#4A645B] tabular-nums">
                  Reg: {prescription.doctorRegNumber}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E4D9BE] flex flex-col sm:flex-row items-center justify-between gap-1 text-center sm:text-left">
              <div className="flex items-center gap-1.5 text-[#0D3B2E]">
                <Leaf className="w-4 h-4 text-[#C49A3B] shrink-0" />
                <span className="font-display text-lg font-bold tracking-tight">
                  Ayurveez Connect
                </span>
              </div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9E7420]">
                Ayurvedic Teleconsultation Prescription
              </p>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
};
