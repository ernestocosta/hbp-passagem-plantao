import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function AuditoriaPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ["audit", page],
    queryFn: async () => (await api.get("/audit", { params: { page, pageSize: 50 } })).data,
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="page-title">Auditoria</h1>
        <p className="page-subtitle">Trilha completa de eventos do sistema.</p>
      </header>

      <div className="card">
        {isLoading ? (
          <div className="skeleton h-32" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-modern">
              <thead>
                <tr>
                  <th>Data</th><th>Ação</th><th>Entidade</th><th>Usuário</th><th>IP</th><th>Mensagem</th>
                </tr>
              </thead>
              <tbody>
                {data?.items?.map((l: any) => (
                  <tr key={l.id} className="align-top">
                    <td className="whitespace-nowrap text-ink-500">{new Date(l.createdAt).toLocaleString("pt-BR")}</td>
                    <td><span className="badge bg-ink-100 text-ink-700">{l.action}</span></td>
                    <td className="text-ink-700">{l.entity}{l.entityId ? ` · ${l.entityId.slice(0, 8)}` : ""}</td>
                    <td className="font-medium text-ink-700">{l.user?.username ?? "—"}</td>
                    <td className="text-ink-400">{l.ip ?? "—"}</td>
                    <td className="text-ink-500 max-w-xs truncate">{l.message ?? (l.diff ? `${Object.keys(l.diff).length} campo(s) alterados` : "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between mt-5 pt-4 border-t border-ink-100 text-sm">
          <div className="text-ink-500">Total: <span className="font-semibold text-ink-700">{data?.total ?? 0}</span></div>
          <div className="flex items-center gap-2">
            <button className="btn-ghost !px-3" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={15} />
            </button>
            <span className="px-2 text-ink-500 text-xs font-medium">página {page}</span>
            <button className="btn-ghost !px-3" disabled={(page * 50) >= (data?.total ?? 0)} onClick={() => setPage(page + 1)}>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
