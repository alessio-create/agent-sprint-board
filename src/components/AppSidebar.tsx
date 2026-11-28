import { PRODOTTO } from "@/prodotto";
import { LayoutDashboard, List, CalendarRange, BarChart3, Layers, Settings, Map, ClipboardCheck, BookOpen, Bot } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useAuth } from "@/lib/auth-context";
import { usePermissions } from "@/hooks/use-permissions";
import { AppPage } from "@/lib/permissions";
import { MemberAvatar } from "@/components/TicketBadges";
import { Marchio } from "@/components/Marchio";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar,
} from "@/components/ui/sidebar";

const navItems: { title: string; url: string; icon: typeof LayoutDashboard; page: AppPage }[] = [
  { title: "Epiche", url: "/dashboard/epics", icon: Layers, page: "epics" },
  { title: "Backlog", url: "/dashboard/backlog", icon: List, page: "backlog" },
  { title: "Pianificazione", url: "/dashboard/planning", icon: CalendarRange, page: "planning" },
  { title: "Board", url: "/dashboard", icon: LayoutDashboard, page: "board" },
  { title: "Collaudo UAT", url: "/dashboard/uat", icon: ClipboardCheck, page: "uat" },
  { title: "Roadmap", url: "/dashboard/roadmap", icon: Map, page: "roadmap" },
  { title: "Analisi", url: "/dashboard/analytics", icon: BarChart3, page: "analytics" },
  { title: "Guida", url: "/dashboard/documentation", icon: BookOpen, page: "documentation" },
  { title: "Agente di codice", url: "/dashboard/agente", icon: Bot, page: "agente" },
  { title: "Impostazioni", url: "/dashboard/settings", icon: Settings, page: "settings" },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const { user } = useAuth();
  const permissions = usePermissions();
  const collapsed = state === "collapsed";
  const visibleNavItems = permissions.loading ? navItems : navItems.filter((item) => permissions.canAccessPage(item.page));
  const initials = user?.name
    ? user.name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2)
    : user?.email?.slice(0, 2).toUpperCase() || "U";

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="px-4 py-5 border-b border-sidebar-border group-data-[collapsible=icon]:px-[9px]">
        <div className="flex items-center gap-2.5">
          <Marchio />
          {!collapsed && <span className="font-display text-[15px] font-bold tracking-tight text-sidebar-foreground">{PRODOTTO.nome}</span>}
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-widest text-sidebar-muted">Navigazione</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {visibleNavItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild>
                    <NavLink to={item.url} end={item.url === "/dashboard"}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-sidebar-muted hover:bg-white/[0.06] hover:text-sidebar-foreground transition-colors"
                      activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-semibold hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border px-3 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <MemberAvatar name={user?.name || user?.email || "User"} avatar={initials} size="sm" className="bg-sidebar-accent text-sidebar-accent-foreground" />
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate text-sidebar-foreground">{user?.name || "User"}</p>
              <p className="text-[10px] text-sidebar-muted truncate">{user?.email}</p>
            </div>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
