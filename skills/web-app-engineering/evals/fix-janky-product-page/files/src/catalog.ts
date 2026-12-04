// The demo catalogue. It's generated from a fixed seed, so every start (and every test run)
// sees exactly the same products and reviews.

export type Product = {
  id: number;
  name: string;
  category: string;
  priceCents: number;
  featuredRank: number;
  image: string;
  description: string;
};

export type ProductSummary = Omit<Product, "description">;

export type Review = { id: number; author: string; rating: number; body: string; createdAt: string };

export type SearchHit = ProductSummary & { score: number; snippet: string };

const CATEGORIES: Record<string, readonly string[]> = {
  Lighting: ["Desk Lamp", "Floor Lamp", "Pendant Light", "Wall Sconce", "Table Lamp", "Lantern"],
  Furniture: ["Side Table", "Armchair", "Bookshelf", "Coffee Table", "Stool", "Bench", "Desk"],
  Textiles: ["Throw Pillow", "Blanket", "Rug", "Curtain", "Table Runner", "Duvet Cover"],
  Kitchen: ["Mug", "Serving Bowl", "Cutting Board", "Teapot", "Carafe", "Plate Set"],
  Decor: ["Vase", "Mirror", "Wall Clock", "Planter", "Picture Frame", "Candle Holder"],
  Outdoor: ["Planter Box", "Lounge Chair", "Bird Feeder", "Garden Stool", "Hammock", "Lantern"],
};
const MATERIALS = ["Walnut", "Oak", "Linen", "Brass", "Ceramic", "Rattan", "Marble", "Copper", "Wool", "Cotton", "Bamboo", "Velvet", "Stoneware", "Glass", "Leather", "Teak"];
const COLLECTIONS = ["Classic", "Modern", "Minimal", "Nordic", "Studio", "Heritage", "Coastal", "Urban"];
const SENTENCES = [
  "Made from responsibly sourced {material}.",
  "Finished by hand in small batches at our partner workshop.",
  "Designed to fit compact apartments and larger spaces alike.",
  "Pairs well with the rest of the {collection} collection.",
  "Wipe clean with a soft, damp cloth and avoid harsh detergents.",
  "Every piece varies slightly in grain, glaze and tone.",
  "Ships flat-packed with all fittings and a printed guide included.",
  "Backed by our two-year warranty and free returns within 30 days.",
  "A quiet, timeless shape that works in almost any room.",
  "Tested for everyday use in busy households with kids and pets.",
  "The {material} is treated to resist stains and fading in sunlight.",
  "Customers often buy it as a housewarming or wedding gift.",
];
const AUTHORS = ["Priya", "Tom", "Aisha", "Mateo", "Hannah", "Kenji", "Olivia", "Ravi", "Sofia", "Daniel", "Mei", "Lucas"];
const REVIEW_LINES = [
  "Exactly as pictured and well packed.",
  "Took a while to arrive but worth the wait.",
  "The finish is lovely, feels much more expensive than it was.",
  "Smaller than I expected, check the dimensions.",
  "Second one I've bought, still very happy.",
  "Assembly was easy, about ten minutes.",
  "Colour is a little darker than the photos.",
  "Great value, would recommend to friends.",
];

// mulberry32: a tiny seeded PRNG, good enough for demo data.
function seeded(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)]!;
}

export function buildCatalog(count = 2000): Product[] {
  const rand = seeded(20261203);
  const categories = Object.keys(CATEGORIES);
  const products: Product[] = [];
  for (let id = 1; id <= count; id++) {
    const category = pick(rand, categories);
    const material = pick(rand, MATERIALS);
    const collection = pick(rand, COLLECTIONS);
    const noun = pick(rand, CATEGORIES[category]!);
    const sentences = Array.from({ length: 5 + Math.floor(rand() * 3) }, () =>
      pick(rand, SENTENCES).replace("{material}", material.toLowerCase()).replace("{collection}", collection),
    );
    products.push({
      id,
      name: `${collection} ${material} ${noun}`,
      category,
      priceCents: Math.round(9 + rand() * 490) * 100 - 1,
      featuredRank: Math.floor(rand() * count),
      image: `/images/${id}.svg`,
      description: sentences.join(" "),
    });
  }
  return products;
}

export function summary(product: Product): ProductSummary {
  const { description: _description, ...rest } = product;
  return rest;
}

export function reviewsFor(productId: number): Review[] {
  const rand = seeded(productId * 7919);
  const count = Math.floor(rand() * 13);
  return Array.from({ length: count }, (_, i) => {
    const day = 1 + Math.floor(rand() * 28);
    const month = 1 + Math.floor(rand() * 12);
    return {
      id: productId * 100 + i,
      author: pick(rand, AUTHORS),
      rating: Math.min(5, 2 + Math.floor(rand() * 4) + (rand() > 0.6 ? 1 : 0)),
      body: `${pick(rand, REVIEW_LINES)} ${pick(rand, REVIEW_LINES)}`,
      createdAt: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    };
  });
}

function occurrences(text: string, term: string): number {
  let count = 0;
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) count++;
  return count;
}

// Levenshtein distance, used to rank names that are close to what was typed.
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

function snippet(description: string, terms: string[]): string {
  const lower = description.toLowerCase();
  const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0)));
  const start = Math.max(0, at - 40);
  const text = description.slice(start, at + 80).trim();
  return `${start > 0 ? "…" : ""}${text}${at + 80 < description.length ? "…" : ""}`;
}

// Every term must appear in the name or description. Name matches count for more, and names that
// are close to a term (typos, plurals) get a small boost.
export function searchProducts(products: Product[], query: string, limit = 24): SearchHit[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const product of products) {
    const name = product.name.toLowerCase();
    const text = `${name} ${product.description.toLowerCase()}`;
    if (!terms.every((term) => text.includes(term))) continue;
    let score = 0;
    for (const term of terms) {
      score += occurrences(name, term) * 5 + occurrences(text, term);
      for (const word of text.split(/\W+/)) score += Math.max(0, 2 - editDistance(word, term)) / 10;
    }
    hits.push({ ...summary(product), score, snippet: snippet(product.description, terms) });
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return hits.slice(0, limit);
}
