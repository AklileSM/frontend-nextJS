'use client';

import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { getAccessToken } from '@/auth/authSession';
import { Modal } from '@/components/ui/Modal';
import {
  buildFieldObservationPdf,
  fieldObservationReportReference,
  type PdfAnnotation,
  type PdfSafetySection,
} from '@/lib/engineeringReportPdf';
import { flagsFromObservationBooleans } from '@/lib/observationReportFlags';
import { summariseSafetyCheck } from '@/lib/safetyReport';
import type { SafetyCheck } from '@/services/api/safety';
import { getFileAssetDetails } from '@/services/api/files';
import { loadPayloadReportSection } from '@/lib/payloadReport';
import {
  createReportWithPdf,
  createViewerFieldDraft,
  publishViewerFieldDraft,
  updateViewerFieldDraft,
} from '@/services/apiClient';
import type { ApiAnnotation, ApiMediaFile } from '@/types/api';

type Props = {
  file: ApiMediaFile;
  viewerKind: 'static' | 'panorama' | 'point-cloud';
  aiDescription: string;
  state: Record<string, unknown>;
  annotations?: ApiAnnotation[];
  /** The latest AI PPE safety check on this record (panoramas); adds a safety section to the PDF. */
  safetyCheck?: SafetyCheck | null;
};

function assessmentSubtitle(viewerKind: Props['viewerKind']): string {
  switch (viewerKind) {
    case 'panorama':
      return 'Panoramic (360°) visual record';
    case 'point-cloud':
      return '3D scan visual record';
    default:
      return 'Planar (2D) construction image record';
  }
}

/** Aligns with legacy Vite app values stored in viewer field drafts. */
function viewerKindForApi(kind: Props['viewerKind']): string {
  switch (kind) {
    case 'panorama':
      return 'interactive_360';
    case 'point-cloud':
      return 'static_pcd';
    default:
      return 'static_360';
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Auto-generated report name used as both the DB label and the downloaded
 *  PDF filename. Format: `<roomSlug>_<YYYY-MM-DD>_<HHMM>`. Minute precision
 *  is plenty since the underlying MinIO object key is a UUID server-side —
 *  this name only affects display, never storage.
 */
function buildReportName(roomSlug: string | undefined, captureDate: string | undefined): string {
  const room = (roomSlug ?? 'report').trim() || 'report';
  // The asset details endpoint supplies an ISO-shaped capture date. Retain a
  // defensive fallback for callers constructing a report outside the viewer.
  const date = (captureDate ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${room}_${date}_${hhmm}`;
}

/** Resolve an annotation's backend attachment URL to a base64 data URL that
 *  jsPDF.addImage can consume directly. Returns null on any failure so the
 *  PDF still renders (without that one image) instead of crashing. */
async function fetchAttachmentAsDataUrl(url: string): Promise<string | null> {
  try {
    const token = getAccessToken();
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function CheckboxField({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-md border border-transparent px-1 py-1.5 text-[12px] text-ink-200 transition-colors hover:border-base-600 hover:bg-base-800/50">
      <span
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
          checked ? 'border-amber-500 bg-amber-500' : 'border-base-600 bg-base-800'
        }`}
      >
        {checked && <Check size={10} strokeWidth={3} className="text-base-950" />}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
      <span>{label}</span>
    </label>
  );
}

export function ReportBuilder({ file, viewerKind, aiDescription, state, annotations = [], safetyCheck = null }: Props) {
  const { user } = useAuth();
  const [manualObservations, setManualObservations] = useState('');
  const [draftId, setDraftId] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [includeVisualAssessment, setIncludeVisualAssessment] = useState(true);
  const [includeEngineerComments, setIncludeEngineerComments] = useState(true);
  const [includeAnnotations, setIncludeAnnotations] = useState(true);
  const [includePayloadData, setIncludePayloadData] = useState(true);
  const [safetyConcern, setSafetyConcern] = useState(false);
  const [includeSafety, setIncludeSafety] = useState(true);
  const [qualityConcern, setQualityConcern] = useState(false);
  const [scheduleDelayed, setScheduleDelayed] = useState(false);

  // Tick "Safety concern" once per check when it found something confirmed or still open.
  // Only once, so an author who unticks it is not overridden on the next poll.
  const safetyPreselectedFor = useRef<string | null>(null);

  useEffect(() => {
    setDraftId(null);
    // An automatic tick belongs to the previous panorama's check: don't carry it to this one.
    if (safetyPreselectedFor.current) {
      safetyPreselectedFor.current = null;
      setSafetyConcern(false);
    }
  }, [file.id]);

  const safetySummary = useMemo(
    () => (safetyCheck && safetyCheck.file_id === file.id ? summariseSafetyCheck(safetyCheck) : null),
    [safetyCheck, file.id],
  );

  useEffect(() => {
    if (!safetyCheck || !safetySummary) return;
    if (safetyPreselectedFor.current === safetyCheck.id) return;
    if (safetySummary.violations.length > 0 || safetySummary.awaiting > 0) {
      safetyPreselectedFor.current = safetyCheck.id;
      setSafetyConcern(true);
    }
  }, [safetyCheck, safetySummary, file.id]);

  const flags = useMemo(
    () => flagsFromObservationBooleans(safetyConcern, qualityConcern, scheduleDelayed),
    [safetyConcern, qualityConcern, scheduleDelayed],
  );

  const buildObservationPdf = async () => {
    const ref = fieldObservationReportReference();
    const assetDetails = await getFileAssetDetails(file.id);
    const projectName = assetDetails.project_name.trim() || 'Project';
    const locationOrRoom = assetDetails.room_name.trim()
      || assetDetails.room_slug.replace(/-/g, ' ')
      || '—';
    const imageCaptureDate = assetDetails.capture_date.trim().slice(0, 10) || '—';
    const documentTitle = `${projectName.replace(/\s+/g, '_')} Project Observation Report`;

    // Pre-fetch each annotation's attachment to a data URL. jsPDF.addImage
    // is synchronous, so we resolve all network IO upfront and feed the
    // builder static base64 strings. Failures are silent, the renderer
    // falls back to an italic "could not be embedded" note.
    const enrichedAnnotations: PdfAnnotation[] = await Promise.all(
      annotations.map(async (a, i) => {
        const linkedIdx = a.linked_annotation_id
          ? annotations.findIndex((x) => x.id === a.linked_annotation_id)
          : -1;
        const dataUrl = a.attachment_url ? await fetchAttachmentAsDataUrl(a.attachment_url) : null;
        return {
          index: i + 1,
          text: a.text,
          flag: a.flag ?? null,
          linkedIndex: linkedIdx >= 0 ? linkedIdx + 1 : null,
          attachmentDataUrl: dataUrl,
        };
      }),
    );

    const payloadData = includePayloadData ? await loadPayloadReportSection(file) : null;

    let safety: PdfSafetySection | null = null;
    if (includeSafety && safetySummary) {
      const violations = await Promise.all(
        safetySummary.violations.map(async (v) => ({
          ...v,
          evidenceDataUrl: v.evidenceUrl ? await fetchAttachmentAsDataUrl(v.evidenceUrl) : null,
        })),
      );
      safety = { ...safetySummary, violations };
    }

    const doc = buildFieldObservationPdf({
      documentTitle,
      assessmentMethodSubtitle: assessmentSubtitle(viewerKind),
      projectName,
      organizationLine: 'SMART Construction Research Group',
      preparedBy: user?.username?.trim() || 'Not signed in',
      reportReference: ref,
      recordFileName: file.file_name,
      locationOrRoom,
      imageCaptureDate,
      reportIssueDate: new Date(),
      sections: {
        includeVisualAssessment,
        visualAssessmentHeading: 'Visual and AI-assisted description',
        visualAssessmentBody: aiDescription || '',
        includeEngineerComments,
        engineerCommentsHeading: "Author's comments and site notes",
        engineerCommentsBody: manualObservations || '',
        includeAnnotations,
        annotationsHeading: 'Image annotations',
        annotations: enrichedAnnotations,
        payloadData,
        includeSafety: safety !== null,
        safety,
      },
      flags: {
        scheduleDelayed,
        qualityConcern,
        safetyConcern,
      },
    });
    return {
      doc,
      reportRoomSlug: assetDetails.room_slug,
      reportCaptureDate: imageCaptureDate,
    };
  };

  const onSaveDraft = async () => {
    if (savingDraft) return;
    setSavingDraft(true);
    try {
      const mergedState = {
        ...state,
        reportIncludeVisual: includeVisualAssessment,
        reportIncludeComments: includeEngineerComments,
        reportSafetyConcern: safetyConcern,
        reportQualityConcern: qualityConcern,
        reportScheduleDelayed: scheduleDelayed,
      };
      if (draftId) {
        await updateViewerFieldDraft({
          draftId,
          label: file.file_name,
          state: mergedState,
          manualObservations,
          flags,
        });
        toast.success('Draft updated.');
      } else {
        const d = await createViewerFieldDraft({
          fileId: file.id,
          viewerKind: viewerKindForApi(viewerKind),
          label: file.file_name,
          state: mergedState,
          manualObservations,
          flags,
        });
        setDraftId(d.id);
        toast.success('Draft saved.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const onPublish = async () => {
    if (publishing) return;
    setPublishing(true);
    try {
      const { doc, reportRoomSlug, reportCaptureDate } = await buildObservationPdf();
      const pdfBlob = doc.output('blob');
      // Auto-generated name based on the room + capture date + current
      // minute. Used unchanged as the DB label (what shows up in the
      // profile Reports list) and as the downloaded filename. No prompt.
      const reportName = buildReportName(reportRoomSlug, reportCaptureDate);
      const filename = `${reportName}.pdf`;
      if (draftId) {
        await publishViewerFieldDraft({
          draftId,
          pdfBlob,
          fileId: file.id,
          filename,
          label: reportName,
          aiDescription: includeVisualAssessment ? (aiDescription || null) : null,
          manualObservations: includeEngineerComments ? (manualObservations || null) : null,
          flags,
        });
        setDraftId(null);
      } else {
        await createReportWithPdf({
          pdfBlob,
          fileId: file.id,
          filename,
          label: reportName,
          aiDescription: includeVisualAssessment ? (aiDescription || null) : null,
          manualObservations: includeEngineerComments ? (manualObservations || null) : null,
          flags,
        });
      }
      toast.success('Report published.');
      triggerDownload(pdfBlob, filename);
      setPublishModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not publish report.');
    } finally {
      setPublishing(false);
    }
  };

  const neitherSelected = !includeVisualAssessment && !includeEngineerComments && !includeAnnotations
    && !(includeSafety && safetySummary);

  return (
    <>
      <aside className="space-y-4 rounded-md border border-base-800 bg-base-900/50 p-4">
        <h3 className="font-display text-[18px] text-white">Report Builder</h3>

        <div className="space-y-1">
          <label className="text-[12px] text-ink-300">Author comments and site notes</label>
          <textarea
            value={manualObservations}
            onChange={(e) => setManualObservations(e.target.value)}
            className="min-h-24 w-full rounded-md border border-base-700 bg-base-950/70 px-3 py-2 text-[13px] text-white outline-none focus:border-amber-500/70"
            placeholder="Describe what you observed on site..."
          />
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">Classification</p>
          <CheckboxField checked={safetyConcern} onChange={setSafetyConcern} label="Safety concern (visual)" />
          <CheckboxField checked={qualityConcern} onChange={setQualityConcern} label="Quality concern" />
          <CheckboxField checked={scheduleDelayed} onChange={setScheduleDelayed} label="Schedule delay indicated" />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={savingDraft}
            className="rounded-md border border-base-700 px-3 py-2 text-[13px] text-white transition-colors hover:border-ink-300 disabled:opacity-50"
          >
            {savingDraft ? 'Saving...' : draftId ? 'Update Draft' : 'Save Draft'}
          </button>
          <button
            type="button"
            onClick={() => setPublishModalOpen(true)}
            className="rounded-md bg-amber-500 px-3 py-2 text-[13px] font-medium text-base-950 transition-colors hover:bg-amber-400"
          >
            Publish PDF
          </button>
        </div>
        {draftId && <p className="font-mono text-[11px] text-ink-400">Draft ID: {draftId}</p>}
      </aside>

      <Modal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        title="Publish PDF"
        subtitle="Choose which sections to include in the report."
        size="sm"
        busy={publishing}
        footer={
          <button
            type="button"
            disabled={publishing || neitherSelected}
            onClick={() => void onPublish()}
            className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-3.5 py-1.5 text-[13px] font-semibold text-base-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {publishing ? 'Publishing…' : 'Publish PDF'}
          </button>
        }
      >
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">Include in PDF</p>
          <CheckboxField
            checked={includeVisualAssessment}
            onChange={setIncludeVisualAssessment}
            label="Visual / AI-assisted description"
          />
          <CheckboxField
            checked={includeEngineerComments}
            onChange={setIncludeEngineerComments}
            label="Author comments and site notes"
          />
          <CheckboxField
            checked={includeAnnotations}
            onChange={setIncludeAnnotations}
            label={
              <span>
                Image annotations
                {annotations.length > 0 && (
                  <span className="ml-1 text-ink-400">({annotations.length})</span>
                )}
              </span>
            }
          />
          {file.capture_id ? (
            <CheckboxField
              checked={includePayloadData}
              onChange={setIncludePayloadData}
              label="Payload data (readings and settings from the robot)"
            />
          ) : null}
          {safetySummary && (
            <CheckboxField
              checked={includeSafety}
              onChange={setIncludeSafety}
              label={
                <span>
                  Safety check (hard hat and hi-vis)
                  <span className="ml-1 text-ink-400">
                    ({safetySummary.violations.length} confirmed
                    {safetySummary.awaiting > 0 ? `, ${safetySummary.awaiting} awaiting review` : ''}
                    {safetySummary.status !== 'done' ? safetySummary.status === 'running' ? ', still running' : ', did not finish' : ''})
                  </span>
                </span>
              }
            />
          )}
          {neitherSelected && (
            <p className="text-[12px] text-amber-400">Select at least one section to publish.</p>
          )}
        </div>
      </Modal>
    </>
  );
}
