import { useState, useRef, useEffect } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

const MODEL = "gpt-4o-mini";

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setError(null);
    setInput("");

    const next: Message[] = [...messages, { role: "user", content: text }];
    // Optimistically add an empty assistant message we'll stream into.
    setMessages([...next, { role: "assistant", content: "" }]);
    setBusy(true);

    try {
      // Same-origin call. ooda's proxy (or the dev middleware) injects the
      // OpenAI key server-side — it is NEVER present in this browser code.
      const res = await fetch("/__ooda/proxy/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, messages: next, stream: true }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Request failed (${res.status}). Is the proxy configured?`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // OpenAI streams Server-Sent Events: lines of `data: {json}` / `data: [DONE]`.
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") continue;
          try {
            const delta = JSON.parse(payload)?.choices?.[0]?.delta?.content;
            if (delta) appendToLast(setMessages, delta);
          } catch {
            // ignore keep-alive / partial frames
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // Drop the empty assistant bubble on failure.
      setMessages((m) => (m[m.length - 1]?.content === "" ? m.slice(0, -1) : m));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex h-screen flex-col bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 px-4 py-3">
        <h1 className="text-sm font-semibold">AI Chat</h1>
        <p className="text-xs text-neutral-500">
          Streamed via ooda's secret-injecting proxy — the API key never reaches the browser.
        </p>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-2xl space-y-4">
          {messages.length === 0 && (
            <p className="text-center text-sm text-neutral-400">
              Ask anything to get started.
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div
                className={
                  "max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm " +
                  (m.role === "user"
                    ? "bg-neutral-900 text-white"
                    : "border border-neutral-200 bg-white text-neutral-900")
                }
              >
                {m.content || (busy ? "…" : "")}
              </div>
            </div>
          ))}
          {error && <p className="text-center text-sm text-red-600">{error}</p>}
        </div>
      </div>

      <form onSubmit={send} className="border-t border-neutral-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message…"
            className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "…" : "Send"}
          </button>
        </div>
      </form>
    </main>
  );
}

/** Append a streamed token to the last (assistant) message. */
function appendToLast(
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>,
  delta: string,
) {
  setMessages((m) => {
    const copy = m.slice();
    const last = copy[copy.length - 1];
    if (last) copy[copy.length - 1] = { ...last, content: last.content + delta };
    return copy;
  });
}
