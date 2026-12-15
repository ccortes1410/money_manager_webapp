
import { Link } from "react-router-dom";
import { useCurrency } from "../../../CurrencyContext";

const IncomeCard = ({ income = {}, period }) => {
    const { formatMoney } = useCurrency();
    const {
        total_income = 0,
        carryover = 0,
        available_funds,
        total_spent = 0,
        remaining = 0,
        cycle_label = '',
    } = income;
    const cardTitle = cycle_label ? `Income (${cycle_label})` : `Income (${period})`;

    const isNegative = remaining < 0;
    const hasCarryover = Math.abs(carryover) >= 0.01;
    const availablePool = Math.max(
        Number(available_funds ?? total_income + carryover),
        Number(total_income),
        0
    );

    // Calculate fill percentage (remaining funds as % of available pool)
    const fillPercent = availablePool > 0
        ? Math.max(0, Math.min(100, (remaining / availablePool) * 100))
        : 0;

    // Calculate spent percentage for the bar
    const spentPercent = availablePool > 0
        ? Math.min(100, (total_spent / availablePool) * 100)
        : 0;

    if (total_income === 0 && !hasCarryover && total_spent === 0) {
        return (
            <div className="card-inner">
                <div className="dashboard-card-title-row">
                    <h3>{cardTitle}</h3>
                    <Link to="/income" className="dashboard-card-link">
                        Details →
                    </Link>
                </div>
                <div className="no-data-container">
                    <p className="no-data">No active income for this cycle.</p>
                    <Link to="/income" className="dashboard-empty-link">
                        + Add income
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="card-inner">
            <div className="dashboard-card-title-row">
                <h3>{cardTitle}</h3>
                <Link to="/income" className="dashboard-card-link">
                    Details →
                </Link>
            </div>
            <div className="dashboard-income-content">
                {/* Top label - Remaining */}
                <div className="dashboard-income-label top">
                    <span className={`amount ${isNegative ? 'negative' : 'positive'}`}>
                        {isNegative ? '-' : ''}{formatMoney(Math.abs(remaining), { decimals: 0 })}
                    </span>
                    <span className="label">{isNegative ? 'Over Budget' : 'Remaining'}</span>
                </div>

                {/*  Vertical Bar */}
                <div className="dashboard-income-bar-container">
                    <div
                        className="dashboard-income-bar-wrapper"
                        title={`${fillPercent.toFixed(1)}% remaining`}
                    >
                        <div className="dashboard-income-tooltip">
                            {fillPercent.toFixed(1)}% remaining
                        </div>
                        <div className="dashboard-income-bar">
                            {/* Remaining funs (green) - fills from bottom */}
                            <div
                                className={`dashboard-income-bar-fill remaining ${isNegative ? 'negative' : ''}`}
                                style={{ height: `${isNegative ? 0 : fillPercent}%`}}
                            />
                            {/* Spent funds (blue) - fills from bottom above remaining */}
                            <div 
                                className="dashboard-income-bar-fill spent"
                                style={{ height: `${Math.min(spentPercent, 100)}%`}}
                            />
                            {/* Overage (red) - shows when over budget */}
                            {isNegative && availablePool > 0 && (
                                <div
                                    className="dashboard-income-bar-fill overage"
                                    style={{ height: `${Math.min(Math.abs((remaining / availablePool) * 100), 30)}%` }}
                                />
                            )}
                        </div>
                    </div>

                    {/* Scale markers */}
                    <div className="dashboard-income-bar-scale">
                        <span>100%</span>
                        <span>50%</span>
                        <span>0%</span>
                    </div>
                </div>

                {/* Bottom labels */}
                <div className="dashboard-income-stats">
                    <div
                        className="dashboard-income-stat"
                        title={
                            hasCarryover
                                ? `Cycle income: ${formatMoney(total_income, { decimals: 0 })} (${carryover >= 0 ? '+' : '-'}${formatMoney(Math.abs(carryover), { decimals: 0 })} carry-over)`
                                : undefined
                        }
                    >
                        <span className="dashboard-stat-color income"></span>
                        <div className="dashboard-stat-text">
                            <span className="dashboard-stat-label">
                                {hasCarryover ? 'Available' : 'Income'}
                            </span>
                            <span className="dashboard-stat-value">
                                {formatMoney(hasCarryover ? total_income + carryover : total_income, { decimals: 0 })}
                            </span>
                        </div>
                    </div>
                    <div className="dashboard-income-stat">
                        <span className="dashboard-stat-color spent"></span>
                        <div className="dashboard-stat-text">
                            <span className="dashboard-stat-label">Spent</span>
                            <span className="dashboard-stat-value">{formatMoney(total_spent, { decimals: 0 })}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default IncomeCard;