import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "../lib/api";
import { Plus, Building2 } from "lucide-react";
import { HOSPITAIS, hospitalUsaPostos } from "../lib/hospitais";

const formVazio = {
  codigo: "",
  nome: "",
  descricao: "",
  active: true,
  usaPostos: false,
  cdUnidInt: "",
  hospital: HOSPITAIS[0],
  tipo: "ALA" as "ALA" | "UTI",
  postoCorte: "",
};

const numOuNull = (v: string) => (v.trim() === "" ? null : Number(v));

export default function SetoresAdminPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["setores", "all"], queryFn: async () => (await api.get("/setores?all=true")).data });
  const [form, setForm] = useState(formVazio);
  // Edição inline dos campos numéricos: { [setorId]: { cdUnidInt?: "41", postoCorte?: "614" } }
  const [edit, setEdit] = useState<Record<string, { cdUnidInt?: string; postoCorte?: string }>>({});

  const invalidar = () => qc.invalidateQueries({ queryKey: ["setores"] });
  const erro = (e: any) => toast.error(e?.response?.data?.message ?? "Erro ao salvar.");

  const create = useMutation({
    mutationFn: async () =>
      (
        await api.post("/setores", {
          ...form,
          cdUnidInt: numOuNull(form.cdUnidInt),
          postoCorte: form.usaPostos ? numOuNull(form.postoCorte) : null,
        })
      ).data,
    onSuccess: () => {
      toast.success("Setor criado.");
      invalidar();
      setForm(formVazio); 
    },
    onError: erro,
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, ...body }: { id: string; [k: string]: unknown }) => (await api.put(`/setores/${id}`, body)).data,
    onSuccess: (_d, vars) => {
      invalidar();
      setEdit((old) => {
        const n = { ...old };
        delete n[vars.id as string];
        return n;
      });
    },
    onError: erro,
  });

  function campo(s: any, nome: "cdUnidInt" | "postoCorte") {
    const valor = edit[s.id]?.[nome] ?? (s[nome] ?? "");
    const alterado = edit[s.id]?.[nome] !== undefined && edit[s.id]![nome] !== String(s[nome] ?? "");
    return (
      <div className="flex items-center gap-1.5">
        <input
          className="input !py-1.5 !text-xs w-20"
          inputMode="numeric"
          placeholder="—"
          value={valor}
          disabled={nome === "postoCorte" && !s.usaPostos}
          onChange={(e) =>
            setEdit((old) => ({ ...old, [s.id]: { ...old[s.id], [nome]: e.target.value.replace(/\D/g, "") } }))
          }
        />
        {alterado && (
          <button
            type="button"
            className="btn-ghost !py-1 !px-2 text-[11px]"
            disabled={atualizar.isPending}
            onClick={() => atualizar.mutate({ id: s.id, [nome]: numOuNull(edit[s.id]![nome]!) })}
          >
            Salvar
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <header className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-brand-soft text-brand flex items-center justify-center ring-1 ring-brand/10">
          <Building2 size={20} />
        </div>
        <div>
          <h1 className="page-title !text-xl">Setores</h1>
          <p className="page-subtitle !mt-0">
            Gerencie as alas, a divisão em postos e o mapeamento com o MV. <b>Corte do posto</b> = último leito do
            Posto 1 (ex.: 614 → leitos até 614 no Posto 1, acima no Posto 2). Vazio = posto escolhido na ficha.
          </p>
        </div>
      </header>

      <form className="card grid grid-cols-1 md:grid-cols-6 gap-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <input className="input" placeholder="Código (ex: UTI2)" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })} required />
        <input className="input md:col-span-2" placeholder="Nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required />
        <select
          className="input"
          value={form.hospital}
          onChange={(e) => {
            const hospital = e.target.value;
            setForm({ ...form, hospital, ...(hospitalUsaPostos(hospital) ? {} : { usaPostos: false, postoCorte: "" }) });
          }}
        >
          {HOSPITAIS.map((h) => <option key={h} value={h}>{h}</option>)}
        </select>
        <select className="input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as "ALA" | "UTI" })}>
          <option value="ALA">Ala</option>
          <option value="UTI">UTI</option>
        </select>
        <input
          className="input"
          placeholder="CD Unid. Int (MV)"
          inputMode="numeric"
          value={form.cdUnidInt}
          onChange={(e) => setForm({ ...form, cdUnidInt: e.target.value.replace(/\D/g, "") })}
        />
        <input className="input md:col-span-2" placeholder="Descrição" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
        <label
          className={`flex items-center gap-2 text-sm px-1 ${hospitalUsaPostos(form.hospital) ? "text-ink-600" : "text-ink-400"}`}
          title={hospitalUsaPostos(form.hospital) ? undefined : `Setores do ${form.hospital} não usam postos`}
        >
          <input
            type="checkbox"
            checked={form.usaPostos}
            disabled={!hospitalUsaPostos(form.hospital)}
            onChange={(e) => setForm({ ...form, usaPostos: e.target.checked })}
          />
          Usa postos
        </label>
        <input
          className="input"
          placeholder="Corte do posto (opcional)"
          inputMode="numeric"
          disabled={!form.usaPostos}
          value={form.postoCorte}
          onChange={(e) => setForm({ ...form, postoCorte: e.target.value.replace(/\D/g, "") })}
        />
        <button className="btn-success md:col-start-6" disabled={create.isPending}>
          <Plus size={16} />
          Adicionar
        </button>
      </form>

      <div className="card overflow-x-auto">
        {isLoading ? <div className="skeleton h-32" /> : (
          <table className="table-modern">
            <thead>
              <tr>
                <th>Código</th>
                <th>Nome</th>
                <th>Hospital</th>
                <th>Tipo</th>
                <th>CD Unid. Int (MV)</th>
                <th>Usa postos</th>
                <th>Corte do posto</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data?.items?.map((s: any) => (
                <tr key={s.id}>
                  <td className="font-bold text-brand">{s.codigo}</td>
                  <td className="text-ink-700">{s.nome}</td>
                  <td>
                    <select
                      className="input !py-1.5 !text-xs w-36"
                      value={s.hospital ?? ""}
                      onChange={(e) => {
                        const hospital = e.target.value || null;
                        atualizar.mutate({
                          id: s.id,
                          hospital,
                          ...(s.usaPostos && !hospitalUsaPostos(hospital) ? { usaPostos: false, postoCorte: null } : {}),
                        });
                      }}
                    >
                      <option value="">—</option>
                      {HOSPITAIS.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </td>
                  <td>
                    <select
                      className="input !py-1.5 !text-xs w-20"
                      value={s.tipo ?? ""}
                      onChange={(e) => atualizar.mutate({ id: s.id, tipo: e.target.value || null })}
                    >
                      <option value="">—</option>
                      <option value="ALA">Ala</option>
                      <option value="UTI">UTI</option>
                    </select>
                  </td>
                  <td>{campo(s, "cdUnidInt")}</td>
                  <td>
                    <button
                      disabled={!s.usaPostos && !hospitalUsaPostos(s.hospital)}
                      title={!s.usaPostos && !hospitalUsaPostos(s.hospital) ? `Setores do ${s.hospital} não usam postos` : undefined}
                      className={`badge disabled:opacity-50 disabled:cursor-not-allowed ${s.usaPostos ? "bg-brand-soft text-brand-dark ring-1 ring-inset ring-brand/15" : "bg-ink-100 text-ink-500"}`}
                      onClick={() => atualizar.mutate({ id: s.id, usaPostos: !s.usaPostos })}
                    >
                      {s.usaPostos ? "Sim" : "Não"}
                    </button>
                  </td>
                  <td>{campo(s, "postoCorte")}</td>
                  <td>
                    {s.active
                      ? <span className="badge bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200">Ativo</span>
                      : <span className="badge bg-ink-100 text-ink-600">Inativo</span>}
                  </td>
                  <td>
                    <button className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => atualizar.mutate({ id: s.id, active: !s.active })}>
                      {s.active ? "Inativar" : "Ativar"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
