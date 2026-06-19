/**
 * Cart — right sidebar showing cart items, totals, coupon input, and checkout button.
 *
 * Props:
 *   cartItems       { item_code, item_name, qty, rate, variant_sku?, selected_size?, selected_color? }[]
 *   onQtyChange     (itemCode, variantSku, delta) => void
 *   onRemove        (itemCode, variantSku) => void
 *   onCheckout      (customerName, paymentMethod, couponCode) => void
 *   isLoading       bool
 *
 * The coupon flow lives here:
 *   1. Cashier types a code and hits "Apply"
 *   2. We call validateCoupon() to check validity and get discount_amount
 *   3. On success, we display the saving and pass coupon_code through to onCheckout
 */

import { useState, useEffect } from "react";
import { validateCoupon, crossSellSuggestions } from "../api/frappe";

export default function Cart({ cartItems, onQtyChange, onRemove, onCheckout, isLoading }) {
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [couponInput, setCouponInput] = useState("");
  const [couponState, setCouponState] = useState(null); // null | { valid, discount_amount, grand_total, message, coupon_name }
  const [couponLoading, setCouponLoading] = useState(false);

  // Cross-sell suggestion — re-fetched (debounced) whenever the cart contents change
  const [crossSell, setCrossSell] = useState(null); // null | { suggestion, suggested_items }
  const [crossSellDismissed, setCrossSellDismissed] = useState(false);

  const cartSignature = cartItems.map((i) => `${i.item_code}:${i.qty}`).join(",");

  useEffect(() => {
    setCrossSellDismissed(false);
    if (cartItems.length === 0) {
      setCrossSell(null);
      return;
    }
    const timer = setTimeout(() => {
      crossSellSuggestions(cartItems)
        .then(setCrossSell)
        .catch(() => setCrossSell(null));
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartSignature]);

  const subtotal = cartItems.reduce((sum, i) => sum + i.qty * i.rate, 0);
  const discount = couponState?.valid ? (couponState.discount_amount || 0) : 0;
  const grandTotal = subtotal - discount;

  // Unique key for cart items (item_code + variant_sku to allow same item in different sizes)
  const itemKey = (item) => `${item.item_code}__${item.variant_sku || ""}`;

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setCouponLoading(true);
    try {
      const result = await validateCoupon(couponInput.trim(), subtotal);
      setCouponState(result);
    } catch {
      setCouponState({ valid: false, message: "Failed to validate coupon." });
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setCouponInput("");
    setCouponState(null);
  };

  const handleCheckout = () => {
    if (!customerName.trim()) {
      alert("Please enter a customer name.");
      return;
    }
    if (cartItems.length === 0) {
      alert("Cart is empty.");
      return;
    }
    onCheckout(customerName.trim(), paymentMethod, couponState?.valid ? couponState.coupon_name : null);
  };

  return (
    <div className="d-flex flex-column h-100 border-start p-3 bg-light">
      <h5 className="mb-3">
        <i className="bi bi-cart3 me-2" />
        Cart
        <span className="badge bg-primary ms-2">{cartItems.length}</span>
      </h5>

      {/* Cart items */}
      <div className="flex-grow-1 overflow-auto mb-3" style={{ maxHeight: "40vh" }}>
        {cartItems.length === 0 ? (
          <p className="text-muted text-center mt-4">Cart is empty</p>
        ) : (
          cartItems.map((item) => (
            <div key={itemKey(item)} className="card mb-2 shadow-sm">
              <div className="card-body p-2">
                <div className="d-flex justify-content-between">
                  <div>
                    <span className="fw-semibold small">{item.item_name}</span>
                    {/* Show variant info if present */}
                    {item.variant_sku && (
                      <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                        {[item.selected_size, item.selected_color].filter(Boolean).join(" · ")}
                        <span className="ms-1 badge bg-secondary">{item.variant_sku}</span>
                      </div>
                    )}
                  </div>
                  <button
                    className="btn btn-sm btn-link text-danger p-0"
                    onClick={() => onRemove(item.item_code, item.variant_sku)}
                  >
                    <i className="bi bi-x" />
                  </button>
                </div>
                <div className="d-flex align-items-center justify-content-between mt-1">
                  {/* Qty controls — variant items identified by sku */}
                  <div className="btn-group btn-group-sm">
                    <button className="btn btn-outline-secondary" onClick={() => onQtyChange(item.item_code, item.variant_sku, -1)}>−</button>
                    <span className="btn btn-outline-secondary disabled">{item.qty}</span>
                    <button className="btn btn-outline-secondary" onClick={() => onQtyChange(item.item_code, item.variant_sku, 1)}>+</button>
                  </div>
                  <span className="text-success fw-bold small">
                    ৳{(item.qty * item.rate).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* AI cross-sell suggestion */}
      {crossSell?.suggestion && !crossSellDismissed && (
        <div className="alert alert-info py-2 px-2 small mb-2 d-flex justify-content-between align-items-start">
          <div>
            <i className="bi bi-stars me-1" />
            {crossSell.suggestion}
          </div>
          <button
            className="btn btn-link btn-sm p-0 ms-2 text-muted"
            onClick={() => setCrossSellDismissed(true)}
          >
            <i className="bi bi-x" />
          </button>
        </div>
      )}

      {/* Subtotal */}
      <div className="d-flex justify-content-between small text-muted border-top pt-2 mb-1">
        <span>Subtotal</span>
        <span>৳{subtotal.toLocaleString()}</span>
      </div>

      {/* Coupon row */}
      {couponState?.valid ? (
        <div className="d-flex justify-content-between align-items-center small mb-1">
          <span className="text-success">
            <i className="bi bi-tag-fill me-1" />
            Coupon ({couponState.coupon_name})
          </span>
          <div className="d-flex align-items-center gap-2">
            <span className="text-success fw-semibold">−৳{discount.toLocaleString()}</span>
            <button className="btn btn-link btn-sm p-0 text-danger" onClick={handleRemoveCoupon}>
              <i className="bi bi-x-circle" />
            </button>
          </div>
        </div>
      ) : (
        /* Coupon input */
        <div className="input-group input-group-sm mb-2">
          <input
            className="form-control"
            placeholder="Coupon code"
            value={couponInput}
            onChange={(e) => {
              setCouponInput(e.target.value.toUpperCase());
              setCouponState(null); // reset on change
            }}
            onKeyDown={(e) => e.key === "Enter" && handleApplyCoupon()}
          />
          <button
            className="btn btn-outline-secondary"
            onClick={handleApplyCoupon}
            disabled={couponLoading || !couponInput.trim()}
          >
            {couponLoading ? <span className="spinner-border spinner-border-sm" /> : "Apply"}
          </button>
        </div>
      )}

      {/* Invalid coupon message */}
      {couponState && !couponState.valid && (
        <div className="alert alert-danger alert-sm py-1 px-2 small mb-2">{couponState.message}</div>
      )}

      {/* Grand total */}
      <div className="d-flex justify-content-between fw-bold fs-5 mb-3">
        <span>Total</span>
        <span className="text-success">৳{grandTotal.toLocaleString()}</span>
      </div>

      {/* Customer */}
      <input
        className="form-control mb-2"
        placeholder="Customer name"
        value={customerName}
        onChange={(e) => setCustomerName(e.target.value)}
      />

      {/* Payment method */}
      <select
        className="form-select mb-3"
        value={paymentMethod}
        onChange={(e) => setPaymentMethod(e.target.value)}
      >
        <option>Cash</option>
        <option>Card</option>
        <option>Mobile Banking</option>
      </select>

      {/* Checkout button */}
      <button
        className="btn btn-success w-100 fw-bold"
        onClick={handleCheckout}
        disabled={isLoading || cartItems.length === 0}
      >
        {isLoading ? (
          <span className="spinner-border spinner-border-sm me-2" />
        ) : (
          <i className="bi bi-check-circle me-2" />
        )}
        Complete Sale
      </button>
    </div>
  );
}
