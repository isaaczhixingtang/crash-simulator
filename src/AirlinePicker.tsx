import { useState } from "react";
import { airlines, byId, reference, searchAirlines } from "./airlines";
import type { Livery } from "./livery";
import { Check, ChevronDown } from "lucide-react";

export function AirlinePicker({
  selected,
  apply,
}: {
  selected?: string;
  apply: (design: Partial<Livery>) => void;
}) {
  const [query, setQuery] = useState("");
  const current = selected && byId.get(selected);
  const results = searchAirlines(query);
  return (
    <details className="airlines" open>
      <summary>
        <ChevronDown size={15} />
        {current ? current.name : "Airlines"}{" "}
        <span>
          {results.length} / {airlines.length}
        </span>
      </summary>
      <input
        type="search"
        aria-label="Airline or country"
        placeholder="Search airline or country"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="airline-list" key={query}>
        {!results.length && <p>No matches. Try another airline or country.</p>}
        {results.map(({ id, country, name, base, primary, accent }, i) => (
          <div key={id}>
            {results[i - 1]?.country !== country && <h3>{country}</h3>}
            <button
              aria-pressed={selected === id}
              onClick={() =>
                apply({ airline: id, base, primary, accent, pattern: "None" })
              }
            >
              <i
                style={{
                  background: `linear-gradient(120deg, ${base} 35%, ${accent} 35% 53%, ${primary} 53%)`,
                }}
              />
              {name}
              {selected === id && <Check size={14} />}
            </button>
          </div>
        ))}
      </div>
      {current && (
        <a href={reference(current)} target="_blank" rel="noreferrer">
          Aircraft photo · Wikimedia Commons ↗
        </a>
      )}
    </details>
  );
}
