import { useRef, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Icon from '../Icon';
import { useToast } from '../../hooks/useToast';
import { importContactsCsv } from '../../services/contact.service';
import { formatFileSize } from '../../utils/format';
import { cn } from '../../utils/cn';

const MAX_SIZE = 1024 * 1024; // must match the backend limit
const SAMPLE_CSV = 'name,email,tags\nPriya Sharma,priya@example.com,volunteers;newsletter\nRahul Verma,rahul@example.com,students\n';

// Two steps: choose a file -> see the import report (imported / duplicates / invalid rows).
export default function ImportContactsModal({ open, onClose, onImported }) {
  const toast = useToast();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState(null);
  const [dragging, setDragging] = useState(false);

  function handleClose() {
    if (uploading) return;
    setFile(null);
    setFileError('');
    setReport(null);
    onClose();
  }

  // Quick checks in the browser; the server validates again.
  function chooseFile(selected) {
    setReport(null);
    if (!selected) return;
    if (!/\.csv$/i.test(selected.name)) {
      setFile(null);
      return setFileError('Please choose a .csv file');
    }
    if (selected.size > MAX_SIZE) {
      setFile(null);
      return setFileError(`File is ${formatFileSize(selected.size)}; the maximum is 1 MB`);
    }
    setFileError('');
    setFile(selected);
  }

  async function handleUpload() {
    setUploading(true);
    try {
      const result = await importContactsCsv(file);
      setReport(result);
      if (result.imported > 0) {
        toast.success(`Imported ${result.imported} contact${result.imported === 1 ? '' : 's'}`);
        onImported();
      }
    } catch (err) {
      setFileError(err.message);
    } finally {
      setUploading(false);
    }
  }

  function downloadSample() {
    const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mailflow-contacts-sample.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      size="lg"
      title="Import contacts from CSV"
      description="Columns: name, email, tags (optional). Separate several tags with a semicolon."
      footer={
        report ? (
          <Button onClick={handleClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={handleClose} disabled={uploading}>
              Cancel
            </Button>
            <Button onClick={handleUpload} disabled={!file} loading={uploading}>
              Import
            </Button>
          </>
        )
      }
    >
      {!report ? (
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              chooseFile(e.dataTransfer.files[0]);
            }}
            className={cn(
              'flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
              dragging ? 'border-brand-500 bg-brand-50' : 'border-ink-300'
            )}
          >
            <Icon name="upload" className="h-8 w-8 text-ink-500" />
            {file ? (
              <p className="mt-3 text-sm">
                <span className="font-medium">{file.name}</span> <span className="text-ink-500">({formatFileSize(file.size)})</span>
              </p>
            ) : (
              <p className="mt-3 text-sm text-ink-500">Drag a CSV file here, or</p>
            )}
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => inputRef.current?.click()}>
              {file ? 'Choose a different file' : 'Browse files'}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                chooseFile(e.target.files[0]);
                e.target.value = ''; // allow choosing the same file again
              }}
            />
          </div>
          {fileError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {fileError}
            </p>
          )}
          <button type="button" onClick={downloadSample} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700">
            <Icon name="download" className="h-4 w-4" /> Download a sample CSV
          </button>
          <p className="text-xs text-ink-500">
            Up to 5,000 rows and 1 MB. Rows with a missing name or email, or an invalid email, are skipped and listed. Emails already in your
            contacts (or repeated in the file) are skipped as duplicates.
          </p>
        </div>
      ) : (
        <ImportReport report={report} />
      )}
    </Modal>
  );
}

function ImportReport({ report }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Imported" value={report.imported} tone="text-emerald-700" />
        <Stat label="Duplicates skipped" value={report.duplicateCount} tone="text-amber-700" />
        <Stat label="Invalid rows" value={report.invalidCount} tone="text-red-700" />
      </div>
      <p className="text-sm text-ink-500">{report.totalRows} data rows were read from the file.</p>
      <ReportTable title="Invalid rows" rows={report.invalid} total={report.invalidCount} />
      <ReportTable title="Duplicates" rows={report.duplicates} total={report.duplicateCount} />
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-lg border border-ink-100 p-3">
      <p className={cn('text-2xl font-semibold', tone)}>{value}</p>
      <p className="text-xs text-ink-500">{label}</p>
    </div>
  );
}

function ReportTable({ title, rows, total }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">
        {title}
        {total > rows.length && <span className="font-normal text-ink-500"> (first {rows.length} of {total})</span>}
      </h3>
      <div className="max-h-48 overflow-y-auto rounded-lg border border-ink-100">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-canvas text-xs text-ink-500">
            <tr>
              <th className="px-3 py-2 font-medium">Row</th>
              <th className="px-3 py-2 font-medium">Email</th>
              <th className="px-3 py-2 font-medium">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((r) => (
              <tr key={`${r.row}-${r.email}`}>
                <td className="px-3 py-2 text-ink-500">{r.row}</td>
                <td className="px-3 py-2">{r.email || <span className="text-ink-500">(empty)</span>}</td>
                <td className="px-3 py-2 text-ink-700">{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
