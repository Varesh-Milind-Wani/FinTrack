import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { useAppDialog } from "./AppDialog";
import { downloadRecordData, readRecordDataFile, type TransferRecord, type TransferRecordType } from "../utils/recordDataTransfer";

type ImportResult = { imported: number; skipped?: number; updated?: number };
type Props<T extends TransferRecord> = {
  recordType: TransferRecordType;
  records: T[];
  onImport: (records: T[]) => ImportResult;
  noun: string;
  disabled?: boolean;
  showExport?: boolean;
  importLabel?: string;
};

export default function RecordDataTools<T extends TransferRecord>({ recordType, records, onImport, noun, disabled = false, showExport = true, importLabel }: Props<T>) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const { alert } = useAppDialog();

  const importFile = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const incoming = await readRecordDataFile<T>(file, recordType);
      const result = onImport(incoming);
      const updated = result.updated ?? 0;
      const skipped = result.skipped ?? 0;
      await alert(
        `Imported ${result.imported} ${noun}${result.imported === 1 ? "" : "s"}${updated ? `, updated ${updated} existing` : ""}${skipped ? `, skipped ${skipped}` : ""}. Matching record IDs are updated; other saved records are kept.`,
        "Import complete",
      );
    } catch (error) {
      await alert(error instanceof Error ? error.message : "Could not import this page data file.", "Import failed");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const exportFile = async (format: "excel" | "json") => {
    try { await downloadRecordData(recordType, records, format); }
    catch (error) { await alert(error instanceof Error ? error.message : "Could not export this page data.", "Export failed"); }
  };

  return <div className="record-data-tools" aria-label={`${noun} import and export`}>
    <input ref={fileRef} type="file" accept=".json,.xlsx,.xls,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="record-data-file-input" aria-label={`Choose ${noun} data file`} onChange={(event) => void importFile(event.target.files?.[0])} />
    <button type="button" className="secondary-button" onClick={() => fileRef.current?.click()} disabled={disabled || importing}>
      <Upload size={16} /> {importing ? "Importing…" : importLabel ?? `Import ${noun}`}
    </button>
    {showExport && <>
      <button type="button" className="secondary-button" onClick={() => void exportFile("excel")} disabled={disabled}>
        <Download size={16} /> Export Excel
      </button>
      <button type="button" className="secondary-button" onClick={() => void exportFile("json")} disabled={disabled}>
        <Download size={16} /> Export JSON
      </button>
    </>}
  </div>;
}
