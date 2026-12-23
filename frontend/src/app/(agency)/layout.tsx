"use client";

import React, { useEffect, Suspense } from "react";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { CopilotDrawer } from "@/components/layout/CopilotDrawer";
import { useAuth } from "@/lib/auth-context";
import { WebSocketProvider } from "@/lib/websocket-context";

export default function AgencyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, token, isLoading, activeAgencyId, agencies } = useAuth();
  const effectiveAgencyId = activeAgencyId || (agencies && agencies.length > 0 ? agencies[0].agency_id : null);

  useEffect(() => {
    if (!isLoading) {
      if (!token) {
        router.replace("/login");
      } else if (user?.is_client) {
        router.replace("/portal");
      }
    }
  }, [user, token, isLoading, router]);

  return (
    <WebSocketProvider agencyId={effectiveAgencyId} token={token}>
      <div className="flex h-screen bg-[#F7F6F3] dark:bg-[#101014] text-[#191919] dark:text-[#F2F0F7] overflow-hidden antialiased print:h-auto print:overflow-visible print:bg-white">
        <div className="print:hidden h-full flex flex-col">
          <Suspense fallback={null}>
            <Sidebar />
          </Suspense>
        </div>
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden print:overflow-visible">
          <div className="print:hidden">
            <Suspense fallback={null}>
              <Header />
            </Suspense>
          </div>
          <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden relative print:overflow-visible bg-[#F7F6F3] dark:bg-[#101014]">
            {(!isLoading && user?.is_client) && (
              <div className="absolute inset-0 z-50 bg-[#F7F6F3] dark:bg-[#101014] flex items-center justify-center">
                <div className="w-8 h-8 border-[3px] border-[#2383E2] dark:border-[#A78BFA] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
              </div>
            )}
            {children}
          </div>
        </div>
      </div>
      <Suspense fallback={null}>
        <CopilotDrawer />
      </Suspense>
    </WebSocketProvider>
  );
}
