import { useEffect, useMemo, useState } from "react";
import axiosInstance from "../lib/axios";
import AskBusinessCard from "../Components/AskBusinessCard";
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Trophy,
} from "lucide-react";

const formatCurrency = (value) => {
  const numeric = Number(value);
  return `Rs ${Number.isFinite(numeric) ? numeric.toLocaleString() : "0"}`;
};

const formatAiSummary = (summary) =>
  String(summary || "")
    .replace(/\$\s*/g, "Rs ")
    .replace(/\bUSD\s*/gi, "Rs ")
    .replace(/\bUS\$\s*/gi, "Rs ")
    .replace(/\s{2,}/g, " ")
    .trim();

const formatDate = (dateValue) => {
  if (!dateValue) return "Unknown date";
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

function AIInsightsHistoryPage() {
  const [insights, setInsights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchInsights = async () => {
      try {
        setLoading(true);
        const response = await axiosInstance.get(
          "/dashboard/insights/history?limit=14",
        );
        setInsights(
          Array.isArray(response.data?.insights) ? response.data.insights : [],
        );
        setExpandedId(response.data?.insights?.[0]?.id || null);
      } catch (err) {
        console.error("Failed to load AI insight history:", err);
        setError(
          err?.response?.data?.message || "Unable to load insight history",
        );
      } finally {
        setLoading(false);
      }
    };

    fetchInsights();
  }, []);

  const totalInsights = insights.length;

  const latestInsight = useMemo(() => insights[0] || null, [insights]);

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <AskBusinessCard />

      <section aria-label="Insight history" className="souq-card mb-[15px]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Daily insights</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">The latest 14 AI insights, recommendations and product performance snapshots</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="souq-pill souq-pill-blue">{totalInsights} reports</span>
            <span className="souq-pill souq-pill-gray">Latest: {formatDate(latestInsight?.date)}</span>
            <span className={`souq-pill ${loading ? "souq-pill-amber" : "souq-pill-green"}`}>{loading ? "Loading" : "Ready"}</span>
          </div>
        </div>
      </section>

      {error ? (
        <div className="mb-[15px] rounded-2xl border border-[#F4B9C0] bg-[#FDECEE] px-4 py-3 text-sm text-[#C0243B]">
          {error}
        </div>
      ) : null}

      <div className="space-y-[15px]">
        {loading
          ? Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="souq-card animate-pulse"
              >
                <div className="h-5 w-44 rounded-full bg-slate-200" />
                <div className="mt-4 h-4 w-full rounded-full bg-slate-100" />
                <div className="mt-2 h-4 w-4/5 rounded-full bg-slate-100" />
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="h-24 rounded-lg bg-slate-100" />
                  <div className="h-24 rounded-lg bg-slate-100" />
                  <div className="h-24 rounded-lg bg-slate-100" />
                </div>
              </div>
            ))
          : insights.map((insight) => {
              const expanded = expandedId === insight.id;
              const recommendations = Array.isArray(insight.aiRecommendations)
                ? insight.aiRecommendations
                : [];
              const bestProduct =
                insight?.stats?.overallBestSellingProduct || {};
              const lowSellingProducts = Array.isArray(
                insight?.stats?.lowestSellingProducts,
              )
                ? insight.stats.lowestSellingProducts.slice(0, 3)
                : [];
              const neverSoldProducts = Array.isArray(
                insight?.stats?.productsNeverSold,
              )
                ? insight.stats.productsNeverSold.slice(0, 3)
                : [];

              return (
                <div
                  key={insight.id}
                  className="souq-card !p-0 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : insight.id)}
                    className="flex w-full items-start justify-between gap-4 px-5 py-5 text-left transition hover:bg-slate-50"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-teal-700">
                        <CalendarDays className="h-4 w-4" />
                        {formatDate(insight.date)}
                      </div>
                      <h2 className="mt-2 text-xl font-semibold text-slate-900">
                        Daily Insight
                      </h2>
                      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">
                        {formatAiSummary(insight.aiSummary) ||
                          "No summary available."}
                      </p>
                    </div>

                    <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
                      {expanded ? (
                        <ChevronUp className="h-5 w-5" />
                      ) : (
                        <ChevronDown className="h-5 w-5" />
                      )}
                    </div>
                  </button>

                  {expanded ? (
                    <div className="border-t border-slate-100 px-5 py-5">
                      <div className="grid gap-4 xl:grid-cols-3">
                        <div className="rounded-lg border border-teal-100 bg-gradient-to-br from-teal-50 to-white p-4">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-teal-700">
                            <Trophy className="h-4 w-4" />
                            Best Selling Product
                          </div>
                          <p className="text-lg font-semibold text-slate-900">
                            {bestProduct?.name || "No sales recorded"}
                          </p>
                          <p className="mt-2 text-sm text-slate-600">
                            Units Sold:{" "}
                            {Number(
                              bestProduct?.quantitySold || 0,
                            ).toLocaleString()}
                          </p>
                          <p className="text-sm text-slate-600">
                            Revenue:{" "}
                            {formatCurrency(bestProduct?.revenueGenerated)}
                          </p>
                        </div>

                        <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">
                            <BarChart3 className="h-4 w-4" />
                            AI Summary
                          </div>
                          <p className="text-sm leading-7 text-slate-700">
                            {formatAiSummary(insight.aiSummary) ||
                              "No summary available."}
                          </p>
                        </div>

                        <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">
                            <Sparkles className="h-4 w-4" />
                            Recommendations
                          </div>
                          <ul className="space-y-2">
                            {recommendations.length > 0 ? (
                              recommendations.slice(0, 6).map((item, index) => (
                                <li
                                  key={`${insight.id}-${index}`}
                                  className="rounded-lg border border-teal-100 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm"
                                >
                                  {item}
                                </li>
                              ))
                            ) : (
                              <li className="text-sm text-slate-500">
                                No recommendations available.
                              </li>
                            )}
                          </ul>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        <div className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm">
                          <h3 className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-600">
                            Low Selling Products
                          </h3>
                          <ul className="mt-3 space-y-2">
                            {lowSellingProducts.length > 0 ? (
                              lowSellingProducts.map((product, index) => (
                                <li
                                  key={`${insight.id}-low-${index}`}
                                  className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-slate-700"
                                >
                                  {product?.name || "Unknown Product"} - Units
                                  Sold:{" "}
                                  {Number(
                                    product?.quantitySold || 0,
                                  ).toLocaleString()}
                                </li>
                              ))
                            ) : (
                              <li className="text-sm text-slate-500">
                                No low-selling products found.
                              </li>
                            )}
                          </ul>
                        </div>

                        <div className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm">
                          <h3 className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-600">
                            Never Sold Products
                          </h3>
                          <ul className="mt-3 space-y-2">
                            {neverSoldProducts.length > 0 ? (
                              neverSoldProducts.map((product, index) => (
                                <li
                                  key={`${insight.id}-never-${index}`}
                                  className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-slate-700"
                                >
                                  {product?.name || "Unknown Product"}
                                </li>
                              ))
                            ) : (
                              <li className="text-sm text-slate-500">
                                No never-sold products found.
                              </li>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
      </div>
    </div>
  );
}

export default AIInsightsHistoryPage;
