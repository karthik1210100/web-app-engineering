import { z } from "zod";
import type { Credentials } from "../../src/shared/contracts";
import { request } from "./client";

const Ok = z.object({ ok: z.literal(true) });
export const signUp = (c: Credentials) => request("/api/auth/signup", Ok, { method: "POST", body: c });
export const logIn = (c: Credentials) => request("/api/auth/login", Ok, { method: "POST", body: c });
