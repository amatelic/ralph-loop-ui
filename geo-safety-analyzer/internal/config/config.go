package config

import (
	"fmt"
	"os"
	"path/filepath"

	"github.com/user/geo-safety-analyzer/pkg/models"
	"gopkg.in/yaml.v3"
)

// Config holds all application configuration
type Config struct {
	DatabasePath  string               `yaml:"database_path"`
	APIKeys       APIKeys              `yaml:"api_keys"`
	Scraper       ScraperConfig        `yaml:"scraper"`
	ScorerWeights models.ScorerWeights `yaml:"scorer_weights"`
	CacheTTL      int                  `yaml:"cache_ttl_hours"` // default: 24
	Debug         bool                 `yaml:"debug"`
	UseRealData   bool                 `yaml:"use_real_data"` // Use web scraping instead of demo data
}

// APIKeys holds API keys for external services
type APIKeys struct {
	TravelAdvisory string `yaml:"travel_advisory"`
	NewsAPI        string `yaml:"news_api"`
	Geocoding      string `yaml:"geocoding"`
}

// ScraperConfig holds scraper-specific settings
type ScraperConfig struct {
	Timeout    int `yaml:"timeout_seconds"`     // default: 30
	MaxRetries int `yaml:"max_retries"`         // default: 3
	RateLimit  int `yaml:"rate_limit_ms"`       // default: 1000
	Concurrent int `yaml:"concurrent_requests"` // default: 5
}

var currentConfig *Config

// Load loads configuration from file or creates defaults
func Load(cfgFile string) error {
	cfg := DefaultConfig()

	if cfgFile != "" {
		// Load from specified file
		data, err := os.ReadFile(cfgFile)
		if err != nil {
			return fmt.Errorf("failed to read config file: %w", err)
		}

		if err := yaml.Unmarshal(data, cfg); err != nil {
			return fmt.Errorf("failed to parse config file: %w", err)
		}
	} else {
		// Try default locations
		home, err := os.UserHomeDir()
		if err == nil {
			defaultPaths := []string{
				filepath.Join(home, ".safety-analyzer.yaml"),
				filepath.Join(home, ".config", "safety-analyzer", "config.yaml"),
			}

			for _, path := range defaultPaths {
				if data, err := os.ReadFile(path); err == nil {
					yaml.Unmarshal(data, cfg)
					break
				}
			}
		}
	}

	// Override with environment variables
	if key := os.Getenv("SAFETY_TRAVEL_ADVISORY_KEY"); key != "" {
		cfg.APIKeys.TravelAdvisory = key
	}
	if key := os.Getenv("SAFETY_NEWS_API_KEY"); key != "" {
		cfg.APIKeys.NewsAPI = key
	}
	if key := os.Getenv("SAFETY_GEOCODING_KEY"); key != "" {
		cfg.APIKeys.Geocoding = key
	}

	currentConfig = cfg
	return nil
}

// Get returns the current configuration
func Get() *Config {
	if currentConfig == nil {
		currentConfig = DefaultConfig()
	}
	return currentConfig
}

// DefaultConfig returns default configuration
func DefaultConfig() *Config {
	return &Config{
		DatabasePath:  getDefaultDBPath(),
		ScorerWeights: models.DefaultWeights(),
		CacheTTL:      24,
		Debug:         false,
		Scraper: ScraperConfig{
			Timeout:    30,
			MaxRetries: 3,
			RateLimit:  1000,
			Concurrent: 5,
		},
	}
}

// Save saves the current configuration to file
func (c *Config) Save(path string) error {
	data, err := yaml.Marshal(c)
	if err != nil {
		return fmt.Errorf("failed to marshal config: %w", err)
	}

	// Ensure directory exists
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("failed to create config directory: %w", err)
	}

	if err := os.WriteFile(path, data, 0644); err != nil {
		return fmt.Errorf("failed to write config file: %w", err)
	}

	return nil
}

func getDefaultDBPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return "safety-analyzer.db"
	}

	dataDir := filepath.Join(home, ".local", "share", "safety-analyzer")
	os.MkdirAll(dataDir, 0755)

	return filepath.Join(dataDir, "data.db")
}
