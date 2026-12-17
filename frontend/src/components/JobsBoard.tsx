'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import api from '@/lib/api';
import { Job, JobResponse, BucketCounts } from '@/types/job';
import JobCard from '@/components/JobCard';
import JobCardSkeleton from '@/components/JobCardSkeleton';
import JobDrawer from '@/components/JobDrawer';
import ApplyConfirmModal from '@/components/ApplyConfirmModal';
import RemoveConfirmModal from '@/components/RemoveConfirmModal';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { useSavedJobs } from '@/hooks/useSavedJobs';
import { useAppliedJobs } from '@/hooks/useAppliedJobs';
import { Search, MapPin, Briefcase, CheckCircle2, Sparkles, Clock, Ban, MessageSquareText } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

type ActiveTab = 'all' | 'hiring-posts' | 'saved' | 'applied' | 'not-applied';
type ScrapeFilter = 'all' | 'new' | 'earlier';

interface JobsBoardProps {
  initialPage?: number;
  initialTab?: ActiveTab;
}

export default function JobsBoard({ initialPage = 1, initialTab = 'all' }: JobsBoardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialTabParam = searchParams.get('tab');
  const resolvedInitialTab: ActiveTab =
    initialTab !== 'all'
      ? initialTab
      : initialTabParam === 'hiring-posts' || initialTabParam === 'saved' || initialTabParam === 'applied' || initialTabParam === 'not-applied'
      ? initialTabParam
      : 'all';

  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [newCount, setNewCount] = useState(0);
  const [latestScrapeAt, setLatestScrapeAt] = useState<string | null>(null);
  const [bucketCounts, setBucketCounts] = useState<BucketCounts>({
    all: 0,
    hiringPosts: 0,
    saved: 0,
    applied: 0,
    wontApply: 0,
  });

  const page = Math.max(1, initialPage);

  // Filters (initialized from URL query params so /page/N links preserve them)
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [location, setLocation] = useState(() => searchParams.get('location') ?? '');
  const [remoteOnly, setRemoteOnly] = useState(() => searchParams.get('remote') === 'true');
  const [activeTab, setActiveTab] = useState<ActiveTab>(resolvedInitialTab);
  const initialScrapeParam = searchParams.get('scrape');
  const [scrapeFilter, setScrapeFilter] = useState<ScrapeFilter>(
    initialScrapeParam === 'new' || initialScrapeParam === 'earlier' ? initialScrapeParam : 'all'
  );

  // Drawer, Removal warning modal & Permanent Delete modal
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [pendingRemove, setPendingRemove] = useState<{ job: Job; listType: 'saved' | 'applied' } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Job | null>(null);

  const { savedJobIds, toggleSave, isSaved, isLoaded: savedLoaded } = useSavedJobs();
  const {
    appliedJobIds,
    isApplied,
    getAppliedAt,
    markApplied,
    unmarkApplied,
    pendingJob,
    showConfirmModal,
    startApplyPrompt,
    clearPendingPrompt,
    isLoaded: appliedLoaded,
  } = useAppliedJobs();

  const isLoaded = savedLoaded && appliedLoaded;
  const showSavedOnly = activeTab === 'saved';

  const buildPageHref = (
    targetPage: number,
    overrides?: Partial<{
      search: string;
      location: string;
      remoteOnly: boolean;
      activeTab: ActiveTab;
      scrapeFilter: ScrapeFilter;
    }>
  ) => {
    const nextSearch = overrides?.search ?? search;
    const nextLocation = overrides?.location ?? location;
    const nextRemote = overrides?.remoteOnly ?? remoteOnly;
    const nextTab = overrides?.activeTab ?? activeTab;
    const nextScrape = overrides?.scrapeFilter ?? scrapeFilter;

    const params = new URLSearchParams();
    if (nextSearch.trim()) params.set('search', nextSearch.trim());
    if (nextLocation.trim()) params.set('location', nextLocation.trim());
    if (nextRemote) params.set('remote', 'true');
    if (nextTab === 'all' && nextScrape !== 'all') params.set('scrape', nextScrape);

    const tabPrefix =
      nextTab === 'hiring-posts'
        ? '/hiring-posts'
        : nextTab === 'saved'
        ? '/saved'
        : nextTab === 'applied'
        ? '/applied'
        : nextTab === 'not-applied'
        ? '/wont-apply'
        : '';
    const basePath =
      targetPage <= 1 ? tabPrefix || '/' : `${tabPrefix}/page/${targetPage}`;
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const resetToFirstPage = (
    overrides?: Partial<{
      search: string;
      location: string;
      remoteOnly: boolean;
      activeTab: ActiveTab;
      scrapeFilter: ScrapeFilter;
    }>
  ) => {
    const href = buildPageHref(1, overrides);
    const tabChanged = overrides?.activeTab !== undefined && overrides.activeTab !== activeTab;
    if (page !== 1 || tabChanged) {
      router.push(href);
    } else {
      router.replace(href, { scroll: false });
    }
  };

  const fetchJobs = async () => {
    setLoading(true);
    await new Promise((resolve) => setTimeout(resolve, 250));

    try {
      const params: Record<string, string | number> = { page, limit: 12, search };
      if (remoteOnly) params.remote = 'true';
      if (location) params.location = location;
      if (showSavedOnly) {
        params.saved = 'true';
        if (savedJobIds.length > 0) {
          params.savedIds = savedJobIds.join(',');
        }
      }
      if (activeTab === 'applied') {
        params.applied = 'true';
        if (appliedJobIds.length > 0) {
          params.appliedIds = appliedJobIds.join(',');
        }
      }
      if (activeTab === 'not-applied') {
        params.notApplied = 'true';
      }
      if (activeTab === 'hiring-posts') {
        params.hiringPosts = 'true';
      }
      if (activeTab === 'all' && scrapeFilter !== 'all') {
        params.scrapeStatus = scrapeFilter;
      }

      const res = await api.get<JobResponse>('/jobs', { params });
      const fetchedTotalPages = res.data.totalPages;

      // If fewer jobs exist now than the requested /page/N, clamp to the last valid page
      if (fetchedTotalPages > 0 && page > fetchedTotalPages) {
        router.replace(buildPageHref(fetchedTotalPages));
        return;
      }
      if (fetchedTotalPages === 0 && page > 1) {
        router.replace(buildPageHref(1));
        return;
      }

      setJobs(res.data.jobs);
      setTotal(res.data.total);
      setTotalPages(fetchedTotalPages);
      setNewCount(res.data.newCount ?? 0);
      setLatestScrapeAt(res.data.latestScrapeAt ?? null);
      if (res.data.counts) {
        setBucketCounts(res.data.counts);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isLoaded) return;
    fetchJobs();
  }, [page, search, remoteOnly, location, activeTab, scrapeFilter, isLoaded]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    resetToFirstPage();
  };

  const executeToggleSave = async (id: string) => {
    const nextSaved = !isSaved(id);
    toggleSave(id);
    setBucketCounts((prev) => ({
      ...prev,
      saved: Math.max(0, prev.saved + (nextSaved ? 1 : -1)),
    }));
    if (!nextSaved && activeTab === 'saved') {
      setJobs((prev) => prev.filter((j) => j._id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    }
    try {
      await api.patch(`/jobs/${id}/saved`, { saved: nextSaved });
    } catch (err) {
      console.error('Failed to persist saved status', err);
    }
  };

  const handleToggleSave = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const job = jobs.find((j) => j._id === id) || (selectedJob?._id === id ? selectedJob : null);
    const currentlySaved = Boolean(job?.saved || isSaved(id));
    if (currentlySaved && job) {
      setPendingRemove({ job, listType: 'saved' });
      return;
    }
    executeToggleSave(id);
  };

  const handleMarkApplied = async (id: string) => {
    markApplied(id);
    setBucketCounts((prev) => ({
      ...prev,
      applied: prev.applied + 1,
      all: Math.max(0, prev.all - 1),
    }));
    if (activeTab === 'all') {
      setJobs((prev) => prev.filter((j) => j._id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    }
    try {
      await api.patch(`/jobs/${id}/applied`, { applied: true });
    } catch (err) {
      console.error('Failed to persist applied status', err);
    }
  };

  const executeUnmarkApplied = async (id: string) => {
    unmarkApplied(id);
    setBucketCounts((prev) => ({
      ...prev,
      applied: Math.max(0, prev.applied - 1),
      all: prev.all + 1,
    }));
    if (activeTab === 'applied') {
      setJobs((prev) => prev.filter((j) => j._id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    }
    try {
      await api.patch(`/jobs/${id}/applied`, { applied: false });
    } catch (err) {
      console.error('Failed to clear applied status', err);
    }
  };

  const handleUnmarkApplied = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const job = jobs.find((j) => j._id === id) || (selectedJob?._id === id ? selectedJob : null);
    if (job) {
      setPendingRemove({ job, listType: 'applied' });
      return;
    }
    await executeUnmarkApplied(id);
  };

  const handleConfirmRemove = async () => {
    if (!pendingRemove) return;
    const { job, listType } = pendingRemove;
    setPendingRemove(null);
    if (listType === 'saved') {
      await executeToggleSave(job._id);
    } else {
      await executeUnmarkApplied(job._id);
    }
  };

  const handleConfirmApplied = async () => {
    if (!pendingJob) return;
    const id = pendingJob._id;
    clearPendingPrompt();
    await handleMarkApplied(id);
  };

  const handleMoveToNotApplied = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const targetJob = jobs.find((j) => j._id === id) || (selectedJob?._id === id ? selectedJob : null);
    const wasSaved = Boolean(targetJob?.saved || isSaved(id));
    setBucketCounts((prev) => ({
      ...prev,
      wontApply: prev.wontApply + 1,
      all: activeTab === 'all' ? Math.max(0, prev.all - 1) : prev.all,
      saved: wasSaved ? Math.max(0, prev.saved - 1) : prev.saved,
    }));
    if (activeTab !== 'not-applied') {
      setJobs((prev) => prev.filter((j) => j._id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    }
    if (selectedJob?._id === id) {
      setSelectedJob(null);
    }
    try {
      await api.patch(`/jobs/${id}/not-applied`, { notApplied: true });
    } catch (err) {
      console.error("Failed to move job to Won't Apply", err);
    }
  };

  const handleRestoreFromNotApplied = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setBucketCounts((prev) => ({
      ...prev,
      wontApply: Math.max(0, prev.wontApply - 1),
      all: prev.all + 1,
    }));
    if (activeTab === 'not-applied') {
      setJobs((prev) => prev.filter((j) => j._id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    }
    if (selectedJob?._id === id) {
      setSelectedJob(null);
    }
    try {
      await api.patch(`/jobs/${id}/not-applied`, { notApplied: false });
    } catch (err) {
      console.error("Failed to restore job from Won't Apply", err);
    }
  };

  const handleRequestDelete = (job: Job, e?: React.MouseEvent) => {
    e?.stopPropagation();
    // Only allow deleting from the Won't Apply folder
    if (activeTab !== 'not-applied') return;
    setPendingDelete(job);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete._id;
    setPendingDelete(null);
    setBucketCounts((prev) => ({
      ...prev,
      wontApply: Math.max(0, prev.wontApply - 1),
    }));
    setJobs((prev) => prev.filter((j) => j._id !== id));
    setTotal((prev) => Math.max(0, prev - 1));
    if (selectedJob?._id === id) {
      setSelectedJob(null);
    }
    try {
      await api.delete(`/jobs/${id}`);
    } catch (err) {
      console.error('Failed to permanently delete job', err);
    }
  };

  const updateSearch = (val: string) => {
    setSearch(val);
    resetToFirstPage({ search: val });
  };

  const updateLocation = (val: string) => {
    setLocation(val);
    resetToFirstPage({ location: val });
  };

  const updateRemoteOnly = (val: boolean) => {
    setRemoteOnly(val);
    resetToFirstPage({ remoteOnly: val });
  };

  const updateActiveTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    resetToFirstPage({ activeTab: tab });
  };

  const updateScrapeFilter = (next: ScrapeFilter) => {
    setScrapeFilter(next);
    resetToFirstPage({ scrapeFilter: next });
  };

  const newScrapeJobs = activeTab === 'all' ? jobs.filter((j) => j.isNewScrape) : [];
  const earlierScrapeJobs = activeTab === 'all' ? jobs.filter((j) => !j.isNewScrape) : jobs;

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-xl">
                S
              </div>
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">ScrapHire</h1>
            </Link>

            <form onSubmit={handleSearch} className="w-full max-w-lg relative hidden md:block">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500 w-5 h-5" />
              <input
                type="text"
                placeholder="Search jobs, companies, skills..."
                className="w-full pl-10 pr-4 py-2 bg-gray-100 text-gray-900 placeholder:text-gray-500 border border-gray-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all outline-none"
                value={search}
                onChange={(e) => updateSearch(e.target.value)}
              />
            </form>
          </div>
        </div>
      </header>

      {/* Content Layout */}
      <div className="flex-1 max-w-[1400px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row gap-8">
        {/* Sidebar */}
        <aside className="w-full md:w-64 flex-shrink-0">
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm sticky top-24">
            <h2 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-gray-500" />
              Filters
            </h2>

            {/* Mobile View Search */}
            <div className="mb-6 md:hidden">
              <label className="block text-sm font-medium text-gray-700 mb-2">Search</label>
              <input
                type="text"
                placeholder="Keywords..."
                className="w-full px-3 py-2 bg-white text-gray-900 placeholder:text-gray-500 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                value={search}
                onChange={(e) => updateSearch(e.target.value)}
              />
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Location</label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500 w-4 h-4" />
                  <input
                    type="text"
                    placeholder="e.g. New York, Remote"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white text-gray-900 placeholder:text-gray-500 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    value={location}
                    onChange={(e) => updateLocation(e.target.value)}
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-gray-100">
                <label className="flex items-center cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 group-hover:border-blue-500"
                    checked={remoteOnly}
                    onChange={(e) => updateRemoteOnly(e.target.checked)}
                  />
                  <span className="ml-2 text-sm font-medium text-gray-700 group-hover:text-gray-900">Remote Only</span>
                </label>
              </div>

              <div className="pt-4 border-t border-gray-100">
                <label className="flex items-center cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 group-hover:border-blue-500"
                    checked={activeTab === 'saved'}
                    onChange={(e) => updateActiveTab(e.target.checked ? 'saved' : 'all')}
                  />
                  <span className="ml-2 text-sm font-medium text-gray-700 group-hover:text-gray-900">Show Saved Jobs</span>
                </label>
              </div>

              <div className="pt-4 border-t border-gray-100">
                <label className="flex items-center cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500 group-hover:border-emerald-500"
                    checked={activeTab === 'applied'}
                    onChange={(e) => updateActiveTab(e.target.checked ? 'applied' : 'all')}
                  />
                  <span className="ml-2 text-sm font-medium text-gray-700 group-hover:text-gray-900">Show Applied Jobs</span>
                </label>
              </div>

              <div className="pt-4 border-t border-gray-100">
                <label className="flex items-center cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-amber-600 border-gray-300 rounded focus:ring-amber-500 group-hover:border-amber-500"
                    checked={activeTab === 'not-applied'}
                    onChange={(e) => updateActiveTab(e.target.checked ? 'not-applied' : 'all')}
                  />
                  <span className="ml-2 text-sm font-medium text-gray-700 group-hover:text-gray-900">Show Won&apos;t Apply</span>
                </label>
              </div>
            </div>

            <button
              onClick={() => {
                setSearch('');
                setLocation('');
                setRemoteOnly(false);
                setScrapeFilter('all');
                setActiveTab('all');
                router.push('/');
              }}
              className="mt-8 w-full py-2 px-4 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              Clear Filters
            </button>
          </div>
        </aside>

        {/* Main Job List */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <h2 className="text-xl font-semibold text-gray-800">
              {activeTab === 'applied'
                ? 'Applied Jobs'
                : activeTab === 'hiring-posts'
                ? 'LinkedIn Hiring Posts'
                : activeTab === 'saved'
                ? 'Your Saved Jobs'
                : activeTab === 'not-applied'
                ? "Won't Apply"
                : 'Fresh Opportunities'}
              <span className="ml-3 text-sm font-medium text-gray-500 bg-gray-200/60 px-2.5 py-0.5 rounded-full">
                {total} {total === 1 ? 'job' : 'jobs'}
              </span>
            </h2>

            <div className="inline-flex flex-wrap bg-white border border-gray-200 rounded-lg p-1 shadow-sm self-start">
              <button
                onClick={() => updateActiveTab('all')}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                  activeTab === 'all' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                All Jobs ({bucketCounts.all})
              </button>
              <button
                onClick={() => updateActiveTab('hiring-posts')}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                  activeTab === 'hiring-posts' ? 'bg-violet-600 text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <MessageSquareText className="w-4 h-4" />
                Hiring Posts ({bucketCounts.hiringPosts})
              </button>
              <button
                onClick={() => updateActiveTab('saved')}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                  activeTab === 'saved' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Saved ({bucketCounts.saved})
              </button>
              <button
                onClick={() => updateActiveTab('applied')}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                  activeTab === 'applied' ? 'bg-emerald-600 text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                Applied ({bucketCounts.applied})
              </button>
              <button
                onClick={() => updateActiveTab('not-applied')}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                  activeTab === 'not-applied' ? 'bg-amber-600 text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Ban className="w-4 h-4" />
                Won&apos;t Apply ({bucketCounts.wontApply})
              </button>
            </div>
          </div>

          {activeTab === 'all' && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => updateScrapeFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    scrapeFilter === 'all'
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  All Scraped
                </button>
                <button
                  onClick={() => updateScrapeFilter('new')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 ${
                    scrapeFilter === 'new'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  New This Scrape ({newCount})
                </button>
                <button
                  onClick={() => updateScrapeFilter('earlier')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    scrapeFilter === 'earlier'
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  Already Scraped
                </button>
              </div>
              {latestScrapeAt && !isNaN(new Date(latestScrapeAt).getTime()) && (
                <div className="flex items-center gap-1.5 text-xs text-gray-500">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Last scrape {formatDistanceToNow(new Date(latestScrapeAt), { addSuffix: true })}</span>
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <JobCardSkeleton key={i} />
              ))}
            </div>
          ) : jobs.length === 0 ? (
            <div className="text-center py-20 bg-white border border-gray-200 rounded-xl">
              <h3 className="text-lg font-medium text-gray-900 mt-2">No jobs found</h3>
              <p className="mt-1 text-gray-500">Try adjusting your search or filters to find what you're looking for.</p>
            </div>
          ) : activeTab === 'all' && newScrapeJobs.length > 0 ? (
            <div className="space-y-8">
              <section>
                <div className="flex items-center justify-between mb-3 px-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      <Sparkles className="w-3.5 h-3.5" />
                      Newly Scraped (Latest Run)
                    </span>
                    <span className="text-xs text-gray-500 font-medium">
                      {newScrapeJobs.length} on this page · {newCount} total new
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {newScrapeJobs.map((job) => (
                    <JobCard
                      key={job._id}
                      job={job}
                      onClick={setSelectedJob}
                      isSaved={Boolean(job.saved || isSaved(job._id))}
                      onToggleSave={handleToggleSave}
                      isApplied={Boolean(job.applied || isApplied(job._id))}
                      appliedAt={job.appliedAt || getAppliedAt(job._id)}
                      onApplyClick={startApplyPrompt}
                      onUnmarkApplied={handleUnmarkApplied}
                      isNotApplied={Boolean(job.notApplied)}
                      onMoveToNotApplied={handleMoveToNotApplied}
                    />
                  ))}
                </div>
              </section>

              {earlierScrapeJobs.length > 0 && (
                <section>
                  <div className="flex items-center gap-3 mb-3 px-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                      Already Scraped (Earlier Runs)
                    </span>
                    <div className="flex-1 h-px bg-gray-200" />
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {earlierScrapeJobs.map((job) => (
                      <JobCard
                        key={job._id}
                        job={job}
                        onClick={setSelectedJob}
                        isSaved={Boolean(job.saved || isSaved(job._id))}
                        onToggleSave={handleToggleSave}
                        isApplied={Boolean(job.applied || isApplied(job._id))}
                        appliedAt={job.appliedAt || getAppliedAt(job._id)}
                        onApplyClick={startApplyPrompt}
                        onUnmarkApplied={handleUnmarkApplied}
                        isNotApplied={Boolean(job.notApplied)}
                        onMoveToNotApplied={handleMoveToNotApplied}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {jobs.map((job) => (
                <JobCard
                  key={job._id}
                  job={job}
                  onClick={setSelectedJob}
                  isSaved={Boolean(job.saved || isSaved(job._id))}
                  onToggleSave={handleToggleSave}
                  isApplied={Boolean(job.applied || isApplied(job._id))}
                  appliedAt={job.appliedAt || getAppliedAt(job._id)}
                  onApplyClick={startApplyPrompt}
                  onUnmarkApplied={handleUnmarkApplied}
                  isNotApplied={activeTab === 'not-applied' || Boolean(job.notApplied)}
                  onMoveToNotApplied={activeTab !== 'not-applied' ? handleMoveToNotApplied : undefined}
                  onRestoreFromNotApplied={activeTab === 'not-applied' ? handleRestoreFromNotApplied : undefined}
                  onDeleteClick={activeTab === 'not-applied' ? handleRequestDelete : undefined}
                />
              ))}
            </div>
          )}

          {/* URL-based Pagination */}
          {!loading && totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-10 flex justify-center items-center gap-2 flex-wrap">
              {page <= 1 ? (
                <span className="px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-400 opacity-50 font-medium cursor-not-allowed">
                  Previous
                </span>
              ) : (
                <Link
                  href={buildPageHref(page - 1)}
                  className="px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-700 hover:bg-gray-50 font-medium transition-colors"
                >
                  Previous
                </Link>
              )}

              {(() => {
                const pageNumbers: (number | '...')[] = [];
                const maxVisiblePages = 7;

                if (totalPages <= maxVisiblePages) {
                  for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
                } else if (page <= 3) {
                  for (let i = 1; i <= 4; i++) pageNumbers.push(i);
                  pageNumbers.push('...');
                  pageNumbers.push(totalPages);
                } else if (page >= totalPages - 2) {
                  pageNumbers.push(1);
                  pageNumbers.push('...');
                  for (let i = totalPages - 3; i <= totalPages; i++) pageNumbers.push(i);
                } else {
                  pageNumbers.push(1);
                  pageNumbers.push('...');
                  for (let i = page - 1; i <= page + 1; i++) pageNumbers.push(i);
                  pageNumbers.push('...');
                  pageNumbers.push(totalPages);
                }

                return pageNumbers.map((num, idx) => {
                  if (num === '...') {
                    return (
                      <span key={`ellipsis-${idx}`} className="px-2 py-2 text-gray-400">
                        ...
                      </span>
                    );
                  }

                  const isActive = num === page;
                  return (
                    <Link
                      key={num}
                      href={buildPageHref(num)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {num}
                    </Link>
                  );
                });
              })()}

              {page >= totalPages ? (
                <span className="px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-400 opacity-50 font-medium cursor-not-allowed">
                  Next
                </span>
              ) : (
                <Link
                  href={buildPageHref(page + 1)}
                  className="px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-700 hover:bg-gray-50 font-medium transition-colors"
                >
                  Next
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>

      <JobDrawer
        job={selectedJob}
        isOpen={selectedJob !== null}
        onClose={() => setSelectedJob(null)}
        isSaved={selectedJob ? Boolean(selectedJob.saved || isSaved(selectedJob._id)) : false}
        onToggleSave={() => selectedJob && handleToggleSave(selectedJob._id)}
        isApplied={selectedJob ? Boolean(selectedJob.applied || isApplied(selectedJob._id)) : false}
        onToggleApplied={() => {
          if (!selectedJob) return;
          if (selectedJob.applied || isApplied(selectedJob._id)) {
            handleUnmarkApplied(selectedJob._id);
          } else {
            handleMarkApplied(selectedJob._id);
          }
        }}
        onApplyClick={startApplyPrompt}
        isNotApplied={selectedJob ? activeTab === 'not-applied' || Boolean(selectedJob.notApplied) : false}
        onToggleNotApplied={() => {
          if (!selectedJob) return;
          if (activeTab === 'not-applied' || selectedJob.notApplied) {
            handleRestoreFromNotApplied(selectedJob._id);
          } else {
            handleMoveToNotApplied(selectedJob._id);
          }
        }}
        onDeleteClick={activeTab === 'not-applied' ? (job) => handleRequestDelete(job) : undefined}
      />

      <ApplyConfirmModal
        job={pendingJob}
        isOpen={showConfirmModal}
        onConfirm={handleConfirmApplied}
        onDismiss={clearPendingPrompt}
      />

      <RemoveConfirmModal
        job={pendingRemove?.job ?? null}
        listType={pendingRemove?.listType ?? null}
        isOpen={pendingRemove !== null}
        onConfirm={handleConfirmRemove}
        onCancel={() => setPendingRemove(null)}
      />

      <DeleteConfirmModal
        job={pendingDelete}
        isOpen={pendingDelete !== null}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      {/* Floating Contribute Button */}
      <a
        href="https://github.com/groot34/job-aggregator"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Contribute on GitHub"
        className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-900 hover:bg-blue-600 text-white text-sm font-semibold shadow-lg hover:shadow-xl transition-all"
      >
        <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
        </svg>
        <span>Contribute</span>
      </a>
    </main>
  );
}
