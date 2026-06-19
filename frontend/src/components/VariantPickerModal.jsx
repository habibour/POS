/**
 * VariantPickerModal — size/color picker for items with has_variants=1.
 *
 * Shows a Bootstrap modal with a grid of available variants.
 * The cashier selects a size+color combination; only in-stock combos
 * are clickable. Out-of-stock variants appear greyed out.
 *
 * Props:
 *   item        object  — { name, item_name, price }
 *   variants    array   — [{ sku, size, color, stock_qty }]
 *   onSelect    fn      — called with ({ item_code, item_name, qty, rate, variant_sku, selected_size, selected_color })
 *   onClose     fn      — called when modal is dismissed
 */

import { useState } from "react";

export default function VariantPickerModal({ item, variants, onSelect, onClose }) {
  const [selected, setSelected] = useState(null); // { sku, size, color, stock_qty }

  // Extract unique size and color values from available variants
  const sizes = [...new Set(variants.map((v) => v.size).filter(Boolean))];
  const colors = [...new Set(variants.map((v) => v.color).filter(Boolean))];

  // Find a specific variant by size + color combination
  const findVariant = (size, color) =>
    variants.find((v) => v.size === size && v.color === color) || null;

  const handleConfirm = () => {
    if (!selected) return;
    onSelect({
      item_code: item.name,
      item_name: item.item_name,
      qty: 1,
      rate: item.price,
      variant_sku: selected.sku,
      selected_size: selected.size,
      selected_color: selected.color,
    });
    onClose();
  };

  return (
    /* Bootstrap modal overlay */
    <div
      className="modal d-block"
      style={{ background: "rgba(0,0,0,0.55)" }}
      onClick={onClose}
    >
      <div
        className="modal-dialog modal-dialog-centered"
        style={{ maxWidth: 480 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="bi bi-grid3x3 me-2" />
              Pick a variant — {item.item_name}
            </h5>
            <button className="btn-close" onClick={onClose} />
          </div>

          <div className="modal-body">
            {/* Variant grid: size rows × color columns */}
            {sizes.length > 0 && colors.length > 0 ? (
              <table className="table table-bordered text-center">
                <thead className="table-light">
                  <tr>
                    <th>Size \ Color</th>
                    {colors.map((c) => (
                      <th key={c}>{c || "—"}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sizes.map((size) => (
                    <tr key={size}>
                      <td className="fw-semibold">{size || "—"}</td>
                      {colors.map((color) => {
                        const v = findVariant(size, color);
                        const inStock = v && v.stock_qty > 0;
                        const isSelected = selected?.sku === v?.sku;

                        return (
                          <td key={color}>
                            <button
                              className={`btn btn-sm w-100 ${
                                isSelected
                                  ? "btn-dark"
                                  : inStock
                                  ? "btn-outline-dark"
                                  : "btn-outline-secondary disabled"
                              }`}
                              disabled={!inStock}
                              onClick={() => inStock && setSelected(v)}
                              title={inStock ? `${v.stock_qty} in stock` : "Out of stock"}
                            >
                              {inStock ? (
                                <>
                                  {isSelected && <i className="bi bi-check me-1" />}
                                  {v.stock_qty}
                                </>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              /* Fallback: flat list if no size/color data */
              <div className="d-flex flex-wrap gap-2">
                {variants.map((v) => {
                  const inStock = v.stock_qty > 0;
                  const isSelected = selected?.sku === v.sku;
                  return (
                    <button
                      key={v.sku}
                      className={`btn ${
                        isSelected ? "btn-dark" : inStock ? "btn-outline-dark" : "btn-outline-secondary"
                      }`}
                      disabled={!inStock}
                      onClick={() => inStock && setSelected(v)}
                    >
                      {v.sku}
                      {!inStock && <span className="ms-1 text-muted">(out)</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Selected variant summary */}
            {selected && (
              <div className="alert alert-success mt-3 mb-0 py-2 small">
                Selected: <b>{selected.sku}</b>
                {selected.size && ` · Size ${selected.size}`}
                {selected.color && ` · ${selected.color}`}
                {` · ${selected.stock_qty} in stock`}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn btn-success"
              disabled={!selected}
              onClick={handleConfirm}
            >
              <i className="bi bi-cart-plus me-1" />
              Add to Cart
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
