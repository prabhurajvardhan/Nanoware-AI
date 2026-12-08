import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthBoundaryError, requireAdminActor } from '@/lib/auth/server';
import InviteConsole from './InviteConsole';

export const metadata: Metadata = {
  title: 'Distributor Invite Console | Nanoware AI',
  robots: { index: false, follow: false, nocache: true },
};

export default async function DistributorInviteConsolePage() {
  try {
    await requireAdminActor({ requireMfa: true });
  } catch (error) {
    if (error instanceof AuthBoundaryError) redirect('/admin');
    throw error;
  }

  return <InviteConsole />;
}
