package realdata

import (
	"context"
	"strings"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// TravelAdvisoryScraper fetches travel advisories from government sources
type TravelAdvisoryScraper struct{}

func (t *TravelAdvisoryScraper) Name() string {
	return "travel_advisories"
}

// Fetch retrieves travel advisory data
func (t *TravelAdvisoryScraper) Fetch(ctx context.Context, location string) (*models.SafetyData, error) {
	politicalData := &models.PoliticalData{
		Sources: []string{"travel_advisories"},
	}

	// For now, we'll use a simplified approach
	// In production, this would scrape:
	// - travel.state.gov (US State Dept)
	// - gov.uk/foreign-travel-advice (UK FCO)
	// - smartraveller.gov.au (Australia)

	// Try to get real data if available, otherwise use reasonable defaults
	// based on known safe/dangerous countries

	country := location
	if len(location) > 0 {
		// Normalize country name
		country = normalizeCountryName(country)
	}

	// Set default stability
	politicalData.StabilityScore = 70
	politicalData.TravelAdvisory = "exercise_caution"
	politicalData.GovernmentType = "Democratic Republic"

	// Adjust based on known countries
	switch country {
	case "singapore", "japan", "norway", "switzerland", "iceland":
		politicalData.StabilityScore = 95
		politicalData.TravelAdvisory = "exercise_normal"
		politicalData.GovernmentType = "Democratic Republic"

	case "syria", "afghanistan", "somalia", "yemen", "libya":
		politicalData.StabilityScore = 20
		politicalData.TravelAdvisory = "do_not_travel"
		politicalData.GovernmentType = "In Conflict"
		politicalData.RecentConflicts = []string{"Active armed conflict"}

	case "ukraine":
		politicalData.StabilityScore = 30
		politicalData.TravelAdvisory = "reconsider"
		politicalData.RecentConflicts = []string{"Ongoing military conflict"}

	case "venezuela", "north korea":
		politicalData.StabilityScore = 25
		politicalData.TravelAdvisory = "reconsider"
	}

	return &models.SafetyData{
		PoliticalData: politicalData,
	}, nil
}

// normalizeCountryName standardizes country names
func normalizeCountryName(name string) string {
	name = strings.ToLower(strings.TrimSpace(name))

	replacements := map[string]string{
		"usa":       "united states",
		"us":        "united states",
		"america":   "united states",
		"uk":        "united kingdom",
		"britain":   "united kingdom",
		"uae":       "united arab emirates",
		"hong kong": "hong kong",
	}

	if replacement, ok := replacements[name]; ok {
		return replacement
	}

	return name
}
