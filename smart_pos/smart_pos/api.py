"""
smart_pos/api.py
----------------
All public REST endpoints for the SmartPOS React frontend.

Every function decorated with @frappe.whitelist() becomes a REST endpoint:
    POST /api/method/smart_pos.api.<function_name>

Auth: API key + secret via Authorization header:
    Authorization: token <api_key>:<api_secret>

Engineering rule: no SQL in this file — all queries go through frappe.db
or repository-style helpers. Business logic stays in controllers.
"""

import json
import frappe


# ── Products ──────────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def get_items(category=None, search=None):
    """
    Return all active POS Items.

    Query params (passed as POST body):
        category (str, optional): filter by category
        search   (str, optional): basic text search on name + description
    """
    filters = {"is_active": 1}
    if category:
        filters["category"] = category

    items = frappe.get_all(
        "POS Item",
        filters=filters,
        fields=[
            "name", "item_name", "category", "price",
            "stock_qty", "description", "has_variants",
        ],
        order_by="item_name asc",
    )

    if search:
        q = search.lower()
        items = [
            i for i in items
            if q in i["item_name"].lower() or q in (i["description"] or "").lower()
        ]

    return items


@frappe.whitelist(allow_guest=False)
def get_categories():
    """Return distinct product categories."""
    rows = frappe.db.sql(
        "SELECT DISTINCT category FROM `tabPOS Item` WHERE is_active = 1 AND category != '' ORDER BY category",
        as_dict=True,
    )
    return [r["category"] for r in rows if r["category"]]


# ── AI: Product Description Generator ────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def generate_item_description(item_name, category_hint=None):
    """
    Generate a description, category suggestion, and search tags for a new
    product using GPT-4o-mini, given just the product name.

    The manager reviews/edits the result before calling create_item — this
    endpoint never writes to the DB.
    """
    from openai import OpenAI

    if not item_name:
        frappe.throw("item_name is required")

    existing_categories = frappe.db.sql(
        "SELECT DISTINCT category FROM `tabPOS Item` WHERE category != ''",
        as_dict=True,
    )
    category_list = [r["category"] for r in existing_categories if r["category"]]

    client = OpenAI(api_key=frappe.conf.get("openai_api_key"))
    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": (
                    "You write product catalog entries for a retail POS system. "
                    "Given a product name, return a JSON object with exactly these keys: "
                    "description (1-2 customer-facing sentences), category (reuse one of the "
                    "existing categories if it fits, otherwise propose a short new one), "
                    "tags (a list of 3-6 lowercase search keywords). JSON only, no markdown."
                ),
            },
            {
                "role": "user",
                "content": json.dumps({
                    "product_name": item_name,
                    "category_hint": category_hint,
                    "existing_categories": category_list,
                }),
            },
        ],
        response_format={"type": "json_object"},
        max_tokens=250,
    )

    result = json.loads(response.choices[0].message.content)

    return {
        "item_name": item_name,
        "description": result.get("description", ""),
        "category": result.get("category") or category_hint or "",
        "tags": result.get("tags", []),
    }


@frappe.whitelist(allow_guest=False)
def create_item(item_name, category, price, description=None, stock_qty=0, has_variants=0):
    """Create a new POS Item — typically called after reviewing an AI-generated description."""
    if not item_name or not category or price in (None, ""):
        frappe.throw("item_name, category, and price are required")

    item = frappe.new_doc("POS Item")
    item.item_name = item_name
    item.category = category
    item.price = float(price)
    item.description = description
    item.stock_qty = int(stock_qty or 0)
    item.has_variants = int(has_variants or 0)
    item.is_active = 1
    item.insert()
    frappe.db.commit()

    return {"name": item.name, "status": "success"}


# ── AI: Semantic Search ───────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def semantic_search(query, top_k=5):
    """
    Find products by meaning using OpenAI embeddings + cosine similarity.

    How it works:
    1. Embed the query string using text-embedding-3-small
    2. Load all product embeddings from the DB
    3. Compute cosine similarity for each
    4. Return top_k matches sorted by score
    """
    from smart_pos.utils.ai import generate_embedding, cosine_similarity

    if not query:
        frappe.throw("Query is required")

    query_embedding = generate_embedding(query)

    items = frappe.get_all(
        "POS Item",
        filters={"is_active": 1},
        fields=["name", "item_name", "category", "price", "stock_qty", "embedding", "has_variants"],
    )

    scored = []
    for item in items:
        if not item.get("embedding"):
            continue
        try:
            item_vec = json.loads(item["embedding"])
            score = cosine_similarity(query_embedding, item_vec)
            item_clean = {k: v for k, v in item.items() if k != "embedding"}
            scored.append({**item_clean, "score": round(score, 4)})
        except Exception:
            continue

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[: int(top_k)]


# ── Variants ──────────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def get_item_variants(item_name):
    """
    Return all variants for a POS Item.

    Called by VariantPickerModal when the customer selects an item that
    has has_variants == 1. Returns sku, size, color, and current stock_qty
    so the frontend can show which combinations are available.

    Args:
        item_name (str): the POS Item docname (e.g. "Red Cotton Shirt")
    """
    if not item_name:
        frappe.throw("item_name is required")

    has_variants = frappe.db.get_value("POS Item", item_name, "has_variants")
    if not has_variants:
        return []

    variants = frappe.get_all(
        "POS Item Variant",
        filters={"parent": item_name},
        fields=["sku", "size", "color", "stock_qty"],
        order_by="sku asc",
    )
    return variants


# ── Coupons ───────────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def validate_coupon(coupon_code, order_total):
    """
    Validate a coupon code and return the discount amount.

    The frontend calls this when the customer types a coupon code in Cart.
    If valid, the returned discount_amount is passed to create_order.

    Args:
        coupon_code (str): code entered by cashier (case-insensitive)
        order_total (float): current cart subtotal

    Returns:
        dict: { valid: bool, discount_amount: float, message: str }
    """
    code = str(coupon_code).strip().upper()
    total = float(order_total or 0)

    coupon_name = frappe.db.get_value("POS Coupon", {"coupon_code": code}, "name")
    if not coupon_name:
        return {"valid": False, "discount_amount": 0, "message": "Coupon not found."}

    coupon = frappe.get_doc("POS Coupon", coupon_name)
    valid, reason = coupon.is_valid_for_order(total)

    if not valid:
        return {"valid": False, "discount_amount": 0, "message": reason}

    discount = coupon.calculate_discount(total)
    grand_total = max(0.0, total - discount)

    return {
        "valid": True,
        "discount_amount": discount,
        "grand_total": grand_total,
        "message": f"Coupon applied! You save ৳{discount:,.2f}.",
        "coupon_name": coupon.name,
    }


# ── AI: Cross-Sell Engine ─────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def cross_sell_suggestions(cart_items):
    """
    Suggest complementary products based on what's frequently bought alongside
    the items currently in the cart, phrased as one natural sentence for the
    cashier to say out loud.

    Args:
        cart_items (JSON str or list): [{item_code, item_name, ...}] — same
            shape as the cart state in Checkout.jsx.

    Returns:
        dict: { suggestion: str|None, suggested_items: [{item, item_name, frequency}] }
    """
    from openai import OpenAI

    cart_data = json.loads(cart_items) if isinstance(cart_items, str) else cart_items
    cart_data = cart_data or []
    item_codes = [c.get("item_code") for c in cart_data if c.get("item_code")]

    if not item_codes:
        return {"suggestion": None, "suggested_items": []}

    in_cart = ", ".join(["%s"] * len(item_codes))
    co_occurring = frappe.db.sql(
        f"""
        SELECT poi2.item AS item, poi2.item_name AS item_name,
               COUNT(DISTINCT poi2.parent) AS frequency
        FROM `tabPOS Order Item` poi1
        JOIN `tabPOS Order Item` poi2 ON poi2.parent = poi1.parent AND poi2.item != poi1.item
        JOIN `tabPOS Order` po ON po.name = poi1.parent
        WHERE poi1.item IN ({in_cart})
          AND po.docstatus = 1
          AND poi2.item NOT IN ({in_cart})
        GROUP BY poi2.item, poi2.item_name
        ORDER BY frequency DESC
        LIMIT 5
        """,
        tuple(item_codes) + tuple(item_codes),
        as_dict=True,
    )

    if not co_occurring:
        return {"suggestion": None, "suggested_items": []}

    client = OpenAI(api_key=frappe.conf.get("openai_api_key"))
    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a cashier-assist tool for a retail POS in Bangladesh. Given the "
                    "current cart and items frequently bought alongside it, write ONE short, "
                    "casual sentence the cashier can say out loud to the customer. Mention at "
                    "most 1-2 specific products by name. Never sound pushy or salesy."
                ),
            },
            {
                "role": "user",
                "content": json.dumps({
                    "cart": [c.get("item_name") for c in cart_data],
                    "frequently_bought_with": co_occurring,
                }, default=str),
            },
        ],
        max_tokens=80,
    )

    return {
        "suggestion": response.choices[0].message.content,
        "suggested_items": co_occurring,
    }


# ── Orders ────────────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def create_order(customer, items, payment_method="Cash", coupon_code=None):
    """
    Create and submit a POS Order from the React checkout.

    Body:
        customer       (str): POS Customer name (docname)
        items          (JSON str or list): list of {item_code, item_name, qty, rate,
                                           variant_sku?, selected_size?, selected_color?}
        payment_method (str): Cash | Card | Mobile Banking
        coupon_code    (str, optional): applied coupon docname
    """
    items_data = json.loads(items) if isinstance(items, str) else items

    if not items_data:
        frappe.throw("Order must have at least one item")

    order = frappe.new_doc("POS Order")
    order.customer = customer
    order.payment_method = payment_method
    order.status = "Draft"

    # Apply coupon if provided
    if coupon_code:
        order.coupon_code = coupon_code

    for item_data in items_data:
        row = {
            "item": item_data["item_code"],
            "item_name": item_data["item_name"],
            "qty": int(item_data["qty"]),
            "rate": float(item_data["rate"]),
        }
        # Include variant info if present
        if item_data.get("variant_sku"):
            row["variant_sku"] = item_data["variant_sku"]
        if item_data.get("selected_size"):
            row["selected_size"] = item_data["selected_size"]
        if item_data.get("selected_color"):
            row["selected_color"] = item_data["selected_color"]

        order.append("items", row)

    # validate() runs _calculate_totals + _apply_coupon
    # on_submit() runs _deduct_stock + increment_usage
    order.insert()
    order.submit()
    frappe.db.commit()

    return {
        "order_id": order.name,
        "subtotal": order.total_amount,
        "discount": order.discount_amount,
        "total": order.grand_total,
        "status": "success",
    }


@frappe.whitelist(allow_guest=False)
def get_orders(status=None, limit=20, offset=0):
    """Return recent orders with pagination."""
    filters = {}
    if status:
        filters["status"] = status

    orders = frappe.get_all(
        "POS Order",
        filters=filters,
        fields=[
            "name", "customer", "total_amount", "discount_amount",
            "grand_total", "status", "payment_method", "creation",
        ],
        order_by="creation desc",
        limit=int(limit),
        start=int(offset),
    )
    total = frappe.db.count("POS Order", filters)
    return {"orders": orders, "total": total}


@frappe.whitelist(allow_guest=False)
def get_order_detail(order_id):
    """Return one order's full detail including line items, for the Orders History view."""
    if not order_id:
        frappe.throw("order_id is required")

    order = frappe.get_doc("POS Order", order_id)
    return {
        "name": order.name,
        "customer": order.customer,
        "status": order.status,
        "payment_method": order.payment_method,
        "total_amount": order.total_amount,
        "discount_amount": order.discount_amount,
        "grand_total": order.grand_total,
        "creation": order.creation,
        "items": [
            {
                "item_name": row.item_name,
                "qty": row.qty,
                "rate": row.rate,
                "amount": row.amount,
                "variant_sku": row.variant_sku,
                "selected_size": row.selected_size,
                "selected_color": row.selected_color,
            }
            for row in order.items
        ],
    }


@frappe.whitelist(allow_guest=False)
def cancel_order(order_id):
    """
    Cancel a submitted (Paid) POS Order.

    Delegates to POSOrder.on_cancel() (via doc.cancel()), which restores
    stock for every line item — variant-aware, same logic used everywhere else.
    """
    if not order_id:
        frappe.throw("order_id is required")

    order = frappe.get_doc("POS Order", order_id)
    if order.docstatus != 1:
        frappe.throw("Only a submitted (Paid) order can be cancelled.")

    order.cancel()
    frappe.db.commit()

    return {"order_id": order.name, "status": order.status}


# ── Customers ─────────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def get_or_create_customer(customer_name, phone=None):
    """
    Get existing customer by name or create a new one.
    Used by the React checkout when the cashier types a customer name.
    """
    existing = frappe.db.get_value("POS Customer", {"customer_name": customer_name}, "name")
    if existing:
        return {"name": existing, "is_new": False}

    customer = frappe.new_doc("POS Customer")
    customer.customer_name = customer_name
    if phone:
        customer.phone = phone
    customer.insert()
    frappe.db.commit()

    return {"name": customer.name, "is_new": True}


# ── AI: Demand Forecasting ────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def predict_reorder(item_name, lookback_days=30):
    """
    Predict the reorder date and recommended quantity for a product using GPT-4o-mini.

    This is the AI Demand Forecasting feature.

    How it works:
    1. Fetch the last N days of sales for this item
    2. Compute daily average velocity
    3. Pass velocity + current stock to GPT-4o-mini for a human-readable recommendation
    4. Return the AI recommendation + raw numbers so the frontend can display both

    Args:
        item_name    (str): POS Item docname
        lookback_days (int): how many days of history to analyse (default: 30)
    """
    from openai import OpenAI

    if not item_name:
        frappe.throw("item_name is required")

    days = int(lookback_days)
    start_date = frappe.utils.add_days(frappe.utils.today(), -days)

    # Aggregate units sold per day for this item
    daily_sales = frappe.db.sql(
        """
        SELECT DATE(po.creation) AS sale_date, SUM(poi.qty) AS units_sold
        FROM `tabPOS Order Item` poi
        JOIN `tabPOS Order` po ON poi.parent = po.name
        WHERE poi.item = %(item)s
          AND po.docstatus = 1
          AND DATE(po.creation) >= %(start)s
        GROUP BY DATE(po.creation)
        ORDER BY sale_date ASC
        """,
        {"item": item_name, "start": start_date},
        as_dict=True,
    )

    # Compute average daily velocity
    total_sold = sum(r["units_sold"] for r in daily_sales) if daily_sales else 0
    avg_daily = round(total_sold / days, 2) if days > 0 else 0

    # Get current stock
    item_doc = frappe.get_doc("POS Item", item_name)
    current_stock = item_doc.get_available_stock()
    threshold = item_doc.low_stock_threshold or 10

    # Days of stock remaining at current velocity
    days_remaining = round(current_stock / avg_daily, 1) if avg_daily > 0 else None

    # Call GPT-4o-mini for a human-readable recommendation
    client = OpenAI(api_key=frappe.conf.get("openai_api_key"))

    prompt_data = {
        "item": item_name,
        "lookback_days": days,
        "total_sold": total_sold,
        "avg_daily_units": avg_daily,
        "current_stock": current_stock,
        "low_stock_threshold": threshold,
        "days_of_stock_remaining": days_remaining,
        "daily_breakdown": [dict(r) for r in daily_sales[-7:]],  # last 7 days
    }

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a demand forecasting assistant for a retail POS system in Bangladesh. "
                    "Analyse the sales data and give a concise reorder recommendation in 2-3 sentences. "
                    "Include: when to reorder, how much to order, and any trend you notice. "
                    "Speak directly to a shop owner."
                ),
            },
            {
                "role": "user",
                "content": f"Sales data for '{item_name}':\n{json.dumps(prompt_data, default=str)}",
            },
        ],
        max_tokens=200,
    )

    recommendation = response.choices[0].message.content

    return {
        "item_name": item_name,
        "current_stock": current_stock,
        "avg_daily_units": avg_daily,
        "days_remaining": days_remaining,
        "total_sold_last_n_days": total_sold,
        "lookback_days": days,
        "recommendation": recommendation,
    }


# ── AI: Sales Insights ────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def sales_insight(question, date=None):
    """
    Answer a natural-language question about today's sales using GPT-4o-mini.

    Example questions:
        "What sold most today?"
        "How much revenue did we make?"
        "Which items are running low on stock?"
    """
    from openai import OpenAI
    target_date = date or frappe.utils.today()

    rows = frappe.db.sql(
        """
        SELECT
            po.name          AS order_id,
            po.total_amount,
            po.grand_total,
            po.payment_method,
            poi.item_name,
            poi.qty,
            poi.amount
        FROM `tabPOS Order` po
        JOIN `tabPOS Order Item` poi ON poi.parent = po.name
        WHERE DATE(po.creation) = %(date)s
          AND po.docstatus = 1
        ORDER BY po.creation DESC
        LIMIT 100
        """,
        {"date": target_date},
        as_dict=True,
    )

    if not rows:
        return {"answer": f"No completed sales on {target_date} yet."}

    client = OpenAI(api_key=frappe.conf.get("openai_api_key"))
    data_text = json.dumps(rows[:50], default=str)

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a concise sales assistant for a retail POS system in Bangladesh. "
                    "Answer questions about sales data in 2-3 sentences. "
                    f"Today is {target_date}."
                ),
            },
            {
                "role": "user",
                "content": f"Sales data:\n{data_text}\n\nQuestion: {question}",
            },
        ],
        max_tokens=150,
    )

    return {"answer": response.choices[0].message.content}


# ── Reports ───────────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=False)
def daily_summary(date=None):
    """Return aggregated sales metrics for a given date (default: today)."""
    target_date = date or frappe.utils.today()

    result = frappe.db.sql(
        """
        SELECT
            COUNT(DISTINCT po.name)      AS total_orders,
            SUM(po.grand_total)          AS total_revenue,
            SUM(po.discount_amount)      AS total_discounts,
            COUNT(DISTINCT po.customer)  AS unique_customers
        FROM `tabPOS Order` po
        WHERE DATE(po.creation) = %(date)s
          AND po.docstatus = 1
        """,
        {"date": target_date},
        as_dict=True,
    )

    top_items = frappe.db.sql(
        """
        SELECT
            poi.item_name,
            SUM(poi.qty)    AS total_qty,
            SUM(poi.amount) AS total_revenue
        FROM `tabPOS Order Item` poi
        JOIN `tabPOS Order` po ON poi.parent = po.name
        WHERE DATE(po.creation) = %(date)s
          AND po.docstatus = 1
        GROUP BY poi.item_name
        ORDER BY total_qty DESC
        LIMIT 5
        """,
        {"date": target_date},
        as_dict=True,
    )

    return {
        "date": target_date,
        "summary": result[0] if result else {},
        "top_items": top_items,
    }
