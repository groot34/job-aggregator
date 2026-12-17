import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import JobsBoard from '@/components/JobsBoard';

interface WontApplyPaginatedPageProps {
  params: Promise<{ page: string }>;
}

export default async function WontApplyPaginatedPage({ params }: WontApplyPaginatedPageProps) {
  const { page } = await params;
  const pageNum = Number(page);

  if (!Number.isInteger(pageNum) || pageNum <= 1) {
    redirect('/wont-apply');
  }

  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={pageNum} initialTab="not-applied" />
    </Suspense>
  );
}
