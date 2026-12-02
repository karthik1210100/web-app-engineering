import { z } from "zod";
import { LinkDto, LinkPage } from "../../src/shared/contracts";
import { request } from "./client";

export const listLinks = (cursor: string | null, signal?: AbortSignal) =>
  request(`/api/links?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, LinkPage, signal ? { signal } : {});
export const createLink = (url: string) => request("/api/links", LinkDto, { method: "POST", body: { url } });
export const deleteLink = (id: string) => request(`/api/links/${encodeURIComponent(id)}`, z.null(), { method: "DELETE" });
