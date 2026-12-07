import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../../utils/csrf';
import { useToast } from '../Toast/ToastContext';
import TransactionModal from '../Transactions/TransactionModal';
import IncomeModal from '../Income/IncomeModal';
import BudgetModal from '../Budgets/BudgetModal';
import './QuickAddFAB.css';

export const DATA_MUTATED_EVENT = 'mm:data-mutated';

export function emitDataMutated(type) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(DATA_MUTATED_EVENT, { detail: { type } }));
    }
}

const QuickAddFAB = () => {
    const [menuOpen, setMenuOpen] = useState(false);
    const [activeModal, setActiveModal] = useState(null); // 'transaction' | 'income' | 'budget' | null
    const [budgetCategories, setBudgetCategories] = useState([]);
    const [existingCategories, setExistingCategories] = useState([]);
    const [incomeSources, setIncomeSources] = useState([]);
    const wrapperRef = useRef(null);
    const toast = useToast();

    const prefetchSuggestions = useCallback(async () => {
        try {
            const [bRes, tRes, iRes] = await Promise.all([
                apiFetch('/djangoapp/budgets', { method: 'GET' }),
                apiFetch('/djangoapp/transactions', { method: 'GET' }),
                apiFetch('/djangoapp/incomes', { method: 'GET' }),
            ]);
            if (bRes.ok) {
                const bData = await bRes.json();
                const activeCats = (bData.budgets || [])
                    .filter((b) => b.is_active !== false)
                    .map((b) => b.category)
                    .filter(Boolean);
                setBudgetCategories(activeCats);
            }
            if (tRes.ok) {
                const tData = await tRes.json();
                const txCats = [
                    ...new Set((tData.transactions || []).map((t) => t.category).filter(Boolean)),
                ];
                setExistingCategories(txCats);
            }
            if (iRes.ok) {
                const iData = await iRes.json();
                const srcs = (iData.by_source || []).map((s) => s.source).filter(Boolean);
                setIncomeSources(srcs);
            }
        } catch (_) {
            // Non-blocking suggestion prefetch
        }
    }, []);

    const openActionModal = useCallback(
        (modalType) => {
            setMenuOpen(false);
            setActiveModal(modalType);
            prefetchSuggestions();
        },
        [prefetchSuggestions]
    );

    // Close popover menu when clicking outside
    useEffect(() => {
        const handleOutside = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
                setMenuOpen(false);
            }
        };
        if (menuOpen) {
            document.addEventListener('mousedown', handleOutside);
        }
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [menuOpen]);

    // Global 'N' shortcut to quickly log an expense when not typing in an input
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (activeModal) return;
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const tag = (e.target?.tagName || '').toUpperCase();
            if (
                tag === 'INPUT' ||
                tag === 'TEXTAREA' ||
                tag === 'SELECT' ||
                e.target?.isContentEditable
            ) {
                return;
            }
            if (document.querySelector('[class*="modal-overlay"], .confirm-overlay')) {
                return;
            }
            if (e.key === 'n' || e.key === 'N') {
                e.preventDefault();
                openActionModal('transaction');
            } else if (e.key === 'Escape' && menuOpen) {
                setMenuOpen(false);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [activeModal, menuOpen, openActionModal]);

    const handleSaveTransaction = async (data) => {
        try {
            const res = await apiFetch('/djangoapp/transactions/create', {
                method: 'POST',
                body: JSON.stringify(data),
            });
            if (res.ok) {
                setActiveModal(null);
                toast.success('Expense logged');
                emitDataMutated('transaction');
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to log expense');
            }
        } catch (err) {
            console.error('QuickAdd transaction error:', err);
            toast.error('Something went wrong');
        }
    };

    const handleSaveIncome = async (data) => {
        try {
            const res = await apiFetch('/djangoapp/incomes/create', {
                method: 'POST',
                body: JSON.stringify(data),
            });
            if (res.ok) {
                setActiveModal(null);
                toast.success('Income added');
                emitDataMutated('income');
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to add income');
            }
        } catch (err) {
            console.error('QuickAdd income error:', err);
            toast.error('Something went wrong');
        }
    };

    const handleSaveBudget = async (data) => {
        try {
            const res = await apiFetch('/djangoapp/budgets/create', {
                method: 'POST',
                body: JSON.stringify(data),
            });
            if (res.ok) {
                setActiveModal(null);
                toast.success('Budget created');
                emitDataMutated('budget');
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || 'Failed to create budget');
            }
        } catch (err) {
            console.error('QuickAdd budget error:', err);
            toast.error('Something went wrong');
        }
    };

    return (
        <>
            <div className="quick-add-fab-wrapper" ref={wrapperRef}>
                {menuOpen && (
                    <div className="quick-add-menu" role="menu">
                        <div className="quick-add-menu-header">
                            <span>Quick Add</span>
                            <kbd className="quick-add-kbd">N</kbd>
                        </div>
                        <button
                            type="button"
                            className="quick-add-item"
                            onClick={() => openActionModal('transaction')}
                        >
                            <span className="quick-add-item-icon expense">💸</span>
                            <div className="quick-add-item-text">
                                <span className="quick-add-item-title">Log Expense</span>
                                <span className="quick-add-item-sub">Record a new transaction</span>
                            </div>
                        </button>
                        <button
                            type="button"
                            className="quick-add-item"
                            onClick={() => openActionModal('income')}
                        >
                            <span className="quick-add-item-icon income">💵</span>
                            <div className="quick-add-item-text">
                                <span className="quick-add-item-title">Log Income</span>
                                <span className="quick-add-item-sub">Add paycheck or earnings</span>
                            </div>
                        </button>
                        <button
                            type="button"
                            className="quick-add-item"
                            onClick={() => openActionModal('budget')}
                        >
                            <span className="quick-add-item-icon budget">🎯</span>
                            <div className="quick-add-item-text">
                                <span className="quick-add-item-title">Create Budget</span>
                                <span className="quick-add-item-sub">Set a category spending cap</span>
                            </div>
                        </button>
                    </div>
                )}

                <button
                    type="button"
                    className={`quick-add-fab-btn ${menuOpen ? 'open' : ''}`}
                    onClick={() => setMenuOpen((prev) => !prev)}
                    aria-label="Quick Add (Press N to log expense)"
                    title="Quick Add (Press N to log expense)"
                >
                    <span className="quick-add-fab-plus">+</span>
                </button>
            </div>

            {activeModal === 'transaction' && (
                <TransactionModal
                    categories={existingCategories}
                    budgetedCategories={budgetCategories}
                    onClose={() => setActiveModal(null)}
                    onSave={handleSaveTransaction}
                />
            )}

            {activeModal === 'income' && (
                <IncomeModal
                    sources={incomeSources}
                    onClose={() => setActiveModal(null)}
                    onSave={handleSaveIncome}
                />
            )}

            {activeModal === 'budget' && (
                <BudgetModal
                    onClose={() => setActiveModal(null)}
                    onSave={handleSaveBudget}
                />
            )}
        </>
    );
};

export default QuickAddFAB;
