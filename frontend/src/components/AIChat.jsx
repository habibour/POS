/**
 * AIChat — Natural language sales insights widget.
 * User types a question, GPT-4o-mini answers using today's sales data.
 *
 * Example questions:
 *   "What sold most today?"
 *   "How much revenue did we make?"
 *   "Which payment method was most popular?"
 */

import { useState } from "react";
import { salesInsight } from "../api/frappe";

const SUGGESTIONS = [
  "What sold most today?",
  "How much revenue did we make?",
  "Which payment method is most popular?",
];

export default function AIChat() {
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Ask me anything about today's sales! 📊" },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const ask = async (question) => {
    if (!question.trim()) return;
    const userMsg = { role: "user", text: question };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const data = await salesInsight(question);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: data.answer },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: "Sorry, couldn't fetch insights right now." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card shadow-sm h-100 d-flex flex-column">
      <div className="card-header bg-dark text-white fw-semibold">
        <i className="bi bi-robot me-2" />
        AI Sales Insights
      </div>

      {/* Message thread */}
      <div
        className="flex-grow-1 p-3 overflow-auto"
        style={{ maxHeight: "300px", background: "#f9f9f9" }}
      >
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`mb-2 d-flex ${msg.role === "user" ? "justify-content-end" : "justify-content-start"}`}
          >
            <div
              className={`rounded px-3 py-2 small ${
                msg.role === "user"
                  ? "bg-primary text-white"
                  : "bg-white border text-dark"
              }`}
              style={{ maxWidth: "85%" }}
            >
              {msg.text}
            </div>
          </div>
        ))}
        {loading && (
          <div className="text-muted small ps-1">
            <span className="spinner-border spinner-border-sm me-2" />
            Thinking…
          </div>
        )}
      </div>

      {/* Suggestion pills */}
      <div className="px-3 pt-2 d-flex gap-2 flex-wrap">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            className="btn btn-outline-secondary btn-sm"
            onClick={() => ask(s)}
            disabled={loading}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input */}
      <div className="p-3 d-flex gap-2">
        <input
          className="form-control form-control-sm"
          placeholder="Ask a question…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && ask(input)}
          disabled={loading}
        />
        <button
          className="btn btn-dark btn-sm"
          onClick={() => ask(input)}
          disabled={loading || !input.trim()}
        >
          <i className="bi bi-send" />
        </button>
      </div>
    </div>
  );
}
