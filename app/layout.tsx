import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Music Flow — A little closer, one song at a time',
  description: 'Make a private listening room. Build a playlist together. Share a moment, wherever you are.',
  robots: { index: true, follow: true }
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
