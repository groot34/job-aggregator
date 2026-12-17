import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import JobsBoard from '@/components/JobsBoard';

interface PaginatedJobsPageProps {
  params: Promise<{ page: string }>;
}

export default async function PaginatedJobsPage({ params }: PaginatedJobsPageProps) {
  const { page } = await params;
  const pageNum = Number(page);

  if (!Number.isInteger(pageNum) || pageNum <= 1) {
    redirect('/');
  }

  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={pageNum} />
    </Suspense>
  );
}
