package main

import (
	"fmt"
	"os"

	"github.com/spf13/cobra"
	"github.com/user/geo-safety-analyzer/internal/config"
	"github.com/user/geo-safety-analyzer/internal/exporter"
	"github.com/user/geo-safety-analyzer/internal/scorer"
	"github.com/user/geo-safety-analyzer/internal/scraper"
	"github.com/user/geo-safety-analyzer/internal/storage"
	"github.com/user/geo-safety-analyzer/internal/tui"
)

var (
	cfgFile string
	rootCmd = &cobra.Command{
		Use:   "safety-analyzer",
		Short: "Geolocation safety analyzer with real-time danger scoring",
		Long: `A CLI tool for analyzing safety data across countries and cities.
		
Features:
  - Real-time danger scoring (1-10 scale)
  - Multi-source data scraping
  - Interactive Bubble Tea TUI
  - Export to JSON, CSV, PDF
  - Multi-country comparison`,
	}
)

func init() {
	cobra.OnInitialize(initConfig)
	rootCmd.PersistentFlags().StringVar(&cfgFile, "config", "", "config file (default is $HOME/.safety-analyzer.yaml)")

	rootCmd.AddCommand(analyzeCmd)
	rootCmd.AddCommand(compareCmd)
	rootCmd.AddCommand(listCmd)
	rootCmd.AddCommand(exportCmd)
	rootCmd.AddCommand(serveCmd)
	rootCmd.AddCommand(updateCmd)
}

func initConfig() {
	if err := config.Load(cfgFile); err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to load config: %v\n", err)
	}
}

var analyzeCmd = &cobra.Command{
	Use:   "analyze [location]",
	Short: "Analyze safety data for a location",
	Long:  `Analyze a single country or city and display detailed safety information.`,
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		location := args[0]

		cfg := config.Get()
		store, err := storage.New(cfg.DatabasePath)
		if err != nil {
			return fmt.Errorf("failed to initialize storage: %w", err)
		}
		defer store.Close()

		// Check for real data flag
		useRealData, _ := cmd.Flags().GetBool("real-data")
		if useRealData {
			cfg.UseRealData = true
			fmt.Println("🌐 Using real web scraping data...")
		}

		scraperManager := scraper.NewManager(cfg)
		dangerScorer := scorer.New(cfg.ScorerWeights)

		// Scrape data
		data, err := scraperManager.ScrapeLocation(cmd.Context(), location)
		if err != nil {
			return fmt.Errorf("failed to scrape data: %w", err)
		}

		// Calculate scores
		result := dangerScorer.CalculateScore(data)

		// Save to storage
		if err := store.SaveSafetyData(data, result); err != nil {
			return fmt.Errorf("failed to save data: %w", err)
		}

		// Display results
		fmt.Printf("\n📍 Location: %s\n", location)
		fmt.Printf("🔴 Overall Danger Score: %.1f/10\n", result.Overall)
		fmt.Printf("📊 Categories:\n")
		for category, score := range result.Categories {
			fmt.Printf("  • %s: %.1f/10\n", category, score)
		}
		fmt.Printf("\n✓ Data saved to database\n")

		return nil
	},
}

var compareCmd = &cobra.Command{
	Use:   "compare [location1] [location2] ...",
	Short: "Compare safety data across multiple locations",
	Long:  `Compare danger scores and safety metrics across 2 or more locations.`,
	Args:  cobra.MinimumNArgs(2),
	RunE: func(cmd *cobra.Command, args []string) error {
		cfg := config.Get()
		store, err := storage.New(cfg.DatabasePath)
		if err != nil {
			return fmt.Errorf("failed to initialize storage: %w", err)
		}
		defer store.Close()

		scraperManager := scraper.NewManager(cfg)
		dangerScorer := scorer.New(cfg.ScorerWeights)

		results := make([]*tui.ComparisonResult, 0, len(args))

		for _, location := range args {
			data, err := scraperManager.ScrapeLocation(cmd.Context(), location)
			if err != nil {
				fmt.Fprintf(os.Stderr, "Warning: failed to scrape %s: %v\n", location, err)
				continue
			}

			score := dangerScorer.CalculateScore(data)
			results = append(results, &tui.ComparisonResult{
				Location: location,
				Score:    score,
				Data:     data,
			})

			if err := store.SaveSafetyData(data, score); err != nil {
				fmt.Fprintf(os.Stderr, "Warning: failed to save %s: %v\n", location, err)
			}
		}

		// Display comparison
		fmt.Printf("\n📊 Comparison Results\n")
		fmt.Printf("%-30s %10s %10s\n", "Location", "Score", "Trend")
		fmt.Println(string(make([]byte, 52)))
		for _, r := range results {
			trend := "→"
			if r.Score.Trend > 0.5 {
				trend = "↑"
			} else if r.Score.Trend < -0.5 {
				trend = "↓"
			}
			fmt.Printf("%-30s %10.1f %10s\n", r.Location, r.Score.Overall, trend)
		}

		return nil
	},
}

var listCmd = &cobra.Command{
	Use:   "list",
	Short: "List all cached locations",
	Long:  `Display all locations stored in the local database with their latest scores.`,
	RunE: func(cmd *cobra.Command, args []string) error {
		cfg := config.Get()
		store, err := storage.New(cfg.DatabasePath)
		if err != nil {
			return fmt.Errorf("failed to initialize storage: %w", err)
		}
		defer store.Close()

		locations, err := store.GetAllLocations()
		if err != nil {
			return fmt.Errorf("failed to get locations: %w", err)
		}

		if len(locations) == 0 {
			fmt.Println("No cached locations found. Use 'analyze' to add data.")
			return nil
		}

		fmt.Printf("\n📍 Cached Locations (%d)\n", len(locations))
		fmt.Printf("%-30s %-20s %10s %20s\n", "Name", "Country", "Score", "Last Updated")
		fmt.Println(string(make([]byte, 82)))

		for _, loc := range locations {
			data, err := store.GetLatestData(loc.ID)
			if err != nil {
				continue
			}

			country := loc.Country
			if country == "" {
				country = "N/A"
			}

			fmt.Printf("%-30s %-20s %10.1f %20s\n",
				loc.Name,
				country,
				data.OverallScore,
				data.UpdatedAt.Format("2006-01-02 15:04"))
		}

		return nil
	},
}

var exportCmd = &cobra.Command{
	Use:   "export [location]",
	Short: "Export safety data to file",
	Long:  `Export safety data for a location to JSON, CSV, or PDF format.`,
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		location := args[0]
		format, _ := cmd.Flags().GetString("format")
		output, _ := cmd.Flags().GetString("output")

		cfg := config.Get()
		store, err := storage.New(cfg.DatabasePath)
		if err != nil {
			return fmt.Errorf("failed to initialize storage: %w", err)
		}
		defer store.Close()

		// Get data from storage or scrape fresh
		data, score, err := store.GetSafetyData(location)
		if err != nil {
			// Scrape fresh if not in database
			scraperManager := scraper.NewManager(cfg)
			dangerScorer := scorer.New(cfg.ScorerWeights)

			data, err = scraperManager.ScrapeLocation(cmd.Context(), location)
			if err != nil {
				return fmt.Errorf("failed to get data: %w", err)
			}
			score = dangerScorer.CalculateScore(data)
		}

		// Export
		exp, err := exporter.New(format)
		if err != nil {
			return fmt.Errorf("failed to create exporter: %w", err)
		}

		if output == "" {
			output = fmt.Sprintf("%s_safety.%s", location, format)
		}

		if err := exp.Export(data, score, output); err != nil {
			return fmt.Errorf("failed to export: %w", err)
		}

		fmt.Printf("✓ Exported to %s\n", output)
		return nil
	},
}

var serveCmd = &cobra.Command{
	Use:   "serve",
	Short: "Start interactive TUI mode",
	Long:  `Launch the Bubble Tea TUI for interactive data visualization and analysis.`,
	RunE: func(cmd *cobra.Command, args []string) error {
		cfg := config.Get()

		model, err := tui.NewModel(cfg)
		if err != nil {
			return fmt.Errorf("failed to initialize TUI: %w", err)
		}

		if err := tui.Run(model); err != nil {
			return fmt.Errorf("TUI error: %w", err)
		}

		return nil
	},
}

var updateCmd = &cobra.Command{
	Use:   "update",
	Short: "Force refresh all cached data",
	Long:  `Update all cached location data by re-scraping from sources.`,
	RunE: func(cmd *cobra.Command, args []string) error {
		cfg := config.Get()
		store, err := storage.New(cfg.DatabasePath)
		if err != nil {
			return fmt.Errorf("failed to initialize storage: %w", err)
		}
		defer store.Close()

		locations, err := store.GetAllLocations()
		if err != nil {
			return fmt.Errorf("failed to get locations: %w", err)
		}

		if len(locations) == 0 {
			fmt.Println("No cached locations to update.")
			return nil
		}

		scraperManager := scraper.NewManager(cfg)
		dangerScorer := scorer.New(cfg.ScorerWeights)

		fmt.Printf("Updating %d locations...\n", len(locations))

		for i, loc := range locations {
			fmt.Printf("[%d/%d] %s... ", i+1, len(locations), loc.Name)

			data, err := scraperManager.ScrapeLocation(cmd.Context(), loc.Name)
			if err != nil {
				fmt.Printf("✗ %v\n", err)
				continue
			}

			score := dangerScorer.CalculateScore(data)

			if err := store.SaveSafetyData(data, score); err != nil {
				fmt.Printf("✗ %v\n", err)
				continue
			}

			fmt.Printf("✓ (%.1f/10)\n", score.Overall)
		}

		fmt.Println("\n✓ Update complete")
		return nil
	},
}

func init() {
	exportCmd.Flags().StringP("format", "f", "json", "Export format (json, csv, pdf)")
	exportCmd.Flags().StringP("output", "o", "", "Output file path")
	analyzeCmd.Flags().BoolP("real-data", "r", false, "Use real web scraping instead of demo data")
}

func main() {
	if err := rootCmd.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
