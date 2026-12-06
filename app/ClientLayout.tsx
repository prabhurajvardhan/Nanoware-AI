'use client';

import { usePathname } from 'next/navigation';
import { Navigation } from '@/components/Navigation';
import { Footer } from '@/components/Footer';
import { AuthProvider } from '@/components/AuthProvider';
import ChatWidgetProvider from '@/components/ChatWidgetProvider';

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAutopilotRoute = pathname.startsWith('/autopilot');
  const isDistributorRoute = pathname === '/distributors' || pathname.startsWith('/distributors/');
  if (isDistributorRoute) {
    return <main>{children}</main>;
  }

  return (
    <div className="flex min-h-screen flex-col font-sans">
      <AuthProvider>
        {!isAutopilotRoute && <Navigation />}
        <main className={`flex-1 flex flex-col ${isAutopilotRoute ? '' : 'pt-[88px]'}`}>
          {children}
        </main>
        {!isAutopilotRoute && <Footer />}
        {!isAutopilotRoute && <ChatWidgetProvider />}
      </AuthProvider>
    </div>
  );
}
