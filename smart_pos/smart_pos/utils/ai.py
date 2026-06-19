"""
smart_pos/utils/ai.py
---------------------
AI utilities: OpenAI embeddings, cosine similarity, semantic search helpers.

Design notes:
- OpenAI API key is stored in Frappe site config (frappe.conf), never in code.
  Set it with: bench --site <site> set-config openai_api_key "sk-..."
- Embeddings are stored as JSON strings in the `embedding` Long Text field
  on POS Item. This avoids a separate vector DB and keeps infra simple.
- Cosine similarity is computed in Python (no pgvector here — Frappe uses
  MariaDB, not PostgreSQL). For large catalogs (10k+ items), consider caching
  embeddings in Redis.
"""

import json
import math

import frappe


# ── Embedding generation ──────────────────────────────────────────────────────

def get_openai_client():
    """Return an OpenAI client using the API key stored in Frappe site config."""
    from openai import OpenAI
    api_key = frappe.conf.get("openai_api_key")
    if not api_key:
        frappe.throw("OpenAI API key not configured. Run: bench --site <site> set-config openai_api_key 'sk-...'")
    return OpenAI(api_key=api_key)


def generate_embedding(text: str) -> list[float]:
    """
    Generate a 1536-dim embedding vector for the given text.
    Uses text-embedding-3-small (cheap: $0.02 per 1M tokens).
    """
    client = get_openai_client()
    response = client.embeddings.create(
        model="text-embedding-3-small",
        input=text.strip(),
    )
    return response.data[0].embedding


def build_item_text(item_name: str, category: str = "", description: str = "") -> str:
    """
    Build the text string to embed for a POS Item.
    Combine name + category + description so the embedding captures all context.
    """
    parts = [item_name]
    if category:
        parts.append(category)
    if description:
        parts.append(description)
    return " ".join(parts)


# ── Similarity math ───────────────────────────────────────────────────────────

def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """
    Compute cosine similarity between two vectors.
    Returns a float in [-1, 1]. Higher = more similar.

    Why cosine and not euclidean?
    Cosine measures the angle between vectors, ignoring magnitude.
    This means "red cotton shirt" and "shirt made of red cotton" score high
    even though they have different word counts.
    """
    if len(vec_a) != len(vec_b):
        return 0.0

    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    mag_a = math.sqrt(sum(a ** 2 for a in vec_a))
    mag_b = math.sqrt(sum(b ** 2 for b in vec_b))

    if mag_a == 0 or mag_b == 0:
        return 0.0

    return dot / (mag_a * mag_b)


# ── Item embedding lifecycle ──────────────────────────────────────────────────

def embed_item(item_name: str) -> None:
    """
    Generate and store an embedding for a single POS Item.
    Called from hooks.py on after_insert and on_update.
    """
    doc = frappe.get_doc("POS Item", item_name)
    text = build_item_text(doc.item_name, doc.category or "", doc.description or "")

    try:
        embedding = generate_embedding(text)
        frappe.db.set_value("POS Item", item_name, "embedding", json.dumps(embedding))
        frappe.logger().info(f"[SmartPOS] Embedded item: {item_name}")
    except Exception as e:
        # Log but don't crash — missing embeddings are handled gracefully
        frappe.log_error(f"[SmartPOS] Failed to embed item {item_name}: {e}", "AI Embedding Error")


def on_item_save(doc, method=None):
    """
    Hook handler called by hooks.py after_insert / on_update on POS Item.
    Only re-embeds if relevant fields changed (avoids unnecessary API calls).
    """
    changed = (
        doc.is_new()
        or doc.has_value_changed("item_name")
        or doc.has_value_changed("category")
        or doc.has_value_changed("description")
    )
    if changed:
        embed_item(doc.name)


def embed_all_items() -> dict:
    """
    Batch-embed all active POS Items that are missing embeddings.
    Run manually: bench --site <site> execute smart_pos.utils.ai.embed_all_items
    Also runs daily via scheduler_events in hooks.py.
    """
    items = frappe.get_all(
        "POS Item",
        filters={"is_active": 1},
        fields=["name", "item_name", "category", "description", "embedding"],
    )

    embedded = 0
    skipped = 0
    failed = 0

    for item in items:
        if item.get("embedding"):
            skipped += 1
            continue
        try:
            text = build_item_text(item["item_name"], item["category"] or "", item["description"] or "")
            embedding = generate_embedding(text)
            frappe.db.set_value("POS Item", item["name"], "embedding", json.dumps(embedding))
            embedded += 1
        except Exception as e:
            frappe.log_error(f"[SmartPOS] Batch embed failed for {item['name']}: {e}", "AI Embedding Error")
            failed += 1

    frappe.db.commit()
    result = {"embedded": embedded, "skipped": skipped, "failed": failed}
    frappe.logger().info(f"[SmartPOS] embed_all_items: {result}")
    return result
