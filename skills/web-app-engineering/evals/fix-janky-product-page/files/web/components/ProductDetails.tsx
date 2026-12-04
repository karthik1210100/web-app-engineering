import { useEffect, useState } from "react";
import { getProduct, type Product, type ProductSummary } from "../api";
import { PriceTag } from "./PriceTag";

export function ProductDetails({ product, onClose }: { product: ProductSummary; onClose: () => void }) {
  const [details, setDetails] = useState<Product | null>(null);

  useEffect(() => {
    getProduct(product.id).then(setDetails);
  }, [product.id]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="details" onClick={(e) => e.stopPropagation()}>
        <img className="details-image" src={product.image} alt={product.name} />
        <h2>{product.name}</h2>
        <PriceTag cents={product.priceCents} />
        <p>{details?.description}</p>
        <button onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
