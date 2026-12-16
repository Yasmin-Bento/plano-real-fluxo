import { Link, useRouterState } from "@tanstack/react-router";
import { translate } from "@/i18n/language";
import {
  CreditCard,
  FileBarChart,
  LayoutDashboard,
  ListChecks,
  Repeat,
  Settings,
  Target,
  Users,
  Wallet,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/planeamento", label: "Planeamento", icon: ListChecks, exact: false },
  { to: "/movimentacoes", label: "Movimentações", icon: Wallet, exact: false },
  { to: "/a-receber", label: "A Receber", icon: Users, exact: false },
  { to: "/cartoes", label: "Cartões de Crédito", icon: CreditCard, exact: false },
  { to: "/assinaturas", label: "Assinaturas", icon: Repeat, exact: false },
  { to: "/metas", label: "Metas", icon: Target, exact: false },
  { to: "/relatorios", label: "Relatórios", icon: FileBarChart, exact: false },
] as const;

export function AppSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const isActive = (to: string, exact: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          to="/"
          className="flex items-center gap-2 px-2 py-1.5 font-display text-sm font-semibold tracking-tight"
        >
          <Wallet className="h-5 w-5 shrink-0 text-primary" />
          <span className="truncate group-data-[collapsible=icon]:hidden">Finanças</span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navegação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.to, item.exact)}
                    tooltip={translate(item.label)}
                  >
                    <Link to={item.to} className="flex items-center gap-2">
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{translate(item.label)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={isActive("/configuracoes", false)}
              tooltip="Configurações"
            >
              <Link to="/configuracoes" className="flex items-center gap-2">
                <Settings className="h-4 w-4 shrink-0" />
                <span className="truncate">Configurações</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
