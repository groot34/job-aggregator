import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import JobsBoard from '@/components/JobsBoard';

interface AppliedPaginatedPageProps {
  params: Promise<{ page: string }>;
}

export default async function AppliedPaginatedPage({ params }: AppliedPaginatedPageProps) {
  const { page } = await params;
  const pageNum = Number(page);

  if (!Number.isInteger(pageNum) || pageNum <= 1) {
    redirect('/applied');
  }

  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={pageNum} initialTab="applied" />
    </Suspense>
  );
}
