import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Hospital,
  ScrollText,
  LogOut,
  Building2,
  User,
  KeyRound,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { LogoBP } from '../components/LogoBP';

export function AppLayout() {
  const { user, logout, podeVer } = useAuth();
  const nav = useNavigate();

  async function handleLogout() {
    await logout();
    nav("/login");
  }

  const linkBase =
    "flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap";

  const linkActive = "bg-white/20 text-white font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,.25)]";

  const linkIdle = "text-white/85 hover:bg-white/10 hover:text-white";

  const iconActive = "text-white";
  const iconIdle = "text-white/70 group-hover:text-white";

  function NavItem({
    to,
    icon: Icon,
    children,
  }: {
    to: string;
    icon: any;
    children: React.ReactNode;
  }) {
    return (
      <NavLink
        to={to}
        end={to === "/postos"}
        className={({ isActive }) =>
          `${linkBase} group ${isActive ? linkActive : linkIdle}`
        }
      >
        {({ isActive }) => (
          <>
            <Icon size={17} className={isActive ? iconActive : iconIdle} />
            {children}
          </>
        )}
      </NavLink>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-ink-50">
      <header className="relative shrink-0 bg-brand-gradient text-white shadow-nav z-20">
        <div className="absolute inset-0 bg-mesh-soft pointer-events-none" />

        <div className="relative max-w-[1800px] mx-auto px-6 h-[72px] grid grid-cols-[auto_1fr_auto] items-center gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <LogoBP className="h-9" />

            <div className="leading-tight min-w-0 hidden sm:block">
              <div className="font-semibold text-[14.5px] truncate">
                Passagem de Plantão
              </div>
              <div className="text-[11.5px] text-white/75 truncate">
                Hospital Beneficente Portuguesa
              </div>
            </div>
          </div>

          <nav className="flex items-center justify-center gap-1 overflow-x-auto min-w-0">
            {podeVer("dashboard") && (
              <NavItem to="/dashboard" icon={LayoutDashboard}>
                Dashboard
              </NavItem>
            )}

            {podeVer("passagem") && (
              <NavItem to="/postos" icon={Hospital}>
                Passagem de Plantão
              </NavItem>
            )}

            {podeVer("dashboard", "passagem") &&
              podeVer("admin_setores", "admin_auditoria", "admin_acessos") && (
                <div className="w-px h-6 bg-white/25 mx-1.5 shrink-0" />
              )}

            {podeVer("admin_setores") && (
              <NavItem to="/admin/setores" icon={Building2}>
                Setores
              </NavItem>
            )}

            {podeVer("admin_auditoria") && (
              <NavItem to="/admin/auditoria" icon={ScrollText}>
                Auditoria
              </NavItem>
            )}

            {podeVer("admin_acessos") && (
              <NavItem to="/admin/acessos" icon={KeyRound}>
                Acessos
              </NavItem>
            )}
          </nav>

          <div className="flex items-center gap-4 shrink-0 justify-self-end">
            <div className="flex items-center gap-3">
              <div className="text-right leading-tight hidden md:block">
                <div className="text-[13.5px] font-semibold text-white truncate max-w-[180px]">
                  {user?.fullName || user?.username || "Usuário"}
                </div>
                <div className="text-[11.5px] text-white/75">
                  {user?.username} · {user?.role === "ADMIN" ? "Administrador" : user?.perfil?.nome ?? user?.role}
                </div>
              </div>

              <div className="w-9 h-9 rounded-full bg-white/15 ring-1 ring-white/30 flex items-center justify-center text-white shrink-0">
                <User size={16} />
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/15 text-white border border-white/30 hover:bg-red-500/25 hover:text-red-100 hover:border-red-300/30 transition text-[13px] font-semibold shrink-0"
            >
              <LogOut size={15} />
              <span className="hidden lg:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 min-w-0 flex flex-col overflow-y-auto">
        <div className="max-w-[1800px] w-full mx-auto px-6 py-6 animate-fade-in">
          <Outlet />
        </div>

        <footer className="mt-auto border-t border-ink-100 bg-white/70">
          <div className="max-w-[1800px] w-full mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-[12px] text-ink-400">
            <span>© {new Date().getFullYear()} Hospital Beneficente Portuguesa do Pará</span>
            <span className="flex items-center gap-2">
              Desenvolvido por
              <img
                src="/logo-controldesk.png"
                alt="Control Desk — Tecnologia e Inovação"
                className="h-7 w-auto select-none"
                draggable={false}
              />
            </span>
          </div>
        </footer>
      </main>
    </div>
  );
}