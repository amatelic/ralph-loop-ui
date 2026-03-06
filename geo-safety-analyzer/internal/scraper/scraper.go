package scraper

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/user/geo-safety-analyzer/internal/config"
	"github.com/user/geo-safety-analyzer/internal/realdata"
	"github.com/user/geo-safety-analyzer/pkg/models"
)

// Manager coordinates multiple scrapers
type Manager struct {
	config   *config.Config
	client   *http.Client
	scrapers []Scraper
}

// Scraper interface for data sources
type Scraper interface {
	Name() string
	Scrape(ctx context.Context, location string) (*models.SafetyData, error)
}

// NewManager creates a new scraper manager
func NewManager(cfg *config.Config) *Manager {
	return &Manager{
		config: cfg,
		client: &http.Client{
			Timeout: time.Duration(cfg.Scraper.Timeout) * time.Second,
		},
		scrapers: []Scraper{
			&TravelAdvisoryScraper{},
			&GeocodingScraper{},
			&DemoDataScraper{}, // Fallback demo data
		},
	}
}

// ScrapeLocation scrapes all data sources for a location
func (m *Manager) ScrapeLocation(ctx context.Context, location string) (*models.SafetyData, error) {
	// If real data mode is enabled, use the real data collector
	if m.config.UseRealData {
		collector := realdata.NewCollector()
		return collector.Collect(ctx, location)
	}

	// Otherwise use demo data scrapers
	data := &models.SafetyData{
		Location:    &models.Location{Name: location},
		DataSources: []string{},
		ScrapedAt:   time.Now(),
		ExpiresAt:   time.Now().Add(time.Duration(m.config.CacheTTL) * time.Hour),
	}

	var mu sync.Mutex
	var wg sync.WaitGroup
	errors := make([]error, 0)

	// Run scrapers concurrently with semaphore
	semaphore := make(chan struct{}, m.config.Scraper.Concurrent)

	for _, scraper := range m.scrapers {
		wg.Add(1)
		go func(s Scraper) {
			defer wg.Done()

			semaphore <- struct{}{}
			defer func() { <-semaphore }()

			// Rate limiting
			time.Sleep(time.Duration(m.config.Scraper.RateLimit) * time.Millisecond)

			scrapedData, err := s.Scrape(ctx, location)
			if err != nil {
				mu.Lock()
				errors = append(errors, fmt.Errorf("%s: %w", s.Name(), err))
				mu.Unlock()
				return
			}

			mu.Lock()
			defer mu.Unlock()

			// Merge scraped data
			if scrapedData.Location != nil {
				data.Location = mergeLocation(data.Location, scrapedData.Location)
			}
			if scrapedData.CrimeData != nil {
				data.CrimeData = scrapedData.CrimeData
			}
			if scrapedData.PoliticalData != nil {
				data.PoliticalData = scrapedData.PoliticalData
			}
			if scrapedData.HealthData != nil {
				data.HealthData = scrapedData.HealthData
			}
			if scrapedData.DisasterData != nil {
				data.DisasterData = scrapedData.DisasterData
			}
			if scrapedData.TerrorismData != nil {
				data.TerrorismData = scrapedData.TerrorismData
			}
			if scrapedData.Infrastructure != nil {
				data.Infrastructure = scrapedData.Infrastructure
			}

			data.DataSources = append(data.DataSources, s.Name())
		}(scraper)
	}

	wg.Wait()

	// Check if we got any data
	if len(data.DataSources) == 0 {
		return nil, fmt.Errorf("no data sources succeeded: %v", errors)
	}

	return data, nil
}

// TravelAdvisoryScraper scrapes travel advisory data
type TravelAdvisoryScraper struct{}

func (t *TravelAdvisoryScraper) Name() string {
	return "travel_advisory"
}

func (t *TravelAdvisoryScraper) Scrape(ctx context.Context, location string) (*models.SafetyData, error) {
	// In production, this would call actual APIs like:
	// - US State Department Travel Advisories
	// - UK Foreign Office travel advice
	// - Smartraveller (Australia)

	// For demo, return simulated data based on location
	data := &models.SafetyData{
		PoliticalData: &models.PoliticalData{
			StabilityScore:  70,
			CorruptionIndex: 50,
			GovernmentType:  "Democratic Republic",
			TravelAdvisory:  "exercise_caution",
			Sources:         []string{"simulated"},
		},
		TerrorismData: &models.TerrorismData{
			ThreatLevel: "low",
			Sources:     []string{"simulated"},
		},
	}

	// Adjust based on location name patterns
	lower := strings.ToLower(location)
	if strings.Contains(lower, "syria") || strings.Contains(lower, "afghanistan") ||
		strings.Contains(lower, "somalia") || strings.Contains(lower, "yemen") {
		data.PoliticalData.StabilityScore = 20
		data.PoliticalData.TravelAdvisory = "do_not_travel"
		data.PoliticalData.RecentConflicts = []string{"Active armed conflict"}
		data.TerrorismData.ThreatLevel = "severe"
		data.TerrorismData.RecentIncidents = []string{"Terrorist activity reported"}
	} else if strings.Contains(lower, "switzerland") || strings.Contains(lower, "norway") ||
		strings.Contains(lower, "singapore") || strings.Contains(lower, "japan") {
		data.PoliticalData.StabilityScore = 95
		data.PoliticalData.TravelAdvisory = "exercise_normal"
		data.TerrorismData.ThreatLevel = "low"
	}

	return data, nil
}

// GeocodingScraper resolves location to coordinates
type GeocodingScraper struct{}

func (g *GeocodingScraper) Name() string {
	return "geocoding"
}

func (g *GeocodingScraper) Scrape(ctx context.Context, location string) (*models.SafetyData, error) {
	// In production, this would call:
	// - OpenStreetMap Nominatim
	// - Google Geocoding API
	// - OpenCage Geocoder

	// Determine if it's a city or country
	locationType := "city"
	country := ""

	// Simple heuristic: single word = country, multiple = city
	parts := strings.Split(location, ",")
	if len(parts) == 1 && !strings.Contains(location, " ") {
		locationType = "country"
		country = location
	} else if len(parts) >= 2 {
		country = strings.TrimSpace(parts[len(parts)-1])
	}

	// Demo coordinates (would be from API)
	coords := map[string][2]float64{
		"london":    {51.5074, -0.1278},
		"paris":     {48.8566, 2.3522},
		"tokyo":     {35.6762, 139.6503},
		"new york":  {40.7128, -74.0060},
		"sydney":    {-33.8688, 151.2093},
		"singapore": {1.3521, 103.8198},
	}

	lat, lon := 0.0, 0.0
	lower := strings.ToLower(location)
	if coord, ok := coords[lower]; ok {
		lat, lon = coord[0], coord[1]
	}

	return &models.SafetyData{
		Location: &models.Location{
			Name:      location,
			Country:   country,
			Type:      locationType,
			Latitude:  lat,
			Longitude: lon,
		},
	}, nil
}

// DemoDataScraper provides demo safety statistics
type DemoDataScraper struct{}

func (d *DemoDataScraper) Name() string {
	return "demo_statistics"
}

func (d *DemoDataScraper) Scrape(ctx context.Context, location string) (*models.SafetyData, error) {
	lower := strings.ToLower(location)

	// Base scores
	crimeScore := 50.0
	healthScore := 70.0
	disasterScore := 40.0
	infraScore := 60.0

	// Adjust based on location
	switch {
	case strings.Contains(lower, "japan"), strings.Contains(lower, "singapore"):
		crimeScore = 90
		healthScore = 95
		disasterScore = 60 // Earthquake risk
		infraScore = 95

	case strings.Contains(lower, "switzerland"), strings.Contains(lower, "norway"):
		crimeScore = 95
		healthScore = 90
		disasterScore = 80
		infraScore = 95

	case strings.Contains(lower, "brazil"), strings.Contains(lower, "south africa"):
		crimeScore = 30
		healthScore = 60
		disasterScore = 50
		infraScore = 50

	case strings.Contains(lower, "syria"), strings.Contains(lower, "afghanistan"):
		crimeScore = 20
		healthScore = 30
		disasterScore = 30
		infraScore = 20

	case strings.Contains(lower, "mexico"):
		crimeScore = 40
		healthScore = 65
		disasterScore = 50
		infraScore = 55

	case strings.Contains(lower, "india"):
		crimeScore = 45
		healthScore = 55
		disasterScore = 45
		infraScore = 50
	}

	return &models.SafetyData{
		CrimeData: &models.CrimeData{
			OverallRate:       100 - crimeScore,
			ViolentCrimeRate:  (100 - crimeScore) * 0.7,
			PropertyCrimeRate: (100 - crimeScore) * 1.3,
			Trend:             "stable",
			SafetyIndex:       float64(crimeScore),
			Sources:           []string{"simulated"},
		},
		HealthData: &models.HealthData{
			DiseaseRisk:       float64(100 - healthScore),
			HealthcareQuality: float64(healthScore),
			WaterSafety:       "safe",
			Sources:           []string{"simulated"},
		},
		DisasterData: &models.DisasterData{
			EarthquakeRisk: float64(disasterScore) * 0.8,
			FloodRisk:      float64(disasterScore) * 0.6,
			HurricaneRisk:  float64(disasterScore) * 0.4,
			WildfireRisk:   float64(disasterScore) * 0.5,
			ClimateRisk:    float64(disasterScore) * 0.7,
			Sources:        []string{"simulated"},
		},
		Infrastructure: &models.InfrastructureData{
			RoadSafety:         float64(infraScore),
			BuildingSafety:     float64(infraScore),
			UtilityReliability: float64(infraScore),
			TransportSafety:    float64(infraScore),
			Sources:            []string{"simulated"},
		},
	}, nil
}

// mergeLocation merges location data from multiple sources
func mergeLocation(base, new *models.Location) *models.Location {
	if new.Name != "" {
		base.Name = new.Name
	}
	if new.Country != "" {
		base.Country = new.Country
	}
	if new.Type != "" {
		base.Type = new.Type
	}
	if new.Latitude != 0 {
		base.Latitude = new.Latitude
	}
	if new.Longitude != 0 {
		base.Longitude = new.Longitude
	}
	return base
}

// fetchJSON performs HTTP GET and decodes JSON response
func fetchJSON(ctx context.Context, client *http.Client, url string, target interface{}) error {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return err
	}

	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(body))
	}

	return json.NewDecoder(resp.Body).Decode(target)
}
