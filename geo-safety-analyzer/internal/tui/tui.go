package tui

import (
	"fmt"
	"strings"

	"github.com/charmbracelet/bubbles/table"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
	"github.com/user/geo-safety-analyzer/internal/config"
	"github.com/user/geo-safety-analyzer/internal/news"
	"github.com/user/geo-safety-analyzer/internal/scorer"
	"github.com/user/geo-safety-analyzer/internal/scraper"
	"github.com/user/geo-safety-analyzer/internal/storage"
	"github.com/user/geo-safety-analyzer/pkg/models"
)

// View represents the current TUI view
type View int

const (
	ViewList View = iota
	ViewDetail
	ViewComparison
	ViewMap
	ViewHelp
	ViewNews
)

// Model represents the TUI state
type Model struct {
	view    View
	config  *config.Config
	storage *storage.Storage
	scraper *scraper.Manager
	scorer  *scorer.DangerScorer

	// Data
	locations    []*models.Location
	filteredLocs []*models.Location
	selected     *models.Location
	comparison   []*ComparisonResult

	// Table
	table table.Model

	// UI state
	width   int
	height  int
	loading bool
	error   error

	// Search
	searchMode  bool
	searchQuery string

	// News view
	newsView *NewsView
}

// ComparisonResult holds comparison data
type ComparisonResult struct {
	Location string
	Score    *models.ScoreResult
	Data     *models.SafetyData
}

// NewModel creates a new TUI model
func NewModel(cfg *config.Config) (*Model, error) {
	store, err := storage.New(cfg.DatabasePath)
	if err != nil {
		return nil, fmt.Errorf("failed to initialize storage: %w", err)
	}

	m := &Model{
		config:  cfg,
		storage: store,
		scraper: scraper.NewManager(cfg),
		scorer:  scorer.New(cfg.ScorerWeights),
		view:    ViewList,
	}

	// Setup table columns
	columns := []table.Column{
		{Title: "Location", Width: 30},
		{Title: "Country", Width: 20},
		{Title: "Score", Width: 10},
		{Title: "Risk", Width: 12},
	}

	t := table.New(
		table.WithColumns(columns),
		table.WithFocused(true),
		table.WithHeight(10),
	)

	s := table.DefaultStyles()
	s.Header = s.Header.
		BorderStyle(lipgloss.NormalBorder()).
		BorderForeground(lipgloss.Color("240")).
		BorderBottom(true).
		Bold(false)
	s.Selected = s.Selected.
		Foreground(lipgloss.Color("229")).
		Background(lipgloss.Color("57")).
		Bold(false)
	t.SetStyles(s)

	m.table = t

	return m, nil
}

// Init initializes the model
func (m *Model) Init() tea.Cmd {
	return m.loadLocations()
}

// Update handles messages
func (m *Model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	var cmd tea.Cmd

	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		m.table.SetHeight(msg.Height - 10)

	case tea.KeyMsg:
		// Handle search mode
		if m.searchMode && m.view == ViewList {
			switch msg.String() {
			case "esc":
				m.searchMode = false
				m.searchQuery = ""
				m.filteredLocs = m.locations
				m.updateTableRows()
				return m, nil
			case "enter":
				m.searchMode = false
				m.updateTableRows()
				return m, nil
			case "backspace":
				if len(m.searchQuery) > 0 {
					m.searchQuery = m.searchQuery[:len(m.searchQuery)-1]
					m.filterLocations()
				}
				return m, nil
			default:
				if len(msg.String()) == 1 {
					m.searchQuery += msg.String()
					m.filterLocations()
				}
				return m, nil
			}
		}

		switch msg.String() {
		case "q", "ctrl+c":
			m.storage.Close()
			return m, tea.Quit
		case "/":
			if m.view == ViewList {
				m.searchMode = true
				m.searchQuery = ""
				return m, nil
			}
		case "h":
			m.view = ViewHelp
		case "esc":
			if m.view == ViewNews && m.newsView != nil {
				if m.newsView.showingDetail {
					m.newsView.HideArticleDetail()
					return m, nil
				}
			}
			if m.view != ViewList {
				m.view = ViewList
			}
		case "enter":
			if m.view == ViewList {
				m.showDetail()
			} else if m.view == ViewNews && m.newsView != nil {
				m.newsView.ShowArticleDetail()
			}
		case "c":
			if m.view == ViewList {
				m.showComparison()
			}
		case "m":
			if m.view == ViewList {
				m.view = ViewMap
			}
		case "n":
			if m.view == ViewDetail {
				m.showNews()
			} else if m.view == ViewNews && m.newsView != nil {
				m.newsView.ToggleTab()
			}
		case "r":
			return m, m.loadLocations()
		case "up", "k":
			if m.view == ViewNews && m.newsView != nil {
				m.newsView.NavigateUp()
				return m, nil
			}
		case "down", "j":
			if m.view == ViewNews && m.newsView != nil {
				m.newsView.NavigateDown()
				return m, nil
			}
		}

	case locationsMsg:
		m.loading = false
		m.locations = msg.locations
		m.filteredLocs = m.locations
		m.updateTableRows()

	case errorMsg:
		m.loading = false
		m.error = msg.err
	}

	m.table, cmd = m.table.Update(msg)
	return m, cmd
}

// View renders the UI
func (m *Model) View() string {
	if m.loading {
		return m.renderLoading()
	}

	if m.error != nil {
		return m.renderError()
	}

	switch m.view {
	case ViewDetail:
		return m.renderDetail()
	case ViewComparison:
		return m.renderComparison()
	case ViewMap:
		return m.renderMap()
	case ViewHelp:
		return m.renderHelp()
	case ViewNews:
		return m.renderNews()
	default:
		return m.renderList()
	}
}

// renderLoading shows loading state
func (m *Model) renderLoading() string {
	return lipgloss.NewStyle().
		Width(m.width).
		Height(m.height).
		Align(lipgloss.Center, lipgloss.Center).
		Render("🔄 Loading locations...")
}

// renderError shows error state
func (m *Model) renderError() string {
	return lipgloss.NewStyle().
		Width(m.width).
		Height(m.height).
		Align(lipgloss.Center, lipgloss.Center).
		Foreground(lipgloss.Color("#FF0000")).
		Render(fmt.Sprintf("❌ Error: %v\n\nPress 'r' to retry or 'q' to quit", m.error))
}

// renderList shows the location list
func (m *Model) renderList() string {
	header := lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color("#7D56F4")).
		MarginBottom(1).
		Render("🌍 Geo Safety Analyzer - Locations")

	// Search box
	var searchBox string
	if m.searchMode {
		searchBox = lipgloss.NewStyle().
			Border(lipgloss.RoundedBorder()).
			BorderForeground(lipgloss.Color("#7D56F4")).
			Padding(0, 1).
			Render(fmt.Sprintf("🔍 Search: %s█", m.searchQuery))
	} else {
		// Show search hint
		if len(m.filteredLocs) < len(m.locations) {
			searchBox = lipgloss.NewStyle().
				Foreground(lipgloss.Color("#888888")).
				Render(fmt.Sprintf("🔍 Filter: '%s' (%d/%d locations) • Press / to search • Esc to clear", m.searchQuery, len(m.filteredLocs), len(m.locations)))
		}
	}

	footer := lipgloss.NewStyle().
		Foreground(lipgloss.Color("240")).
		MarginTop(1).
		Render("↑↓ navigate • enter view • / search • c compare • m map • r refresh • h help • q quit")

	if searchBox != "" {
		return lipgloss.JoinVertical(lipgloss.Left, header, searchBox, m.table.View(), footer)
	}
	return lipgloss.JoinVertical(lipgloss.Left, header, m.table.View(), footer)
}

// renderDetail shows detailed view for selected location
func (m *Model) renderDetail() string {
	if m.selected == nil {
		return "No location selected"
	}

	// Get data for location
	data, score, err := m.storage.GetSafetyData(m.selected.Name)
	if err != nil {
		// Scrape fresh if not in database
		data, err = m.scraper.ScrapeLocation(nil, m.selected.Name)
		if err != nil {
			return fmt.Sprintf("Error loading data: %v", err)
		}
		score = m.scorer.CalculateScore(data)
	}

	// Header
	header := lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color("#7D56F4")).
		MarginBottom(1).
		Render(fmt.Sprintf("📍 %s, %s", m.selected.Name, m.selected.Country))

	// Overall score with color coding
	scoreColor := getScoreColor(score.Overall)
	scoreDisplay := lipgloss.NewStyle().
		Bold(true).
		Foreground(scoreColor).
		Render(fmt.Sprintf("Overall Danger Score: %.1f/10", score.Overall))

	// Risk level
	riskLevel := lipgloss.NewStyle().
		Render(fmt.Sprintf("Risk Level: %s", strings.ToUpper(score.RiskLevel)))

	// Category breakdown
	categories := "\nCategory Breakdown:\n"
	for name, value := range score.Categories {
		bar := renderProgressBar(value, 10, 20)
		categories += fmt.Sprintf("  %-20s %.1f/10 %s\n", name+":", value, bar)
	}

	// Recommendations
	recommendations := "\nRecommendations:\n"
	for _, rec := range score.Recommendations {
		recommendations += fmt.Sprintf("  • %s\n", rec)
	}

	footer := lipgloss.NewStyle().
		Foreground(lipgloss.Color("240")).
		MarginTop(1).
		Render("esc back • n news • e export • q quit")

	return lipgloss.JoinVertical(lipgloss.Left,
		header,
		scoreDisplay,
		riskLevel,
		categories,
		recommendations,
		footer,
	)
}

// renderComparison shows side-by-side comparison
func (m *Model) renderComparison() string {
	if len(m.comparison) < 2 {
		return "Select at least 2 locations for comparison"
	}

	header := lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color("#7D56F4")).
		MarginBottom(1).
		Render("📊 Location Comparison")

	// Find winner (lowest score = safest)
	var winner string
	minScore := 11.0
	for _, r := range m.comparison {
		if r.Score.Overall < minScore {
			minScore = r.Score.Overall
			winner = r.Location
		}
	}

	// Build comparison table
	var rows []string
	rows = append(rows, fmt.Sprintf("%-20s %10s %10s %10s %10s", "Location", "Overall", "Crime", "Political", "Health"))
	rows = append(rows, strings.Repeat("-", 65))

	for _, r := range m.comparison {
		marker := "  "
		if r.Location == winner {
			marker = "★ "
		}
		rows = append(rows, fmt.Sprintf("%-20s %10.1f %10.1f %10.1f %10.1f",
			marker+r.Location,
			r.Score.Overall,
			r.Score.Categories["crime"],
			r.Score.Categories["political"],
			r.Score.Categories["health"],
		))
	}

	comparison := strings.Join(rows, "\n")

	footer := lipgloss.NewStyle().
		Foreground(lipgloss.Color("240")).
		MarginTop(1).
		Render("esc back • q quit")

	return lipgloss.JoinVertical(lipgloss.Left, header, comparison, footer)
}

// renderMap shows ASCII map view
func (m *Model) renderMap() string {
	header := lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color("#7D56F4")).
		MarginBottom(1).
		Render("🗺️  World Map View")

	// Simple ASCII world map
	worldMap := `
                    🌍 WORLD SAFETY MAP 🌍
    
                    ┌─────────────────────────────────────┐
                    │         ⚪ NORWAY (2.3)             │
                    │      ⚪ UK (3.2)   ⚪ FINLAND       │
                    │    ⚪ GERMANY (3.1)                 │
                    │         🔵 FRANCE (4.5)             │
                    │              ⚪ SWITZERLAND (2.8)   │
                    │      🔵 SPAIN (5.2)                 │
                    │                   🔵 ITALY (5.1)    │
                    │                                     │
┌───────────────────┼─────────────────────────────────────┼──────────────────┐
│  🔵 USA (4.8)     │         🔵 TURKEY (6.3)             │   🔵 CHINA (5.5) │
│                   │              🔴 SYRIA (9.2)         │                  │
│  🔵 MEXICO (6.8)  │    🔴 IRAQ (8.9)  🔴 AFGHANISTAN   │   🔵 INDIA (7.2) │
│                   │                   (9.5)             │                  │
│  🔴 BRAZIL (7.5)  │    🔴 YEMEN (9.1) 🔴 SOMALIA (9.3)  │   🔵 JAPAN (2.1) │
│                   │                                     │                  │
│                   │    🔴 SOUTH AFRICA (7.8)            │ ⚪ SINGAPORE     │
│                   │                                     │    (1.9)         │
└───────────────────┴─────────────────────────────────────┴──────────────────┘
                    
                    Legend: ⚪ Very Safe (1-3)  🔵 Moderate (3-6)  🔴 Dangerous (6-10)
`

	footer := lipgloss.NewStyle().
		Foreground(lipgloss.Color("240")).
		MarginTop(1).
		Render("esc back • q quit")

	return lipgloss.JoinVertical(lipgloss.Left, header, worldMap, footer)
}

// renderHelp shows help screen
func (m *Model) renderHelp() string {
	header := lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color("#7D56F4")).
		MarginBottom(1).
		Render("⌨️  Keyboard Shortcuts")

	help := `
Navigation:
  ↑ / k          Move up
  ↓ / j          Move down
  enter          View location details

Search:
  /              Start search/filter
  esc            Clear search
  type           Filter locations by name/country

Views:
  c              Compare selected locations
  m              Show world map view
  n              View news (from detail view)
  r              Refresh data

Actions:
  e              Export current view
  h              Show this help
  esc            Go back
  q / ctrl+c     Quit

About:
  This tool analyzes safety data for countries and cities
  using multiple data sources. Scores range from 1-10,
  where 1 is safest and 10 is most dangerous.
  Press '/' in the list view to search for cities.
`

	footer := lipgloss.NewStyle().
		Foreground(lipgloss.Color("240")).
		MarginTop(1).
		Render("esc back • q quit")

	return lipgloss.JoinVertical(lipgloss.Left, header, help, footer)
}

// loadLocations loads locations from storage
func (m *Model) loadLocations() tea.Cmd {
	return func() tea.Msg {
		locations, err := m.storage.GetAllLocations()
		if err != nil {
			return errorMsg{err: err}
		}
		return locationsMsg{locations: locations}
	}
}

// updateTableRows updates table with current locations
func (m *Model) updateTableRows() {
	var rows []table.Row
	for _, loc := range m.filteredLocs {
		// Get latest score
		data, err := m.storage.GetLatestData(loc.ID)
		scoreStr := "N/A"
		riskStr := "unknown"

		if err == nil && data != nil {
			scoreStr = fmt.Sprintf("%.1f", data.OverallScore)
			// Determine risk level from score
			if data.OverallScore < 3 {
				riskStr = "low"
			} else if data.OverallScore < 6 {
				riskStr = "moderate"
			} else if data.OverallScore < 7.5 {
				riskStr = "high"
			} else {
				riskStr = "extreme"
			}
		}

		country := loc.Country
		if country == "" {
			country = "N/A"
		}

		rows = append(rows, table.Row{
			loc.Name,
			country,
			scoreStr,
			riskStr,
		})
	}
	m.table.SetRows(rows)
}

// filterLocations filters locations based on search query
func (m *Model) filterLocations() {
	if m.searchQuery == "" {
		m.filteredLocs = m.locations
	} else {
		m.filteredLocs = nil
		query := strings.ToLower(m.searchQuery)
		for _, loc := range m.locations {
			if strings.Contains(strings.ToLower(loc.Name), query) ||
				strings.Contains(strings.ToLower(loc.Country), query) {
				m.filteredLocs = append(m.filteredLocs, loc)
			}
		}
	}
	m.updateTableRows()
}

// showDetail shows detail view for selected location
func (m *Model) showDetail() {
	if len(m.filteredLocs) == 0 {
		return
	}

	idx := m.table.Cursor()
	if idx >= 0 && idx < len(m.filteredLocs) {
		m.selected = m.filteredLocs[idx]
		m.view = ViewDetail
	}
}

// showComparison shows comparison view
func (m *Model) showComparison() {
	// For demo, compare first 4 locations
	m.comparison = []*ComparisonResult{}

	for i, loc := range m.locations {
		if i >= 4 {
			break
		}

		data, score, err := m.storage.GetSafetyData(loc.Name)
		if err != nil {
			// Scrape if not cached
			data, err = m.scraper.ScrapeLocation(nil, loc.Name)
			if err != nil {
				continue
			}
			score = m.scorer.CalculateScore(data)
		}

		m.comparison = append(m.comparison, &ComparisonResult{
			Location: loc.Name,
			Score:    score,
			Data:     data,
		})
	}

	if len(m.comparison) >= 2 {
		m.view = ViewComparison
	}
}

// getScoreColor returns color based on score
func getScoreColor(score float64) lipgloss.Color {
	switch {
	case score >= 7.5:
		return lipgloss.Color("#FF0000") // Red - extreme
	case score >= 6:
		return lipgloss.Color("#FF8800") // Orange - high
	case score >= 3:
		return lipgloss.Color("#FFCC00") // Yellow - moderate
	default:
		return lipgloss.Color("#00AA00") // Green - low
	}
}

// renderProgressBar creates an ASCII progress bar
func renderProgressBar(value, max float64, width int) string {
	filled := int((value / max) * float64(width))
	if filled > width {
		filled = width
	}
	if filled < 0 {
		filled = 0
	}

	bar := strings.Repeat("█", filled) + strings.Repeat("░", width-filled)

	// Color based on value
	color := getScoreColor(value)
	return lipgloss.NewStyle().Foreground(color).Render(bar)
}

// showNews displays news feed for selected location
func (m *Model) showNews() {
	if m.selected == nil {
		return
	}

	// Create demo news feed
	feed := news.GetDemoNewsFeed(m.selected)
	m.newsView = NewNewsView(feed)
	m.newsView.SetSize(m.width, m.height)
	m.view = ViewNews
}

// renderNews renders the news view
func (m *Model) renderNews() string {
	if m.newsView == nil {
		return "Loading news..."
	}

	m.newsView.SetSize(m.width, m.height)
	return m.newsView.Render()
}

// Message types
type locationsMsg struct {
	locations []*models.Location
}

type errorMsg struct {
	err error
}

// Run starts the TUI
func Run(m *Model) error {
	p := tea.NewProgram(m, tea.WithAltScreen())
	if _, err := p.Run(); err != nil {
		return err
	}
	return nil
}
