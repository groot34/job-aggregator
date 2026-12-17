package parsers

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gocolly/colly/v2"
	"github.com/groot34/job-aggregator/scraper/internal/models"
)

type LinkedInParser struct{}

func (p *LinkedInParser) Name() string {
	return "LinkedIn"
}

func (p *LinkedInParser) Parse(arg string) ([]models.Job, error) {
	fmt.Println("🔌 Fetching jobs from LinkedIn...")

	// Search URLs: General software engineer, remote internships, fresher software engineer, backend developer, web/frontend/fullstack
	// f_E=1,2 restricts LinkedIn results at the source to Internship (1) and Entry-level (2) roles.
	targetURLs := []string{
		"https://www.linkedin.com/jobs/search?keywords=software%20engineer&location=India&geoId=102713980&f_E=1,2&trk=public_jobs_jobs-search-bar_search-submit&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=remote&location=India&geoId=102713980&f_TPR=r86400&f_WT=2&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=remote%20internships&geoId=103644278&f_TPR=r86400&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=fresher%20software%20engineer&geoId=114806696&f_TPR=r86400&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=backend%20developer&geoId=114806696&f_TPR=r86400&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=remote%20software%20engineer&location=India&geoId=102713980&f_TPR=r86400&f_WT=2&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=Backend%20Developer&geoId=90009642&f_TPR=r86400&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=Web%20Developer%20or%20Frontend%20Developer%20or%20Back%20End%20Developer%20or%20Full%20Stack%20Engineer&geoId=105214831%2C105556991%2C112376381%2C114806696%2C115884833&f_TPR=r86400&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=Software%20Development%20Engineer%20I&geoId=102713980&f_TPR=r604800&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=Software%20Developer%201&geoId=102713980&f_TPR=r604800&f_E=1,2&position=1&pageNum=0",
		"https://www.linkedin.com/jobs/search?keywords=SDE%201%20or%20SDE-I&geoId=102713980&f_TPR=r604800&f_E=1,2&position=1&pageNum=0",
	}

	var jobs []models.Job
	seenJobIDs := make(map[string]bool)
	seenTitleCompany := make(map[string]bool)

	c := colly.NewCollector(
		// LinkedIn is sensitive to User-Agents. Use a standard one.
		colly.UserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"),
		// Allow revisiting a URL when retrying rate-limited (429) responses.
		colly.AllowURLRevisit(),
	)
	_ = c.Limit(&colly.LimitRule{
		DomainGlob:  "*linkedin.*",
		Delay:       3 * time.Second,
		RandomDelay: 1 * time.Second,
	})
	c.SetRequestTimeout(20 * time.Second)

	// LinkedIn public job cards usually define this structure
	c.OnHTML("ul.jobs-search__results-list li", func(e *colly.HTMLElement) {
		title := e.ChildText("h3.base-search-card__title")
		company := e.ChildText("h4.base-search-card__subtitle")
		companyLogo := strings.TrimSpace(e.ChildAttr("div.search-entity-media img", "data-delayed-url"))
		if companyLogo == "" {
			companyLogo = strings.TrimSpace(e.ChildAttr("div.search-entity-media img", "src"))
		}
		if strings.HasPrefix(companyLogo, "data:") {
			companyLogo = ""
		}
		location := e.ChildText("span.job-search-card__location")
		link := e.ChildAttr("a.base-card__full-link", "href")
		dateStr := e.ChildAttr("time", "datetime")
		dateText := e.ChildText("time")

		if title == "" || link == "" {
			return
		}

		if IsClosedListing(e.Text) {
			return
		}

		jobID := "li-" + getIDFromURL(link)
		if seenJobIDs[jobID] {
			return
		}
		seenJobIDs[jobID] = true

		dedupeKey := strings.ToLower(strings.TrimSpace(title)) + "|" + strings.ToLower(strings.TrimSpace(company))
		if seenTitleCompany[dedupeKey] {
			return
		}
		seenTitleCompany[dedupeKey] = true

		postedAt := time.Now()
		if dateStr != "" {
			// Format: 2023-10-25 or RFC3339
			if t, err := time.Parse("2006-01-02", dateStr); err == nil {
				postedAt = t
			} else if t, err := time.Parse(time.RFC3339, dateStr); err == nil {
				postedAt = t
			}
		} else if dateText != "" {
			// Fallback: parse e.g. "2 days ago", "1 hour ago" from the visible text
			postedAt = ParseRelativeDate(dateText)
		}

		lowerLocation := strings.ToLower(location)
		lowerTitle := strings.ToLower(title)
		isRemote := strings.Contains(lowerLocation, "remote") ||
			strings.Contains(lowerTitle, "remote") ||
			strings.Contains(lowerLocation, "hybrid") ||
			strings.Contains(lowerTitle, "hybrid")

		job := models.Job{
			ID:          jobID,
			Title:       strings.TrimSpace(title),
			Company:     strings.TrimSpace(company),
			CompanyLogo: companyLogo,
			Location:    strings.TrimSpace(location),
			URL:         cleanLinkedInURL(link),
			Source:      "LinkedIn",
			PostedAt:    postedAt,
			ScrapedAt:   time.Now(),
			Description: "Click to apply on LinkedIn to view full description.",
			Remote:      isRemote,
			Tags:        []string{"linkedin"},
		}

		// Filter out obfuscated data
		if strings.Contains(job.Title, "**") || strings.Contains(job.Company, "**") {
			return
		}

		jobs = append(jobs, job)
	})

	c.OnRequest(func(r *colly.Request) {
		r.Headers.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8")
		r.Headers.Set("Accept-Language", "en-US,en;q=0.9")
		fmt.Println("Visiting", r.URL)
	})

	for _, targetURL := range targetURLs {
		if err := visitWithRetry(c, targetURL, 2, 5*time.Second); err != nil {
			fmt.Printf("❌ LinkedIn Scrape Error for %s: %v\n", targetURL, err)
		}
	}

	fmt.Printf("✅ Found %d jobs from LinkedIn\n", len(jobs))
	return jobs, nil
}

// cleanLinkedInURL strips LinkedIn tracking query parameters from job view URLs.
func cleanLinkedInURL(rawURL string) string {
	if idx := strings.Index(rawURL, "?"); idx != -1 {
		return rawURL[:idx]
	}
	return rawURL
}

// visitWithRetry retries rate-limited (HTTP 429) LinkedIn requests with linear backoff.
func visitWithRetry(c *colly.Collector, targetURL string, maxRetries int, baseDelay time.Duration) error {
	var err error
	for attempt := 0; attempt <= maxRetries; attempt++ {
		err = c.Visit(targetURL)
		if err == nil {
			return nil
		}
		if !strings.Contains(err.Error(), "Too Many Requests") && !strings.Contains(err.Error(), "429") {
			return err
		}
		if attempt < maxRetries {
			backoff := baseDelay * time.Duration(attempt+1)
			fmt.Printf("⏳ Rate limited by LinkedIn, retrying in %v...\n", backoff)
			time.Sleep(backoff)
		}
	}
	return err
}

const (
	linkedInDetailCheckDelay      = 1500 * time.Millisecond
	linkedInDetailCheckMaxBudget  = 2 * time.Minute
	linkedInMaxConsecutive429s    = 3
)

// FilterClosedLinkedInJobs verifies filtered LinkedIn jobs against LinkedIn's
// public guest job-posting endpoint and drops any listing that is closed
// ("No longer accepting applications" / "closed-job") or removed (404/410).
// It fails open on 429 rate limits or transient network errors so valid jobs
// are never lost.
func FilterClosedLinkedInJobs(jobs []models.Job) []models.Job {
	client := &http.Client{Timeout: 10 * time.Second}
	return filterClosedLinkedInJobsWithClient(jobs, client, linkedInDetailCheckDelay, linkedInDetailCheckMaxBudget)
}

func filterClosedLinkedInJobsWithClient(
	jobs []models.Job,
	client *http.Client,
	delay time.Duration,
	maxBudget time.Duration,
) []models.Job {
	var result []models.Job
	start := time.Now()
	consecutive429s := 0
	dropped := 0
	abortedForRateLimit := false

	for i, job := range jobs {
		if job.Source != "LinkedIn" || abortedForRateLimit || time.Since(start) >= maxBudget {
			result = append(result, job)
			continue
		}

		rawID := strings.TrimPrefix(job.ID, "li-")
		if rawID == "" || rawID == job.ID {
			rawID = getIDFromURL(job.URL)
		}
		if rawID == "" {
			result = append(result, job)
			continue
		}

		if i > 0 && delay > 0 {
			time.Sleep(delay)
		}

		closed, rateLimited := isLinkedInJobClosed(client, rawID)
		if rateLimited {
			consecutive429s++
			if consecutive429s >= linkedInMaxConsecutive429s {
				fmt.Println("⏳ LinkedIn detail check rate-limited; keeping remaining jobs for this run")
				abortedForRateLimit = true
			}
			result = append(result, job)
			continue
		}
		consecutive429s = 0

		if closed {
			dropped++
			continue
		}
		result = append(result, job)
	}

	if dropped > 0 {
		fmt.Printf("🚫 Dropped %d closed LinkedIn jobs\n", dropped)
	}
	return result
}

func isLinkedInJobClosed(client *http.Client, jobID string) (closed bool, rateLimited bool) {
	endpoint := "https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/" + jobID
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return false, false
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")

	resp, err := client.Do(req)
	if err != nil {
		return false, false
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		return false, true
	}
	if resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusGone {
		return true, false
	}
	if resp.StatusCode != http.StatusOK {
		return false, false
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil {
		return false, false
	}
	body := string(bodyBytes)
	lower := strings.ToLower(body)
	return IsClosedListing(body) || strings.Contains(lower, "closed-job"), false
}
