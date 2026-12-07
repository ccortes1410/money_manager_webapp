import React from 'react';

export const DEFAULT_CATEGORIES = [
    { name: 'Food & Dining', aliases: ['food', 'dining', 'restaurants', 'restaurant'], icon: '🍔', color: '#f97316', bg: 'rgba(249, 115, 22, 0.14)', border: 'rgba(249, 115, 22, 0.35)' },
    { name: 'Groceries', aliases: ['grocery', 'supermarket'], icon: '🛒', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.14)', border: 'rgba(34, 197, 94, 0.35)' },
    { name: 'Transportation', aliases: ['transport', 'gas', 'transit', 'uber', 'car'], icon: '🚗', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.14)', border: 'rgba(59, 130, 246, 0.35)' },
    { name: 'Housing', aliases: ['rent', 'mortgage', 'home'], icon: '🏠', color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.14)', border: 'rgba(139, 92, 246, 0.35)' },
    { name: 'Utilities', aliases: ['electricity', 'water', 'internet', 'phone', 'bills'], icon: '⚡', color: '#eab308', bg: 'rgba(234, 179, 8, 0.14)', border: 'rgba(234, 179, 8, 0.35)' },
    { name: 'Entertainment', aliases: ['movies', 'games', 'streaming', 'music'], icon: '🎬', color: '#ec4899', bg: 'rgba(236, 72, 153, 0.14)', border: 'rgba(236, 72, 153, 0.35)' },
    { name: 'Shopping', aliases: ['clothes', 'electronics', 'amazon'], icon: '🛍️', color: '#a855f7', bg: 'rgba(168, 85, 247, 0.14)', border: 'rgba(168, 85, 247, 0.35)' },
    { name: 'Health', aliases: ['healthcare', 'medical', 'pharmacy', 'fitness', 'gym'], icon: '💊', color: '#14b8a6', bg: 'rgba(20, 184, 166, 0.14)', border: 'rgba(20, 184, 166, 0.35)' },
    { name: 'Travel', aliases: ['flights', 'hotel', 'vacation'], icon: '✈️', color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.14)', border: 'rgba(6, 182, 212, 0.35)' },
    { name: 'Education', aliases: ['books', 'courses', 'tuition'], icon: '📚', color: '#6366f1', bg: 'rgba(99, 102, 241, 0.14)', border: 'rgba(99, 102, 241, 0.35)' },
    { name: 'Other', aliases: ['general', 'misc', 'miscellaneous', 'uncategorized'], icon: '📦', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.14)', border: 'rgba(156, 163, 175, 0.35)' },
];

const FALLBACK_PALETTE = [
    { icon: '🏷️', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.35)' },
    { icon: '🏷️', color: '#fb7185', bg: 'rgba(251, 113, 133, 0.14)', border: 'rgba(251, 113, 133, 0.35)' },
    { icon: '🏷️', color: '#34d399', bg: 'rgba(52, 211, 153, 0.14)', border: 'rgba(52, 211, 153, 0.35)' },
    { icon: '🏷️', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)', border: 'rgba(251, 191, 36, 0.35)' },
    { icon: '🏷️', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.14)', border: 'rgba(192, 132, 252, 0.35)' },
];

export function getCategoryMeta(categoryName) {
    const raw = (categoryName || 'Uncategorized').trim();
    const normalized = raw.toLowerCase();

    const exactOrAlias = DEFAULT_CATEGORIES.find(
        (c) =>
            c.name.toLowerCase() === normalized ||
            c.aliases.includes(normalized)
    );
    if (exactOrAlias) {
        return {
            label: raw,
            icon: exactOrAlias.icon,
            color: exactOrAlias.color,
            bg: exactOrAlias.bg,
            border: exactOrAlias.border,
        };
    }

    const partial = DEFAULT_CATEGORIES.find(
        (c) =>
            normalized.includes(c.name.toLowerCase()) ||
            c.aliases.some((a) => normalized.includes(a))
    );
    if (partial) {
        return {
            label: raw,
            icon: partial.icon,
            color: partial.color,
            bg: partial.bg,
            border: partial.border,
        };
    }

    let hash = 0;
    for (let i = 0; i < normalized.length; i += 1) {
        hash = (hash * 31 + normalized.charCodeAt(i)) % 997;
    }
    const fallback = FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
    return {
        label: raw,
        ...fallback,
    };
}

/**
 * Merges active budget categories, existing user categories, and default presets
 * without case-insensitive duplicates, flagging budgeted categories first.
 */
export function buildCategoryOptions({ budgetedCategories = [], existingCategories = [] } = {}) {
    const seen = new Set();
    const options = [];

    const addOption = (name, isBudgeted = false) => {
        const clean = (name || '').trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        const meta = getCategoryMeta(clean);
        options.push({
            name: clean,
            isBudgeted,
            ...meta,
        });
    };

    budgetedCategories.forEach((c) => addOption(c, true));
    existingCategories.forEach((c) => addOption(c, false));
    DEFAULT_CATEGORIES.forEach((c) => addOption(c.name, false));

    return options;
}

export const CategoryBadge = ({ category, className = '' }) => {
    const meta = getCategoryMeta(category);
    return (
        <span
            className={`mm-category-badge ${className}`.trim()}
            style={{
                color: meta.color,
                backgroundColor: meta.bg,
                border: `1px solid ${meta.border}`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.22rem 0.6rem',
                borderRadius: '999px',
                fontSize: '0.78rem',
                fontWeight: 600,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
            }}
        >
            <span aria-hidden="true">{meta.icon}</span>
            <span>{meta.label}</span>
        </span>
    );
};
