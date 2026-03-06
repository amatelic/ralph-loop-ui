package exporter

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/user/geo-safety-analyzer/pkg/models"
)

// Exporter handles data export in various formats
type Exporter interface {
	Export(data *models.SafetyData, score *models.ScoreResult, outputPath string) error
}

// New creates a new exporter for the given format
func New(format string) (Exporter, error) {
	switch format {
	case "json":
		return &JSONExporter{}, nil
	case "csv":
		return &CSVExporter{}, nil
	case "pdf":
		return &PDFExporter{}, nil
	default:
		return nil, fmt.Errorf("unsupported export format: %s", format)
	}
}

// JSONExporter exports data as JSON
type JSONExporter struct{}

func (j *JSONExporter) Export(data *models.SafetyData, score *models.ScoreResult, outputPath string) error {
	exportData := struct {
		Location      *models.Location    `json:"location"`
		Score         *models.ScoreResult `json:"score"`
		RawData       *models.SafetyData  `json:"raw_data"`
		ExportedAt    string              `json:"exported_at"`
		FormatVersion string              `json:"format_version"`
	}{
		Location:      data.Location,
		Score:         score,
		RawData:       data,
		ExportedAt:    time.Now().Format(time.RFC3339),
		FormatVersion: "1.0",
	}

	file, err := os.Create(outputPath)
	if err != nil {
		return fmt.Errorf("failed to create file: %w", err)
	}
	defer file.Close()

	encoder := json.NewEncoder(file)
	encoder.SetIndent("", "  ")

	if err := encoder.Encode(exportData); err != nil {
		return fmt.Errorf("failed to encode JSON: %w", err)
	}

	return nil
}

// CSVExporter exports data as CSV
type CSVExporter struct{}

func (c *CSVExporter) Export(data *models.SafetyData, score *models.ScoreResult, outputPath string) error {
	file, err := os.Create(outputPath)
	if err != nil {
		return fmt.Errorf("failed to create file: %w", err)
	}
	defer file.Close()

	writer := csv.NewWriter(file)
	defer writer.Flush()

	// Header
	header := []string{
		"Location",
		"Country",
		"Type",
		"Overall Score",
		"Risk Level",
		"Crime Score",
		"Political Score",
		"Health Score",
		"Disaster Score",
		"Terrorism Score",
		"Infrastructure Score",
		"Confidence",
		"Exported At",
	}
	if err := writer.Write(header); err != nil {
		return fmt.Errorf("failed to write header: %w", err)
	}

	// Data row
	row := []string{
		data.Location.Name,
		data.Location.Country,
		data.Location.Type,
		fmt.Sprintf("%.1f", score.Overall),
		score.RiskLevel,
		fmt.Sprintf("%.1f", score.Categories["crime"]),
		fmt.Sprintf("%.1f", score.Categories["political"]),
		fmt.Sprintf("%.1f", score.Categories["health"]),
		fmt.Sprintf("%.1f", score.Categories["disaster"]),
		fmt.Sprintf("%.1f", score.Categories["terrorism"]),
		fmt.Sprintf("%.1f", score.Categories["infrastructure"]),
		fmt.Sprintf("%.2f", score.Confidence),
		time.Now().Format("2006-01-02 15:04:05"),
	}
	if err := writer.Write(row); err != nil {
		return fmt.Errorf("failed to write data: %w", err)
	}

	return nil
}

// PDFExporter exports data as a formatted text report (simplified PDF alternative)
type PDFExporter struct{}

func (p *PDFExporter) Export(data *models.SafetyData, score *models.ScoreResult, outputPath string) error {
	file, err := os.Create(outputPath)
	if err != nil {
		return fmt.Errorf("failed to create file: %w", err)
	}
	defer file.Close()

	// Generate formatted report
	report := generateReport(data, score)

	if _, err := file.WriteString(report); err != nil {
		return fmt.Errorf("failed to write report: %w", err)
	}

	return nil
}

// generateReport creates a formatted text report
func generateReport(data *models.SafetyData, score *models.ScoreResult) string {
	report := fmt.Sprintf(`================================================================================
                    SAFETY ANALYSIS REPORT
================================================================================

Location: %s
Country: %s
Type: %s
Generated: %s

--------------------------------------------------------------------------------
                           DANGER SCORE SUMMARY
--------------------------------------------------------------------------------

Overall Danger Score: %.1f/10
Risk Level: %s
Confidence: %.0f%%

--------------------------------------------------------------------------------
                          CATEGORY BREAKDOWN
--------------------------------------------------------------------------------

• Crime & Safety:           %.1f/10
• Political Stability:      %.1f/10
• Health Risks:            %.1f/10
• Natural Disasters:       %.1f/10
• Terrorism Threat:        %.1f/10
• Infrastructure:          %.1f/10

--------------------------------------------------------------------------------
                          RECOMMENDATIONS
--------------------------------------------------------------------------------

`,
		data.Location.Name,
		data.Location.Country,
		data.Location.Type,
		time.Now().Format("2006-01-02 15:04:05"),
		score.Overall,
		score.RiskLevel,
		score.Confidence*100,
		score.Categories["crime"],
		score.Categories["political"],
		score.Categories["health"],
		score.Categories["disaster"],
		score.Categories["terrorism"],
		score.Categories["infrastructure"],
	)

	for _, rec := range score.Recommendations {
		report += fmt.Sprintf("• %s\n", rec)
	}

	report += `
--------------------------------------------------------------------------------
                           DATA SOURCES
--------------------------------------------------------------------------------

`
	for _, source := range data.DataSources {
		report += fmt.Sprintf("• %s\n", source)
	}

	report += `
================================================================================
                           END OF REPORT
================================================================================
`

	return report
}

// ComparisonResult holds data for comparison exports
type ComparisonResult struct {
	Location string
	Score    *models.ScoreResult
	Data     *models.SafetyData
}

// ExportComparison exports multiple locations for comparison
func ExportComparison(results []*ComparisonResult, outputPath string) error {
	file, err := os.Create(outputPath)
	if err != nil {
		return fmt.Errorf("failed to create file: %w", err)
	}
	defer file.Close()

	writer := csv.NewWriter(file)
	defer writer.Flush()

	// Header
	header := []string{
		"Location",
		"Overall Score",
		"Risk Level",
		"Crime",
		"Political",
		"Health",
		"Disaster",
		"Terrorism",
		"Infrastructure",
		"Winner",
	}
	writer.Write(header)

	// Find winner (lowest score = safest)
	var winner string
	minScore := 11.0
	for _, r := range results {
		if r.Score.Overall < minScore {
			minScore = r.Score.Overall
			winner = r.Location
		}
	}

	// Data rows
	for _, r := range results {
		isWinner := ""
		if r.Location == winner {
			isWinner = "★ SAFEST"
		}

		row := []string{
			r.Location,
			fmt.Sprintf("%.1f", r.Score.Overall),
			r.Score.RiskLevel,
			fmt.Sprintf("%.1f", r.Score.Categories["crime"]),
			fmt.Sprintf("%.1f", r.Score.Categories["political"]),
			fmt.Sprintf("%.1f", r.Score.Categories["health"]),
			fmt.Sprintf("%.1f", r.Score.Categories["disaster"]),
			fmt.Sprintf("%.1f", r.Score.Categories["terrorism"]),
			fmt.Sprintf("%.1f", r.Score.Categories["infrastructure"]),
			isWinner,
		}
		writer.Write(row)
	}

	return nil
}
