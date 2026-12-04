import type { Product, ProductSummary, Review, SearchHit } from "../src/catalog";

export type { Product, ProductSummary, Review, SearchHit };
export type Me = { id: number | null; name: string };

export async function getMe(): Promise<Me> {
  const res = await fetch("/api/me");
  return res.json();
}

export async function getProducts(): Promise<ProductSummary[]> {
  const res = await fetch("/api/products");
  return res.json();
}

export async function getProduct(id: number): Promise<Product> {
  const res = await fetch(`/api/products/${id}`);
  return res.json();
}

export async function getReviews(productId: number): Promise<Review[]> {
  const res = await fetch(`/api/products/${productId}/reviews`);
  return res.json();
}

export async function searchProducts(query: string): Promise<SearchHit[]> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  return res.json();
}
