package models

import (
	"time"
)

// Location represents a geographic location (country or city)
type Location struct {
	ID        int64     `json:"id" db:"id"`
	Name      string    `json:"name" db:"name"`
	Country   string    `json:"country,omitempty" db:"country"`
	Type      string    `json:"type" db:"type"` // "country" or "city"
	Latitude  float64   `json:"latitude" db:"latitude"`
	Longitude float64   `json:"longitude" db:"longitude"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

// SafetyData holds all raw safety data scraped from sources
type SafetyData struct {
	ID             int64               `json:"id" db:"id"`
	LocationID     int64               `json:"location_id" db:"location_id"`
	Location       *Location           `json:"location,omitempty" db:"-"`
	CrimeData      *CrimeData          `json:"crime_data,omitempty" db:"-"`
	PoliticalData  *PoliticalData      `json:"political_data,omitempty" db:"-"`
	HealthData     *HealthData         `json:"health_data,omitempty" db:"-"`
	DisasterData   *DisasterData       `json:"disaster_data,omitempty" db:"-"`
	TerrorismData  *TerrorismData      `json:"terrorism_data,omitempty" db:"-"`
	Infrastructure *InfrastructureData `json:"infrastructure,omitempty" db:"-"`
	DataSources    []string            `json:"data_sources" db:"data_sources"`
	ScrapedAt      time.Time           `json:"scraped_at" db:"scraped_at"`
	ExpiresAt      time.Time           `json:"expires_at" db:"expires_at"`
}

// CrimeData holds crime statistics
type CrimeData struct {
	OverallRate       float64  `json:"overall_rate"` // Crimes per 100k population
	ViolentCrimeRate  float64  `json:"violent_crime_rate"`
	PropertyCrimeRate float64  `json:"property_crime_rate"`
	Trend             string   `json:"trend"`        // "increasing", "stable", "decreasing"
	SafetyIndex       float64  `json:"safety_index"` // 0-100
	Sources           []string `json:"sources"`
}

// PoliticalData holds political stability information
type PoliticalData struct {
	StabilityScore  float64  `json:"stability_score"`  // 0-100
	CorruptionIndex float64  `json:"corruption_index"` // 0-100 (higher = less corrupt)
	GovernmentType  string   `json:"government_type"`
	RecentConflicts []string `json:"recent_conflicts"`
	TravelAdvisory  string   `json:"travel_advisory"` // "exercise_normal", "exercise_caution", "reconsider", "do_not_travel"
	Sources         []string `json:"sources"`
}

// HealthData holds health and disease information
type HealthData struct {
	DiseaseRisk       float64  `json:"disease_risk"`       // 0-100
	HealthcareQuality float64  `json:"healthcare_quality"` // 0-100
	Vaccinations      []string `json:"vaccinations"`
	ActiveOutbreaks   []string `json:"active_outbreaks"`
	WaterSafety       string   `json:"water_safety"` // "safe", "caution", "unsafe"
	Sources           []string `json:"sources"`
}

// DisasterData holds natural disaster information
type DisasterData struct {
	EarthquakeRisk  float64  `json:"earthquake_risk"` // 0-100
	FloodRisk       float64  `json:"flood_risk"`      // 0-100
	HurricaneRisk   float64  `json:"hurricane_risk"`  // 0-100
	WildfireRisk    float64  `json:"wildfire_risk"`   // 0-100
	RecentDisasters []string `json:"recent_disasters"`
	ClimateRisk     float64  `json:"climate_risk"` // 0-100
	Sources         []string `json:"sources"`
}

// TerrorismData holds terrorism threat information
type TerrorismData struct {
	ThreatLevel     string   `json:"threat_level"` // "low", "moderate", "substantial", "severe", "critical"
	RecentIncidents []string `json:"recent_incidents"`
	TargetRisk      float64  `json:"target_risk"` // 0-100
	Sources         []string `json:"sources"`
}

// InfrastructureData holds infrastructure safety info
type InfrastructureData struct {
	RoadSafety         float64  `json:"road_safety"`         // 0-100
	BuildingSafety     float64  `json:"building_safety"`     // 0-100
	UtilityReliability float64  `json:"utility_reliability"` // 0-100
	TransportSafety    float64  `json:"transport_safety"`    // 0-100
	Sources            []string `json:"sources"`
}

// ScoreResult holds the calculated danger scores
type ScoreResult struct {
	ID              int64              `json:"id" db:"id"`
	LocationID      int64              `json:"location_id" db:"location_id"`
	Overall         float64            `json:"overall" db:"overall_score"` // 1-10 danger score
	Categories      map[string]float64 `json:"categories" db:"category_scores"`
	Confidence      float64            `json:"confidence" db:"confidence"` // 0-1
	Trend           float64            `json:"trend" db:"trend"`           // -1 to 1 (negative = improving)
	RiskLevel       string             `json:"risk_level" db:"risk_level"` // "low", "moderate", "high", "extreme"
	Recommendations []string           `json:"recommendations" db:"recommendations"`
	CalculatedAt    time.Time          `json:"calculated_at" db:"calculated_at"`
}

// ScorerWeights holds configurable weights for scoring
type ScorerWeights struct {
	Crime          float64 `json:"crime"`          // default: 0.25
	Political      float64 `json:"political"`      // default: 0.20
	Health         float64 `json:"health"`         // default: 0.15
	Disaster       float64 `json:"disaster"`       // default: 0.15
	Terrorism      float64 `json:"terrorism"`      // default: 0.15
	Infrastructure float64 `json:"infrastructure"` // default: 0.10
}

// DefaultWeights returns the default scoring weights
func DefaultWeights() ScorerWeights {
	return ScorerWeights{
		Crime:          0.25,
		Political:      0.20,
		Health:         0.15,
		Disaster:       0.15,
		Terrorism:      0.15,
		Infrastructure: 0.10,
	}
}

// Incident represents a specific safety incident
type Incident struct {
	ID          int64     `json:"id" db:"id"`
	LocationID  int64     `json:"location_id" db:"location_id"`
	Type        string    `json:"type" db:"type"`         // "crime", "disaster", "terrorism", etc.
	Severity    int       `json:"severity" db:"severity"` // 1-5
	Title       string    `json:"title" db:"title"`
	Description string    `json:"description" db:"description"`
	Date        time.Time `json:"date" db:"date"`
	Source      string    `json:"source" db:"source"`
	URL         string    `json:"url,omitempty" db:"url"`
}

// CategoryScore represents a single category score with metadata
type CategoryScore struct {
	Name        string  `json:"name"`
	Score       float64 `json:"score"` // 1-10
	Weight      float64 `json:"weight"`
	Description string  `json:"description"`
}
