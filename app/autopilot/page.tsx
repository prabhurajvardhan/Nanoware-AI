import type { Metadata } from 'next';
import AutopilotExperience from './AutopilotExperience';

export const metadata: Metadata = {
  title: 'Personal Executive Autopilot | Nanoware AI',
  description: 'A private, one-time-purchase executive workflow for receipts, renewals, follow-ups and a calm daily brief.',
};

export default function AutopilotPage() {
  return <AutopilotExperience />;
}
