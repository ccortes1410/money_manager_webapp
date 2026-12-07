import { Doughnut } from "react-chartjs-2";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCurrency } from "../../../CurrencyContext";

const COLORS = [
    "rgba(75,192,192,1)",
    "rgba(153,102,255,1)",
    "rgba(255,159,64,1)",
    "rgba(255,99,132,1)",
    "rgba(54,162,235,1)",
    "rgba(255,206,86,1)",
    "rgba(243, 0, 41, 1)",
    "rgba(62, 219, 75, 1)",
    "rgba(200, 91, 233, 1)",
];

const CategorySpendingCard = ({ categories = {}, period }) => {
    const navigate = useNavigate();
    const { formatMoney } = useCurrency();

    const categoryList = useMemo(
        () => (Array.isArray(categories?.categories) ? categories.categories : []),
        [categories]
    );
    const grandTotal = categories?.total || 0;
    const transactionTotal = categories?.transaction_total || 0;
    const subscriptionTotal = categories?.subscription_total || 0;
    const hasValidData = categoryList.length > 0;

    const chartData = useMemo(() => {
        if (!hasValidData) {
            return {
                labels: [],
                datasets: [
                    {
                        data: [],
                        backgroundColor: [],
                        borderWidth: 0,
                        hoverOffset: 4,
                    },
                ],
            };
        }

        return {
            labels: categoryList.map((c) => c.category),
            datasets: [
                {
                    data: categoryList.map((c) => c.total),
                    backgroundColor: COLORS.slice(0, categoryList.length),
                    borderWidth: 0,
                    hoverOffset: 6,
                },
            ],
        };
    }, [categoryList, hasValidData]);

    const chartOptions = useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            cutout: "70%",
            onHover: (event, elements) => {
                if (event?.native?.target) {
                    event.native.target.style.cursor = elements.length ? "pointer" : "default";
                }
            },
            onClick: (_event, elements) => {
                if (elements && elements.length > 0) {
                    const idx = elements[0].index;
                    const clicked = categoryList[idx];
                    if (clicked?.category) {
                        navigate(
                            `/transactions?category=${encodeURIComponent(clicked.category)}`
                        );
                    }
                }
            },
            plugins: {
                legend: {
                    display: false,
                },
                tooltip: {
                    callbacks: {
                        label: (context) => {
                            const category = categoryList[context.dataIndex];
                            const percent =
                                grandTotal > 0
                                    ? ((category.total / grandTotal) * 100).toFixed(1)
                                    : 0;
                            return `${formatMoney(category.total, { decimals: 0 })} (${percent}%) — click to filter`;
                        },
                    },
                },
            },
        }),
        [categoryList, grandTotal, navigate, formatMoney]
    );

    const centerTextPlugin = useMemo(
        () => ({
            id: "centerTextCategory",
            afterDraw(chart) {
                const meta = chart.getDatasetMeta(0);
                if (!meta?.data?.length) return;

                const { ctx } = chart;
                const centerX = meta.data[0].x;
                const centerY = meta.data[0].y;

                ctx.save();
                ctx.font = "bold 16px sans-serif";
                ctx.fillStyle = "#fff";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(formatMoney(grandTotal, { decimals: 0 }), centerX, centerY - 5);

                ctx.font = "11px sans-serif";
                ctx.fillStyle = "#888";
                ctx.fillText("Total Spent", centerX, centerY + 15);
                ctx.restore();
            },
        }),
        [grandTotal, formatMoney]
    );

    if (!categoryList.length) {
        return (
            <div className="card-inner">
                <div className="dashboard-card-title-row">
                    <h3>Categories ({period})</h3>
                    <Link to="/transactions" className="dashboard-card-link">
                        Explore →
                    </Link>
                </div>
                <div className="no-data-container">
                    <p className="no-data">No spending data for this period.</p>
                    <Link to="/transactions" className="dashboard-empty-link">
                        + Log expense
                    </Link>
                </div>
            </div>
        );
    }

    const topCategories = categoryList.slice(0, 5);
    const otherCategories = categoryList.slice(5);
    const otherTotal = otherCategories.reduce((sum, c) => sum + c.total, 0);

    return (
        <div className="card-inner">
            <div className="dashboard-card-title-row">
                <h3>Categories ({period})</h3>
                <Link to="/transactions" className="dashboard-card-link">
                    Explore →
                </Link>
            </div>
            <div className="chart-with-legend">
                <div className="chart-container">
                    <Doughnut
                        key={`category-${grandTotal}-${categoryList.length}`}
                        data={chartData}
                        options={chartOptions}
                        plugins={[centerTextPlugin]}
                    />
                </div>

                <div className="custom-legend scrollable">
                    {topCategories.map((cat, index) => {
                        const percent =
                            grandTotal > 0 ? ((cat.total / grandTotal) * 100).toFixed(0) : 0;
                        return (
                            <div
                                key={cat.category}
                                className="legend-item clickable-legend"
                                onClick={() =>
                                    navigate(
                                        `/transactions?category=${encodeURIComponent(cat.category)}`
                                    )
                                }
                                title={`Filter transactions by ${cat.category}`}
                            >
                                <span
                                    className="legend-color"
                                    style={{ backgroundColor: COLORS[index] }}
                                />
                                <div className="legend-text">
                                    <span className="legend-label">{cat.category}</span>
                                    <span className="legend-value">
                                        {formatMoney(cat.total, { decimals: 0 })} · {percent}%
                                    </span>
                                </div>
                            </div>
                        );
                    })}

                    {otherCategories.length > 0 && (
                        <div className="legend-item">
                            <span
                                className="legend-color"
                                style={{ backgroundColor: "#666" }}
                            />
                            <div className="legend-text">
                                <span className="legend-label">
                                    Other ({otherCategories.length})
                                </span>
                                <span className="legend-value">{formatMoney(otherTotal, { decimals: 0 })}</span>
                            </div>
                        </div>
                    )}

                    {/* Summary row */}
                    <div className="legend-item summary">
                        <div className="legend-text">
                            <div className="summary-row">
                                <span className="summary-label">Transactions</span>
                                <span className="summary-value">
                                    {formatMoney(transactionTotal, { decimals: 0 })}
                                </span>
                            </div>
                            <div className="summary-row">
                                <span className="summary-label">Subscriptions</span>
                                <span className="summary-value">
                                    {formatMoney(subscriptionTotal, { decimals: 0 })}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CategorySpendingCard;
