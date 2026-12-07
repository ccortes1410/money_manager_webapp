import React from 'react';
import { Link } from 'react-router-dom';
import { useCurrency } from '../../../CurrencyContext';
import { CategoryBadge } from '../../../utils/categories';

const getDueLabel = (daysUntil) => {
    if (daysUntil === 0) return { text: 'Due today', cls: 'urgent' };
    if (daysUntil === 1) return { text: 'Tomorrow', cls: 'soon' };
    return { text: `In ${daysUntil}d`, cls: 'normal' };
};

const RecentActivityCard = ({ activity = {} }) => {
    const { formatMoney } = useCurrency();
    const recentTransactions = activity?.recent_transactions || [];
    const upcomingRenewals = activity?.upcoming_renewals || [];

    return (
        <div className="dashboard-recent-panel">
            {/* Left: Latest Transactions */}
            <div className="dashboard-card activity-subcard">
                <div className="dashboard-card-title-row">
                    <h3>Recent Transactions</h3>
                    <Link to="/transactions" className="dashboard-card-link">
                        View all →
                    </Link>
                </div>

                {recentTransactions.length === 0 ? (
                    <div className="activity-empty">
                        <span>💸</span>
                        <p>No transactions recorded yet.</p>
                        <Link to="/transactions" className="dashboard-empty-link">
                            + Log an expense
                        </Link>
                    </div>
                ) : (
                    <ul className="activity-list">
                        {recentTransactions.map((tx) => (
                            <li key={tx.id} className="activity-row">
                                <div className="activity-row-left">
                                    <span className="activity-primary">{tx.description}</span>
                                    <div className="activity-meta-line">
                                        <span className="activity-date">{tx.date}</span>
                                        <CategoryBadge category={tx.category} />
                                    </div>
                                </div>
                                <span className="activity-amount expense">
                                    -{formatMoney(tx.amount)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* Right: Upcoming Subscription Renewals */}
            <div className="dashboard-card activity-subcard renewals">
                <div className="dashboard-card-title-row">
                    <h3>Upcoming Bills (7 Days)</h3>
                    <Link to="/subscriptions" className="dashboard-card-link">
                        Manage →
                    </Link>
                </div>

                {upcomingRenewals.length === 0 ? (
                    <div className="activity-empty">
                        <span>✨</span>
                        <p>No subscription renewals due in the next 7 days.</p>
                        <Link to="/subscriptions" className="dashboard-empty-link">
                            View subscriptions →
                        </Link>
                    </div>
                ) : (
                    <ul className="activity-list">
                        {upcomingRenewals.map((sub) => {
                            const badge = getDueLabel(sub.days_until);
                            return (
                                <li key={sub.id} className="activity-row">
                                    <div className="activity-row-left">
                                        <div className="activity-title-with-pill">
                                            <span className="activity-primary">{sub.name}</span>
                                            <span className={`renewal-due-pill ${badge.cls}`}>
                                                {badge.text}
                                            </span>
                                        </div>
                                        <div className="activity-meta-line">
                                            <span className="activity-date">
                                                {sub.next_due} • {sub.billing_cycle}
                                            </span>
                                            <CategoryBadge category={sub.category} />
                                        </div>
                                    </div>
                                    <span className="activity-amount">
                                        {formatMoney(sub.amount)}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
};

export default RecentActivityCard;
