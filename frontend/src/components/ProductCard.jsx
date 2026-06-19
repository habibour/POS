/**
 * ProductCard — shows a single product with an Add to Cart button.
 * Props:
 *   item       { name, item_name, category, price, stock_qty, description, score? }
 *   onAddToCart (item) => void
 */
export default function ProductCard({ item, onAddToCart }) {
  const outOfStock = item.stock_qty <= 0;

  return (
    <div className="card h-100 shadow-sm">
      <div className="card-body d-flex flex-column">
        {/* Category badge */}
        {item.category && (
          <span className="badge bg-secondary mb-2" style={{ width: "fit-content" }}>
            {item.category}
          </span>
        )}

        {/* Name */}
        <h6 className="card-title mb-1">{item.item_name}</h6>

        {/* Description */}
        {item.description && (
          <p className="card-text text-muted small mb-2" style={{ flex: 1 }}>
            {item.description.slice(0, 80)}
            {item.description.length > 80 ? "…" : ""}
          </p>
        )}

        {/* AI relevance score (shown in semantic search mode) */}
        {item.score !== undefined && (
          <small className="text-muted mb-1">
            Match: {(item.score * 100).toFixed(0)}%
          </small>
        )}

        {/* Price + stock */}
        <div className="d-flex justify-content-between align-items-center mt-auto">
          <span className="fw-bold text-success">৳{item.price?.toLocaleString()}</span>
          <small className={outOfStock ? "text-danger" : "text-muted"}>
            {outOfStock ? "Out of stock" : `${item.stock_qty} left`}
          </small>
        </div>

        {/* Add to cart */}
        <button
          className="btn btn-primary btn-sm mt-2 w-100"
          onClick={() => onAddToCart(item)}
          disabled={outOfStock}
        >
          <i className="bi bi-plus-circle me-1" />
          Add to Cart
        </button>
      </div>
    </div>
  );
}
