# 🕷️ ScrapHire - The Intelligent Job Aggregator

**ScrapHire** is a full-stack fresher & early-career job aggregation platform built to automatically discover, filter, deduplicate, and track software engineering opportunities from LinkedIn Jobs, LinkedIn Hiring Posts, Y Combinator, Indeed, Freshersworld, and Wellfound.

![Project Status](https://img.shields.io/badge/status-live-success.svg)
![Build](https://img.shields.io/badge/build-passing-brightgreen.svg)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Tech Stack](https://img.shields.io/badge/stack-Next.js%2016%20|%20Node.js%20|%20Go%20|%20MongoDB-blueviolet)

---

## 🌐 Live Deployments

| Component | URL | Hosting Provider |
|-----------|-----|------------------|
| **Frontend** | [https://scraphire.vercel.app](https://scraphire.vercel.app) | ▲ Vercel |
| **Backend API** | [https://scraphirebackend.vercel.app](https://scraphirebackend.vercel.app) | ▲ Vercel |
| **Database** | MongoDB Atlas Cluster | 🍃 MongoDB Cloud |
| **CI/CD** | GitHub Actions (`cron: "23 */6 * * *"`) | 🐙 GitHub |

---

## 🚀 Key Features

### 🤖 Intelligent Automation
- **Scheduled Scraping**: Runs automatically every **6 hours** via GitHub Actions (`.github/workflows/scraper.yml`) at off-peak minute `:23` UTC.
- **Concurrent Parsers**: Uses Go goroutines to scrape LinkedIn Jobs, LinkedIn Hiring Posts (via Serper / Firecrawl v2 search), Y Combinator, Freshersworld, Indeed, and Wellfound simultaneously.
- **Closed-Listing Verification**: Drops closed LinkedIn jobs (`404`/`410`, `"No longer accepting applications"`, `closed-job`) before publishing and marks missing jobs inactive after 12 hours.

### 🧠 Smart Filtering & Deduplication
- **Fresher & SDE-1 Filtering**: `IsSoftwareJob` + `IsFresherJob` keep internships, freshers, and 0–2 yr / SDE-1 roles while rejecting senior/mid-level roles and `2+` / `2-4 yrs` / `1-3 yrs` experience requirements.
- **Skill Extraction**: Automatically tags normalized skills (`React`, `Go`, `Python`, `Docker`, `AWS`, etc.).
- **Multi-Layer Deduplication**: Deduplicates by `externalId`, normalized `title|company` (`dedupeKey`), and SHA-256 canonical URL hash (`urlHash`) across scrapers and MongoDB.
- **15-Day Freshness Cleanup**: Automatically removes listings older than 15 days while permanently protecting **Saved** and **Applied** jobs.

### ⚡ Job Tracking & UI
- **Dedicated Routes & URL Pagination**: `/`, `/page/[page]`, `/hiring-posts`, `/saved`, `/applied`, and `/wont-apply` with live per-bucket counts in brackets.
- **New vs. Already Scraped Segregation**: Highlights newly discovered jobs from the latest run separately from earlier runs.
- **Application Tracking**: Return-to-tab *"Did you apply?"* confirmation modal, **Saved** / **Applied** 15-day removal warnings, and **Won't Apply** folder with permanent delete confirmation.

---

## 🏗️ Technical Architecture

```mermaid
graph TD
    subgraph "Data Collection Layer (Golang)"
        Cron["GitHub Actions (Every 6h)"] -->|Triggers| ScraperMain["cmd/scraper"]
        ScraperMain -->|Goroutine| LI["LinkedIn Jobs (Colly)"]
        ScraperMain -->|Goroutine| LIPost["LinkedIn Hiring Posts (Serper / Firecrawl v2)"]
        ScraperMain -->|Goroutine| YC["YCombinator (Chromedp)"]
        ScraperMain -->|Goroutine| FW["Freshersworld / Indeed / Wellfound"]

        LI & LIPost & YC & FW -->|Filter & Dedupe| SkillMatcher["Skill & Fresher Matcher"]
        SkillMatcher -->|Closed Check + JSON Batch| Publisher["HTTP Publisher"]
    end

    subgraph "Backend Layer (Node.js / Express)"
        Publisher -->|POST /api/jobs/batch| API["scraphirebackend.vercel.app"]
        API -->|Upsert & Dedupe| DB[("MongoDB Atlas")]
    end

    subgraph "Presentation Layer (Next.js 16)"
        User["User Browser"] -->|"/, /hiring-posts, /saved, /applied, /wont-apply"| Frontend["Vercel"]
        Frontend -->|GET / PATCH / DELETE /api/jobs| API
    end
```

---

## 🛠️ Tech Stack

- **Backend**: Node.js, Express.js, TypeScript, Mongoose (MongoDB), Helmet, CORS — deployed on Vercel
- **Frontend**: Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, Lucide React, Axios
- **Scraper**: Go 1.25, Colly, Chromedp, GoQuery, Godotenv — scheduled via GitHub Actions

---

## 📂 Repository Structure

```text
job-aggregator/
├── .github/workflows/
│   └── scraper.yml             # 6-hour automated scraper + 15-day cleanup workflow
├── backend/                    # Express + Mongoose API (deployed on Vercel)
│   └── src/
│       ├── controllers/        # Batch upsert, dedupeKey/urlHash cleanup, tracking endpoints
│       ├── models/             # Job schema (saved, applied, notApplied, rejected, dedupeKey, urlHash)
│       └── routes/             # /api/jobs routes
├── frontend/                   # Next.js 16 App Router UI
│   └── src/
│       ├── app/                # /, /page/[page], /hiring-posts, /saved, /applied, /wont-apply
│       ├── components/         # JobsBoard, JobCard, JobDrawer, confirmation modals
│       └── hooks/              # useSavedJobs, useAppliedJobs
├── scrapers/                   # Go scraping service
│   ├── cmd/
│   │   ├── scraper/            # Main scraper entrypoint
│   │   └── check-posts/        # Local dry-run check for Serper & Firecrawl v2
│   └── internal/
│       ├── models/             # Standardized Job struct
│       ├── parsers/            # LinkedIn, LinkedIn Posts, YC, Freshersworld, Indeed, Wellfound
│       ├── publisher/          # Backend batch publisher
│       └── skills/             # Software/fresher matcher & skill tagger
└── infra/
    └── docker-compose.yml      # Local MongoDB
```

---

## 🏃‍♂️ Running Locally

### 1. Start Database
```bash
cd infra
docker-compose up -d
```

### 2. Start Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
*Runs on `http://localhost:5000`.*

### 3. Start Frontend
```bash
cd frontend
echo "NEXT_PUBLIC_API_URL=http://localhost:5000/api" > .env.local
npm install
npm run dev
```
*Runs on `http://localhost:3000`.*

### 4. Run Scraper & Dry-Run Checks
```bash
cd scrapers
cp .env.example .env   # Add SERPER_API_KEY and/or FIRECRAWL_API_KEY
go run ./cmd/check-posts   # Dry-run test for LinkedIn hiring posts discovery
go run ./cmd/scraper       # Full scrape & publish to BACKEND_API_URL
```

---

## 📡 API Documentation

### Base URL
`https://scraphirebackend.vercel.app`

### Endpoints

- **`GET /api/jobs`** — Paginated jobs list.
  - Query params: `page`, `limit`, `search`, `location`, `remote`, `tag`, `saved`, `applied`, `notApplied`, `hiringPosts`, `scrapeStatus` (`new` | `earlier`).
  - Returns `jobs`, `total`, `currentPage`, `totalPages`, `latestScrapeAt`, `newCount`, and `counts` (`all`, `hiringPosts`, `saved`, `applied`, `wontApply`).
- **`POST /api/jobs/batch`** — Bulk upsert scraped jobs with `dedupeKey` + `urlHash` deduplication, stale marking, and 15-day cleanup (protecting `saved`/`applied`).
- **`PATCH /api/jobs/:id/saved`** — Mark/unmark a job as saved.
- **`PATCH /api/jobs/:id/applied`** — Mark/unmark a job as applied.
- **`PATCH /api/jobs/:id/not-applied`** — Move a job to/from the **Won't Apply** folder.
- **`DELETE /api/jobs/:id`** — Permanently reject/hide a job from **Won't Apply**.
- **`DELETE /api/jobs/cleanup`** — Remove non-saved, non-applied jobs older than 15 days and deduplicate rows.

---

## 📝 License
This project is open-source and available under the [MIT License](LICENSE).
