// Import this FIRST in every React test file, then call withDom() at the top of the file.
// Registering happy-dom for the whole suite (a bunfig preload) replaces Bun's fetch, Request and Response,
// which breaks every server test that runs in the same process, so each React file turns it on and off.
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll } from "bun:test";
import userEvent from "@testing-library/user-event";

const register = () => { if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register({ url: "http://localhost/" }); };

// On first import, before React DOM loads: React DOM checks once, when it is imported, whether a DOM exists.
register();

/** bun test runs every file in one process and loads this module only once, so an import alone would give
 *  a DOM to the first React test file and none to the next. Each file calls this instead. */
export function withDom() {
  beforeAll(register);
  afterAll(() => GlobalRegistrator.unregister());
}

/** user-event's direct calls (userEvent.click, …) can keep the document of an earlier test file, which happy-dom
 *  has closed since ("Could not determine window of node"). Set one up in each test, on this file's document. */
export const setupUser = () => userEvent.setup({ document: globalThis.document });
