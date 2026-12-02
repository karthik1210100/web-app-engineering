// Today's exchange rate from our provider.
export async function getRate(currency: string): Promise<number> {
  if (currency === "USD") return 1;
  const res = await fetch(`https://rates.example-provider.test/latest?base=USD&symbols=${currency}`);
  const data = (await res.json()) as { rates: Record<string, number> };
  return data.rates[currency]!;
}
