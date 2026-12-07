import React from 'react';
import './Skeleton.css';

export const SkeletonBlock = ({ width = '100%', height = '16px', radius = '8px', className = '' }) => (
    <div
        className={`mm-skeleton ${className}`.trim()}
        style={{ width, height, borderRadius: radius }}
        aria-hidden="true"
    />
);

export const SkeletonDashboard = () => (
    <div className="mm-skeleton-dashboard" aria-label="Loading dashboard">
        <div className="mm-skeleton-grid">
            {[1, 2, 3, 4].map((n) => (
                <div key={n} className="mm-skeleton-card">
                    <SkeletonBlock width="42%" height="18px" />
                    <SkeletonBlock width="100%" height="175px" radius="12px" />
                </div>
            ))}
        </div>
        <div className="mm-skeleton-sidebar-card">
            <SkeletonBlock width="55%" height="18px" />
            <SkeletonBlock width="65%" height="28px" />
            <SkeletonBlock width="48px" height="210px" radius="14px" className="mm-skeleton-centered" />
            <SkeletonBlock width="80%" height="16px" />
        </div>
    </div>
);

export const SkeletonTable = ({ rows = 6 }) => (
    <div className="mm-skeleton-table" aria-label="Loading records">
        {Array.from({ length: rows }).map((_, idx) => (
            <div key={idx} className="mm-skeleton-row">
                <SkeletonBlock width="18px" height="18px" radius="4px" />
                <SkeletonBlock width="95px" height="15px" />
                <SkeletonBlock width="38%" height="15px" />
                <SkeletonBlock width="110px" height="24px" radius="999px" />
                <SkeletonBlock width="80px" height="15px" className="mm-skeleton-right" />
            </div>
        ))}
    </div>
);

export const SkeletonCards = ({ count = 3 }) => (
    <div className="mm-skeleton-cards-list" aria-label="Loading items">
        {Array.from({ length: count }).map((_, idx) => (
            <div key={idx} className="mm-skeleton-item-card">
                <div className="mm-skeleton-item-top">
                    <SkeletonBlock width="140px" height="20px" />
                    <SkeletonBlock width="75px" height="20px" radius="999px" />
                </div>
                <SkeletonBlock width="60%" height="14px" />
                <SkeletonBlock width="100%" height="10px" radius="999px" />
            </div>
        ))}
    </div>
);
