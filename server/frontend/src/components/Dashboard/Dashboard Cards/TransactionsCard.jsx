import { Bar } from "react-chartjs-2";
import { Link } from "react-router-dom";
import { useCurrency } from "../../../CurrencyContext";
import './TransactionsCard.css'

const TransactionsCard = ({ transactions, period }) => {
    const { currency, formatMoney } = useCurrency();
    if (!transactions.length) {
        return (
            <div className="card-inner">
                <div className="dashboard-card-title-row">
                    <h3>Transactions ({period})</h3>
                    <Link to="/transactions" className="dashboard-card-link">
                        View all →
                    </Link>
                </div>
                <div className="no-data-container">
                    <p className="no-data">No transactions for this period.</p>
                    <Link to="/transactions" className="dashboard-empty-link">
                        + Log expense
                    </Link>
                </div>
            </div>
        );
    }

    const chartData = {
        labels: transactions.map((t) => t.label),
        datasets: [
            {
                label: "Spending",
                data: transactions.map((t) => t.total),
                backgroundColor: "#2f80ed",
                borderRadius: 4,
            },
        ],
    };

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
        legend: {
            display: false,
        },
        tooltip: {
            callbacks: {
            label: (context) => formatMoney(context.raw),
            },
        },
        },
        scales: {
        x: {
            grid: {
            display: false,
            },
            ticks: {
            color: "#888",
            // Show fewer labels for monthly view
            maxTicksLimit: period === "monthly" ? 10 : undefined,
            },
        },
        y: {
            grid: {
            color: "#333",
            },
            ticks: {
            color: "#888",
            callback: (value) => `${currency.symbol}${value}`,
            },
        },
        },
    };
    // };

    // const chartData = getChartData();

    return (
        <div className="card-inner">
            <div className="dashboard-card-title-row">
                <h3>Transactions ({period})</h3>
                <Link to="/transactions" className="dashboard-card-link">
                    View all →
                </Link>
            </div>
            <div className="chart-container">
                <Bar data={chartData} options={chartOptions}/>
            </div>
        </div>
    )
};

export default TransactionsCard;