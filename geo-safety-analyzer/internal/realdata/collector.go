package realdata

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// DataSource interface for all data providers
type DataSource interface {
	Name() string
	Fetch(ctx context.Context, location string) (*models.SafetyData, error)
}

// Collector orchestrates multiple data sources
type Collector struct {
	sources []DataSource
	client  *http.Client
}

// NewCollector creates a new data collector with all sources
func NewCollector() *Collector {
	return &Collector{
		sources: []DataSource{
			&NumbeoScraper{},
			&TravelAdvisoryScraper{},
			&NewsScraper{},
		},
		client: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

// Collect gathers data from all sources for a location
func (c *Collector) Collect(ctx context.Context, location string) (*models.SafetyData, error) {
	data := &models.SafetyData{
		Location:    &models.Location{Name: location, Type: "city"},
		DataSources: []string{},
		ScrapedAt:   time.Now(),
		ExpiresAt:   time.Now().Add(24 * time.Hour),
	}

	var errors []string

	// Fetch from all sources concurrently
	type result struct {
		source string
		data   *models.SafetyData
		err    error
	}

	results := make(chan result, len(c.sources))

	for _, source := range c.sources {
		go func(s DataSource) {
			sourceData, err := s.Fetch(ctx, location)
			results <- result{
				source: s.Name(),
				data:   sourceData,
				err:    err,
			}
		}(source)
	}

	// Collect results
	for i := 0; i < len(c.sources); i++ {
		res := <-results
		if res.err != nil {
			errors = append(errors, fmt.Sprintf("%s: %v", res.source, res.err))
			continue
		}

		// Merge data
		if res.data.CrimeData != nil {
			data.CrimeData = res.data.CrimeData
		}
		if res.data.HealthData != nil {
			data.HealthData = res.data.HealthData
		}
		if res.data.Infrastructure != nil {
			data.Infrastructure = res.data.Infrastructure
		}
		if res.data.PoliticalData != nil {
			data.PoliticalData = res.data.PoliticalData
		}

		data.DataSources = append(data.DataSources, res.source)
	}

	if len(data.DataSources) == 0 {
		return nil, fmt.Errorf("no data sources succeeded: %v", errors)
	}

	return data, nil
}

// fetchHTML performs an HTTP GET and returns the HTML body
func fetchHTML(ctx context.Context, client *http.Client, url string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return "", err
	}

	// Set headers to mimic browser
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8")
	req.Header.Set("Accept-Language", "en-US,en;q=0.5")
	req.Header.Set("Accept-Encoding", "gzip, deflate, br")
	req.Header.Set("Connection", "keep-alive")

	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("HTTP %d: %s", resp.StatusCode, resp.Status)
	}

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}

	return string(body), nil
}

// extractValue extracts a numeric value from HTML using simple string parsing
func extractValue(html, startMarker, endMarker string) (string, bool) {
	startIdx := strings.Index(html, startMarker)
	if startIdx == -1 {
		return "", false
	}

	startIdx += len(startMarker)
	endIdx := strings.Index(html[startIdx:], endMarker)
	if endIdx == -1 {
		return "", false
	}

	return strings.TrimSpace(html[startIdx : startIdx+endIdx]), true
}

// parseFloat safely parses a float from string
func parseFloat(s string) (float64, error) {
	// Remove commas, percentage signs, etc.
	s = strings.ReplaceAll(s, ",", "")
	s = strings.ReplaceAll(s, "%", "")
	s = strings.TrimSpace(s)

	var value float64
	_, err := fmt.Sscanf(s, "%f", &value)
	return value, err
}
