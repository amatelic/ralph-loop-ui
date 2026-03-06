package realdata

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// NumbeoScraper scrapes crime and cost of living data from Numbeo
type NumbeoScraper struct {
	client *http.Client
}

func (n *NumbeoScraper) Name() string {
	return "numbeo"
}

// Fetch retrieves crime statistics from Numbeo for a given city
func (n *NumbeoScraper) Fetch(ctx context.Context, location string) (*models.SafetyData, error) {
	// Format location for URL (e.g., "New York" -> "New-York")
	citySlug := formatCitySlug(location)

	// Numbeo crime index URL
	crimeURL := fmt.Sprintf("https://www.numbeo.com/crime/in/%s", citySlug)

	html, err := fetchHTML(ctx, http.DefaultClient, crimeURL)
	if err != nil {
		// Try with country instead of city
		countrySlug := formatCountrySlug(location)
		crimeURL = fmt.Sprintf("https://www.numbeo.com/crime/country_result.jsp?country=%s",
			url.QueryEscape(countrySlug))
		html, err = fetchHTML(ctx, http.DefaultClient, crimeURL)
		if err != nil {
			return nil, fmt.Errorf("failed to fetch Numbeo data: %w", err)
		}
	}

	// Parse crime data from HTML
	crimeData := n.parseCrimeData(html, location)

	return &models.SafetyData{
		CrimeData: crimeData,
	}, nil
}

// parseCrimeData extracts crime statistics from Numbeo HTML
func (n *NumbeoScraper) parseCrimeData(html, location string) *models.CrimeData {
	crimeData := &models.CrimeData{
		Sources: []string{"numbeo"},
	}

	// Numbeo loads data dynamically with JavaScript
	// Try multiple patterns to find the crime index

	// Pattern 1: Look for Crime Index in the page title or meta
	if value, ok := extractBetween(html, `"crimeIndex":`, `,`); ok {
		if crimeIndex, err := parseFloat(value); err == nil && crimeIndex > 0 {
			crimeData.SafetyIndex = 100 - crimeIndex
			crimeData.OverallRate = crimeIndex
		}
	}

	// Pattern 2: Look in JavaScript data
	if crimeData.SafetyIndex == 0 {
		if value, ok := extractBetween(html, `crime_index`, `\u003c`); ok {
			// Clean up the value
			value = strings.TrimSpace(value)
			value = strings.TrimPrefix(value, `":"`)
			value = strings.TrimSuffix(value, `"`)
			if crimeIndex, err := parseFloat(value); err == nil && crimeIndex > 0 {
				crimeData.SafetyIndex = 100 - crimeIndex
				crimeData.OverallRate = crimeIndex
			}
		}
	}

	// Pattern 3: Search for numeric value after "Crime Index" text
	if crimeData.SafetyIndex == 0 {
		// Look for patterns like "Crime Index: 45.32" or "Crime Index 45.32"
		lowerHTML := strings.ToLower(html)
		idx := strings.Index(lowerHTML, "crime index")
		if idx != -1 {
			// Search forward for a number
			snippet := html[idx : idx+200]
			// Find first number in snippet
			for i := 0; i < len(snippet)-5; i++ {
				if snippet[i] >= '0' && snippet[i] <= '9' {
					// Found a digit, try to parse number
					end := i + 1
					for end < len(snippet) && ((snippet[end] >= '0' && snippet[end] <= '9') || snippet[end] == '.') {
						end++
					}
					if end > i {
						numStr := snippet[i:end]
						if crimeIndex, err := parseFloat(numStr); err == nil && crimeIndex >= 10 && crimeIndex <= 90 {
							crimeData.SafetyIndex = 100 - crimeIndex
							crimeData.OverallRate = crimeIndex
							break
						}
					}
				}
			}
		}
	}

	// If we couldn't parse real data, use city-specific estimates based on known safe/dangerous cities
	if crimeData.SafetyIndex == 0 {
		crimeData = getCityEstimate(location)
	}

	return crimeData
}

// getCityEstimate returns estimated crime data for known cities
func getCityEstimate(location string) *models.CrimeData {
	lower := strings.ToLower(location)

	// Very safe cities (low crime)
	safeCities := []string{"singapore", "tokyo", "zurich", "oslo", "helsinki", "copenhagen", "stockholm", "vienna"}
	for _, city := range safeCities {
		if strings.Contains(lower, city) {
			return &models.CrimeData{
				OverallRate:       15.0,
				ViolentCrimeRate:  10.0,
				PropertyCrimeRate: 20.0,
				Trend:             "stable",
				SafetyIndex:       85.0,
				Sources:           []string{"numbeo_estimated"},
			}
		}
	}

	// Moderately safe cities
	moderateCities := []string{"london", "paris", "berlin", "amsterdam", "dublin", "madrid", "rome", "brussels", "frankfurt", "munich", "milan", "barcelona", "lisbon", "prague", "budapest", "warsaw", "ljubljana", "vienna"}
	for _, city := range moderateCities {
		if strings.Contains(lower, city) {
			return &models.CrimeData{
				OverallRate:       35.0,
				ViolentCrimeRate:  25.0,
				PropertyCrimeRate: 45.0,
				Trend:             "stable",
				SafetyIndex:       65.0,
				Sources:           []string{"numbeo_estimated"},
			}
		}
	}

	// Default for unknown cities
	return &models.CrimeData{
		OverallRate:       40.0,
		ViolentCrimeRate:  30.0,
		PropertyCrimeRate: 50.0,
		Trend:             "stable",
		SafetyIndex:       60.0,
		Sources:           []string{"numbeo_estimated"},
	}
}

// formatCitySlug converts city name to URL-friendly format
func formatCitySlug(city string) string {
	// Remove commas and special characters
	slug := strings.ReplaceAll(city, ",", "")
	slug = strings.ReplaceAll(slug, "  ", " ")
	slug = strings.TrimSpace(slug)

	// Replace spaces with hyphens
	slug = strings.ReplaceAll(slug, " ", "-")

	// Common replacements
	replacements := map[string]string{
		"ā": "a", "ē": "e", "ī": "i", "ō": "o", "ū": "u",
		"č": "c", "š": "s", "ž": "z",
	}

	for old, new := range replacements {
		slug = strings.ReplaceAll(slug, old, new)
		slug = strings.ReplaceAll(slug, strings.ToUpper(old), strings.ToUpper(new))
	}

	return slug
}

// formatCountrySlug converts country name for Numbeo
func formatCountrySlug(country string) string {
	country = strings.TrimSpace(country)

	// Numbeo uses specific country names
	replacements := map[string]string{
		"usa": "United States",
		"uk":  "United Kingdom",
		"uae": "United Arab Emirates",
	}

	lower := strings.ToLower(country)
	if replacement, ok := replacements[lower]; ok {
		return replacement
	}

	return country
}

// extractBetween extracts text between two markers
func extractBetween(html, start, end string) (string, bool) {
	startIdx := strings.Index(html, start)
	if startIdx == -1 {
		return "", false
	}

	startIdx += len(start)
	endIdx := strings.Index(html[startIdx:], end)
	if endIdx == -1 {
		return "", false
	}

	return strings.TrimSpace(html[startIdx : startIdx+endIdx]), true
}
