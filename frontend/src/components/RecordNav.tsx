import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

// Faixa de métricas compacta — em vez de 3 cards com ícone-em-caixa
// (padrão de dashboard genérico), uma única tira com divisórias internas,
// como o rodapé de status de um sistema de registros.
export function MetricsBar({
  items,
}: {
  items: { label: string; value: string | number; tone?: "default" | "danger" }[];
}) {
  return (
    <div className="panel flex flex-wrap">
      {items.map((item, i) => (
        <div
          key={item.label}
          className={`flex-1 min-w-[140px] px-5 py-3.5 ${i > 0 ? "border-l border-ink-100" : ""}`}
        >
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-400">
            {item.label}
          </div>
          <div
            className={`text-xl font-bold tabular-nums mt-0.5 ${
              item.tone === "danger" && Number(item.value) > 0 ? "text-red-600" : "text-ink-900"
            }`}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}

export interface Crumb {
  label: string;
  to?: string;
  icon?: ReactNode;
}

// Trilha de navegação em forma de caminho de pastas: Alas / Ala Camões.
export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-400 mb-1.5">
      {crumbs.map((c, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <span key={i} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight size={12} className="text-ink-300" />}
            {c.to && !isLast ? (
              <Link to={c.to} className="inline-flex items-center gap-1 hover:text-brand transition-colors">
                {c.icon}
                {c.label}
              </Link>
            ) : (
              <span className={`inline-flex items-center gap-1 ${isLast ? "text-ink-600 font-semibold" : ""}`}>
                {c.icon}
                {c.label}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
