// Import this first in React test files only. Registering happy-dom for the whole run
// would replace Bun's fetch, Request and Response and break the server tests.
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost/" });
afterAll(() => GlobalRegistrator.unregister());
