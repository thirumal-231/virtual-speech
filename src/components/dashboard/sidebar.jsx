"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HammerIcon, UserRoundIcon, VenetianMaskIcon } from "lucide-react";
import { cn } from "cn";

const NAV_ITEMS = [
  { href: "/dashboard/avatars", label: "Avatars", icon: UserRoundIcon },
  { href: "/dashboard/personas", label: "Personas", icon: VenetianMaskIcon },
  { href: "/dashboard/build", label: "Build", icon: HammerIcon },
];

export function DashboardSidebar() {
  // The pathname is runtime data, so the active state streams in.
  return (
    <Suspense fallback={<SidebarNav pathname="" />}>
      <ActiveSidebarNav />
    </Suspense>
  );
}

function ActiveSidebarNav() {
  return <SidebarNav pathname={usePathname()} />;
}

function SidebarNav({ pathname }) {
  return (
    <aside className="shrink-0 border-b bg-sidebar text-sidebar-foreground md:w-60 md:border-r md:border-b-0">
      <nav className="flex gap-1 p-3 md:flex-col">
        <p className="hidden px-3 pt-1 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase md:block">
          Studio
        </p>
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-3xl px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
