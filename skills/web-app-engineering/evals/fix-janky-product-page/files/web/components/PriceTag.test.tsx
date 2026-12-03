/// <reference lib="dom" />
import "../test-dom";
import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { PriceTag } from "./PriceTag";

afterEach(cleanup);

test("formats cents as US dollars", () => {
  const { container } = render(<PriceTag cents={129999} />);
  expect(container.textContent).toBe("$1,299.99");
});
