const { DataTypes } = require('sequelize');
const sequelize = require('./db');

const SavingsGoal = sequelize.define('SavingsGoal', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(120), allowNull: false },
    target_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    current_amount: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    target_date: { type: DataTypes.DATEONLY, allowNull: true },
    icon: { type: DataTypes.STRING(16), defaultValue: '🎯' },
    color: { type: DataTypes.STRING(20), defaultValue: '#22c55e' },
    notes: { type: DataTypes.STRING(255), defaultValue: '' },
    is_completed: { type: DataTypes.BOOLEAN, defaultValue: false },
    created_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, {
    tableName: 'djangoapp_savingsgoal',
    timestamps: false,
});

module.exports = SavingsGoal;
