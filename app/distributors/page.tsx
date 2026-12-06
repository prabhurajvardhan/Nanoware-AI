import type {Metadata} from 'next';
import DistributorPageClient from './DistributorPageClient';
import './distributors.css';

export const metadata: Metadata = {
  title: 'Nanoware AI — Partner QR Generator',
  robots: {index: false, follow: false, nocache: true},
};

export default function DistributorsPage() {
  return <DistributorPageClient />;
}
