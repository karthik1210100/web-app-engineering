import _ from "lodash";
import { useEffect, useState } from "react";
import { getReviews, type ProductSummary, type Review } from "../api";
import { CartIcon } from "./CartIcon";
import { PriceTag } from "./PriceTag";

type Props = {
  product: ProductSummary;
  onOpen: (product: ProductSummary) => void;
  onAdd: (product: ProductSummary) => void;
};

export function ProductCard({ product, onOpen, onAdd }: Props) {
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    getReviews(product.id).then(setReviews);
  }, [product.id]);

  const average = reviews.length ? _.meanBy(reviews, "rating") : null;

  return (
    <div className="card" onClick={() => onOpen(product)}>
      <img className="card-image" src={product.image} alt={product.name} />
      <div className="card-body">
        <h3>{product.name}</h3>
        <PriceTag cents={product.priceCents} />
        {average !== null && (
          <span className="rating">★ {average.toFixed(1)} ({reviews.length})</span>
        )}
      </div>
      <button
        className="icon-button"
        onClick={(e) => {
          e.stopPropagation();
          onAdd(product);
        }}
      >
        <CartIcon />
      </button>
    </div>
  );
}
