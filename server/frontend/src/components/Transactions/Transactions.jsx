import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useToast } from '../Toast/ToastContext';
import { apiFetch } from '../../utils/csrf';
import ExportButton from '../../components/ExportButton/ExportButton';
import { EXPORT_CONFIGS } from '../../utils/export';
import { CategoryBadge } from '../../utils/categories';
import ConfirmDialog from '../ConfirmDialog/ConfirmDialog';
import { SkeletonTable } from '../Skeleton/Skeleton';
import { DATA_MUTATED_EVENT } from '../QuickAdd/QuickAddFAB';
import TransactionModal from './TransactionModal';
import "./Transactions.css";

const Transactions = () => {
    const [ transactions, setTransactions ] = useState([]);
    const [ loading, setLoading ] = useState(true);
    const [ showModal, setShowModal ] = useState(false);
    const [ editingTransaction, setEditingTransaction ] = useState(null);
    const [ selectedTransactions, setSelectedTransactions ] = useState([]);
    const [ searchParams, setSearchParams ] = useSearchParams();
    const [ searchQuery, setSearchQuery ] = useState("");
    const [ filter, setFilter ] = useState(() => searchParams.get("category") || "all");
    const [ sortConfig, setSortConfig ] = useState({ key: 'date', direction: 'desc' });
    const [ showDeleteConfirm, setShowDeleteConfirm ] = useState(false);
    const [ budgetedCategories, setBudgetedCategories ] = useState([]);

    const toast = useToast();

    const transaction_url = "/djangoapp/transactions";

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
            console.error("Error fetching transactions:", error);
            toast.error("Failed to load transactions")
            setTransactions([]);
        } finally {
            setLoading(false);
        }
    }, [toast]);

    const handleCreate = async (transactionData) => {
        try {
            const res = await apiFetch(transaction_url+`/create`, {
                method: 'POST',
                body: JSON.stringify(transactionData),
            });

            if (res.ok) {
                fetchTransactions();
                setShowModal(false);
                toast.success("Transaction added succesfully");
            } else {
                toast.error("Failed to add transaction");
            }
        } catch (error) {
            console.error("Error adding transaction:", error);
            toast.error("Something went wrong")
        }
    };

    const handleUpdate = async (id, transactionData) => {
        try{
            const res = await apiFetch(transaction_url+`/${id}/update`, {
                method: 'PATCH',
                body: JSON.stringify(transactionData),
            });

            if (res.ok) {
                fetchTransactions();
                setShowModal(false);
                setEditingTransaction(null);
                toast.success("Transaction updated");
            } else {
                toast.error("Failed to update transaction")
            }
        } catch (error) {
            console.error("Error updating transaction:", error);
            toast.error("Something went wrong");
        }
    };

    const handleDelete = async () => {
        if (selectedTransactions.length === 0) return;
        
        try {
            const res = await apiFetch(transaction_url+`/delete`, {
                method: 'DELETE',
                body: JSON.stringify({ ids: selectedTransactions })
            });

            if (res.ok) {
                fetchTransactions();
                const count = selectedTransactions.length;
                setSelectedTransactions([]);
                toast.success(`${count} transaction(s) deleted`)
            } else {
                toast.error("Failed to delete transactions");
            }
        } catch (error) {
            console.error("Error deleting transactions:", error);
            toast.error("Something went wrong");
        } finally {
            setShowDeleteConfirm(false);
        }
    }

    const handleSelectTransaction = (transactionId) => {
        setSelectedTransactions((prev) => {
            // If already selected, remove it
            if (prev.includes(transactionId)) {
            return prev.filter((id) => id !== transactionId);
            }
            // Otherwise, add it
            return [...prev, transactionId];
        });
    };

    const handleSelectAll = () => {
        if (selectedTransactions.length === filteredAndSortedTransactions.length) {
            setSelectedTransactions([]);
        } else {
            setSelectedTransactions(filteredAndSortedTransactions.map(tx => tx.id));
        }
    };

    const handleEdit = (transaction) => {
        setEditingTransaction(transaction);
        setShowModal(true);
    }

    const handleSort = (key) => {
        setSortConfig(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const categories = useMemo(() => {
        const cats = [...new Set(transactions.map(tx => tx.category))];
        return cats.filter(Boolean).sort();
    }, [transactions]);

    const filteredAndSortedTransactions = useMemo(() => {
        let result = [...transactions];

        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            result = result.filter(tx =>
                tx.description?.toLowerCase().includes(query) ||
                tx.category?.toLowerCase().includes(query) ||
                tx.amount?.toString().includes(query) ||
                tx.date?.includes(query)
            );
        }

        if (filter !== "all") {
            const target = filter.toLowerCase();
            result = result.filter(tx => (tx.category || "Uncategorized").toLowerCase() === target);
        }

        // Apply sorting
        result.sort((a ,b) => {
            let aVal = a[sortConfig.key];
            let bVal = b[sortConfig.key];

            // Handle numeric sorting for amount
            if (sortConfig.key === 'amount') {
                aVal = parseFloat(aVal);
                bVal = parseFloat(bVal);
            }

            // Handle date sorting
            if (sortConfig.key === 'date') {
                aVal = new Date(aVal);
                bVal = new Date(bVal);
            }

            if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [transactions, searchQuery, filter, sortConfig]);

    // Calculate totals
    const totals = useMemo(() => {
        const total = transactions.reduce((sum, tx) => sum + parseFloat(tx.amount || 0), 0);
        const filteredTotal = filteredAndSortedTransactions.reduce(
            (sum, tx) => sum + parseFloat(tx.amount || 0), 0
        );
        const thisMonth = transactions.filter(tx => {
            const txDate = new Date(tx.date);
            const now = new Date();
            return txDate.getMonth() === now.getMonth() &&
                   txDate.getFullYear() === now.getFullYear();
        }).reduce((sum, tx) => sum + parseFloat(tx.amount || 0), 0);

        return {
            total,
            filteredTotal,
            thisMonth,
            count: transactions.length,
            filteredCount: filteredAndSortedTransactions.length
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
        const paramCat = searchParams.get("category");
        if (paramCat) {
            const matched = categories.find(
                (c) => c.toLowerCase() === paramCat.toLowerCase()
            );
            setFilter(matched || paramCat);
        }
    }, [searchParams, categories]);
    // Sort indicator component
    const handleCategoryFilterChange = (val) => {
        setFilter(val);
        if (val === "all") {
            if (searchParams.has("category")) {
                const next = new URLSearchParams(searchParams);
                next.delete("category");
                setSearchParams(next, { replace: true });
            }
        } else {
            setSearchParams({ category: val }, { replace: true });
        }
    };
    const SortIndicator = ({ columnKey}) => {
        if (sortConfig.key !== columnKey) return <span className="sort-icon">↕</span>;
        return <span className="sort-icon active">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
    };

    return (
        <div className="transactions-page">
            {/* Header */}
            <div className="transactions-header">
                <h1>Transactions</h1>
                <div className="transactions-header-actions">
                    <ExportButton
                        data={filteredAndSortedTransactions}
                        columns={EXPORT_CONFIGS.transactions.columns}
                        title={EXPORT_CONFIGS.transactions.getTitle()}
                        subtitle={
                            filter !== "all"
                                ? `Category: ${filter}`
                                : `All Transactions (${filteredAndSortedTransactions.length})`
                        }
                        filename={EXPORT_CONFIGS.transactions.getFilename()}
                        summary={[
                            {
                                label: "Total Spent",
                                value: `$${totals.total.toFixed(2)}`,
                                color: [239, 68, 68],
                            },
                            {
                                label: "This Month",
                                value: `$${totals.thisMonth.toFixed(2)}`,
                                color: [245, 158, 11],
                            },
                            {
                                label: "Showing",
                                value: `${totals.filteredCount} records`,
                                color: [34, 197, 94],
                            },
                        ]}
                        orientation="landscape"
                        onExport={(status, message) => {
                            if (status === "success") toast.success(message);
                            else toast.error(message);
                        }}
                    />
                    <button
                        className="transactions-add-btn"
                        onClick={() => {
                            setEditingTransaction(null);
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
                    <span className="value">${totals.total.toFixed(2)}</span>
                </div>
                <div className="tx-summary-card month">
                    <span className="label">This Month</span>
                    <span className="value">${totals.thisMonth.toFixed(2)}</span>
                </div>
                <div className="tx-summary-card count">
                    <span className="label">Transactions</span>
                    <span className="value">{totals.count}</span>
                </div>
                <div className="tx-summary-card filtered">
                    <span className="label">Showing</span>
                    <span className="value">
                        {totals.filteredCount} (${totals.filteredTotal.toFixed(2)})
                    </span>
                </div>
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
                        <button 
                            className="clear-search"
                            onClick={() => setSearchQuery("")}
                        >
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
                        {filter !== "all" && !categories.includes(filter) && (
                            <option value={filter}>{filter}</option>
                        )}
                        {categories.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                        ))}
                    </select>

                    {selectedTransactions.length > 0 && (
                        <button
                            className="delete-selected-btn"
                            onClick={() => setShowDeleteConfirm(true)}
                        >
                            🗑️ Delete ({selectedTransactions.length})
                        </button>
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
                            {searchQuery || filter !== "all"
                                ? "No transactions match your filters"
                                : "No transactions logged yet"}
                        </p>
                        <p className="mm-empty-state-sub">
                            {searchQuery || filter !== "all"
                                ? "Try clearing your search or choosing another category."
                                : "Record your first expense to start tracking where your money goes."}
                        </p>
                        {!searchQuery && filter === "all" && (
                            <button
                                type="button"
                                className="mm-empty-state-cta"
                                onClick={() => {
                                    setEditingTransaction(null);
                                    setShowModal(true);
                                }}
                            >
                                + Add First Transaction
                            </button>
                        )}
                    </div>
                ) : (
                    <table className="transactions-table">
                        <thead>
                            <tr>
                                <th className="checkbox-col">
                                    <input
                                        type="checkbox"
                                        checked={
                                            selectedTransactions.length ===
                                            filteredAndSortedTransactions.length &&
                                            filteredAndSortedTransactions.length > 0
                                        }
                                        onChange={handleSelectAll}
                                    />
                                </th>
                                <th 
                                    className="sortable"
                                    onClick={() => handleSort('date')}
                                >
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
                            {filteredAndSortedTransactions.map((tx) => (
                                <tr
                                    key={tx.id}
                                    className={selectedTransactions.includes(tx.id) ? "selected" : ""}
                                >
                                    <td className="checkbox-col">
                                        <input 
                                            type="checkbox"
                                            checked={selectedTransactions.includes(tx.id)}
                                            onChange={() => handleSelectTransaction(tx.id)}
                                        />
                                    </td>
                                    <td className="date-col">{tx.date}</td>
                                    <td className="description-col">{tx.description || '-'}</td>
                                    <td className="category-col">
                                        <CategoryBadge category={tx.category} />
                                    </td>
                                    <td className="amount-col">${parseFloat(tx.amount).toFixed(2)}</td>
                                    <td className="actions-col">
                                        <button
                                            className="edit-btn"
                                            onClick={() => handleEdit(tx)}
                                            title="Edit"
                                        >
                                            ✏️
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr>
                                <td colSpan="4" className="total-label">
                                    Total ({filteredAndSortedTransactions.length} transactions)
                                </td>
                                <td className="total-amount">
                                    ${totals.filteredTotal.toFixed(2)}
                                </td>
                                <td></td>
                            </tr>
                        </tfoot>
                    </table>
                )}
            </div>

            {/* Modal */}
            {showModal && (
                <TransactionModal
                    transaction={editingTransaction}
                    categories={categories}
                    budgetedCategories={budgetedCategories}
                    onClose={() => {
                        setShowModal(false);
                        setEditingTransaction(null);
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