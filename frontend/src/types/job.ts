export interface Job {
  _id: string;
  externalId: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  description: string;
  url: string;
  source: string;
  postedAt: string;
  scrapedAt: string;
  firstScrapedAt?: string;
  isNewScrape?: boolean;
  remote: boolean;
  tags: string[];
  active: boolean;
  saved?: boolean;
  applied?: boolean;
  appliedAt?: string;
  notApplied?: boolean;
  notAppliedAt?: string;
}

export interface BucketCounts {
  all: number;
  hiringPosts: number;
  saved: number;
  applied: number;
  wontApply: number;
}

export interface JobResponse {
  jobs: Job[];
  total: number;
  currentPage: number;
  totalPages: number;
  latestScrapeAt?: string | null;
  newCount?: number;
  counts?: BucketCounts;
}
