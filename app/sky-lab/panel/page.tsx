import { notFound } from 'next/navigation';
import SkyBackground from '@/app/components/SkyBackground';

/**
 * One live sky, nothing on top. The sky lab frames several of these side by side,
 * each pinned to an effect with ?fx= and an hour with ?sky=HH:MM. Dev only.
 */
export default function SkyPanel() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SkyBackground bare />;
}
