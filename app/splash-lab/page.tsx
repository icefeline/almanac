import { notFound } from 'next/navigation';
import SplashLab from './SplashLab';

export const metadata = { title: 'splash lab', robots: { index: false } };

/** Dev only: the calendar splash in each of its printed treatments, side by side. Not part of the app. */
export default function SplashLabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SplashLab />;
}
