import { useState, type FormEvent } from "react";
import type { LinkDto } from "../../src/shared/contracts";
import { ApiError } from "../api/client";

type Props = { onCreate: (url: string) => Promise<LinkDto> };

export function NewLinkForm({ onCreate }: Props) {
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return; // a double click sends one request
    setPending(true);
    setErrors({});
    try {
      await onCreate(url.trim());
      setUrl("");
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors() : { form: "Something went wrong" });
    } finally {
      setPending(false);
    }
  }

  const urlError = errors.url ?? errors.form;
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="url">Long URL</label>
      <input id="url" type="url" inputMode="url" autoComplete="off" required value={url}
        onChange={(e) => setUrl(e.target.value)} aria-invalid={urlError ? true : undefined}
        aria-describedby={urlError ? "url-error" : undefined} />
      <button type="submit" disabled={pending}>{pending ? "Shortening…" : "Shorten"}</button>
      {urlError && <p id="url-error" role="alert">{urlError}</p>}
    </form>
  );
}
