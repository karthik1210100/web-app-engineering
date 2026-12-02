import { useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import { logIn, signUp } from "../api/auth";

export function AuthForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "signup" ? signUp : logIn;
    setPending(true);
    setErrors({});
    try {
      await action({ email: String(form.get("email")), password: String(form.get("password")) });
      onSignedIn();
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors() : { form: "Something went wrong" });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label="Sign in" noValidate>
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="email" required aria-invalid={errors.email ? true : undefined} />
      <label htmlFor="password">Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required minLength={10} />
      <button type="submit" value="login" disabled={pending}>Log in</button>
      <button type="submit" value="signup" disabled={pending}>Create account</button>
      {Object.values(errors)[0] && <p role="alert">{Object.values(errors)[0]}</p>}
    </form>
  );
}
