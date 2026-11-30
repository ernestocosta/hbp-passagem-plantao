import { Link } from "react-router-dom";
import { Folder } from "lucide-react";

export interface FolderEntry {
  key: string;
  to: string;
  tag: string;
  titulo: string;
  descricao?: string;
  total: number;
  totalLabel?: string;
  criticos?: number;
}

// Mesma tabela usada para listar pacientes (`.panel` + `.table-modern`),
// só que uma linha por pasta. Sem cores ou ícones decorativos por item —
// consistência com o resto do sistema é o que passa seriedade aqui.
export function FolderList({
  entries,
  tagLabel = "Código",
  nomeLabel = "Ala",
}: {
  entries: FolderEntry[];
  tagLabel?: string;
  nomeLabel?: string;
}) {
  if (entries.length === 0) {
    return (
      <div className="panel py-14 text-center text-sm text-ink-400">
        Nenhuma pasta disponível.
      </div>
    );
  }

  return (
    <div className="panel shadow-card overflow-x-auto p-1">
      <table className="table-modern px-4">
        <thead>
          <tr>
            <th className="pl-4">{tagLabel}</th>
            <th>{nomeLabel}</th>
            <th>Pacientes ativos</th>
            <th>Críticos</th>
            <th className="pr-4">Ações</th>
          </tr>
        </thead>

        <tbody>
          {entries.map((entry) => (
            <tr key={entry.key}>
              <td className="pl-4">
                <span className="inline-flex items-center gap-2 font-bold text-ink-700">
                  <Folder size={15} className="text-ink-300" />
                  {entry.tag}
                </span>
              </td>
              <td>
                <div className="font-semibold text-ink-800">{entry.titulo}</div>
                {entry.descricao && (
                  <div className="text-xs text-ink-400">{entry.descricao}</div>
                )}
              </td>
              <td className="tabular-nums text-ink-700">{entry.total}</td>
              <td>
                {entry.criticos ? (
                  <span className="badge-critica">{entry.criticos}</span>
                ) : (
                  <span className="text-ink-300">—</span>
                )}
              </td>
              <td className="pr-4">
                <Link to={entry.to} className="text-brand font-semibold hover:underline">
                  Abrir
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
