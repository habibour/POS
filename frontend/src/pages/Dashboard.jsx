/**
 * Dashboard page — today's sales summary + AI demand forecasting + AI insights chat.
 *
 * AI Demand Forecasting section:
 *   - Cashier selects a product from a dropdown
 *   - Clicks "Forecast" to call predict_reorder on the backend
 *   - GPT-4o-mini analyses the last 30 days of sales and returns a recommendation
 *   - Shows avg daily velocity, days of stock remaining, and the AI narrative
 */

import { useState, useEffect } from "react";
import { dailySummary, getItems, predictReorder, generateItemDescription, createItem } from "../api/frappe";
import AIChat from "../components/AIChat";

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [topItems, setTopItems] = useState([]);
  const [loading, setLoading] = useState(true);

  // Demand forecasting state
  const [allItems, setAllItems] = useState([]);
  const [forecastItem, setForecastItem] = useState("");
  const [forecast, setForecast] = useState(null); // null | predict_reorder response
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState("");

  // Product Description Generator state
  const [newItemName, setNewItemName] = useState("");
  const [genResult, setGenResult] = useState(null); // null | { description, category, tags }
  const [genPrice, setGenPrice] = useState("");
  const [genStock, setGenStock] = useState("");
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState("");
  const [saveLoading, setSaveLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState("");

  useEffect(() => {
    // Load today's summary
    dailySummary()
      .then((data) => {
        setSummary(data.summary || {});
        setTopItems(data.top_items || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));

    // Load item list for the forecast dropdown
    getItems().then(setAllItems).catch(console.error);
  }, []);

  const handleForecast = async () => {
    if (!forecastItem) return;
    setForecastLoading(true);
    setForecastError("");
    setForecast(null);
    try {
      const result = await predictReorder(forecastItem, 30);
      setForecast(result);
    } catch (err) {
      setForecastError(
        err?.response?.data?.message || "Failed to get forecast. Check OpenAI config."
      );
    } finally {
      setForecastLoading(false);
    }
  };

  const handleGenerate = async () => {
    if (!newItemName.trim()) return;
    setGenLoading(true);
    setGenError("");
    setGenResult(null);
    setSaveSuccess("");
    try {
      const result = await generateItemDescription(newItemName.trim());
      setGenResult(result);
    } catch (err) {
      setGenError(err?.response?.data?.message || "Failed to generate. Check OpenAI config.");
    } finally {
      setGenLoading(false);
    }
  };

  const handleSaveItem = async () => {
    if (!genResult || !genPrice) {
      alert("Enter a price before adding to catalog.");
      return;
    }
    setSaveLoading(true);
    try {
      await createItem(genResult.item_name, genResult.category, parseFloat(genPrice), genResult.description, genStock || 0);
      setSaveSuccess(`"${genResult.item_name}" added to catalog!`);
      setNewItemName("");
      setGenResult(null);
      setGenPrice("");
      setGenStock("");
      getItems().then(setAllItems).catch(console.error);
    } catch (err) {
      alert("Failed to save item: " + (err?.response?.data?.message || err.message));
    } finally {
      setSaveLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border" />
      </div>
    );
  }

  return (
    <div className="container py-4">
      <h4 className="mb-4">
        <i className="bi bi-bar-chart-line me-2" />
        Today's Dashboard
      </h4>

      {/* KPI cards */}
      <div className="row g-3 mb-4">
        <div className="col-md-3">
          <div className="card text-center shadow-sm border-0 bg-success text-white">
            <div className="card-body">
              <div className="fs-2 fw-bold">৳{(summary?.total_revenue || 0).toLocaleString()}</div>
              <div className="small">Revenue</div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card text-center shadow-sm border-0 bg-primary text-white">
            <div className="card-body">
              <div className="fs-2 fw-bold">{summary?.total_orders || 0}</div>
              <div className="small">Orders</div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card text-center shadow-sm border-0 bg-dark text-white">
            <div className="card-body">
              <div className="fs-2 fw-bold">{summary?.unique_customers || 0}</div>
              <div className="small">Customers</div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card text-center shadow-sm border-0 bg-warning">
            <div className="card-body">
              <div className="fs-2 fw-bold">৳{(summary?.total_discounts || 0).toLocaleString()}</div>
              <div className="small">Discounts Given</div>
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3 mb-3">
        {/* Top items */}
        <div className="col-md-6">
          <div className="card shadow-sm">
            <div className="card-header fw-semibold">
              <i className="bi bi-trophy me-2" />
              Top Items Today
            </div>
            <div className="card-body p-0">
              {topItems.length === 0 ? (
                <p className="text-muted text-center py-4">No sales yet today.</p>
              ) : (
                <table className="table table-hover mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Item</th>
                      <th className="text-center">Qty</th>
                      <th className="text-end">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topItems.map((item, i) => (
                      <tr key={i}>
                        <td>{item.item_name}</td>
                        <td className="text-center">{item.total_qty}</td>
                        <td className="text-end">৳{(item.total_revenue || 0).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* AI Chat */}
        <div className="col-md-6">
          <AIChat />
        </div>
      </div>

      {/* ── AI Demand Forecasting ─────────────────────────────────────────── */}
      <div className="card shadow-sm">
        <div className="card-header fw-semibold">
          <i className="bi bi-graph-up-arrow me-2 text-primary" />
          AI Demand Forecast
          <span className="badge bg-primary ms-2 fw-normal">GPT-4o-mini</span>
        </div>
        <div className="card-body">
          <p className="text-muted small mb-3">
            Select a product to analyse the last 30 days of sales and get a
            reorder recommendation powered by GPT-4o-mini.
          </p>

          {/* Item selector + trigger */}
          <div className="d-flex gap-2 mb-3">
            <select
              className="form-select"
              value={forecastItem}
              onChange={(e) => { setForecastItem(e.target.value); setForecast(null); }}
            >
              <option value="">— Select a product —</option>
              {allItems.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.item_name}
                </option>
              ))}
            </select>
            <button
              className="btn btn-primary px-4"
              onClick={handleForecast}
              disabled={!forecastItem || forecastLoading}
            >
              {forecastLoading ? (
                <span className="spinner-border spinner-border-sm" />
              ) : (
                <>
                  <i className="bi bi-cpu me-1" />
                  Forecast
                </>
              )}
            </button>
          </div>

          {/* Error */}
          {forecastError && (
            <div className="alert alert-danger py-2 small">{forecastError}</div>
          )}

          {/* Results */}
          {forecast && (
            <div>
              {/* Quick stats */}
              <div className="row g-2 mb-3">
                <div className="col-4">
                  <div className="border rounded p-2 text-center">
                    <div className="fs-4 fw-bold text-primary">{forecast.current_stock}</div>
                    <div className="small text-muted">Stock now</div>
                  </div>
                </div>
                <div className="col-4">
                  <div className="border rounded p-2 text-center">
                    <div className="fs-4 fw-bold text-warning">{forecast.avg_daily_units}</div>
                    <div className="small text-muted">Avg/day (30d)</div>
                  </div>
                </div>
                <div className="col-4">
                  <div className={`border rounded p-2 text-center ${forecast.days_remaining !== null && forecast.days_remaining <= 7 ? "bg-danger text-white" : ""}`}>
                    <div className="fs-4 fw-bold">
                      {forecast.days_remaining !== null ? `${forecast.days_remaining}d` : "∞"}
                    </div>
                    <div className="small">Days left</div>
                  </div>
                </div>
              </div>

              {/* AI recommendation */}
              <div className="alert alert-primary mb-0">
                <div className="fw-semibold mb-1">
                  <i className="bi bi-stars me-1" />
                  AI Recommendation
                </div>
                <p className="mb-0 small" style={{ lineHeight: 1.6 }}>
                  {forecast.recommendation}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── AI Product Description Generator ─────────────────────────────── */}
      <div className="card shadow-sm mt-3">
        <div className="card-header fw-semibold">
          <i className="bi bi-magic me-2 text-primary" />
          AI Product Description Generator
          <span className="badge bg-primary ms-2 fw-normal">GPT-4o-mini</span>
        </div>
        <div className="card-body">
          <p className="text-muted small mb-3">
            Type just the product name — GPT writes the description, suggests a
            category, and generates search tags. Review, set a price, and add
            it to the catalog.
          </p>

          <div className="d-flex gap-2 mb-3">
            <input
              className="form-control"
              placeholder="Product name, e.g. 'Red Cotton Shirt'"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleGenerate()}
            />
            <button
              className="btn btn-primary px-4"
              onClick={handleGenerate}
              disabled={!newItemName.trim() || genLoading}
            >
              {genLoading ? (
                <span className="spinner-border spinner-border-sm" />
              ) : (
                <>
                  <i className="bi bi-stars me-1" />
                  Generate
                </>
              )}
            </button>
          </div>

          {genError && <div className="alert alert-danger py-2 small">{genError}</div>}
          {saveSuccess && <div className="alert alert-success py-2 small">{saveSuccess}</div>}

          {genResult && (
            <div className="border rounded p-3">
              <div className="mb-2">
                <label className="form-label small fw-semibold mb-1">Description</label>
                <textarea
                  className="form-control form-control-sm"
                  rows={2}
                  value={genResult.description}
                  onChange={(e) => setGenResult({ ...genResult, description: e.target.value })}
                />
              </div>

              <div className="row g-2 mb-2">
                <div className="col-4">
                  <label className="form-label small fw-semibold mb-1">Category</label>
                  <input
                    className="form-control form-control-sm"
                    value={genResult.category}
                    onChange={(e) => setGenResult({ ...genResult, category: e.target.value })}
                  />
                </div>
                <div className="col-4">
                  <label className="form-label small fw-semibold mb-1">Price (৳)</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={genPrice}
                    onChange={(e) => setGenPrice(e.target.value)}
                  />
                </div>
                <div className="col-4">
                  <label className="form-label small fw-semibold mb-1">Stock Qty</label>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={genStock}
                    onChange={(e) => setGenStock(e.target.value)}
                  />
                </div>
              </div>

              {genResult.tags?.length > 0 && (
                <div className="mb-3">
                  {genResult.tags.map((tag, i) => (
                    <span key={i} className="badge bg-light text-dark border me-1">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <button
                className="btn btn-success btn-sm"
                onClick={handleSaveItem}
                disabled={saveLoading || !genPrice}
              >
                {saveLoading ? (
                  <span className="spinner-border spinner-border-sm me-2" />
                ) : (
                  <i className="bi bi-plus-circle me-1" />
                )}
                Add to Catalog
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
