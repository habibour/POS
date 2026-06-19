/**
 * Orders page — paginated order history with a return/cancel flow.
 *
 * Cancel button only shows for "Paid" orders and calls cancel_order,
 * which runs POSOrder.on_cancel() on the backend and restores stock
 * for every line item (variant-aware).
 */

import { useState, useEffect, useCallback } from "react";
import { getOrders, getOrderDetail, cancelOrder } from "../api/frappe";

const PAGE_SIZE = 10;

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState(null); // null | order detail object
  const [detailLoading, setDetailLoading] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getOrders(statusFilter, PAGE_SIZE, page * PAGE_SIZE);
      setOrders(data.orders || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error("Failed to load orders:", err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const openDetail = async (orderId) => {
    setDetailLoading(true);
    try {
      const data = await getOrderDetail(orderId);
      setDetail(data);
    } catch (err) {
      alert("Failed to load order: " + (err?.response?.data?.message || err.message));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCancel = async (orderId) => {
    if (!window.confirm(`Cancel order ${orderId}? Stock will be restored.`)) return;
    setCancelLoading(true);
    try {
      await cancelOrder(orderId);
      setDetail(null);
      fetchOrders();
    } catch (err) {
      alert("Cancel failed: " + (err?.response?.data?.message || err.message));
    } finally {
      setCancelLoading(false);
    }
  };

  const statusBadge = (status) => {
    const cls = status === "Paid" ? "bg-success" : status === "Cancelled" ? "bg-danger" : "bg-secondary";
    return <span className={`badge ${cls}`}>{status}</span>;
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <h4 className="mb-0">
          <i className="bi bi-receipt me-2" />
          Order History
        </h4>
        <select
          className="form-select w-auto"
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
        >
          <option value="">All statuses</option>
          <option value="Paid">Paid</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Draft">Draft</option>
        </select>
      </div>

      <div className="card shadow-sm">
        <div className="card-body p-0">
          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border" />
            </div>
          ) : orders.length === 0 ? (
            <p className="text-muted text-center py-4 mb-0">No orders found.</p>
          ) : (
            <table className="table table-hover mb-0">
              <thead className="table-light">
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th className="text-end">Total</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.name}>
                    <td className="fw-semibold">{o.name}</td>
                    <td>{o.customer}</td>
                    <td>{new Date(o.creation).toLocaleString()}</td>
                    <td className="text-end">৳{(o.grand_total || 0).toLocaleString()}</td>
                    <td>{o.payment_method}</td>
                    <td>{statusBadge(o.status)}</td>
                    <td className="text-end">
                      <button
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => openDetail(o.name)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Pagination */}
      {total > PAGE_SIZE && (
        <div className="d-flex justify-content-between align-items-center mt-3">
          <small className="text-muted">
            Page {page + 1} of {totalPages} ({total} orders)
          </small>
          <div className="btn-group">
            <button
              className="btn btn-sm btn-outline-secondary"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              className="btn btn-sm btn-outline-secondary"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Order detail modal */}
      {detail && (
        <div
          className="modal d-block"
          style={{ background: "rgba(0,0,0,0.5)" }}
          onClick={() => setDetail(null)}
        >
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">{detail.name}</h5>
                <button className="btn-close" onClick={() => setDetail(null)} />
              </div>
              <div className="modal-body">
                {detailLoading ? (
                  <div className="text-center py-3">
                    <div className="spinner-border" />
                  </div>
                ) : (
                  <>
                    <div className="d-flex justify-content-between small text-muted mb-2">
                      <span>{detail.customer}</span>
                      <span>{statusBadge(detail.status)}</span>
                    </div>
                    <table className="table table-sm">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th className="text-center">Qty</th>
                          <th className="text-end">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.items.map((row, i) => (
                          <tr key={i}>
                            <td>
                              {row.item_name}
                              {row.variant_sku && (
                                <div className="text-muted" style={{ fontSize: "0.75rem" }}>
                                  {[row.selected_size, row.selected_color].filter(Boolean).join(" · ")}
                                  {" "}
                                  <span className="badge bg-secondary">{row.variant_sku}</span>
                                </div>
                              )}
                            </td>
                            <td className="text-center">{row.qty}</td>
                            <td className="text-end">৳{(row.amount || 0).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="d-flex justify-content-between small">
                      <span>Subtotal</span>
                      <span>৳{(detail.total_amount || 0).toLocaleString()}</span>
                    </div>
                    {detail.discount_amount > 0 && (
                      <div className="d-flex justify-content-between small text-success">
                        <span>Discount</span>
                        <span>−৳{(detail.discount_amount || 0).toLocaleString()}</span>
                      </div>
                    )}
                    <div className="d-flex justify-content-between fw-bold">
                      <span>Total</span>
                      <span>৳{(detail.grand_total || 0).toLocaleString()}</span>
                    </div>
                  </>
                )}
              </div>
              {detail.status === "Paid" && (
                <div className="modal-footer">
                  <button
                    className="btn btn-danger"
                    onClick={() => handleCancel(detail.name)}
                    disabled={cancelLoading}
                  >
                    {cancelLoading ? (
                      <span className="spinner-border spinner-border-sm me-2" />
                    ) : (
                      <i className="bi bi-arrow-counterclockwise me-1" />
                    )}
                    Cancel / Return Order
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
