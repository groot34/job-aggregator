import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import JobsBoard from '@/components/JobsBoard';

interface HiringPostsPaginatedPageProps {
  params: Promise<{ page: string }>;
}

export default async function HiringPostsPaginatedPage({ params }: HiringPostsPaginatedPageProps) {
  const { page } = await params;
  const pageNum = Number(page);

  if (!Number.isInteger(pageNum) || pageNum <= 1) {
    redirect('/hiring-posts');
  }

  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={pageNum} initialTab="hiring-posts" />
    </Suspense>
  );
}
