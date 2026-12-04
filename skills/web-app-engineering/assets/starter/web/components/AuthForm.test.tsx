/// <reference lib="dom" />
import { setupUser, withDom } from "../test-dom";
import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { AuthForm } from "./AuthForm";

withDom();

const realFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = realFetch; });

function answer(status: number, body: unknown) {
  const fetch = mock(async (_path: string, _init?: RequestInit) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
}

test("a refused log-in shows the server's message and lets the user try again (S-16)", async () => {
  const user = setupUser();
  answer(401, { errors: [{ detail: "Wrong email or password" }] });
  const onSignedIn = mock(() => {});
  const { getByLabelText, getByRole, findByRole } = render(<AuthForm onSignedIn={onSignedIn} />);
  await user.type(getByLabelText("Email"), "me@example.com");
  await user.type(getByLabelText("Password"), "not-my-password");
  await user.click(getByRole("button", { name: "Log in" }));

  expect((await findByRole("alert")).textContent).toBe("Wrong email or password");
  expect(getByRole("button", { name: "Log in" }).hasAttribute("disabled")).toBe(false);
  expect(onSignedIn).not.toHaveBeenCalled();
});

test("Create account posts to the sign-up route and signs the user in (S-17)", async () => {
  const user = setupUser();
  const fetch = answer(201, { ok: true });
  const onSignedIn = mock(() => {});
  const { getByLabelText, getByRole } = render(<AuthForm onSignedIn={onSignedIn} />);
  await user.type(getByLabelText("Email"), "new@example.com");
  await user.type(getByLabelText("Password"), "a-long-password");
  await user.click(getByRole("button", { name: "Create account" }));

  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]![0]).toBe("/api/auth/signup");
  expect(onSignedIn).toHaveBeenCalledTimes(1);
});
