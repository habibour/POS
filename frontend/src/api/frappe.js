/**
 * frappe.js — Frappe REST API client
 *
 * All API calls go through this module. Components never use axios directly.
 * This is the Adapter pattern: if you ever swap backends, only this file changes.
 *
 * Frappe API endpoint pattern:
 *   POST /api/method/smart_pos.api.<function_name>
 *
 * Auth: API key + secret stored in .env (Vite exposes VITE_ prefixed vars)
 */

import axios from "axios";

const BASE_URL = import.meta.env.VITE_FRAPPE_URL || "";
const API_KEY = import.meta.env.VITE_API_KEY || "";
const API_SECRET = import.meta.env.VITE_API_SECRET || "";

const client = axios.create({
  baseURL: `${BASE_URL}/api/method/smart_pos.api`,
  headers: {
    Authorization: `token ${API_KEY}:${API_SECRET}`,
    "Content-Type": "application/json",
    "X-Frappe-CSRF-Token": "fetch",
  },
});

// Unwrap Frappe's response envelope: { message: <actual data> }
const unwrap = (response) => response.data.message;

// ── Products ──────────────────────────────────────────────────────────────────

export const getItems = (search = "", category = "") =>
  client.post("/get_items", { search, category }).then(unwrap);

export const getCategories = () =>
  client.post("/get_categories").then(unwrap);

export const semanticSearch = (query, topK = 5) =>
  client.post("/semantic_search", { query, top_k: topK }).then(unwrap);

// ── AI: Product Description Generator ──────────────────────────────────────

export const generateItemDescription = (itemName, categoryHint = "") =>
  client
    .post("/generate_item_description", { item_name: itemName, category_hint: categoryHint })
    .then(unwrap);

export const createItem = (itemName, category, price, description = "", stockQty = 0, hasVariants = 0) =>
  client
    .post("/create_item", {
      item_name: itemName,
      category,
      price,
      description,
      stock_qty: stockQty,
      has_variants: hasVariants,
    })
    .then(unwrap);

// ── AI: Cross-Sell Engine ────────────────────────────────────────────────────

export const crossSellSuggestions = (cartItems) =>
  client.post("/cross_sell_suggestions", { cart_items: JSON.stringify(cartItems) }).then(unwrap);

// ── Variants ──────────────────────────────────────────────────────────────────

/**
 * Fetch size/color variants for an item that has has_variants=1.
 * Called by VariantPickerModal before rendering the picker grid.
 *
 * @param {string} itemName - the POS Item docname
 * @returns {Array<{sku, size, color, stock_qty}>}
 */
export const getItemVariants = (itemName) =>
  client.post("/get_item_variants", { item_name: itemName }).then(unwrap);

// ── Coupons ───────────────────────────────────────────────────────────────────

/**
 * Validate a coupon code against the current cart total.
 * Returns { valid, discount_amount, grand_total, message }.
 *
 * @param {string} couponCode - entered by the cashier
 * @param {number} orderTotal - current cart subtotal (before discount)
 */
export const validateCoupon = (couponCode, orderTotal) =>
  client
    .post("/validate_coupon", { coupon_code: couponCode, order_total: orderTotal })
    .then(unwrap);

// ── Orders ────────────────────────────────────────────────────────────────────

/**
 * Create and submit a POS Order.
 *
 * @param {string} customer - POS Customer docname
 * @param {Array}  items    - [{item_code, item_name, qty, rate, variant_sku?, selected_size?, selected_color?}]
 * @param {string} paymentMethod - Cash | Card | Mobile Banking
 * @param {string} couponCode    - optional coupon docname
 */
export const createOrder = (customer, items, paymentMethod = "Cash", couponCode = null) =>
  client
    .post("/create_order", {
      customer,
      items: JSON.stringify(items),
      payment_method: paymentMethod,
      coupon_code: couponCode || undefined,
    })
    .then(unwrap);

export const getOrders = (status = "", limit = 20, offset = 0) =>
  client.post("/get_orders", { status, limit, offset }).then(unwrap);

export const getOrderDetail = (orderId) =>
  client.post("/get_order_detail", { order_id: orderId }).then(unwrap);

export const cancelOrder = (orderId) =>
  client.post("/cancel_order", { order_id: orderId }).then(unwrap);

// ── Customers ─────────────────────────────────────────────────────────────────

export const getOrCreateCustomer = (customerName, phone = "") =>
  client
    .post("/get_or_create_customer", { customer_name: customerName, phone })
    .then(unwrap);

// ── AI ────────────────────────────────────────────────────────────────────────

export const salesInsight = (question, date = "") =>
  client.post("/sales_insight", { question, date }).then(unwrap);

export const dailySummary = (date = "") =>
  client.post("/daily_summary", { date }).then(unwrap);

/**
 * Predict reorder quantity + timing for one item using GPT-4o-mini.
 *
 * @param {string} itemName      - POS Item docname
 * @param {number} lookbackDays  - days of history to analyse (default 30)
 * @returns {{ item_name, current_stock, avg_daily_units, days_remaining, recommendation }}
 */
export const predictReorder = (itemName, lookbackDays = 30) =>
  client
    .post("/predict_reorder", { item_name: itemName, lookback_days: lookbackDays })
    .then(unwrap);
