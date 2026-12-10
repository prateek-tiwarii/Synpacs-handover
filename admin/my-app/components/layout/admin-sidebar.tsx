"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  FileText,
  FolderOutput,
  Home,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
  UserSquare2,
} from "lucide-react";

import { cn } from "@/lib/utils";

const navItems = [
  { href: "/admin", label: "Dashboard", icon: Home },
  { href: "/admin/hospitals", label: "Hospitals", icon: Building2 },
  { href: "/admin/doctors", label: "Doctors", icon: Stethoscope },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/patients", label: "Patients", icon: UserSquare2 },
  { href: "/admin/cases", label: "Cases", icon: Activity },
  { href: "/admin/reports", label: "Reports", icon: FileText },
  { href: "/admin/exports", label: "Exports", icon: FolderOutput },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden w-72 shrink-0 border-r border-border/70 bg-card/80 px-4 py-6 lg:block">
      <div className="mb-8 flex items-center gap-3 px-2">
        <div className="rounded-lg bg-primary/10 p-2 text-primary">
          <ShieldCheck className="size-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Synpacs</p>
          <h1 className="text-sm font-semibold">Admin Portal</h1>
        </div>
      </div>

      <nav className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="size-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
