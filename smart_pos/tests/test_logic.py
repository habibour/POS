"""
Unit tests for SmartPOS — pure Python, no Frappe/DB required.
Run with: python -m pytest smart_pos/tests/ -v

Naming convention: test_[what]_[condition]_[expected_result]
"""

import math
import sys
import os
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


# ── Local mirrors of production functions ─────────────────────────────────────
# We test logic in isolation — no Frappe runtime, no DB, no OpenAI calls.

def cosine_similarity(vec_a, vec_b):
    """Mirror of smart_pos/utils/ai.py — tested in isolation."""
    if len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    mag_a = math.sqrt(sum(a ** 2 for a in vec_a))
    mag_b = math.sqrt(sum(b ** 2 for b in vec_b))
    if mag_a == 0 or mag_b == 0:
        return 0.0
    return dot / (mag_a * mag_b)


def build_item_text(item_name, category="", description=""):
    """Mirror of smart_pos/utils/ai.py — tested in isolation."""
    parts = [item_name]
    if category:
        parts.append(category)
    if description:
        parts.append(description)
    return " ".join(parts)


def calculate_order_total(items):
    """Mirror of POSOrder._calculate_totals() logic."""
    total = 0.0
    for item in items:
        item["amount"] = item["qty"] * item["rate"]
        total += item["amount"]
    return total, items


# ── Discount strategy mirrors ──────────────────────────────────────────────────
# We test the discount strategies independently of Frappe's Document system.

class PercentageDiscount:
    def __init__(self, value):
        self.pct = min(value, 100.0)

    def compute(self, order_total):
        return round(order_total * self.pct / 100, 2)


class FlatAmountDiscount:
    def __init__(self, value):
        self.amount = value

    def compute(self, order_total):
        return round(min(self.amount, order_total), 2)


def apply_coupon(order_total, discount_type, discount_value,
                 is_active=True, usage_limit=0, used_count=0,
                 min_order_amount=0, expiry_date=None):
    """
    Mirrors POSCoupon.is_valid_for_order + calculate_discount logic.
    Returns (valid: bool, reason: str, discount_amount: float).
    """
    if not is_active:
        return False, "Coupon inactive", 0.0
    if expiry_date and expiry_date < date.today():
        return False, "Coupon expired", 0.0
    if usage_limit and used_count >= usage_limit:
        return False, "Usage limit reached", 0.0
    if min_order_amount and order_total < min_order_amount:
        return False, "Order below minimum", 0.0

    strategy_map = {"Percentage": PercentageDiscount, "Flat Amount": FlatAmountDiscount}
    strategy = strategy_map[discount_type](discount_value)
    return True, "", strategy.compute(order_total)


def get_effective_variant_stock(variants):
    """Mirror of tasks/stock_alerts._get_effective_stock for variant items."""
    return sum(v.get("stock_qty", 0) for v in variants)


# ── Tests: cosine similarity ──────────────────────────────────────────────────

def test_cosine_similarity_identical_vectors_returns_one():
    vec = [1.0, 0.5, 0.3, 0.8]
    assert abs(cosine_similarity(vec, vec) - 1.0) < 1e-9


def test_cosine_similarity_orthogonal_vectors_returns_zero():
    vec_a = [1.0, 0.0]
    vec_b = [0.0, 1.0]
    assert cosine_similarity(vec_a, vec_b) == 0.0


def test_cosine_similarity_opposite_vectors_returns_negative():
    vec_a = [1.0, 0.0]
    vec_b = [-1.0, 0.0]
    assert cosine_similarity(vec_a, vec_b) == -1.0


def test_cosine_similarity_mismatched_lengths_returns_zero():
    assert cosine_similarity([1.0, 2.0], [1.0]) == 0.0


def test_cosine_similarity_zero_vector_returns_zero():
    assert cosine_similarity([0.0, 0.0], [1.0, 2.0]) == 0.0


# ── Tests: item text builder ──────────────────────────────────────────────────

def test_build_item_text_all_fields():
    text = build_item_text("Red Shirt", "Clothing", "100% cotton")
    assert "Red Shirt" in text
    assert "Clothing" in text
    assert "100% cotton" in text


def test_build_item_text_name_only():
    text = build_item_text("Blue Jeans")
    assert text == "Blue Jeans"


def test_build_item_text_empty_description_excluded():
    text = build_item_text("Cap", "Accessories", "")
    assert text == "Cap Accessories"


# ── Tests: order total calculation ───────────────────────────────────────────

def test_order_total_single_item():
    items = [{"qty": 2, "rate": 500.0}]
    total, updated = calculate_order_total(items)
    assert total == 1000.0
    assert updated[0]["amount"] == 1000.0


def test_order_total_multiple_items():
    items = [
        {"qty": 1, "rate": 1200.0},
        {"qty": 3, "rate": 300.0},
        {"qty": 2, "rate": 150.0},
    ]
    total, _ = calculate_order_total(items)
    assert total == 1200.0 + 900.0 + 300.0  # 2400.0


def test_order_total_zero_qty_item():
    items = [{"qty": 0, "rate": 500.0}]
    total, updated = calculate_order_total(items)
    assert total == 0.0
    assert updated[0]["amount"] == 0.0


# ── Tests: coupon / discount strategies ──────────────────────────────────────

def test_percentage_discount_ten_percent():
    d = PercentageDiscount(10)
    assert d.compute(1000.0) == 100.0


def test_percentage_discount_capped_at_100():
    # A misconfigured coupon with 150% should not give negative totals
    d = PercentageDiscount(150)
    assert d.compute(1000.0) == 1000.0  # 100% of total


def test_flat_discount_below_total():
    d = FlatAmountDiscount(200)
    assert d.compute(1000.0) == 200.0


def test_flat_discount_cannot_exceed_total():
    # Flat discount of 500 on a 300 BDT order must be capped at 300
    d = FlatAmountDiscount(500)
    assert d.compute(300.0) == 300.0


def test_apply_coupon_percentage_valid():
    valid, reason, discount = apply_coupon(
        order_total=2000.0, discount_type="Percentage", discount_value=15
    )
    assert valid is True
    assert discount == 300.0  # 15% of 2000


def test_apply_coupon_flat_valid():
    valid, reason, discount = apply_coupon(
        order_total=1500.0, discount_type="Flat Amount", discount_value=100
    )
    assert valid is True
    assert discount == 100.0


def test_apply_coupon_inactive_coupon_rejected():
    valid, reason, discount = apply_coupon(
        order_total=1000.0, discount_type="Percentage", discount_value=10, is_active=False
    )
    assert valid is False
    assert "inactive" in reason.lower()
    assert discount == 0.0


def test_apply_coupon_expired_rejected():
    yesterday = date.today() - timedelta(days=1)
    valid, reason, discount = apply_coupon(
        order_total=1000.0, discount_type="Percentage", discount_value=10, expiry_date=yesterday
    )
    assert valid is False
    assert "expired" in reason.lower()


def test_apply_coupon_usage_limit_reached():
    valid, reason, discount = apply_coupon(
        order_total=1000.0, discount_type="Flat Amount", discount_value=50,
        usage_limit=5, used_count=5
    )
    assert valid is False
    assert "limit" in reason.lower()


def test_apply_coupon_below_minimum_order():
    valid, reason, discount = apply_coupon(
        order_total=300.0, discount_type="Percentage", discount_value=10,
        min_order_amount=500.0
    )
    assert valid is False
    assert "minimum" in reason.lower()


def test_apply_coupon_exactly_at_minimum_order():
    # Exactly at the minimum threshold should be valid
    valid, reason, discount = apply_coupon(
        order_total=500.0, discount_type="Flat Amount", discount_value=50,
        min_order_amount=500.0
    )
    assert valid is True
    assert discount == 50.0


# ── Tests: variant stock aggregation ─────────────────────────────────────────

def test_variant_stock_sum_across_sizes():
    variants = [
        {"sku": "SHIRT-RED-S", "stock_qty": 5},
        {"sku": "SHIRT-RED-M", "stock_qty": 10},
        {"sku": "SHIRT-RED-L", "stock_qty": 0},
    ]
    assert get_effective_variant_stock(variants) == 15


def test_variant_stock_all_zero():
    variants = [
        {"sku": "JEANS-BLUE-28", "stock_qty": 0},
        {"sku": "JEANS-BLUE-30", "stock_qty": 0},
    ]
    assert get_effective_variant_stock(variants) == 0


def test_variant_stock_empty_list():
    assert get_effective_variant_stock([]) == 0


def test_variant_stock_missing_field_treated_as_zero():
    # A variant row where stock_qty key is absent
    variants = [{"sku": "HAT-ONE-SIZE"}]
    assert get_effective_variant_stock(variants) == 0


def test_variant_stock_single_variant():
    variants = [{"sku": "CAP-GREEN", "stock_qty": 7}]
    assert get_effective_variant_stock(variants) == 7
