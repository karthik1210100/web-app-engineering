import { useEffect, useState } from "react";
import type { LinkDto } from "../src/shared/contracts";
import { ApiError } from "./api/client";
import { createLink, listLinks } from "./api/links";
import { AuthForm } from "./components/AuthForm";
import { NewLinkForm } from "./components/NewLinkForm";

type State = { status: "loading" } | { status: "signed-out" } | { status: "error"; message: string } | { status: "ready"; links: LinkDto[] };

export function App() {
  const [state, setState] = useState<State>({ status: "loading" });

  const [reload, setReload] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    listLinks(null, ctrl.signal)
      .then((page) => setState({ status: "ready", links: page.links }))
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return setState({ status: "signed-out" });
        setState({ status: "error", message: err instanceof ApiError ? err.message : "Could not load links" });
      });
    return () => ctrl.abort();
  }, [reload]);

  async function onCreate(url: string) {
    const link = await createLink(url);
    setState((s) => (s.status === "ready" ? { status: "ready", links: [link, ...s.links] } : s));
    return link;
  }

  return (
    <main>
      <h1>Links</h1>
      {state.status === "signed-out" && <AuthForm onSignedIn={() => setReload((n) => n + 1)} />}
      {state.status === "ready" && <NewLinkForm onCreate={onCreate} />}
      {state.status === "loading" && <p aria-live="polite">Loading…</p>}
      {state.status === "error" && <p role="alert">{state.message}</p>}
      {state.status === "ready" && state.links.length === 0 && <p>No links yet. Shorten your first one above.</p>}
      {state.status === "ready" && state.links.length > 0 && (
        <ul>
          {state.links.map((l) => (
            <li key={l.id}><a href={`/s/${l.code}`}>/s/{l.code}</a> → {l.url} ({l.clicks} clicks)</li>
          ))}
        </ul>
      )}
    </main>
  );
}
