import { notFound } from 'next/navigation';
import SkyLab from './SkyLab';

export const metadata = { title: 'sky lab', robots: { index: false } };

/** Dev only: the sky's post-effects compared side by side. Not part of the app. */
export default function SkyLabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SkyLab />;
}
