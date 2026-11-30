import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import { AppLayout } from "./layouts/AppLayout";

import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import PostosPage from "./pages/PostosPage";
import PlantoesListPage from "./pages/PlantoesListPage";
import PlantaoFormPage from "./pages/PlantaoFormPage";
import SetoresAdminPage from "./pages/SetoresAdminPage";
import AuditoriaPage from "./pages/AuditoriaPage";
import AcessosAdminPage from "./pages/AcessosAdminPage";
import type { Aba } from "./lib/abas";

// Pasta de Posto antiga: o Posto agora é um filtro dentro da própria lista
// da ala, não uma pasta separada — redireciona pra não quebrar links salvos.
function RedirectParaAla() {
  const { setorId } = useParams();
  return <Navigate to={`/postos/${setorId}`} replace />;
}

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink-50 text-ink-400 text-sm">
        Carregando...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

// Quem abre na mão a URL de uma aba que não tem é mandado pra primeira
// tela que pode ver. A API também barra (requireAba), isso aqui é só a UX.
function RequireAba({ abas, children }: { abas: Aba[]; children: React.ReactNode }) {
  const { podeVer, rotaInicial } = useAuth();
  if (!podeVer(...abas)) return <Navigate to={rotaInicial} replace />;
  return <>{children}</>;
}

function RotaInicial() {
  const { rotaInicial } = useAuth();
  return <Navigate to={rotaInicial} replace />;
}

function SemAcesso() {
  return (
    <div className="card max-w-lg mx-auto text-center text-ink-600 text-sm">
      Seu usuário ainda não tem acesso a nenhuma tela. Fale com o administrador do sistema.
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/"
        element={
          <Protected>
            <AppLayout />
          </Protected>
        }
      >
        <Route index element={<RotaInicial />} />
        <Route path="sem-acesso" element={<SemAcesso />} />

        {/* Rota antiga, mantida só pra não quebrar links salvos: não tem
            como saber o setor sem essa informação, então cai na tela de
            seleção de ala em vez de abrir o form direto. */}
        <Route path="cadastro-passagem" element={<Navigate to="/postos" replace />} />

        <Route path="postos" element={<RequireAba abas={["passagem"]}><PostosPage /></RequireAba>} />
        <Route path="postos/:setorId" element={<RequireAba abas={["passagem"]}><PlantoesListPage /></RequireAba>} />
        {/* Pasta de Posto antiga: o Posto agora é um filtro dentro da
            própria lista da ala, não uma pasta separada — redireciona pra
            não quebrar links salvos. */}
        <Route path="postos/:setorId/posto/:posto" element={<RedirectParaAla />} />
        <Route path="postos/:setorId/novo/:atendimento" element={<RequireAba abas={["passagem"]}><PlantaoFormPage /></RequireAba>} />

        <Route path="plantoes/:id" element={<RequireAba abas={["passagem"]}><PlantaoFormPage /></RequireAba>} />

        <Route path="dashboard" element={<RequireAba abas={["dashboard"]}><DashboardPage /></RequireAba>} />

        <Route path="admin/setores" element={<RequireAba abas={["admin_setores"]}><SetoresAdminPage /></RequireAba>} />
        <Route path="admin/auditoria" element={<RequireAba abas={["admin_auditoria"]}><AuditoriaPage /></RequireAba>} />
        <Route path="admin/acessos" element={<RequireAba abas={["admin_acessos"]}><AcessosAdminPage /></RequireAba>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}