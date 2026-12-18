// app/providers.jsx
"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "@/components/theme-provider";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { SidebarTriggerNudge } from "@/components/tutorials/AutomateRoutineNudge";
import { Separator } from "@/components/ui/separator";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { THEME_IDS } from "@/lib/themes";
import { FacultyProvider } from "@/app/contexts/FacultyContext";

export function Providers({ children }) {
  return (
    <SessionProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        // next-themes removes the previous theme class using this list, so
        // "vanilla" has to be in it or dark+vanilla would stack on <html>.
        themes={THEME_IDS}
        enableSystem
        disableTransitionOnChange
      >
        <FacultyProvider>
          <SidebarProvider defaultOpen={true}>
            <AppSidebar />
            <SidebarInset>
              <header className="sticky top-0 z-50 flex h-16 shrink-0 items-center gap-2 border-b border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-gray-950/95 backdrop-blur supports-[backdrop-filter]:bg-white/60 supports-[backdrop-filter]:dark:bg-gray-950/60 px-4">
                <SidebarTriggerNudge>
                  <SidebarTrigger className="-ml-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg p-2 transition-colors" />
                </SidebarTriggerNudge>
                <Separator orientation="vertical" className="mr-2 h-4" />
                <div className="flex-1">
                  <h1 className="font-semibold text-gray-900 dark:text-white">Dashboard</h1>
                </div>
                <div className="ml-auto">
                  <ThemeSwitcher />
                </div>
              </header>
              <main className="flex-1 p-6 bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-950 dark:to-gray-900 min-h-[calc(100vh-4rem)]">
                {children}
              </main>
            </SidebarInset>
          </SidebarProvider>
        </FacultyProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}