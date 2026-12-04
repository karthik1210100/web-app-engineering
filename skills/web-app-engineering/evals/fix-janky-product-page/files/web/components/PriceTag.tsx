const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function PriceTag({ cents }: { cents: number }) {
  return <span className="price">{usd.format(cents / 100)}</span>;
}
