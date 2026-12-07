import React, { useState, useMemo } from 'react';
import { apiFetch } from '../../utils/csrf';
import { useToast } from '../Toast/ToastContext';
import { useCurrency } from '../../CurrencyContext';
import { DEFAULT_CATEGORIES, CategoryBadge } from '../../utils/categories';
import { emitDataMutated } from '../QuickAdd/QuickAddFAB';
import './CSVImportModal.css';

function parseCSVText(text) {
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    if (!cleaned) return { headers: [], rows: [] };

    const lines = [];
    let current = [];
    let field = '';
    let inQuotes = false;

    const firstLine = cleaned.split(/\r?\n/)[0] || '';
    const commaCount = (firstLine.match(/,/g) || []).length;
    const semiCount = (firstLine.match(/;/g) || []).length;
    const delimiter = semiCount > commaCount ? ';' : ',';

    for (let i = 0; i < cleaned.length; i += 1) {
        const ch = cleaned[i];
        const next = cleaned[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                field += '"';
                i += 1;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delimiter) {
            current.push(field.trim());
            field = '';
        } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
            if (ch === '\r') i += 1;
            current.push(field.trim());
            if (current.some((c) => c !== '')) {
                lines.push(current);
            }
            current = [];
            field = '';
        } else {
            field += ch;
        }
    }
    current.push(field.trim());
    if (current.some((c) => c !== '')) {
        lines.push(current);
    }

    if (lines.length < 2) return { headers: lines[0] || [], rows: [] };
    return {
        headers: lines[0].map((h, i) => h || `Column ${i + 1}`),
        rows: lines.slice(1),
    };
}

function autoDetectColumns(headers) {
    const lower = headers.map((h) => h.toLowerCase());
    const findIdx = (patterns) =>
        lower.findIndex((h) => patterns.some((p) => h.includes(p)));

    const dateIdx = findIdx(['date', 'fecha', 'posted', 'time', 'day']);
    const descIdx = findIdx(['desc', 'merchant', 'memo', 'payee', 'name', 'detalle', 'concept', 'narration']);
    const amtIdx = findIdx(['amount', 'debit', 'monto', 'valor', 'value', 'charge', 'cost', 'total']);
    const catIdx = findIdx(['category', 'categoria', 'type', 'group']);

    return {
        dateCol: dateIdx >= 0 ? dateIdx : 0,
        descCol: descIdx >= 0 ? descIdx : Math.min(1, headers.length - 1),
        amountCol: amtIdx >= 0 ? amtIdx : Math.min(2, headers.length - 1),
        categoryCol: catIdx >= 0 ? catIdx : -1,
    };
}

function normalizeDate(raw, preferDayFirst = false) {
    if (!raw) return null;
    const str = String(raw).trim().split(/[T\s]/)[0];

    // YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
        const y = Number(isoMatch[1]);
        const m = Number(isoMatch[2]);
        const d = Number(isoMatch[3]);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
            return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
    }

    // MM/DD/YYYY or DD/MM/YYYY
    const slashMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (slashMatch) {
        let p1 = Number(slashMatch[1]);
        let p2 = Number(slashMatch[2]);
        let y = Number(slashMatch[3]);
        if (y < 100) y += 2000;

        let month;
        let day;
        if (p1 > 12) {
            day = p1;
            month = p2;
        } else if (p2 > 12) {
            month = p1;
            day = p2;
        } else if (preferDayFirst) {
            day = p1;
            month = p2;
        } else {
            month = p1;
            day = p2;
        }

        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
    }

    const parsed = new Date(raw);
    if (!isNaN(parsed.getTime())) {
        return parsed.toISOString().split('T')[0];
    }
    return null;
}

function parseAmountValue(raw) {
    if (raw === null || raw === undefined) return null;
    let s = String(raw).trim();
    if (!s) return null;

    let negative = false;
    if ((s.startsWith('(') && s.endsWith(')')) || s.startsWith('-') || s.endsWith('-')) {
        negative = true;
    }
    s = s.replace(/[^0-9.,]/g, '');
    if (!s) return null;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot && s.length - lastComma <= 3) {
        // European/LatAm format 1.234,56
        s = s.replace(/\./g, '').replace(',', '.');
    } else {
        // US format 1,234.56
        s = s.replace(/,/g, '');
    }

    const val = parseFloat(s);
    if (!Number.isFinite(val)) return null;
    return negative ? -val : val;
}

const CSVImportModal = ({ budgetedCategories = [], onClose, onImported }) => {
    const [fileName, setFileName] = useState('');
    const [parsedCSV, setParsedCSV] = useState({ headers: [], rows: [] });
    const [mapping, setMapping] = useState({
        dateCol: 0,
        descCol: 1,
        amountCol: 2,
        categoryCol: -1,
    });
    const [defaultCategory, setDefaultCategory] = useState('Other');
    const [preferDayFirst, setPreferDayFirst] = useState(false);
    const [negativesOnly, setNegativesOnly] = useState(false);
    const [importing, setImporting] = useState(false);
    const [dragging, setDragging] = useState(false);

    const toast = useToast();
    const { formatMoney } = useCurrency();

    const categoryChoices = useMemo(() => {
        const merged = [
            ...budgetedCategories,
            ...DEFAULT_CATEGORIES.map((c) => c.name),
        ];
        return [...new Set(merged.filter(Boolean))];
    }, [budgetedCategories]);

    const handleFile = (file) => {
        if (!file) return;
        setFileName(file.name);
        const reader = new FileReader();
        reader.onload = (e) => {
            const text = String(e.target?.result || '');
            const result = parseCSVText(text);
            setParsedCSV(result);
            if (result.headers.length > 0) {
                setMapping(autoDetectColumns(result.headers));
            }
        };
        reader.readAsText(file);
    };

    const { validRows, skippedCount } = useMemo(() => {
        const valid = [];
        let skipped = 0;

        for (const row of parsedCSV.rows) {
            const rawDate = row[mapping.dateCol];
            const rawDesc = row[mapping.descCol];
            const rawAmt = row[mapping.amountCol];
            const rawCat = mapping.categoryCol >= 0 ? row[mapping.categoryCol] : '';

            const isoDate = normalizeDate(rawDate, preferDayFirst);
            const numericAmt = parseAmountValue(rawAmt);

            if (!isoDate || numericAmt === null || numericAmt === 0) {
                skipped += 1;
                continue;
            }
            if (negativesOnly && numericAmt > 0) {
                skipped += 1;
                continue;
            }

            valid.push({
                date: isoDate,
                description: (rawDesc || 'Imported Expense').trim().slice(0, 255),
                amount: Number(Math.abs(numericAmt).toFixed(2)),
                category: (rawCat || defaultCategory || 'Other').trim(),
            });
        }

        return { validRows: valid.slice(0, 500), skippedCount: skipped };
    }, [parsedCSV.rows, mapping, preferDayFirst, negativesOnly, defaultCategory]);

    const handleImport = async () => {
        if (validRows.length === 0) return;
        setImporting(true);
        try {
            const res = await apiFetch('/djangoapp/transactions/bulk-create', {
                method: 'POST',
                body: JSON.stringify({
                    transactions: validRows,
                    default_category: defaultCategory,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                toast.success(`Imported ${data.created_count} transaction(s)!`);
                emitDataMutated('transaction');
                if (onImported) onImported();
                onClose();
            } else {
                toast.error(data.error || 'Failed to import CSV transactions');
            }
        } catch (err) {
            console.error('CSV import failed:', err);
            toast.error('Something went wrong during import');
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="csv-modal-overlay" onClick={onClose}>
            <div className="csv-modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="csv-modal-header">
                    <div>
                        <h2>Import Transactions from CSV</h2>
                        <p>Upload a bank statement or spreadsheet (.csv) and map columns</p>
                    </div>
                    <button type="button" className="csv-close-btn" onClick={onClose}>
                        ×
                    </button>
                </div>

                <div className="csv-modal-body">
                    {/* Dropzone */}
                    <label
                        className={`csv-dropzone ${dragging ? 'dragging' : ''} ${
                            fileName ? 'has-file' : ''
                        }`}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setDragging(false);
                            const file = e.dataTransfer?.files?.[0];
                            if (file) handleFile(file);
                        }}
                    >
                        <input
                            type="file"
                            accept=".csv,text/csv"
                            onChange={(e) => handleFile(e.target.files?.[0])}
                            hidden
                        />
                        <span className="csv-drop-icon">{fileName ? '📄' : '📥'}</span>
                        <span className="csv-drop-title">
                            {fileName
                                ? `${fileName} (${parsedCSV.rows.length} rows found)`
                                : 'Drop your .csv file here, or click to browse'}
                        </span>
                        <span className="csv-drop-sub">
                            Supports comma or semicolon CSVs up to 500 rows per batch
                        </span>
                    </label>

                    {parsedCSV.headers.length > 0 && (
                        <>
                            {/* Column Mapping */}
                            <div className="csv-mapping-grid">
                                <div className="csv-field">
                                    <label>Date Column *</label>
                                    <select
                                        value={mapping.dateCol}
                                        onChange={(e) =>
                                            setMapping({
                                                ...mapping,
                                                dateCol: Number(e.target.value),
                                            })
                                        }
                                    >
                                        {parsedCSV.headers.map((h, i) => (
                                            <option key={i} value={i}>
                                                {h}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="csv-field">
                                    <label>Description Column *</label>
                                    <select
                                        value={mapping.descCol}
                                        onChange={(e) =>
                                            setMapping({
                                                ...mapping,
                                                descCol: Number(e.target.value),
                                            })
                                        }
                                    >
                                        {parsedCSV.headers.map((h, i) => (
                                            <option key={i} value={i}>
                                                {h}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="csv-field">
                                    <label>Amount Column *</label>
                                    <select
                                        value={mapping.amountCol}
                                        onChange={(e) =>
                                            setMapping({
                                                ...mapping,
                                                amountCol: Number(e.target.value),
                                            })
                                        }
                                    >
                                        {parsedCSV.headers.map((h, i) => (
                                            <option key={i} value={i}>
                                                {h}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="csv-field">
                                    <label>Category Column (Optional)</label>
                                    <select
                                        value={mapping.categoryCol}
                                        onChange={(e) =>
                                            setMapping({
                                                ...mapping,
                                                categoryCol: Number(e.target.value),
                                            })
                                        }
                                    >
                                        <option value={-1}>— Use Fallback Category —</option>
                                        {parsedCSV.headers.map((h, i) => (
                                            <option key={i} value={i}>
                                                {h}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {/* Options Row */}
                            <div className="csv-options-row">
                                <div className="csv-field">
                                    <label>Fallback Category</label>
                                    <select
                                        value={defaultCategory}
                                        onChange={(e) => setDefaultCategory(e.target.value)}
                                    >
                                        {categoryChoices.map((c) => (
                                            <option key={c} value={c}>
                                                {c}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="csv-toggles">
                                    <label className="csv-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={preferDayFirst}
                                            onChange={(e) => setPreferDayFirst(e.target.checked)}
                                        />
                                        <span>Dates are DD/MM/YYYY</span>
                                    </label>
                                    <label className="csv-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={negativesOnly}
                                            onChange={(e) => setNegativesOnly(e.target.checked)}
                                        />
                                        <span>Only import negative amounts (skip deposits)</span>
                                    </label>
                                </div>
                            </div>

                            {/* Preview */}
                            <div className="csv-preview-section">
                                <div className="csv-preview-header">
                                    <span>Preview (first 5 valid rows)</span>
                                    <span className="csv-stats-pill">
                                        <strong>{validRows.length}</strong> ready
                                        {skippedCount > 0 ? ` • ${skippedCount} skipped` : ''}
                                    </span>
                                </div>

                                {validRows.length === 0 ? (
                                    <div className="csv-preview-empty">
                                        No valid rows matched the selected columns. Try adjusting
                                        the Date or Amount column mapping above.
                                    </div>
                                ) : (
                                    <div className="csv-preview-table-wrap">
                                        <table className="csv-preview-table">
                                            <thead>
                                                <tr>
                                                    <th>Date</th>
                                                    <th>Description</th>
                                                    <th>Category</th>
                                                    <th className="right">Amount</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {validRows.slice(0, 5).map((r, idx) => (
                                                    <tr key={idx}>
                                                        <td>{r.date}</td>
                                                        <td className="desc">{r.description}</td>
                                                        <td>
                                                            <CategoryBadge category={r.category} />
                                                        </td>
                                                        <td className="right">
                                                            {formatMoney(r.amount)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>

                <div className="csv-modal-footer">
                    <button type="button" className="csv-cancel-btn" onClick={onClose}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="csv-import-btn"
                        disabled={importing || validRows.length === 0}
                        onClick={handleImport}
                    >
                        {importing
                            ? 'Importing...'
                            : `Import ${validRows.length} Transaction${
                                  validRows.length === 1 ? '' : 's'
                              }`}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default CSVImportModal;
