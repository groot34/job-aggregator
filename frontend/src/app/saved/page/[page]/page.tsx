import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import JobsBoard from '@/components/JobsBoard';

interface SavedPaginatedPageProps {
  params: Promise<{ page: string }>;
}

export default async function SavedPaginatedPage({ params }: SavedPaginatedPageProps) {
  const { page } = await params;
  const pageNum = Number(page);

  if (!Number.isInteger(pageNum) || pageNum <= 1) {
    redirect('/saved');
  }

  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={pageNum} initialTab="saved" />
    </Suspense>
  );
}
