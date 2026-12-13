import { ListeningRoom } from '@/components/listening-room';
import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'Your listening room · Music Flow', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ListeningRoom id={(await params).id} />;
}
