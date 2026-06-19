/**
 * Checkout page — main POS interface.
 *
 * Layout:
 *   Left (col-8):  Search bar + category filter + product grid
 *   Right (col-4): Cart sidebar
 *
 * Variant flow:
 *   When the cashier clicks a product card for a variant item (has_variants=1),
 *   we open VariantPickerModal instead of adding directly to the cart.
 *   The modal fetches available variants, lets the cashier pick size/color,
 *   and returns a cart row with variant_sku, selected_size, selected_color.
 */

import { useState, useEffect, useCallback } from "react";
import { getItems, getCategories, semanticSearch, createOrder, getOrCreateCustomer, getItemVariants } from "../api/frappe";
import ProductCard from "../components/ProductCard";
import Cart from "../components/Cart";
import VariantPickerModal from "../components/VariantPickerModal";

export default function Checkout() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("");
  const [isSemanticMode, setIsSemanticMode] = useState(false);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [successOrder, setSuccessOrder] = useState(null);

  // Variant picker state
  const [variantModal, setVariantModal] = useState(null); // null | { item, variants }

  // Load categories on mount
  useEffect(() => {
    getCategories().then(setCategories).catch(console.error);
  }, []);

  // Load items when search/category changes (debounced)
  useEffect(() => {
    const timer = setTimeout(fetchItems, 350);
    return () => clearTimeout(timer);
  }, [search, activeCategory, isSemanticMode]);

  const fetchItems = async () => {
    setLoading(true);
    try {
      let data;
      if (isSemanticMode && search.trim()) {
        data = await semanticSearch(search);
      } else {
        data = await getItems(search, activeCategory);
      }
      setItems(data || []);
    } catch (err) {
      console.error("Failed to load items:", err);
    } finally {
      setLoading(false);
    }
  };

  // ── Cart logic ─────────────────────────────────────────────────────────────

  /**
   * Called by ProductCard. If the item has variants, open the picker modal.
   * Otherwise add directly to cart as before.
   */
  const handleAddToCart = useCallback(async (item) => {
    if (item.has_variants) {
      try {
        const variants = await getItemVariants(item.name);
        if (variants && variants.length > 0) {
          setVariantModal({ item, variants });
        } else {
          alert("No variants available for this item.");
        }
      } catch (err) {
        console.error("Failed to load variants:", err);
        alert("Could not load variants. Check connection.");
      }
    } else {
      // Regular item — add/increment directly
      setCart((prev) => {
        const existing = prev.find((i) => i.item_code === item.name && !i.variant_sku);
        if (existing) {
          return prev.map((i) =>
            i.item_code === item.name && !i.variant_sku ? { ...i, qty: i.qty + 1 } : i
          );
        }
        return [...prev, { item_code: item.name, item_name: item.item_name, qty: 1, rate: item.price }];
      });
    }
  }, []);

  /**
   * Called by VariantPickerModal when the cashier confirms a variant selection.
   * Each unique item_code+variant_sku pair is a separate cart line.
   */
  const handleVariantSelect = useCallback((cartRow) => {
    setCart((prev) => {
      const existing = prev.find(
        (i) => i.item_code === cartRow.item_code && i.variant_sku === cartRow.variant_sku
      );
      if (existing) {
        return prev.map((i) =>
          i.item_code === cartRow.item_code && i.variant_sku === cartRow.variant_sku
            ? { ...i, qty: i.qty + 1 }
            : i
        );
      }
      return [...prev, cartRow];
    });
  }, []);

  /**
   * Cart qty change — must match both item_code AND variant_sku so two different
   * sizes of the same shirt don't both get updated.
   */
  const changeQty = useCallback((itemCode, variantSku, delta) => {
    setCart((prev) =>
      prev
        .map((i) =>
          i.item_code === itemCode && (i.variant_sku || "") === (variantSku || "")
            ? { ...i, qty: i.qty + delta }
            : i
        )
        .filter((i) => i.qty > 0)
    );
  }, []);

  const removeFromCart = useCallback((itemCode, variantSku) => {
    setCart((prev) =>
      prev.filter(
        (i) => !(i.item_code === itemCode && (i.variant_sku || "") === (variantSku || ""))
      )
    );
  }, []);

  const handleCheckout = async (customerName, paymentMethod, couponCode) => {
    setCheckoutLoading(true);
    try {
      const { name: customer } = await getOrCreateCustomer(customerName);
      const result = await createOrder(customer, cart, paymentMethod, couponCode);
      setSuccessOrder(result);
      setCart([]);
      fetchItems(); // refresh stock
    } catch (err) {
      alert("Order failed: " + (err?.response?.data?.message || err.message));
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <div className="container-fluid" style={{ height: "calc(100vh - 56px)" }}>
      <div className="row h-100">
        {/* ── Product panel ── */}
        <div className="col-8 py-3 overflow-auto">
          {/* Search bar */}
          <div className="d-flex gap-2 mb-3">
            <div className="input-group">
              <span className="input-group-text">
                <i className={`bi ${isSemanticMode ? "bi-cpu" : "bi-search"}`} />
              </span>
              <input
                className="form-control"
                placeholder={
                  isSemanticMode
                    ? "AI search — try 'red cotton shirt' or 'লাল শার্ট'…"
                    : "Search products…"
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              className={`btn ${isSemanticMode ? "btn-dark" : "btn-outline-dark"}`}
              onClick={() => setIsSemanticMode((v) => !v)}
              title="Toggle AI semantic search"
            >
              <i className="bi bi-stars" />
            </button>
          </div>

          {/* Category filters */}
          <div className="d-flex gap-2 mb-3 flex-wrap">
            <button
              className={`btn btn-sm ${activeCategory === "" ? "btn-dark" : "btn-outline-dark"}`}
              onClick={() => setActiveCategory("")}
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                className={`btn btn-sm ${activeCategory === cat ? "btn-dark" : "btn-outline-dark"}`}
                onClick={() => setActiveCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Product grid */}
          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border" />
            </div>
          ) : items.length === 0 ? (
            <p className="text-muted text-center mt-5">No products found.</p>
          ) : (
            <div className="row row-cols-2 row-cols-md-3 g-3">
              {items.map((item) => (
                <div key={item.name} className="col">
                  <ProductCard item={item} onAddToCart={handleAddToCart} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Cart panel ── */}
        <div className="col-4 p-0" style={{ height: "100%" }}>
          <Cart
            cartItems={cart}
            onQtyChange={changeQty}
            onRemove={removeFromCart}
            onCheckout={handleCheckout}
            isLoading={checkoutLoading}
          />
        </div>
      </div>

      {/* Variant picker modal */}
      {variantModal && (
        <VariantPickerModal
          item={variantModal.item}
          variants={variantModal.variants}
          onSelect={handleVariantSelect}
          onClose={() => setVariantModal(null)}
        />
      )}

      {/* Success modal */}
      {successOrder && (
        <div
          className="modal d-block"
          style={{ background: "rgba(0,0,0,0.5)" }}
          onClick={() => setSuccessOrder(null)}
        >
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-body text-center py-4">
                <div className="display-4 mb-2">✅</div>
                <h4>Sale Complete!</h4>
                <p className="text-muted">Order #{successOrder.order_id}</p>
                {successOrder.discount > 0 && (
                  <p className="small text-success">
                    You saved ৳{successOrder.discount?.toLocaleString()} with a coupon!
                  </p>
                )}
                <p className="fs-4 fw-bold text-success">৳{successOrder.total?.toLocaleString()}</p>
                <button className="btn btn-primary" onClick={() => setSuccessOrder(null)}>
                  New Sale
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
