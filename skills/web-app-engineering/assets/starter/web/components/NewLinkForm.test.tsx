/// <reference lib="dom" />
import "../test-dom";
import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../api/client";
import { NewLinkForm } from "./NewLinkForm";

afterEach(cleanup);

test("shows the server's field error and keeps what the user typed (S-02)", async () => {
  const onCreate = mock(async () => { throw new ApiError(422, [{ field: "url", detail: "Enter a full http:// or https:// address" }]); });
  // Queries from render(), not `screen`: screen binds to document when it is imported.
  const { getByLabelText, getByRole, findByRole } = render(<NewLinkForm onCreate={onCreate} />);
  await userEvent.type(getByLabelText("Long URL"), "javascript:alert(1)");
  // act() around the click also flushes the state update that follows the rejected promise.
  await act(() => userEvent.click(getByRole("button", { name: "Shorten" })));
  expect((await findByRole("alert")).textContent).toBe("Enter a full http:// or https:// address");
  expect(getByLabelText("Long URL").getAttribute("aria-invalid")).toBe("true");
  expect((getByLabelText("Long URL") as HTMLInputElement).value).toBe("javascript:alert(1)");
});

test("a double click sends one request (S-09)", async () => {
  let release!: () => void;
  const onCreate = mock(() => new Promise<never>((_, reject) => { release = () => reject(new Error("x")); }));
  const { getByLabelText, getByRole } = render(<NewLinkForm onCreate={onCreate} />);
  await userEvent.type(getByLabelText("Long URL"), "https://example.com");
  await userEvent.dblClick(getByRole("button", { name: "Shorten" }));
  expect(onCreate).toHaveBeenCalledTimes(1);
  await act(async () => release());
});
