import { Moon, Sun, UserRound } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { HEADER_SLOT_ID } from "@/components/HeaderSlot";
import { useTodayId } from "@/hooks/useTodayId";
import { formatDateId } from "@/lib/dates";
import { navItems } from "@/lib/nav";
import { isHosted } from "@/lib/supabaseClient";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function Header() {
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const today = useTodayId();
  const isDashboard = location.pathname === "/";
  const title = isDashboard
    ? formatDateId(today, { weekday: "long", month: "long", day: "numeric" })
    : location.pathname === "/account" ? "Account" : (navItems.find((item) => item.to === location.pathname)?.label ?? "Becoming");

  return (
    <header className={cn(
      "subtle-rise mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6",
      isDashboard && "max-sm:flex-col max-sm:items-stretch",
    )}>
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">{isDashboard ? "Today" : "Your space"}</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:gap-3">
        <div id={HEADER_SLOT_ID} className="flex flex-wrap items-center gap-2 sm:gap-3" />
        {isHosted && (
          <Button asChild variant="ghost" size="icon" className="rounded-full text-muted-foreground hover:text-foreground lg:hidden">
            <Link to="/account" aria-label="Account and password"><UserRound /></Link>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
          onClick={toggleTheme}
          className="rounded-full text-muted-foreground hover:text-foreground"
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </Button>
      </div>
    </header>
  );
}
