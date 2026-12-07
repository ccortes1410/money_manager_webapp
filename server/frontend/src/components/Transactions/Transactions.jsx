import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useToast } from '../Toast/ToastContext';
import { useCurrency } from '../../CurrencyContext';
import { apiFetch } from '../../utils/csrf';
import ExportButton from '../../components/ExportButton/ExportButton';
import { EXPORT_CONFIGS } from '../../utils/export';
import { DEFAULT_CATEGORIES, CategoryBadge } from '../../utils/categories';
import ConfirmDialog from '../ConfirmDialog/ConfirmDialog';
import { SkeletonTable } from '../Skeleton/Skeleton';
import { DATA_MUTATED_EVENT, emitDataMutated } from '../QuickAdd/QuickAddFAB';
import TransactionModal from './TransactionModal';
import CSVImportModal from './CSVImportModal';
import './Transactions.css';

const DATE_PRESETS = [
    { key: 'all', label: 'All Time' },
    { key: 'this_month', label: 'This Month' },
    { key: 'last_month', label: 'Last Month' },
    { key: 'last_30', label: 'Last 30 Days' },
    { key: 'custom', label: 'Custom Range' },
];

const getLocalISODate = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const Transactions = () => {
    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [showCSVModal, setShowCSVModal] = useState(false);
    const [editingTransaction, setEditingTransaction] = useState(null);
    const [duplicatingValues, setDuplicatingValues] = useState(null);
    const [selectedTransactions, setSelectedTransactions] = useState([]);
    const [bulkCategory, setBulkCategory] = useState('');
    const [bulkUpdating, setBulkUpdating] = useState(false);

    const [searchParams, setSearchParams] = useSearchParams();
    const [searchQuery, setSearchQuery] = useState('');
    const [filter, setFilter] = useState(() => searchParams.get('category') || 'all');
    const [datePreset, setDatePreset] = useState('all');
    const [customStartDate, setCustomStartDate] = useState('');
    const [customEndDate, setCustomEndDate] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: 'date', direction: 'desc' });

    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [budgetedCategories, setBudgetedCategories] = useState([]);

    const toast = useToast();
    const { formatMoney } = useCurrency();
    const transaction_url = '/djangoapp/transactions';

    const fetchTransactions = useCallback(async () => {
        try {
            const res = await apiFetch(transaction_url, {
                method: 'GET',
            });

            const data = await res.json();
            if (data.transactions) {
                setTransactions(data.transactions);
            } else {
                setTransactions([]);
            }
        } catch (error) {
            console.error('Error fetching transactions:', error);
            toast.error('Failed to load transactions');
            setTransactions([]);
        } finally {
            setLoading(false);
        }
    }, [toast]);

    const handleCreate = async (transactionData) => {
        try {
            const res = await apiFetch(`${transaction_url}/create`, {
                method: 'POST',
                body: JSON.stringify(transactionData),
            });

            if (res.ok) {
                fetchTransactions();
                setShowModal(false);
                setDuplicatingValues(null);
                toast.success('Transaction added successfully');
                emitDataMutated('transaction');
            } else {
                toast.error('Failed to add transaction');
            }
        } catch (error) {
            console.error('Error adding transaction:', error);
            toast.error('Something went wrong');
        }
    };

    const handleUpdate = async (id, transactionData) => {
        try {
            const res = await apiFetch(`${transaction_url}/${id}/update`, {
                method: 'PATCH',
                body: JSON.stringify(transactionData),
            });

            if (res.ok) {
                fetchTransactions();
                setShowModal(false);
                setEditingTransaction(null);
                toast.success('Transaction updated');
                emitDataMutated('transaction');
            } else {
                toast.error('Failed to update transaction');
            }
        } catch (error) {
            console.error('Error updating transaction:', error);
            toast.error('Something went wrong');
        }
    };

    const handleDelete = async () => {
        if (selectedTransactions.length === 0) return;

        try {
            const res = await apiFetch(`${transaction_url}/delete`, {
                method: 'DELETE',
                body: JSON.stringify({ ids: selectedTransactions }),
            });

            if (res.ok) {
                fetchTransactions();
                const count = selectedTransactions.length;
                setSelectedTransactions([]);
                toast.success(`${count} transaction(s) deleted`);
                emitDataMutated('transaction');
            } else {
                toast.error('Failed to delete transactions');
            }
        } catch (error) {
            console.error('Error deleting transactions:', error);
            toast.error('Something went wrong');
        } finally {
            setShowDeleteConfirm(false);
        }
    };

    const handleBulkCategoryApply = async () => {
        if (!bulkCategory || selectedTransactions.length === 0) return;
        setBulkUpdating(true);
        try {
            const res = await apiFetch(`${transaction_url}/bulk-update-category`, {
                method: 'PATCH',
                body: JSON.stringify({
                    ids: selectedTransactions,
                    category: bulkCategory,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                toast.success(`Moved ${data.updated_count} transaction(s) to ${bulkCategory}`);
                setSelectedTransactions([]);
                setBulkCategory('');
                fetchTransactions();
                emitDataMutated('transaction');
            } else {
                toast.error(data.error || 'Failed to update categories');
            }
        } catch (err) {
            console.error('Bulk category update error:', err);
            toast.error('Something went wrong');
        } finally {
            setBulkUpdating(false);
        }
    };

    const handleSelectTransaction = (transactionId) => {
        setSelectedTransactions((prev) =>
            prev.includes(transactionId)
                ? prev.filter((id) => id !== transactionId)
                : [...prev, transactionId]
        );
    };

    const handleEdit = (transaction) => {
        setDuplicatingValues(null);
        setEditingTransaction(transaction);
        setShowModal(true);
    };

    const handleDuplicate = (transaction) => {
        setEditingTransaction(null);
        setDuplicatingValues({
            amount: transaction.amount,
            description: transaction.description,
            category: transaction.category,
            date: getLocalISODate(new Date()),
        });
        setShowModal(true);
    };

    const handleSort = (key) => {
        setSortConfig((prev) => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
        }));
    };

    const categories = useMemo(() => {
        const cats = [...new Set(transactions.map((tx) => tx.category))];
        return cats.filter(Boolean).sort();
    }, [transactions]);

    const bulkCategoryOptions = useMemo(() => {
        const combined = [
            ...budgetedCategories,
            ...categories,
            ...DEFAULT_CATEGORIES.map((c) => c.name),
        ];
        return [...new Set(combined.filter(Boolean))];
    }, [budgetedCategories, categories]);

    const dateRangeBounds = useMemo(() => {
        const now = new Date();
        if (datePreset === 'this_month') {
            const start = new Date(now.getFullYear(), now.getMonth(), 1);
            const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
            return { start: getLocalISODate(start), end: getLocalISODate(end) };
        }
        if (datePreset === 'last_month') {
            const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const end = new Date(now.getFullYear(), now.getMonth(), 0);
            return { start: getLocalISODate(start), end: getLocalISODate(end) };
        }
        if (datePreset === 'last_30') {
            const start = new Date(now);
            start.setDate(start.getDate() - 30);
            return { start: getLocalISODate(start), end: getLocalISODate(now) };
        }
        if (datePreset === 'custom') {
            return { start: customStartDate || null, end: customEndDate || null };
        }
        return { start: null, end: null };
    }, [datePreset, customStartDate, customEndDate]);

    const filteredAndSortedTransactions = useMemo(() => {
        let result = [...transactions];

        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            result = result.filter(
                (tx) =>
                    tx.description?.toLowerCase().includes(query) ||
                    tx.category?.toLowerCase().includes(query) ||
                    tx.amount?.toString().includes(query) ||
                    tx.date?.includes(query)
            );
        }

        if (filter !== 'all') {
            const target = filter.toLowerCase();
            result = result.filter(
                (tx) => (tx.category || 'Uncategorized').toLowerCase() === target
            );
        }

        if (dateRangeBounds.start) {
            result = result.filter((tx) => (tx.date || '') >= dateRangeBounds.start);
        }
        if (dateRangeBounds.end) {
            result = result.filter((tx) => (tx.date || '') <= dateRangeBounds.end);
        }

        result.sort((a, b) => {
            let aVal = a[sortConfig.key];
            let bVal = b[sortConfig.key];

            if (sortConfig.key === 'amount') {
                aVal = parseFloat(aVal);
                bVal = parseFloat(bVal);
            }
            if (sortConfig.key === 'date') {
                aVal = new Date(aVal);
                bVal = new Date(bVal);
            }

            if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [transactions, searchQuery, filter, dateRangeBounds, sortConfig]);

    // Reset pagination to page 1 when filters/search change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, filter, datePreset, customStartDate, customEndDate, pageSize]);

    const totalPages = Math.max(1, Math.ceil(filteredAndSortedTransactions.length / pageSize));
    const safePage = Math.min(currentPage, totalPages);
    const paginatedTransactions = useMemo(() => {
        const startIdx = (safePage - 1) * pageSize;
        return filteredAndSortedTransactions.slice(startIdx, startIdx + pageSize);
    }, [filteredAndSortedTransactions, safePage, pageSize]);

    const handleSelectAllOnPage = () => {
        const pageIds = paginatedTransactions.map((tx) => tx.id);
        const allPageSelected =
            pageIds.length > 0 && pageIds.every((id) => selectedTransactions.includes(id));
        if (allPageSelected) {
            setSelectedTransactions((prev) => prev.filter((id) => !pageIds.includes(id)));
        } else {
            setSelectedTransactions((prev) => [...new Set([...prev, ...pageIds])]);
        }
    };

    const totals = useMemo(() => {
        const total = transactions.reduce((sum, tx) => sum + parseFloat(tx.amount || 0), 0);
        const filteredTotal = filteredAndSortedTransactions.reduce(
            (sum, tx) => sum + parseFloat(tx.amount || 0),
            0
        );
        const now = new Date();
        const thisMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const thisMonth = transactions
            .filter((tx) => (tx.date || '').startsWith(thisMonthPrefix))
            .reduce((sum, tx) => sum + parseFloat(tx.amount || 0), 0);

        return {
            total,
            filteredTotal,
            thisMonth,
            count: transactions.length,
            filteredCount: filteredAndSortedTransactions.length,
        };
    }, [transactions, filteredAndSortedTransactions]);

    useEffect(() => {
        fetchTransactions();
        apiFetch('/djangoapp/budgets', { method: 'GET' })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                if (d?.budgets) {
                    setBudgetedCategories(
                        d.budgets
                            .filter((b) => b.is_active !== false)
                            .map((b) => b.category)
                            .filter(Boolean)
                    );
                }
            })
            .catch(() => {});
    }, [fetchTransactions]);

    useEffect(() => {
        const handleMutated = (e) => {
            if (!e.detail?.type || e.detail.type === 'transaction' || e.detail.type === 'budget') {
                fetchTransactions();
            }
        };
        window.addEventListener(DATA_MUTATED_EVENT, handleMutated);
        return () => window.removeEventListener(DATA_MUTATED_EVENT, handleMutated);
    }, [fetchTransactions]);

    useEffect(() => {
        const paramCat = searchParams.get('category');
        if (paramCat) {
            const matched = categories.find(
                (c) => c.toLowerCase() === paramCat.toLowerCase()
            );
            setFilter(matched || paramCat);
        }
    }, [searchParams, categories]);

    const handleCategoryFilterChange = (val) => {
        setFilter(val);
        if (val === 'all') {
            if (searchParams.has('category')) {
                const next = new URLSearchParams(searchParams);
                next.delete('category');
                setSearchParams(next, { replace: true });
            }
        } else {
            setSearchParams({ category: val }, { replace: true });
        }
    };

    const SortIndicator = ({ columnKey }) => {
        if (sortConfig.key !== columnKey) return <span className="sort-icon">↕</span>;
        return (
            <span className="sort-icon active">
                {sortConfig.direction === 'asc' ? '↑' : '↓'}
            </span>
        );
    };

    const allPageSelected =
        paginatedTransactions.length > 0 &&
        paginatedTransactions.every((tx) => selectedTransactions.includes(tx.id));

    return (
        <div className="transactions-page">
            {/* Header */}
            <div className="transactions-header">
                <h1>Transactions</h1>
                <div className="transactions-header-actions">
                    <button
                        type="button"
                        className="transactions-import-btn"
                        onClick={() => setShowCSVModal(true)}
                    >
                        📥 Import CSV
                    </button>
                    <ExportButton
                        data={filteredAndSortedTransactions}
                        columns={EXPORT_CONFIGS.transactions.columns}
                        title={EXPORT_CONFIGS.transactions.getTitle()}
                        subtitle={
                            filter !== 'all'
                                ? `Category: ${filter}`
                                : `All Transactions (${filteredAndSortedTransactions.length})`
                        }
                        filename={EXPORT_CONFIGS.transactions.getFilename()}
                        summary={[
                            {
                                label: 'Total Spent',
                                value: formatMoney(totals.total),
                                color: [239, 68, 68],
                            },
                            {
                                label: 'This Month',
                                value: formatMoney(totals.thisMonth),
                                color: [245, 158, 11],
                            },
                            {
                                label: 'Showing',
                                value: `${totals.filteredCount} records`,
                                color: [34, 197, 94],
                            },
                        ]}
                        orientation="landscape"
                        onExport={(status, message) => {
                            if (status === 'success') toast.success(message);
                            else toast.error(message);
                        }}
                    />
                    <button
                        className="transactions-add-btn"
                        onClick={() => {
                            setEditingTransaction(null);
                            setDuplicatingValues(null);
                            setShowModal(true);
                        }}
                    >
                        + Add Transaction
                    </button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="transactions-summary">
                <div className="tx-summary-card total">
                    <span className="label">Total Spent</span>
                    <span className="value">{formatMoney(totals.total)}</span>
                </div>
                <div className="tx-summary-card month">
                    <span className="label">This Month</span>
                    <span className="value">{formatMoney(totals.thisMonth)}</span>
                </div>
                <div className="tx-summary-card count">
                    <span className="label">Transactions</span>
                    <span className="value">{totals.count}</span>
                </div>
                <div className="tx-summary-card filtered">
                    <span className="label">Showing</span>
                    <span className="value">
                        {totals.filteredCount} ({formatMoney(totals.filteredTotal)})
                    </span>
                </div>
            </div>

            {/* Date-Range Quick Filter Pills */}
            <div className="tx-date-filter-bar">
                <div className="tx-date-pills">
                    {DATE_PRESETS.map((preset) => (
                        <button
                            key={preset.key}
                            type="button"
                            className={`tx-date-pill ${datePreset === preset.key ? 'active' : ''}`}
                            onClick={() => setDatePreset(preset.key)}
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>
                {datePreset === 'custom' && (
                    <div className="tx-custom-date-inputs">
                        <input
                            type="date"
                            value={customStartDate}
                            onChange={(e) => setCustomStartDate(e.target.value)}
                            aria-label="Start date"
                        />
                        <span className="tx-date-sep">→</span>
                        <input
                            type="date"
                            value={customEndDate}
                            onChange={(e) => setCustomEndDate(e.target.value)}
                            aria-label="End date"
                        />
                    </div>
                )}
            </div>

            {/* Search and Filters */}
            <div className="transactions-controls">
                <div className="search-box">
                    <span className="search-icon">🔍</span>
                    <input
                        type="text"
                        placeholder="Search transactions..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                        <button className="clear-search" onClick={() => setSearchQuery('')}>
                            ✕
                        </button>
                    )}
                </div>

                <div className="filter-controls">
                    <select
                        value={filter}
                        onChange={(e) => handleCategoryFilterChange(e.target.value)}
                        className="category-filter"
                    >
                        <option value="all">All Categories</option>
                        {filter !== 'all' && !categories.includes(filter) && (
                            <option value={filter}>{filter}</option>
                        )}
                        {categories.map((cat) => (
                            <option key={cat} value={cat}>
                                {cat}
                            </option>
                        ))}
                    </select>

                    {selectedTransactions.length > 0 && (
                        <div className="tx-bulk-actions">
                            <select
                                className="tx-bulk-cat-select"
                                value={bulkCategory}
                                onChange={(e) => setBulkCategory(e.target.value)}
                            >
                                <option value="">🏷️ Move ({selectedTransactions.length}) to...</option>
                                {bulkCategoryOptions.map((c) => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                            {bulkCategory && (
                                <button
                                    type="button"
                                    className="tx-bulk-apply-btn"
                                    disabled={bulkUpdating}
                                    onClick={handleBulkCategoryApply}
                                >
                                    {bulkUpdating ? 'Saving...' : 'Apply'}
                                </button>
                            )}
                            <button
                                className="delete-selected-btn"
                                onClick={() => setShowDeleteConfirm(true)}
                            >
                                🗑️ Delete ({selectedTransactions.length})
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Transactions Table */}
            <div className="transactions-table-container">
                {loading ? (
                    <SkeletonTable rows={6} />
                ) : filteredAndSortedTransactions.length === 0 ? (
                    <div className="mm-empty-state-box">
                        <span className="mm-empty-state-icon">💸</span>
                        <p className="mm-empty-state-title">
                            {searchQuery || filter !== 'all' || datePreset !== 'all'
                                ? 'No transactions match your filters'
                                : 'No transactions logged yet'}
                        </p>
                        <p className="mm-empty-state-sub">
                            {searchQuery || filter !== 'all' || datePreset !== 'all'
                                ? 'Try clearing your search, date filter, or choosing another category.'
                                : 'Record your first expense or import a CSV statement to start tracking.'}
                        </p>
                        {!searchQuery && filter === 'all' && datePreset === 'all' && (
                            <button
                                type="button"
                                className="mm-empty-state-cta"
                                onClick={() => {
                                    setEditingTransaction(null);
                                    setDuplicatingValues(null);
                                    setShowModal(true);
                                }}
                            >
                                + Add First Transaction
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        <table className="transactions-table">
                            <thead>
                                <tr>
                                    <th className="checkbox-col">
                                        <input
                                            type="checkbox"
                                            checked={allPageSelected}
                                            onChange={handleSelectAllOnPage}
                                        />
                                    </th>
                                    <th className="sortable" onClick={() => handleSort('date')}>
                                        Date <SortIndicator columnKey="date" />
                                    </th>
                                    <th
                                        className="sortable"
                                        onClick={() => handleSort('description')}
                                    >
                                        Description <SortIndicator columnKey="description" />
                                    </th>
                                    <th
                                        className="sortable"
                                        onClick={() => handleSort('category')}
                                    >
                                        Category <SortIndicator columnKey="category" />
                                    </th>
                                    <th
                                        className="sortable amount-col"
                                        onClick={() => handleSort('amount')}
                                    >
                                        Amount <SortIndicator columnKey="amount" />
                                    </th>
                                    <th className="actions-col">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedTransactions.map((tx) => (
                                    <tr
                                        key={tx.id}
                                        className={
                                            selectedTransactions.includes(tx.id) ? 'selected' : ''
                                        }
                                    >
                                        <td className="checkbox-col">
                                            <input
                                                type="checkbox"
                                                checked={selectedTransactions.includes(tx.id)}
                                                onChange={() => handleSelectTransaction(tx.id)}
                                            />
                                        </td>
                                        <td className="date-col">{tx.date}</td>
                                        <td className="description-col">
                                            {tx.description || '-'}
                                        </td>
                                        <td className="category-col">
                                            <CategoryBadge category={tx.category} />
                                        </td>
                                        <td className="amount-col">{formatMoney(tx.amount)}</td>
                                        <td className="actions-col">
                                            <div className="tx-row-actions">
                                                <button
                                                    type="button"
                                                    className="duplicate-btn"
                                                    onClick={() => handleDuplicate(tx)}
                                                    title="Duplicate with today's date"
                                                >
                                                    ⧉
                                                </button>
                                                <button
                                                    type="button"
                                                    className="edit-btn"
                                                    onClick={() => handleEdit(tx)}
                                                    title="Edit"
                                                >
                                                    ✏️
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td colSpan="4" className="total-label">
                                        Filtered Total ({filteredAndSortedTransactions.length}{' '}
                                        transactions)
                                    </td>
                                    <td className="total-amount">
                                        {formatMoney(totals.filteredTotal)}
                                    </td>
                                    <td></td>
                                </tr>
                            </tfoot>
                        </table>

                        {/* Pagination Footer */}
                        {filteredAndSortedTransactions.length > 25 && (
                            <div className="tx-pagination-bar">
                                <div className="tx-page-size">
                                    <span>Rows per page:</span>
                                    <select
                                        value={pageSize}
                                        onChange={(e) => setPageSize(Number(e.target.value))}
                                    >
                                        <option value={25}>25</option>
                                        <option value={50}>50</option>
                                        <option value={100}>100</option>
                                    </select>
                                </div>
                                <div className="tx-page-controls">
                                    <button
                                        type="button"
                                        disabled={safePage <= 1}
                                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                    >
                                        ← Prev
                                    </button>
                                    <span>
                                        Page <strong>{safePage}</strong> of{' '}
                                        <strong>{totalPages}</strong>
                                    </span>
                                    <button
                                        type="button"
                                        disabled={safePage >= totalPages}
                                        onClick={() =>
                                            setCurrentPage((p) => Math.min(totalPages, p + 1))
                                        }
                                    >
                                        Next →
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Add / Edit / Duplicate Modal */}
            {showModal && (
                <TransactionModal
                    transaction={editingTransaction}
                    initialValues={duplicatingValues}
                    categories={categories}
                    budgetedCategories={budgetedCategories}
                    onClose={() => {
                        setShowModal(false);
                        setEditingTransaction(null);
                        setDuplicatingValues(null);
                    }}
                    onSave={(data) => {
                        if (editingTransaction) {
                            handleUpdate(editingTransaction.id, data);
                        } else {
                            handleCreate(data);
                        }
                    }}
                />
            )}

            {/* CSV Statement Import Modal */}
            {showCSVModal && (
                <CSVImportModal
                    budgetedCategories={budgetedCategories}
                    onClose={() => setShowCSVModal(false)}
                    onImported={fetchTransactions}
                />
            )}

            {showDeleteConfirm && (
                <ConfirmDialog
                    title="Delete Transactions"
                    message={`Are you sure you want to delete ${selectedTransactions.length} selected transaction(s)? This action cannot be undone.`}
                    confirmText="Delete"
                    onConfirm={handleDelete}
                    onCancel={() => setShowDeleteConfirm(false)}
                    danger
                />
            )}
        </div>
    );
};

export default Transactions;
