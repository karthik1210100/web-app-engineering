// The API contract: one zod schema per request and response, imported by the
// server (to validate) and by the browser client (to parse). Types derive from
// the schemas, so the type and the runtime check can't drift apart.
import { z } from "zod";

export const Credentials = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address")),
  password: z.string().min(10, "Use at least 10 characters").max(128),
});
export type Credentials = z.infer<typeof Credentials>;

export const CreateLinkInput = z.object({
  url: z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: "Enter a full http:// or https:// address" }).max(2048),
});
export type CreateLinkInput = z.infer<typeof CreateLinkInput>;

export const ListLinksQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).optional(),
});

export const LinkDto = z.object({
  id: z.string(),
  code: z.string(),
  url: z.string(),
  clicks: z.number().int(),
  createdAt: z.iso.datetime(),
});
export type LinkDto = z.infer<typeof LinkDto>;

export const LinkPage = z.object({ links: z.array(LinkDto), nextCursor: z.string().nullable() });
export type LinkPage = z.infer<typeof LinkPage>;

export const FieldError = z.object({ field: z.string().optional(), detail: z.string() });
export const ErrorBody = z.object({ errors: z.array(FieldError) });
export type FieldError = z.infer<typeof FieldError>;
