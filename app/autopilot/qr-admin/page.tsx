import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthBoundaryError, requireAdminActor } from '@/lib/auth/server';
import QrAdminExperience from './QrAdminExperience';

export const metadata: Metadata = {
  title: 'Partner QR Generator | Nanoware AI',
  robots: { index: false, follow: false },
};

export default async function QrAdminPage() {
  try {
    await requireAdminActor({ requireMfa: true });
  } catch (error) {
    if (error instanceof AuthBoundaryError) redirect('/admin');
    throw error;
  }

  return <QrAdminExperience />;
}
