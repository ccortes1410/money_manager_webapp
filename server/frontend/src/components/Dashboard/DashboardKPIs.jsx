import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCurrency } from '../../CurrencyContext';
import { getCategoryMeta } from '../../utils/categories';

const DashboardKPIs = ({ kpis = {}, comparison = {}, income = {} }) => {
    const navigate = useNavigate();
    const { formatMoney } = useCurrency();

    const periodSpent = Number(kpis.period_spent ?? 0);
    const totalIncome = Number(income.total_income ?? 0);
    const carryover = Number(kpis.carryover ?? income.carryover ?? 0);
    const incomeSpent = Number(kpis.income_spent ?? income.total_spent ?? periodSpent);
    const netCashFlow = Number(
        kpis.net_cash_flow ?? income.remaining ?? totalIncome + carryover - incomeSpent
    );
    const hasCarryover = Math.abs(carryover) >= 0.01;
    const cycleLabel = kpis.cycle_label || income.cycle_label || '';
    const savingsRate = kpis.savings_rate;
    const dailyAvg = Number(kpis.daily_average_spend ?? 0);
    const topCategory = kpis.top_category;

    const deltaPct = comparison?.delta_percent;
    const compareLabel = comparison?.label;
    const hasTrend = deltaPct !== null && deltaPct !== undefined && Boolean(compareLabel);
    const isSpendDown = hasTrend && deltaPct <= 0;

    const topMeta = topCategory ? getCategoryMeta(topCategory.category) : null;

    return (
        <div className="dashboard-kpi-strip">
            {/* 1. Period Spending + Trend */}
            <div className="dashboard-kpi-card">
                <div className="kpi-top-row">
                    <span className="kpi-label">Period Spending</span>
                    {hasTrend && (
                        <span
                            className={`kpi-trend-pill ${
                                deltaPct === 0 ? 'neutral' : isSpendDown ? 'good' : 'warn'
                            }`}
                            title={
                                comparison.previous_spent !== null
                                    ? `Prior period: ${formatMoney(comparison.previous_spent)}`
                                    : ''
                            }
                        >
                            {deltaPct > 0 ? '↑' : deltaPct < 0 ? '↓' : '•'}{' '}
                            {Math.abs(deltaPct).toFixed(1)}%
                        </span>
                    )}
                </div>
                <div className="kpi-value">{formatMoney(periodSpent)}</div>
                <div className="kpi-subtext">
                    {hasTrend
                        ? `${compareLabel} • Avg ${formatMoney(dailyAvg)}/day`
                        : `Avg ${formatMoney(dailyAvg)}/day`}
                </div>
            </div>

            {/* 2. Remaining Balance / Net Cash Flow */}
            <div className="dashboard-kpi-card">
                <div className="kpi-top-row">
                    <span className="kpi-label">
                        Remaining{cycleLabel ? ` (${cycleLabel})` : ''}
                    </span>
                    <span className={`kpi-dot ${netCashFlow >= 0 ? 'positive' : 'negative'}`} />
                </div>
                <div className={`kpi-value ${netCashFlow >= 0 ? 'positive' : 'negative'}`}>
                    {netCashFlow < 0 ? '-' : ''}{formatMoney(Math.abs(netCashFlow))}
                </div>
                <div className="kpi-subtext">
                    Income {formatMoney(totalIncome)}
                    {hasCarryover
                        ? carryover > 0
                            ? ` + ${formatMoney(carryover)} carry-over`
                            : ` − ${formatMoney(Math.abs(carryover))} prior`
                        : ''}
                    {' '}− Spent {formatMoney(incomeSpent)}
                </div>
            </div>

            {/* 3. Savings Rate */}
            <div className="dashboard-kpi-card">
                <div className="kpi-top-row">
                    <span className="kpi-label">Savings Rate</span>
                    <Link to="/income" className="kpi-mini-link">
                        Income →
                    </Link>
                </div>
                {savingsRate !== null && savingsRate !== undefined ? (
                    <>
                        <div className={`kpi-value ${savingsRate >= 0 ? 'positive' : 'negative'}`}>
                            {savingsRate.toFixed(1)}%
                        </div>
                        <div className="kpi-mini-bar">
                            <div
                                className={`kpi-mini-bar-fill ${savingsRate < 0 ? 'negative' : ''}`}
                                style={{
                                    width: `${Math.max(0, Math.min(100, Math.abs(savingsRate)))}%`,
                                }}
                            />
                        </div>
                    </>
                ) : (
                    <>
                        <div className="kpi-value muted">—</div>
                        <div className="kpi-subtext">
                            <Link to="/income" className="kpi-cta-inline">
                                + Add income
                            </Link>{' '}
                            to track savings rate
                        </div>
                    </>
                )}
            </div>

            {/* 4. Top Spending Category */}
            <div
                className={`dashboard-kpi-card ${topCategory ? 'clickable' : ''}`}
                onClick={() => {
                    if (topCategory?.category) {
                        navigate(
                            `/transactions?category=${encodeURIComponent(topCategory.category)}`
                        );
                    }
                }}
                role={topCategory ? 'button' : undefined}
                tabIndex={topCategory ? 0 : undefined}
                onKeyDown={(e) => {
                    if (topCategory?.category && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        navigate(
                            `/transactions?category=${encodeURIComponent(topCategory.category)}`
                        );
                    }
                }}
            >
                <div className="kpi-top-row">
                    <span className="kpi-label">Top Category</span>
                    {topCategory && <span className="kpi-mini-hint">Filter →</span>}
                </div>
                {topCategory && topMeta ? (
                    <>
                        <div className="kpi-value kpi-category-name">
                            <span aria-hidden="true">{topMeta.icon}</span>
                            <span>{topCategory.category}</span>
                        </div>
                        <div className="kpi-subtext">
                            {formatMoney(topCategory.total)} ({topCategory.percentage}% of spend)
                        </div>
                    </>
                ) : (
                    <>
                        <div className="kpi-value muted">No spend yet</div>
                        <div className="kpi-subtext">Log an expense to see insights</div>
                    </>
                )}
            </div>
        </div>
    );
};

export default DashboardKPIs;
