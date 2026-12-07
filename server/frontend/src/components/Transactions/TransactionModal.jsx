import React, { useState, useEffect, useMemo } from 'react';
import { buildCategoryOptions } from '../../utils/categories';
import './Transactions.css';

const TransactionModal = ({
    transaction,
    initialValues = null,
    categories = [],
    budgetedCategories = [],
    onClose,
    onSave,
}) => {
    const getToday = () => new Date().toISOString().split('T')[0];
    const safeCategories = useMemo(
        () => (Array.isArray(categories) ? categories : []),
        [categories]
    );
    const safeBudgeted = useMemo(
        () => (Array.isArray(budgetedCategories) ? budgetedCategories : []),
        [budgetedCategories]
    );

    const [formData, setFormData] = useState({
        amount: '',
        description: '',
        category: '',
        date: getToday(),
    });
    const [showCustomCategory, setShowCustomCategory] = useState(false);
    const [errors, setErrors] = useState({});

    const categoryOptions = useMemo(
        () =>
            buildCategoryOptions({
                budgetedCategories: safeBudgeted,
                existingCategories: safeCategories,
            }),
        [safeBudgeted, safeCategories]
    );

    useEffect(() => {
        const seed = transaction || initialValues;
        if (seed) {
            const cat = seed.category || '';
            setFormData({
                amount: seed.amount || '',
                description: seed.description || '',
                category: cat,
                date: transaction ? seed.date || getToday() : seed.date || getToday(),
            });
            const inPresets = categoryOptions.some(
                (opt) => opt.name.toLowerCase() === cat.trim().toLowerCase()
            );
            setShowCustomCategory(Boolean(cat && !inPresets));
        }
    }, [transaction, initialValues, categoryOptions]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        if (errors[name]) {
            setErrors((prev) => ({ ...prev, [name]: '' }));
        }
    };

    const handleSelectChip = (categoryName) => {
        setShowCustomCategory(false);
        setFormData((prev) => ({ ...prev, category: categoryName }));
        if (errors.category) {
            setErrors((prev) => ({ ...prev, category: '' }));
        }
    };

    const validate = () => {
        const newErrors = {};
        if (!formData.amount || parseFloat(formData.amount) <= 0) {
            newErrors.amount = 'Please enter a valid amount';
        }
        if (!formData.category.trim()) {
            newErrors.category = 'Please pick or enter a category';
        }
        if (!formData.date) {
            newErrors.date = 'Date is required';
        }
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!validate()) return;

        onSave({
            ...formData,
            category: formData.category.trim(),
            amount: parseFloat(formData.amount),
            description: formData.description || 'General',
        });
    };

    return (
        <div className="tx-modal-overlay" onClick={onClose}>
            <div className="tx-modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="tx-modal-header">
                    <h2>{transaction ? 'Edit Transaction' : 'Add Transaction'}</h2>
                    <button type="button" className="tx-modal-close-btn" onClick={onClose}>
                        ×
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="tx-modal-form">
                    <div className="tx-form-group">
                        <label htmlFor="amount">Amount *</label>
                        <input
                            type="number"
                            id="amount"
                            name="amount"
                            value={formData.amount}
                            onChange={handleChange}
                            placeholder="0.00"
                            step="0.01"
                            min="0"
                            className={errors.amount ? 'error' : ''}
                            autoFocus
                            required
                        />
                        {errors.amount && <span className="error-message">{errors.amount}</span>}
                    </div>

                    <div className="tx-form-group">
                        <label htmlFor="description">Description</label>
                        <input
                            type="text"
                            id="description"
                            name="description"
                            value={formData.description}
                            onChange={handleChange}
                            placeholder="What was this for?"
                        />
                    </div>

                    <div className="tx-form-group">
                        <div className="tx-category-label-row">
                            <label htmlFor="category">Category *</label>
                            {safeBudgeted.length > 0 && (
                                <span className="tx-budgeted-legend">
                                    <span className="tx-budgeted-dot" /> Active budget
                                </span>
                            )}
                        </div>

                        <div className="tx-category-chips" role="listbox" aria-label="Categories">
                            {categoryOptions.map((opt) => {
                                const isActive =
                                    !showCustomCategory &&
                                    formData.category.trim().toLowerCase() === opt.name.toLowerCase();
                                return (
                                    <button
                                        key={opt.name}
                                        type="button"
                                        className={`tx-category-chip ${isActive ? 'active' : ''}`}
                                        style={
                                            isActive
                                                ? {
                                                      borderColor: opt.color,
                                                      backgroundColor: opt.bg,
                                                      color: '#fff',
                                                  }
                                                : undefined
                                        }
                                        onClick={() => handleSelectChip(opt.name)}
                                    >
                                        <span aria-hidden="true">{opt.icon}</span>
                                        <span>{opt.name}</span>
                                        {opt.isBudgeted && (
                                            <span
                                                className="tx-budgeted-dot"
                                                title="Matches an active budget"
                                            />
                                        )}
                                    </button>
                                );
                            })}
                            <button
                                type="button"
                                className={`tx-category-chip custom ${showCustomCategory ? 'active' : ''}`}
                                onClick={() => {
                                    setShowCustomCategory(true);
                                    setFormData((prev) => ({ ...prev, category: '' }));
                                }}
                            >
                                + Custom
                            </button>
                        </div>

                        {showCustomCategory && (
                            <input
                                type="text"
                                id="category"
                                name="category"
                                value={formData.category}
                                onChange={handleChange}
                                placeholder="Type custom category name..."
                                className={`tx-custom-category-input ${errors.category ? 'error' : ''}`}
                                autoFocus
                            />
                        )}
                        {errors.category && <span className="error-message">{errors.category}</span>}
                    </div>

                    <div className="tx-form-group">
                        <label htmlFor="date">Date</label>
                        <input
                            type="date"
                            id="date"
                            name="date"
                            value={formData.date}
                            onChange={handleChange}
                            className={errors.date ? 'error' : ''}
                        />
                        {errors.date && <span className="error-message">{errors.date}</span>}
                    </div>

                    <div className="tx-modal-actions">
                        <button type="button" className="tx-cancel-btn" onClick={onClose}>
                            Cancel
                        </button>
                        <button type="submit" className="tx-save-btn">
                            {transaction ? 'Update' : 'Add Transaction'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default TransactionModal;
