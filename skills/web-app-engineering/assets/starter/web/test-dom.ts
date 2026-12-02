// Import this FIRST in React test files only. Registering happy-dom globally (a
// bunfig preload) replaces Bun's fetch, Request and Response, which breaks every
// server test that runs in the same process.
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
afterAll(() => GlobalRegistrator.unregister());
