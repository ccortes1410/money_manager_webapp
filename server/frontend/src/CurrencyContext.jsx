import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { AuthContext } from './AuthContext';

export const CURRENCIES = [
    { code: 'USD', symbol: '$', label: 'US Dollar ($)', locale: 'en-US', decimals: 2 },
    { code: 'EUR', symbol: '€', label: 'Euro (€)', locale: 'de-DE', decimals: 2 },
    { code: 'GBP', symbol: '£', label: 'British Pound (£)', locale: 'en-GB', decimals: 2 },
    { code: 'CLP', symbol: 'CLP $', label: 'Chilean Peso (CLP $)', locale: 'es-CL', decimals: 0 },
    { code: 'ARS', symbol: 'ARS $', label: 'Argentine Peso (ARS $)', locale: 'es-AR', decimals: 2 },
    { code: 'BRL', symbol: 'R$', label: 'Brazilian Real (R$)', locale: 'pt-BR', decimals: 2 },
    { code: 'MXN', symbol: 'MX$', label: 'Mexican Peso (MX$)', locale: 'es-MX', decimals: 2 },
];

const CurrencyContext = createContext({
    currencyCode: 'USD',
    currency: CURRENCIES[0],
    setCurrencyCode: () => {},
    formatMoney: (v) => `$${Number(v || 0).toFixed(2)}`,
});

export const CurrencyProvider = ({ children }) => {
    const { user } = useContext(AuthContext);
    const storageKey = user?.id ? `mm_currency_${user.id}` : 'mm_currency';

    const [currencyCode, setCurrencyCodeState] = useState(() => {
        if (typeof window === 'undefined') return 'USD';
        return localStorage.getItem('mm_currency') || 'USD';
    });

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const saved = localStorage.getItem(storageKey) || localStorage.getItem('mm_currency');
        if (saved && CURRENCIES.some((c) => c.code === saved)) {
            setCurrencyCodeState(saved);
        }
    }, [storageKey]);

    const setCurrencyCode = useCallback(
        (nextCode) => {
            if (!CURRENCIES.some((c) => c.code === nextCode)) return;
            setCurrencyCodeState(nextCode);
            if (typeof window !== 'undefined') {
                localStorage.setItem(storageKey, nextCode);
                localStorage.setItem('mm_currency', nextCode);
            }
        },
        [storageKey]
    );

    const currency = useMemo(
        () => CURRENCIES.find((c) => c.code === currencyCode) || CURRENCIES[0],
        [currencyCode]
    );

    const formatMoney = useCallback(
        (value, options = {}) => {
            const num = Number(value || 0);
            const safeNum = Number.isFinite(num) ? num : 0;
            const isNegative = safeNum < 0;
            const absVal = Math.abs(safeNum);
            const decimals =
                options.decimals !== undefined ? options.decimals : currency.decimals;

            let formattedNumber;
            try {
                formattedNumber = absVal.toLocaleString(currency.locale, {
                    minimumFractionDigits: decimals,
                    maximumFractionDigits: decimals,
                });
            } catch (_) {
                formattedNumber = absVal.toFixed(decimals);
            }

            return `${isNegative ? '-' : ''}${currency.symbol}${formattedNumber}`;
        },
        [currency]
    );

    const ctxValue = useMemo(
        () => ({
            currencyCode,
            currency,
            setCurrencyCode,
            formatMoney,
        }),
        [currencyCode, currency, setCurrencyCode, formatMoney]
    );

    return <CurrencyContext.Provider value={ctxValue}>{children}</CurrencyContext.Provider>;
};

export const useCurrency = () => useContext(CurrencyContext);

export default CurrencyContext;
