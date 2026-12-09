import { useEffect, useRef, useState } from "react";
import { Send, Sparkles } from "lucide-react";
import axiosInstance from "../lib/axios";

const FALLBACK = [
  "What is running low?",
  "What is my best selling product?",
  "Who is my top customer?",
  "How are sales this month?",
  "Which products never sold?",
];

// Ask a plain question about stock, sales or customers. Answers come from the
// account's own numbers (rule-based on the server); nothing is invented.
function AskBusinessCard() {
  const inputRef = useRef(null);
  const [value, setValue] = useState("");
  const [thread, setThread] = useState([]);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState(FALLBACK);

  useEffect(() => {
    axiosInstance
      .get("dashboard/ask/suggestions")
      .then(({ data }) => Array.isArray(data?.suggestions) && data.suggestions.length && setSuggestions(data.suggestions))
      .catch(() => {});
  }, []);

  const ask = async (text) => {
    const question = String(text ?? value).trim();
    if (!question || busy) return;
    setBusy(true);
    setValue("");
    setThread((t) => [{ question, pending: true }, ...t]);
    try {
      const { data } = await axiosInstance.post("dashboard/ask", { question });
      setThread((t) => [{ question, reply: data }, ...t.slice(1)]);
    } catch (error) {
      setThread((t) => [
        { question, reply: { answer: error?.response?.data?.message || "Could not answer that right now.", items: [], suggestions: [] } },
        ...t.slice(1),
      ]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <section aria-label="Ask about your business" className="souq-card mb-[15px]">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-souq-primary">
          <Sparkles size={19} color="#062B3F" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Ask about your business</h2>
          <p className="text-[12.5px] text-souq-muted">Answers come straight from your sales, stock and customers</p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
        className="flex items-center gap-2.5"
      >
        <label className="flex min-h-[48px] min-w-0 flex-1 items-center rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={300}
            aria-label="Your question"
            placeholder="e.g. What is running low?"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !value.trim()}
          className="flex min-h-[48px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 disabled:opacity-60"
        >
          <Send size={16} aria-hidden="true" /> Ask
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => ask(q)}
            disabled={busy}
            className="rounded-full border border-souq-line bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-souq-ink-soft hover:border-souq-blue hover:text-souq-ink disabled:opacity-60"
          >
            {q}
          </button>
        ))}
      </div>

      {thread.length > 0 && (
        <ul className="mt-4 space-y-3" aria-live="polite">
          {thread.map((entry, index) => (
            <li key={`${index}-${entry.question}`} className="rounded-2xl border border-souq-line p-4">
              <p className="text-[12.5px] font-semibold text-souq-muted">{entry.question}</p>
              {entry.pending ? (
                <p className="mt-1.5 text-sm text-souq-muted">Looking…</p>
              ) : (
                <>
                  <p className="mt-1.5 text-sm font-medium text-souq-ink">{entry.reply.answer}</p>
                  {entry.reply.items?.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-souq-ink-soft">
                      {entry.reply.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default AskBusinessCard;
