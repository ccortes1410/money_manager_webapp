import React, { useContext } from 'react';
import { useLocation, useNavigate, NavLink } from 'react-router-dom';
import { AuthContext } from '../../AuthContext';
import { useToast } from '../Toast/ToastContext';
import NotificationBell from '../Notifications/NotificationBell';
import "../Sidebar/Sidebar.css";

import budgetIcon from '../assets/budget.png';
import bankIcon from '../assets/bank.png';
import detailIcon from '../assets/detail.png';
import logoutIcon from '../assets/salida.png';
import homeIcon from '../assets/home.png';
import subscriptionIcon from '../assets/subscription.png';
import friendIcon from '../assets/friend.png';
import incomeIcon from '../assets/income.png';
import sharedBudgetIcon from '../assets/sharedBudget.png';

const Sidebar = ({ collapsed, onToggle }) => {
    const { user, logout: authLogout } = useContext(AuthContext);
    const location = useLocation();
    const navigate = useNavigate();
    const toast = useToast();

    const navItems = [
        { path: "/dashboard", label: "Dashboard", icon: homeIcon },
        { path: "/transactions", label: "Transactions", icon: detailIcon },
        { path: "/budgets", label: "Budgets", icon: budgetIcon },
        { path: "/goals", label: "Savings Goals", icon: bankIcon },
        { path: "/subscriptions", label: "Subscriptions", icon: subscriptionIcon },
        { path: "/income", label: "Income", icon: incomeIcon},
        { path: "/friends", label: "Friends", icon: friendIcon},
        { path: "/shared-budgets", label: "Shared Budgets", icon: sharedBudgetIcon}
    ];

    const isActive = (path) => {
        return location.pathname === path || location.pathname.startsWith(`${path}/`);
    };

    const handleLogout = async (e) => {
        e.preventDefault();
        const username = user ? user.username : "";
        await authLogout();
        toast.info(`Logged out ${username}`);
        navigate("/login");
    };

    if (!user) return null;

    const handleNavClick = () => {
        if (typeof window !== "undefined" && window.innerWidth <= 768 && !collapsed) {
            onToggle();
        }
    };

    return (
        <>
            {collapsed && (
                <button
                    className="mobile-menu-btn"
                    onClick={onToggle}
                    aria-label="Open navigation menu"
                >
                    ☰
                </button>
            )}
            <div className="mobile-notification-anchor">
                <NotificationBell collapsed={collapsed} onNavigate={handleNavClick} />
            </div>
            {!collapsed && (
                <div className="sidebar-backdrop" onClick={onToggle} />
            )}

            <aside className={`sidebar ${collapsed ? "collapsed" : "open"}`}>
                {/* Collapse Toggle Button */}
                <div className="sidebar-top">
                    <button
                    className="collapse-btn"
                    onClick={onToggle}
                    aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                >
                    {collapsed ? '>' : '<'}
                </button>
                </div>
                {/* Logo / Header */}
                <div className="sidebar-header-row">
                    <NavLink to="/" className="sidebar-header" onClick={handleNavClick}>
                        <div className="sidebar-logo">
                            <div className="sidebar-logo-icon">💰</div>
                            <span className="sidebar-logo-text">Money Manager</span>
                        </div>
                    </NavLink>
                    <div className="desktop-notification-anchor">
                        <NotificationBell collapsed={collapsed} onNavigate={handleNavClick} />
                    </div>
                </div>

                {/* Main Navigation */}
                
                <ul className="nav-links">
                    {navItems.map((item) => (
                        <li
                            key={item.path}
                            className="nav-item"
                            data-tooltip={item.label}
                        >
                            <NavLink
                                to={item.path}
                                className={`nav-link ${isActive(item.path) ? "active" : ""}`}
                                onClick={handleNavClick}
                            >
                                <span className="nav-icon">
                                    <img src={item.icon} alt={item.label} className="img_icon" />
                                </span>
                                <span className="nav-text">{item.label}</span>
                            </NavLink>
                        </li>
                    ))}
                </ul>
                
                {/* User Section -> Settings Link */}
                {user && (
                    <NavLink
                        to="/settings"
                        className={`sidebar-user ${isActive("/settings") ? "active" : ""}`}
                        onClick={handleNavClick}
                        title="Account Settings"
                    >
                        <div className="user-avatar">
                            {user.username?.charAt(0).toUpperCase() || "U"}
                        </div>
                        <div className="user-info">
                            <span className="user-name">{user.username}</span>
                            <span className="user-email">{user.email || "Settings"}</span>
                        </div>
                        <span className="user-settings-gear" aria-hidden="true">⚙️</span>
                    </NavLink>
                )}

                {/* Logout */}
                <ul className="nav-links logout">
                    <li className="nav-item" data-tooltip="Logout">
                        <NavLink
                            to="/"
                            className="nav-link"
                            onClick={handleLogout}
                        >
                            <span className="nav-icon">
                                <img src={logoutIcon} alt="Logout" className="img_icon" />
                            </span>
                            <span className="nav-text">Logout</span>
                        </NavLink>
                    </li>
                </ul>
            </aside>
        </>
    );
};

export default Sidebar;