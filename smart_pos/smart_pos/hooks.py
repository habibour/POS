app_name = "smart_pos"
app_title = "Smart POS"
app_publisher = "Habib"
app_description = "AI-powered Point of Sale system built on Frappe"
app_email = "rocketscientistxx@gmail.com"
app_license = "MIT"
app_version = "0.1.0"

# ── DocType events ────────────────────────────────────────────────────────────
# Run code when Frappe lifecycle events fire on specific DocTypes.
# Pattern: doc_events = { "DocType Name": { "event": "app.module.function" } }

doc_events = {
    "POS Item": {
        # Re-generate embedding whenever a product is saved so semantic search
        # always reflects the latest item name / description / category.
        "after_insert": "smart_pos.utils.ai.on_item_save",
        "on_update": "smart_pos.utils.ai.on_item_save",
    }
}

# ── Scheduled tasks ───────────────────────────────────────────────────────────
# Frappe's built-in scheduler (backed by Redis + Celery beat) calls these.
# Add the Frappe scheduler worker to docker-compose to activate: frappe worker
# and bench schedule (or bench start if using development mode).

scheduler_events = {
    "daily": [
        # Re-embed any items whose embeddings are missing (runs once per day)
        "smart_pos.utils.ai.embed_all_items",
        # Send low-stock alerts for items below their threshold
        "smart_pos.tasks.stock_alerts.check_low_stock",
    ]
}

# ── Website ───────────────────────────────────────────────────────────────────
# If you add a custom web page, list its JS/CSS here.
# app_include_css = ["/assets/smart_pos/css/smart_pos.css"]
# app_include_js = ["/assets/smart_pos/js/smart_pos.js"]

# ── Fixtures ─────────────────────────────────────────────────────────────────
# Export these DocTypes with `bench export-fixtures`
fixtures = ["Custom Field", "Property Setter"]
