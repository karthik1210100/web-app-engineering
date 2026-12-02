import { openDb } from "./db";

const db = openDb();
const products: [string, number][] = [
  ["Ceramic mug", 1200], ["Linen tote bag", 2400], ["Notebook, dotted", 900], ["Fountain pen", 4500], ["Desk lamp", 6900],
];
for (const [name, price] of products) db.query("INSERT INTO products (name, price_cents) VALUES (?, ?)").run(name, price);
console.log(`Seeded ${products.length} products`);
