export function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      className="search"
      type="search"
      placeholder="Search products"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
