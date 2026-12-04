import _ from "lodash";
import { useEffect, useState } from "react";
import { getMe, getProducts, searchProducts, type Me, type ProductSummary } from "./api";
import { CategoryChips } from "./components/CategoryChips";
import { ProductCard } from "./components/ProductCard";
import { ProductDetails } from "./components/ProductDetails";
import { SearchBox } from "./components/SearchBox";

type SortKey = "featured" | "price-low" | "price-high" | "name";

const PAGE_SIZE = 60;

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductSummary[] | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("featured");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [cart, setCart] = useState<number[]>([]);
  const [selected, setSelected] = useState<ProductSummary | null>(null);

  useEffect(() => {
    async function load() {
      setMe(await getMe());
      setProducts(await getProducts());
    }
    load();
  }, []);

  function onSearch(value: string) {
    setQuery(value);
    setShown(PAGE_SIZE);
    if (!value.trim()) {
      setResults(null);
      return;
    }
    searchProducts(value).then(setResults);
  }

  if (!products) return null;

  const categories = _.uniq(products.map((p) => p.category)).sort();
  const counts = _.countBy(products, "category");
  const source = results ?? products;
  const filtered = category ? source.filter((p) => p.category === category) : source;
  const sorted =
    sortKey === "price-high" ? _.orderBy(filtered, ["priceCents"], ["desc"])
    : sortKey === "price-low" ? _.sortBy(filtered, "priceCents")
    : sortKey === "name" ? _.sortBy(filtered, "name")
    : _.sortBy(filtered, "featuredRank");

  return (
    <div className="page">
      <header className="top">
        <h1>Homegoods</h1>
        <span className="greeting">Hi, {me?.name}</span>
        <span className="cart">Cart ({cart.length})</span>
      </header>

      <div className="toolbar">
        <SearchBox value={query} onChange={onSearch} />
        <select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
          <option value="featured">Featured</option>
          <option value="price-low">Price: low to high</option>
          <option value="price-high">Price: high to low</option>
          <option value="name">Name</option>
        </select>
      </div>

      <CategoryChips categories={categories} counts={counts} selected={category} onSelect={setCategory} />

      <div className="grid">
        {sorted.slice(0, shown).map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onOpen={setSelected}
            onAdd={(p) => setCart((items) => [...items, p.id])}
          />
        ))}
      </div>

      {sorted.length > shown && (
        <button className="more" onClick={() => setShown((n) => n + PAGE_SIZE)}>Show more</button>
      )}

      {selected && <ProductDetails product={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
