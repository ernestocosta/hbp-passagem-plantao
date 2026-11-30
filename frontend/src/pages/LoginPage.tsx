import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../hooks/useAuth";
import { Lock, User as UserIcon, ShieldCheck } from "lucide-react";
import { LogoBP } from '../components/LogoBP';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await login(username.trim(), password);
      nav("/");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Falha ao autenticar. Verifique suas credenciais.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-ink-900">
      {/* Painel de identidade / branding */}
      <div className="hidden lg:flex lg:w-[45%] relative bg-brand-gradient overflow-hidden">
        <div className="absolute inset-0 bg-mesh-soft" />
        <div className="relative z-10 flex flex-col justify-between p-14 text-white w-full">
          <div className="flex items-center gap-3">
            <LogoBP className="h-14" />
          </div>

          <div className="max-w-md">
            <h1 className="text-4xl font-bold leading-tight tracking-tight">
              Passagem de<br />Plantão
            </h1>
            <p className="mt-4 text-white/60 text-[15px] leading-relaxed">
              Registro clínico centralizado, isolado por setor e auditado
              de ponta a ponta para a operação assistencial.
            </p>

            <div className="mt-8 flex items-center gap-2 text-white/50 text-sm">
              <ShieldCheck size={16} />
              Autenticação integrada ao sistema MV
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="text-white/30 text-xs">
              © {new Date().getFullYear()} Hospital Beneficente Portuguesa do Pará
            </div>
          </div>
        </div>
      </div>

      {/* Formulário */}
      <div className="flex-1 flex items-center justify-center bg-ink-50 p-6">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <img
              src="/logo-bp.png"
              alt="Beneficente Portuguesa do Pará"
              className="h-10 w-auto select-none"
              draggable={false}
            />
            <div>
              <h1 className="text-lg font-bold text-ink-900">Passagem de Plantão</h1>
              <p className="text-xs text-ink-500">Hospital Beneficente Portuguesa</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-ink-900 tracking-tight">Entrar</h2>
          <p className="text-sm text-ink-500 mt-1.5 mb-8">
            Acesse com seu usuário e senha do sistema MV.
          </p>

          <form onSubmit={onSubmit} className="space-y-5" autoComplete="off">
            <div>
              <label className="label" htmlFor="username">
                Usuário MV
              </label>
              <div className="relative">
                <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                <input
                  id="username"
                  className="input pl-10"
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  maxLength={64}
                  spellCheck={false}
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="password">
                Senha
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                <input
                  id="password"
                  className="input pl-10"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  maxLength={256}
                />
              </div>
            </div>

            <button className="btn-primary w-full h-11 mt-2" type="submit" disabled={loading}>
              {loading ? "Autenticando…" : "Entrar"}
            </button>
          </form>

          <p className="text-xs text-center text-ink-400 mt-10">
            © {new Date().getFullYear()} Hospital Beneficente Portuguesa do Pará
          </p>
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-ink-400">
            Desenvolvido por
            <img
              src="/logo-controldesk.png"
              alt="Control Desk — Tecnologia e Inovação"
              className="h-6 w-auto select-none"
              draggable={false}
            />
          </div>
        </div>
      </div>
    </div>
  );
}