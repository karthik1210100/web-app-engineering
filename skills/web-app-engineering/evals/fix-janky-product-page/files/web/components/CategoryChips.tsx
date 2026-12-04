type Props = {
  categories: string[];
  counts: Record<string, number>;
  selected: string | null;
  onSelect: (category: string | null) => void;
};

export function CategoryChips({ categories, counts, selected, onSelect }: Props) {
  return (
    <div className="chips">
      <button className={selected === null ? "chip active" : "chip"} onClick={() => onSelect(null)}>All</button>
      {categories.map((c) => (
        <button key={c} className={selected === c ? "chip active" : "chip"} onClick={() => onSelect(c)}>
          {c} <span className="count">{counts[c]}</span>
        </button>
      ))}
    </div>
  );
}
