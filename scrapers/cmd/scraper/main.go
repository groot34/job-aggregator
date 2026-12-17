package main

import (
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/groot34/job-aggregator/scraper/internal/models"
	"github.com/groot34/job-aggregator/scraper/internal/parsers"
	"github.com/groot34/job-aggregator/scraper/internal/publisher"
	"github.com/groot34/job-aggregator/scraper/internal/skills"
	"github.com/joho/godotenv"
)

func main() {
	if err := godotenv.Load(); err != nil {
		log.Println("⚠️  No .env file found, using defaults")
	}

	fmt.Println("🚀 Job Scraper Service Started")

	// Registry of parsers
	siteParsers := []parsers.Parser{
		&parsers.YCombinatorParser{},
		&parsers.FreshersworldParser{},
		&parsers.LinkedInParser{},
		&parsers.LinkedInPostsParser{},
		&parsers.IndeedParser{},
		&parsers.WellfoundParser{},
		// Add more parsers here
	}

	runScrapers(siteParsers)
}

func runScrapers(siteParsers []parsers.Parser) {
	var wg sync.WaitGroup
	results := make(chan []models.Job, len(siteParsers))

	for _, p := range siteParsers {
		wg.Add(1)
		go func(parser parsers.Parser) {
			defer wg.Done()
			fmt.Printf("🕷️  Starting scraper for: %s\n", parser.Name())

			// For YC and others we don't need a specific URL in Parse() args
			// But for interface consistency we might pass a dummy or specific start URL
			jobs, err := parser.Parse("")
			if err != nil {
				log.Printf("❌ Error scraping %s: %v\n", parser.Name(), err)
				return
			}
			results <- jobs
		}(p)
	}

	// Close channel when all done
	go func() {
		wg.Wait()
		close(results)
	}()

	// Collect results
	maxAgeCutoff := time.Now().AddDate(0, 0, -15)
	seenJobs := make(map[string]bool)
	seenURLs := make(map[string]bool)
	var allFilteredJobs []models.Job
	for jobs := range results {
		for _, j := range jobs {
			// Skip jobs older than 15 days
			if !j.PostedAt.IsZero() && j.PostedAt.Before(maxAgeCutoff) {
				continue
			}

			// Deduplicate across parsers/reposts by normalized title + company AND canonical URL
			dedupeKey := parsers.NormalizeDedupeKey(j.Title, j.Company)
			normURL := parsers.NormalizeJobURL(j.URL)
			if seenJobs[dedupeKey] || (normURL != "" && seenURLs[normURL]) {
				continue
			}
			seenJobs[dedupeKey] = true
			if normURL != "" {
				seenURLs[normURL] = true
			}

			// Skill & Domain Filtering
			// Check if it's a software job
			fullText := j.Title + " " + j.Description + " " + strings.Join(j.Tags, " ")
			if !skills.IsSoftwareJob(fullText) {
				continue
			}

			// Check if it's a fresher/intern role and not senior-level
			if !skills.IsFresherJob(j.Title, j.Description) {
				continue
			}

			// Merge parser-provided tags (source, batch, etc.) with extracted skill tags, dedupe
			extractedSkills := skills.ExtractSkills(fullText)
			seen := make(map[string]bool)
			var merged []string
			for _, t := range j.Tags {
				tag := strings.TrimSpace(t)
				if tag != "" && !seen[tag] {
					seen[tag] = true
					merged = append(merged, tag)
				}
			}
			for _, s := range extractedSkills {
				tag := strings.TrimSpace(s)
				if tag != "" && !seen[tag] {
					seen[tag] = true
					merged = append(merged, tag)
				}
			}
			j.Tags = merged
			allFilteredJobs = append(allFilteredJobs, j)

			// Print for demo
			// fmt.Printf("   Found: %s\n", j.Title)
		}
	}

	if len(allFilteredJobs) > 0 {
		allFilteredJobs = parsers.FilterClosedLinkedInJobs(allFilteredJobs)
	}

	if len(allFilteredJobs) > 0 {
		fmt.Printf("📦 Preparing to send %d valid jobs to backend...\n", len(allFilteredJobs))
		if err := publisher.PublishJobs(allFilteredJobs); err != nil {
			log.Printf("❌ Failed to publish jobs: %v\n", err)
		}
	}

	fmt.Printf("\n🏁 Scrape finished. Total valid jobs processed: %d\n", len(allFilteredJobs))

	// Keep alive if needed (e.g. cron mode), for now exit
	time.Sleep(2 * time.Second)
}
