import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { apiFetch } from '../../utils/csrf';
import { useToast } from '../Toast/ToastContext';
import { useCurrency } from '../../CurrencyContext';
import ConfirmDialog from '../ConfirmDialog/ConfirmDialog';
import { SkeletonCards } from '../Skeleton/Skeleton';
import './Goals.css';

const GOAL_ICONS = ['🎯', '🛡️', '✈️', '🏠', '🚗', '💻', '🎓', '💍', '🏖️', '💎'];
const GOAL_COLORS = ['#22c55e', '#3b82f6', '#a855f7', '#f59e0b', '#ec4899', '#14b8a6'];
const QUICK_AMOUNTS = [25, 50, 100, 250];

const ProgressRing = ({ percent, color, icon }) => {
    const size = 84;
    const strokeWidth = 7;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, Number(percent || 0)));
    const dashOffset = circumference - (clamped / 100) * circumference;

    return (
        <div className="goal-ring-wrapper">
            <svg width={size} height={size} className="goal-ring-svg">
                <circle
                    className="goal-ring-track"
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    strokeWidth={strokeWidth}
                />
                <circle
                    className="goal-ring-progress"
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    strokeWidth={strokeWidth}
                    stroke={color}
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                />
            </svg>
            <div className="goal-ring-center">
                <span className="goal-ring-icon" aria-hidden="true">
                    {icon}
                </span>
                <span className="goal-ring-pct">{Math.round(clamped)}%</span>
            </div>
        </div>
    );
};

const GoalFormModal = ({ goal, onClose, onSave }) => {
    const { currency } = useCurrency();
    const [formData, setFormData] = useState({
        name: goal?.name || '',
        target_amount: goal?.target_amount || '',
        current_amount: goal?.current_amount ?? '',
        target_date: goal?.target_date || '',
        icon: goal?.icon || '🎯',
        color: goal?.color || '#22c55e',
        notes: goal?.notes || '',
    });
    const [error, setError] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!formData.name.trim()) {
            setError('Please enter a goal name.');
            return;
        }
        if (!formData.target_amount || Number(formData.target_amount) <= 0) {
            setError('Target amount must be greater than 0.');
            return;
        }
        onSave({
            name: formData.name.trim(),
            target_amount: Number(formData.target_amount),
            current_amount: Number(formData.current_amount || 0),
            target_date: formData.target_date || null,
            icon: formData.icon,
            color: formData.color,
            notes: formData.notes.trim(),
        });
    };

    return (
        <div className="goals-modal-overlay" onClick={onClose}>
            <div className="goals-modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="goals-modal-header">
                    <h2>{goal ? 'Edit Savings Goal' : 'New Savings Goal'}</h2>
                    <button type="button" className="goals-close-btn" onClick={onClose}>
                        ×
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="goals-modal-form">
                    {error && <div className="goals-form-error">⚠️ {error}</div>}

                    <div className="goals-field">
                        <label htmlFor="goal-name">Goal Name *</label>
                        <input
                            id="goal-name"
                            type="text"
                            placeholder="e.g., Emergency Fund, Japan Trip, New Laptop"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            autoFocus
                            required
                        />
                    </div>

                    <div className="goals-form-row">
                        <div className="goals-field">
                            <label htmlFor="goal-target">Target ({currency.symbol}) *</label>
                            <input
                                id="goal-target"
                                type="number"
                                step="0.01"
                                min="0.01"
                                placeholder="5000.00"
                                value={formData.target_amount}
                                onChange={(e) =>
                                    setFormData({ ...formData, target_amount: e.target.value })
                                }
                                required
                            />
                        </div>

                        <div className="goals-field">
                            <label htmlFor="goal-current">Already Saved ({currency.symbol})</label>
                            <input
                                id="goal-current"
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="0.00"
                                value={formData.current_amount}
                                onChange={(e) =>
                                    setFormData({ ...formData, current_amount: e.target.value })
                                }
                            />
                        </div>
                    </div>

                    <div className="goals-field">
                        <label htmlFor="goal-date">Target Date (Optional)</label>
                        <input
                            id="goal-date"
                            type="date"
                            value={formData.target_date}
                            onChange={(e) =>
                                setFormData({ ...formData, target_date: e.target.value })
                            }
                        />
                    </div>

                    <div className="goals-field">
                        <label>Icon &amp; Accent Color</label>
                        <div className="goals-icon-picker">
                            {GOAL_ICONS.map((ic) => (
                                <button
                                    key={ic}
                                    type="button"
                                    className={`goal-icon-choice ${
                                        formData.icon === ic ? 'active' : ''
                                    }`}
                                    onClick={() => setFormData({ ...formData, icon: ic })}
                                >
                                    {ic}
                                </button>
                            ))}
                        </div>
                        <div className="goals-color-picker">
                            {GOAL_COLORS.map((col) => (
                                <button
                                    key={col}
                                    type="button"
                                    className={`goal-color-swatch ${
                                        formData.color === col ? 'active' : ''
                                    }`}
                                    style={{ backgroundColor: col }}
                                    onClick={() => setFormData({ ...formData, color: col })}
                                    aria-label={`Select color ${col}`}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="goals-field">
                        <label htmlFor="goal-notes">Notes (Optional)</label>
                        <input
                            id="goal-notes"
                            type="text"
                            placeholder="High-yield savings account, monthly auto-transfer, etc."
                            value={formData.notes}
                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        />
                    </div>

                    <div className="goals-modal-actions">
                        <button type="button" className="goals-cancel-btn" onClick={onClose}>
                            Cancel
                        </button>
                        <button type="submit" className="goals-save-btn">
                            {goal ? 'Save Changes' : 'Create Goal'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const ContributeModal = ({ goal, initialAction = 'add', onClose, onSubmit }) => {
    const { currency, formatMoney } = useCurrency();
    const [action, setAction] = useState(initialAction);
    const [amount, setAmount] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        const num = Number(amount);
        if (!num || num <= 0) return;
        onSubmit(goal.id, num, action);
    };

    return (
        <div className="goals-modal-overlay" onClick={onClose}>
            <div className="goals-modal-content compact" onClick={(e) => e.stopPropagation()}>
                <div className="goals-modal-header">
                    <h2>
                        {goal.icon} {goal.name}
                    </h2>
                    <button type="button" className="goals-close-btn" onClick={onClose}>
                        ×
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="goals-modal-form">
                    <div className="contribute-mode-tabs">
                        <button
                            type="button"
                            className={`contribute-tab ${action === 'add' ? 'active add' : ''}`}
                            onClick={() => setAction('add')}
                        >
                            + Add Funds
                        </button>
                        <button
                            type="button"
                            className={`contribute-tab ${
                                action === 'withdraw' ? 'active withdraw' : ''
                            }`}
                            onClick={() => setAction('withdraw')}
                        >
                            − Withdraw
                        </button>
                    </div>

                    <p className="contribute-balance-info">
                        Current progress: <strong>{formatMoney(goal.current_amount)}</strong> of{' '}
                        <strong>{formatMoney(goal.target_amount)}</strong>
                    </p>

                    <div className="goals-field">
                        <label htmlFor="contrib-amount">Amount ({currency.symbol})</label>
                        <input
                            id="contrib-amount"
                            type="number"
                            step="0.01"
                            min="0.01"
                            placeholder="0.00"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            autoFocus
                            required
                        />
                        <div className="contribute-quick-chips">
                            {QUICK_AMOUNTS.map((q) => (
                                <button
                                    key={q}
                                    type="button"
                                    className="contribute-chip"
                                    onClick={() =>
                                        setAmount(String((Number(amount || 0) + q).toFixed(2)))
                                    }
                                >
                                    +{currency.symbol}
                                    {q}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="goals-modal-actions">
                        <button type="button" className="goals-cancel-btn" onClick={onClose}>
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className={`goals-save-btn ${
                                action === 'withdraw' ? 'withdraw' : ''
                            }`}
                        >
                            {action === 'add' ? 'Add to Goal' : 'Record Withdrawal'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const Goals = () => {
    const [goals, setGoals] = useState([]);
    const [summary, setSummary] = useState({
        total_saved: 0,
        total_target: 0,
        overall_percent: 0,
        active_count: 0,
        completed_count: 0,
    });
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'completed'
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingGoal, setEditingGoal] = useState(null);
    const [contributeState, setContributeState] = useState(null); // { goal, action }
    const [deleteConfirmId, setDeleteConfirmId] = useState(null);

    const toast = useToast();
    const { formatMoney } = useCurrency();

    const fetchGoals = useCallback(async () => {
        try {
            const res = await apiFetch('/djangoapp/goals', { method: 'GET' });
            if (res.ok) {
                const data = await res.json();
                setGoals(data.goals || []);
                if (data.summary) setSummary(data.summary);
            }
        } catch (err) {
            console.error('Error loading savings goals:', err);
            toast.error('Failed to load savings goals');
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        fetchGoals();
    }, [fetchGoals]);

    const handleSaveGoal = async (payload) => {
        try {
            const url = editingGoal
                ? `/djangoapp/goals/${editingGoal.id}/update`
                : '/djangoapp/goals/create';
            const method = editingGoal ? 'PATCH' : 'POST';
            const res = await apiFetch(url, {
                method,
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                toast.success(editingGoal ? 'Goal updated' : 'Savings goal created');
                setShowFormModal(false);
                setEditingGoal(null);
                fetchGoals();
            } else {
                toast.error(data.error || 'Failed to save goal');
            }
        } catch (err) {
            console.error('Save goal error:', err);
            toast.error('Something went wrong');
        }
    };

    const handleContribute = async (goalId, amount, action) => {
        try {
            const res = await apiFetch(`/djangoapp/goals/${goalId}/contribute`, {
                method: 'POST',
                body: JSON.stringify({ amount, action }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                const updatedGoal = data.goal;
                if (action === 'add' && updatedGoal?.is_completed) {
                    toast.success(`🎉 Goal "${updatedGoal.name}" reached 100%!`);
                } else {
                    toast.success(
                        action === 'add' ? 'Added funds to goal' : 'Withdrawal recorded'
                    );
                }
                setContributeState(null);
                fetchGoals();
            } else {
                toast.error(data.error || 'Failed to update goal balance');
            }
        } catch (err) {
            console.error('Contribute goal error:', err);
            toast.error('Something went wrong');
        }
    };

    const handleDeleteGoal = async (goalId) => {
        try {
            const res = await apiFetch(`/djangoapp/goals/${goalId}/delete`, {
                method: 'DELETE',
            });
            if (res.ok) {
                toast.success('Savings goal deleted');
                fetchGoals();
            } else {
                toast.error('Failed to delete goal');
            }
        } catch (err) {
            console.error('Delete goal error:', err);
            toast.error('Something went wrong');
        } finally {
            setDeleteConfirmId(null);
        }
    };

    const filteredGoals = useMemo(() => {
        if (filter === 'active') return goals.filter((g) => !g.is_completed);
        if (filter === 'completed') return goals.filter((g) => g.is_completed);
        return goals;
    }, [goals, filter]);

    return (
        <div className="goals-page">
            <div className="goals-header">
                <div>
                    <h1>Savings Goals</h1>
                    <p>Track milestones, emergency funds, and big purchases</p>
                </div>
                <button
                    type="button"
                    className="goals-add-btn"
                    onClick={() => {
                        setEditingGoal(null);
                        setShowFormModal(true);
                    }}
                >
                    + New Savings Goal
                </button>
            </div>

            {/* Summary Strip */}
            <div className="goals-summary-grid">
                <div className="goal-summary-card saved">
                    <span className="label">Total Saved</span>
                    <span className="value">{formatMoney(summary.total_saved)}</span>
                </div>
                <div className="goal-summary-card target">
                    <span className="label">Total Target</span>
                    <span className="value">{formatMoney(summary.total_target)}</span>
                </div>
                <div className="goal-summary-card progress">
                    <span className="label">Overall Progress</span>
                    <span className="value">{summary.overall_percent}%</span>
                </div>
                <div className="goal-summary-card completed">
                    <span className="label">Completed Goals</span>
                    <span className="value">
                        {summary.completed_count} / {goals.length}
                    </span>
                </div>
            </div>

            {/* Filter Tabs */}
            <div className="goals-filter-tabs">
                {[
                    { key: 'all', label: 'All', count: goals.length },
                    { key: 'active', label: 'Active', count: summary.active_count },
                    { key: 'completed', label: 'Completed', count: summary.completed_count },
                ].map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        className={`goals-tab ${filter === tab.key ? 'active' : ''}`}
                        onClick={() => setFilter(tab.key)}
                    >
                        {tab.label}
                        <span className="goals-tab-count">{tab.count}</span>
                    </button>
                ))}
            </div>

            {/* Goals Grid */}
            {loading ? (
                <SkeletonCards count={3} />
            ) : filteredGoals.length === 0 ? (
                <div className="mm-empty-state-box">
                    <span className="mm-empty-state-icon">🎯</span>
                    <p className="mm-empty-state-title">
                        {filter === 'all'
                            ? 'No savings goals yet'
                            : `No ${filter} savings goals`}
                    </p>
                    <p className="mm-empty-state-sub">
                        {filter === 'all'
                            ? 'Create your first goal — like an Emergency Fund or Vacation — and watch your progress ring fill up.'
                            : 'Switch tabs or add a new savings goal to get started.'}
                    </p>
                    {filter === 'all' && (
                        <button
                            type="button"
                            className="mm-empty-state-cta"
                            onClick={() => {
                                setEditingGoal(null);
                                setShowFormModal(true);
                            }}
                        >
                            + Create First Savings Goal
                        </button>
                    )}
                </div>
            ) : (
                <div className="goals-cards-grid">
                    {filteredGoals.map((goal) => (
                        <div
                            key={goal.id}
                            className={`goal-card ${goal.is_completed ? 'completed' : ''}`}
                            style={{ borderTopColor: goal.color }}
                        >
                            <div className="goal-card-top">
                                <ProgressRing
                                    percent={goal.progress_percent}
                                    color={goal.color}
                                    icon={goal.icon}
                                />
                                <div className="goal-card-heading">
                                    <div className="goal-title-row">
                                        <h3>{goal.name}</h3>
                                        {goal.is_completed && (
                                            <span className="goal-completed-badge">✓ Reached</span>
                                        )}
                                    </div>
                                    <div className="goal-amounts-line">
                                        <strong style={{ color: goal.color }}>
                                            {formatMoney(goal.current_amount)}
                                        </strong>{' '}
                                        <span>of {formatMoney(goal.target_amount)}</span>
                                    </div>
                                    {!goal.is_completed && (
                                        <span className="goal-remaining-text">
                                            {formatMoney(goal.remaining_amount)} to go
                                        </span>
                                    )}
                                </div>
                            </div>

                            {(goal.target_date || goal.notes) && (
                                <div className="goal-meta-box">
                                    {goal.target_date && (
                                        <div className="goal-pace-row">
                                            <span>📅 Target: {goal.target_date}</span>
                                            {!goal.is_completed &&
                                                goal.monthly_needed !== null && (
                                                    <span className="goal-pace-hint">
                                                        ~{formatMoney(goal.monthly_needed)}/mo
                                                    </span>
                                                )}
                                            {!goal.is_completed &&
                                                goal.days_left !== null &&
                                                goal.days_left < 0 && (
                                                    <span className="goal-overdue-hint">
                                                        Past target date
                                                    </span>
                                                )}
                                        </div>
                                    )}
                                    {goal.notes && <p className="goal-notes">{goal.notes}</p>}
                                </div>
                            )}

                            <div className="goal-card-footer">
                                <div className="goal-fund-btns">
                                    <button
                                        type="button"
                                        className="goal-contribute-btn"
                                        onClick={() =>
                                            setContributeState({ goal, action: 'add' })
                                        }
                                    >
                                        + Add Funds
                                    </button>
                                    {goal.current_amount > 0 && (
                                        <button
                                            type="button"
                                            className="goal-withdraw-btn"
                                            onClick={() =>
                                                setContributeState({ goal, action: 'withdraw' })
                                            }
                                            title="Withdraw funds"
                                        >
                                            −
                                        </button>
                                    )}
                                </div>

                                <div className="goal-manage-btns">
                                    <button
                                        type="button"
                                        className="goal-icon-btn"
                                        onClick={() => {
                                            setEditingGoal(goal);
                                            setShowFormModal(true);
                                        }}
                                        title="Edit goal"
                                    >
                                        ✏️
                                    </button>
                                    <button
                                        type="button"
                                        className="goal-icon-btn danger"
                                        onClick={() => setDeleteConfirmId(goal.id)}
                                        title="Delete goal"
                                    >
                                        🗑️
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showFormModal && (
                <GoalFormModal
                    goal={editingGoal}
                    onClose={() => {
                        setShowFormModal(false);
                        setEditingGoal(null);
                    }}
                    onSave={handleSaveGoal}
                />
            )}

            {contributeState && (
                <ContributeModal
                    goal={contributeState.goal}
                    initialAction={contributeState.action}
                    onClose={() => setContributeState(null)}
                    onSubmit={handleContribute}
                />
            )}

            {deleteConfirmId && (
                <ConfirmDialog
                    title="Delete Savings Goal"
                    message="Are you sure you want to delete this savings goal? This action cannot be undone."
                    confirmText="Delete"
                    onConfirm={() => handleDeleteGoal(deleteConfirmId)}
                    onCancel={() => setDeleteConfirmId(null)}
                    danger
                />
            )}
        </div>
    );
};

export default Goals;
