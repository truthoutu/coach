"use client";

import { useEffect, useState } from "react";

interface Thread {
  available: boolean;
  messages?: { id: string; senderRole: "ADMIN" | "CUSTOMER"; body: string }[];
}

export default function OrderMessages({ number, admin = false }: { number: string; admin?: boolean }) {
  const url = `/api/${admin ? "admin" : "checkout"}/order-messages?order=${encodeURIComponent(number)}`;
  const [thread, setThread] = useState<Thread | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const current: Thread = await response.json();
        if (controller.signal.aborted) return;
        setThread(current);
        if (current.available) timer = setTimeout(refresh, 10000);
      } catch {
        if (!controller.signal.aborted) setError("Order messages could not be loaded.");
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, revision]);

  if (!thread?.available) return error ? <p role="alert">{error}</p> : null;
  return <section className="border border-hairline bg-white p-4 text-left text-sm">
    <h2 className="font-bold">Order messages</h2>
    <p className="mt-1 text-xs text-ink-soft">
      Messages sent by our customer care team appear here and on your order page.
    </p>
    <ul className="my-3 space-y-2">{thread.messages?.map(message => <li key={message.id} className="break-words">
      <strong>{message.senderRole === "ADMIN" ? "COACH customer care" : "You"}</strong> · {message.body}
    </li>)}</ul>
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy || !draft.trim()) return;
      setBusy(true);
      setError("");
      try {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: draft.trim() }) });
        if (!response.ok) throw new Error();
        setThread(await response.json());
        setDraft("");
        setRevision(value => value + 1);
      } catch {
        setError("Your message could not be sent. Please try again.");
      } finally { setBusy(false); }
    }}>
      <label className="block">Message<textarea className="mt-1 block w-full border border-hairline p-2" maxLength={1000} required value={draft} onChange={e => setDraft(e.target.value)} /></label>
      <button className="mt-2 bg-black px-4 py-2 font-semibold text-white" disabled={busy || !draft.trim()}>Send message</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </section>;
}
