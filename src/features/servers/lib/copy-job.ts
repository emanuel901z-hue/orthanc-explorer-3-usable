/**
 * Kopieraufträge lesen: Orthanc führt jeden asynchronen C-MOVE als Job vom Typ
 * `DicomMoveScu`. Aus dem Job wird, was die Oberfläche anzeigen muss — Zustand,
 * DIMSE-Status der Gegenstelle, Quelle, Ziel, Studie und Laufzeit.
 */
import type { OrthancJob } from '@/api/jobs';
import {
  DIMSE_SUCCESS,
  dimseSeverity,
  dimseStatusKey,
  extractDimseStatus,
  formatDimseStatus,
} from './dimse-status';

export type CopyJobState = 'running' | 'success' | 'warning' | 'failed';

export type CopyJobView = {
  jobId: string;
  state: CopyJobState;
  /** Zustand wie Orthanc ihn nennt (Pending, Running, Success, Failure …). */
  rawState: OrthancJob['State'];
  progress: number;
  sourceAet?: string;
  targetAet?: string;
  studyInstanceUid?: string;
  patientId?: string;
  patientName?: string;
  /** Geburtsdatum (DICOM `YYYYMMDD`) — nur aus dem Kopier-Journal. */
  birthDate?: string;
  /** Nur aus dem Kopier-Journal: der Job trägt keine Beschreibung. */
  studyDescription?: string;
  /** Nur aus dem Kopier-Journal: Studiendatum (DICOM `YYYYMMDD`). */
  studyDate?: string;
  accessionNumber?: string;
  /** DIMSE-Status der Gegenstelle, z. B. "0x0000". */
  dimseStatus?: string;
  /** Übersetzungsschlüssel zur Bedeutung (`copyJobs.dimse.<key>`). */
  dimseKey: string;
  /** Nur bei Fehlschlag: Klartext aus dem Job. */
  error?: string;
  creationTime?: string;
  completionTime?: string;
  durationSeconds?: number;
  /** Nur aus dem Kopier-Journal: Auftrag, der hier wiederholt wurde. */
  retryOf?: string;
  /** Nur aus dem Kopier-Journal: 1 = erster Versuch, 2 = Wiederholung … */
  attempt?: number;
};

const MOVE_JOB_TYPE = 'DicomMoveScu';

export function isMoveJob(job: OrthancJob): boolean {
  return job.Type === MOVE_JOB_TYPE;
}

function contentString(content: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = content?.[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function firstQuery(content: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  const query = content?.Query;
  if (!Array.isArray(query) || query.length === 0) return undefined;
  const first = query[0];
  return first && typeof first === 'object' ? (first as Record<string, unknown>) : undefined;
}

/** DICOM-Tags kommen je nach Orthanc-Aufruf symbolisch oder als Hex-Tag. */
function queryTag(query: Record<string, unknown> | undefined, symbolic: string, hex: string): string | undefined {
  const value = query?.[symbolic] ?? query?.[hex];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function describeCopyJob(job: OrthancJob): CopyJobView {
  const content = job.Content;
  const query = firstQuery(content);
  const dimse = extractDimseStatus(content);
  const severity = dimseSeverity(dimse);
  const failed = job.State === 'Failure' || (job.State === 'Success' && severity === 'error');

  return {
    jobId: job.ID,
    // Ein Auftrag kann „Success“ sein und trotzdem nur teilweise zugestellt
    // haben (DIMSE 0xBxxx) — das ist eine Warnung, kein Erfolg.
    state: failed ? 'failed' : job.State === 'Success' ? (severity === 'warning' ? 'warning' : 'success') : 'running',
    rawState: job.State,
    progress: typeof job.Progress === 'number' ? job.Progress : 0,
    sourceAet: contentString(content, 'RemoteAet'),
    targetAet: contentString(content, 'TargetAet'),
    studyInstanceUid: queryTag(query, 'StudyInstanceUID', '0020,000d'),
    patientId: queryTag(query, 'PatientID', '0010,0020'),
    patientName: queryTag(query, 'PatientName', '0010,0010'),
    dimseStatus: dimse === undefined ? undefined : formatDimseStatus(dimse),
    dimseKey: dimseStatusKey(dimse),
    error: failed
      ? job.ErrorDescription && job.ErrorDescription !== 'Success'
        ? job.ErrorDescription
        : job.ErrorDetails || undefined
      : undefined,
    creationTime: job.CreationTime,
    completionTime: job.CompletionTime,
    durationSeconds: typeof job.EffectiveRuntime === 'number' ? job.EffectiveRuntime : undefined,
  };
}

/** Erfolg nur, wenn der Job durch ist und die Gegenstelle 0x0000 gemeldet hat. */
export function isCopyConfirmed(view: CopyJobView): boolean {
  return view.state === 'success' && view.dimseStatus === formatDimseStatus(DIMSE_SUCCESS);
}

/** Zusatzangaben aus dem Kopier-Journal — der Orthanc-Job kennt keinen Namen. */
export type CopyJournalNote = {
  patientName?: string;
  patientId?: string;
  birthDate?: string;
  studyInstanceUid?: string;
  studyDescription?: string;
  studyDate?: string;
  accessionNumber?: string;
  retryOf?: string;
  attempt?: number;
};

/**
 * Ergänzt die Job-Sicht um Name, Geburtsdatum, Beschreibung und Studiendatum
 * aus dem Journal. Orthanc reduziert den C-MOVE-Identifier auf die Haupt-Tags;
 * ohne Journal bliebe die Studie in der Liste namen- und beschreibungslos.
 */
export function applyCopyNote(view: CopyJobView, note?: CopyJournalNote): CopyJobView {
  if (!note) return view;
  return {
    ...view,
    patientName: note.patientName ?? view.patientName,
    patientId: note.patientId ?? view.patientId,
    studyInstanceUid: note.studyInstanceUid ?? view.studyInstanceUid,
    birthDate: note.birthDate,
    studyDescription: note.studyDescription,
    studyDate: note.studyDate,
    accessionNumber: note.accessionNumber,
    retryOf: note.retryOf,
    attempt: note.attempt,
  };
}

/**
 * Fehler, die ein zweiter Versuch nicht behebt: Ziel-AET ist im Quellarchiv
 * unbekannt bzw. die Studie passt nicht zum Ziel. Ein Retry läuft ins gleiche
 * Ergebnis — erst die Registrierung bzw. die Daten prüfen.
 */
const PERMANENT_DIMSE_KEYS = new Set(['unknownDestination', 'dataSetMismatch']);

export function isPermanentCopyFailure(view: CopyJobView): boolean {
  return view.state === 'failed' && PERMANENT_DIMSE_KEYS.has(view.dimseKey);
}

/**
 * Verdacht „nur eingereiht“: Für viele Bilder in wenigen Millisekunden kann
 * nichts übertragen worden sein. Bewusst konservativ — erst ab 20 Bildern und
 * unter 5 ms pro Bild, damit kleine Studien nicht falsch verdächtigt werden.
 */
export function looksQueuedOnly(instances: number | undefined, durationSeconds: number | undefined): boolean {
  if (!instances || instances < 20 || durationSeconds === undefined) return false;
  return durationSeconds * 1000 < instances * 5;
}
