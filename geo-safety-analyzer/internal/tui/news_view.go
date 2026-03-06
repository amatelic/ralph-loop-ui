package tui

import (
	"fmt"
	"strings"

	"github.com/charmbracelet/lipgloss"
	"github.com/user/geo-safety-analyzer/pkg/models"
)

// NewsView represents the news view state
type NewsView struct {
	feed            *models.NewsFeed
	currentTab      string // "finance" | "security"
	selectedIndex   int
	width           int
	height          int
	showingDetail   bool
	selectedArticle *models.NewsArticle
}

// NewNewsView creates a new news view
func NewNewsView(feed *models.NewsFeed) *NewsView {
	return &NewsView{
		feed:       feed,
		currentTab: "finance",
	}
}

// SetSize sets the view dimensions
func (nv *NewsView) SetSize(width, height int) {
	nv.width = width
	nv.height = height
}

// ToggleTab switches between finance and security tabs
func (nv *NewsView) ToggleTab() {
	if nv.currentTab == "finance" {
		nv.currentTab = "security"
	} else {
		nv.currentTab = "finance"
	}
	nv.selectedIndex = 0
}

// NavigateUp moves selection up
func (nv *NewsView) NavigateUp() {
	if nv.selectedIndex > 0 {
		nv.selectedIndex--
	}
}

// NavigateDown moves selection down
func (nv *NewsView) NavigateDown() {
	maxIndex := nv.getMaxIndex()
	if nv.selectedIndex < maxIndex-1 {
		nv.selectedIndex++
	}
}

// getMaxIndex returns the maximum selectable index for current tab
func (nv *NewsView) getMaxIndex() int {
	if nv.currentTab == "finance" {
		return len(nv.feed.FinanceNews)
	}
	return len(nv.feed.SecurityNews)
}

// getCurrentArticles returns articles for current tab
func (nv *NewsView) getCurrentArticles() []*models.NewsArticle {
	if nv.currentTab == "finance" {
		return nv.feed.FinanceNews
	}
	return nv.feed.SecurityNews
}

// getCurrentSummary returns sentiment summary for current tab
func (nv *NewsView) getCurrentSummary() *models.SentimentSummary {
	if nv.currentTab == "finance" {
		return nv.feed.FinanceSummary
	}
	return nv.feed.SecuritySummary
}

// Render renders the news view
func (nv *NewsView) Render() string {
	if nv.showingDetail && nv.selectedArticle != nil {
		return nv.renderArticleDetail()
	}

	var sections []string

	// Header
	sections = append(sections, nv.renderHeader())

	// Sentiment Summary
	sections = append(sections, nv.renderSentimentSummary())

	// Articles List
	sections = append(sections, nv.renderArticlesList())

	// Footer
	sections = append(sections, nv.renderFooter())

	return lipgloss.JoinVertical(lipgloss.Left, sections...)
}

// renderHeader renders the news view header
func (nv *NewsView) renderHeader() string {
	title := fmt.Sprintf("📰 News Feed: %s, %s", nv.feed.Location.Name, nv.feed.Location.Country)

	// Tab buttons
	financeTab := "  Finance  "
	securityTab := "  Security  "

	if nv.currentTab == "finance" {
		financeTab = lipgloss.NewStyle().
			Background(lipgloss.Color("#7D56F4")).
			Foreground(lipgloss.Color("#FFFFFF")).
			Bold(true).
			Render(financeTab)
	} else {
		financeTab = lipgloss.NewStyle().
			Background(lipgloss.Color("#333333")).
			Render(financeTab)
	}

	if nv.currentTab == "security" {
		securityTab = lipgloss.NewStyle().
			Background(lipgloss.Color("#7D56F4")).
			Foreground(lipgloss.Color("#FFFFFF")).
			Bold(true).
			Render(securityTab)
	} else {
		securityTab = lipgloss.NewStyle().
			Background(lipgloss.Color("#333333")).
			Render(securityTab)
	}

	tabs := lipgloss.JoinHorizontal(lipgloss.Left, financeTab, securityTab)

	header := lipgloss.JoinVertical(lipgloss.Left,
		lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("#7D56F4")).Render(title),
		tabs,
	)

	return header
}

// renderSentimentSummary renders the sentiment summary section
func (nv *NewsView) renderSentimentSummary() string {
	summary := nv.getCurrentSummary()
	if summary == nil {
		return ""
	}

	// Overall sentiment with trend
	sentimentColor := getSentimentColor(summary.OverallScore)
	trendIndicator := "→"
	if summary.Trend != nil {
		if summary.Trend.ChangePercent > 5 {
			trendIndicator = "↑"
		} else if summary.Trend.ChangePercent < -5 {
			trendIndicator = "↓"
		}
	}

	category := strings.Title(nv.currentTab)
	sentimentLine := lipgloss.NewStyle().
		Bold(true).
		Render(fmt.Sprintf("%s Sentiment: ", category))

	sentimentValue := lipgloss.NewStyle().
		Foreground(sentimentColor).
		Bold(true).
		Render(fmt.Sprintf("%s (%.2f) %s",
			strings.Title(summary.OverallSentiment),
			summary.OverallScore,
			trendIndicator))

	overall := lipgloss.JoinHorizontal(lipgloss.Left, sentimentLine, sentimentValue)

	// Sector breakdown
	var sectorLines []string
	for _, sector := range summary.Sectors {
		sectorColor := getSentimentColor(sector.Score)
		sectorBar := renderSentimentBar(sector.Score, 15)

		line := lipgloss.JoinHorizontal(lipgloss.Left,
			fmt.Sprintf("  %-10s ", strings.Title(sector.Sector)),
			lipgloss.NewStyle().Foreground(sectorColor).Render(fmt.Sprintf("%.2f", sector.Score)),
			" ",
			sectorBar,
			fmt.Sprintf(" (%d)", sector.ArticleCount),
		)
		sectorLines = append(sectorLines, line)
	}

	// Trend info
	var trendInfo string
	if summary.Trend != nil {
		changeColor := lipgloss.Color("#00FF00")
		if summary.Trend.ChangePercent < 0 {
			changeColor = lipgloss.Color("#FF0000")
		}

		trendInfo = lipgloss.NewStyle().
			Foreground(changeColor).
			Render(fmt.Sprintf("  %+.1f%% vs last %s",
				summary.Trend.ChangePercent,
				summary.Trend.Period))
	}

	content := lipgloss.JoinVertical(lipgloss.Left,
		overall,
	)

	if trendInfo != "" {
		content = lipgloss.JoinVertical(lipgloss.Left, content, trendInfo)
	}

	if len(sectorLines) > 0 {
		content = lipgloss.JoinVertical(lipgloss.Left, content, "", strings.Join(sectorLines, "\n"))
	}

	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		BorderForeground(lipgloss.Color("#555555")).
		Padding(1).
		Render(content)
}

// renderArticlesList renders the list of articles
func (nv *NewsView) renderArticlesList() string {
	articles := nv.getCurrentArticles()
	if len(articles) == 0 {
		return lipgloss.NewStyle().
			Foreground(lipgloss.Color("#888888")).
			Render("No articles available")
	}

	var lines []string

	for i, article := range articles {
		isSelected := i == nv.selectedIndex

		line := nv.renderArticleRow(article, isSelected)
		lines = append(lines, line)
	}

	return lipgloss.JoinVertical(lipgloss.Left, lines...)
}

// renderArticleRow renders a single article row
func (nv *NewsView) renderArticleRow(article *models.NewsArticle, selected bool) string {
	// Sentiment indicator
	sentimentEmoji := "⚪"
	switch article.Sentiment {
	case "positive":
		sentimentEmoji = "🟢"
	case "negative":
		sentimentEmoji = "🔴"
	case "neutral":
		sentimentEmoji = "🟡"
	}

	// Sub-category indicator
	categoryIndicator := ""
	switch article.SubCategory {
	case "stocks":
		categoryIndicator = "📊"
	case "crypto":
		categoryIndicator = "₿"
	case "defi":
		categoryIndicator = "🌊"
	case "nft":
		categoryIndicator = "🎨"
	case "terrorism", "civil_unrest":
		categoryIndicator = "⚠️"
	case "travel_warning":
		categoryIndicator = "🚨"
	default:
		categoryIndicator = "•"
	}

	// Title (truncated if needed)
	title := article.Title
	maxLen := nv.width - 25
	if len(title) > maxLen {
		title = title[:maxLen-3] + "..."
	}

	// Style based on selection
	var style lipgloss.Style
	if selected {
		style = lipgloss.NewStyle().
			Background(lipgloss.Color("#333333")).
			Foreground(lipgloss.Color("#FFFFFF"))
	} else {
		style = lipgloss.NewStyle()
	}

	row := fmt.Sprintf("%s %s %s %s",
		sentimentEmoji,
		categoryIndicator,
		title,
		lipgloss.NewStyle().Foreground(lipgloss.Color("#888888")).Render(article.Source),
	)

	return style.Render(row)
}

// renderArticleDetail renders detailed view of selected article
func (nv *NewsView) renderArticleDetail() string {
	article := nv.selectedArticle

	// Title
	title := lipgloss.NewStyle().
		Bold(true).
		Foreground(lipgloss.Color("#7D56F4")).
		Render(article.Title)

	// Meta info
	sentimentColor := getSentimentColor(article.Score)
	meta := lipgloss.JoinHorizontal(lipgloss.Left,
		fmt.Sprintf("Sentiment: "),
		lipgloss.NewStyle().Foreground(sentimentColor).Render(fmt.Sprintf("%s (%.2f)", article.Sentiment, article.Score)),
		" | ",
		fmt.Sprintf("Category: %s", article.SubCategory),
		" | ",
		fmt.Sprintf("Source: %s", article.Source),
	)

	// Summary
	summary := lipgloss.NewStyle().
		Width(nv.width - 4).
		Render(article.Summary)

	// URL
	url := lipgloss.NewStyle().
		Foreground(lipgloss.Color("#0066CC")).
		Underline(true).
		Render(article.URL)

	content := lipgloss.JoinVertical(lipgloss.Left,
		title,
		"",
		meta,
		"",
		summary,
		"",
		url,
	)

	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		Padding(1).
		Render(content)
}

// renderFooter renders the footer with keybindings
func (nv *NewsView) renderFooter() string {
	return lipgloss.NewStyle().
		Foreground(lipgloss.Color("#888888")).
		Render("Tab: Switch | ↑↓: Navigate | Enter: Open | Esc: Back | Q: Quit")
}

// ShowArticleDetail shows detail view for selected article
func (nv *NewsView) ShowArticleDetail() {
	articles := nv.getCurrentArticles()
	if nv.selectedIndex >= 0 && nv.selectedIndex < len(articles) {
		nv.selectedArticle = articles[nv.selectedIndex]
		nv.showingDetail = true
	}
}

// HideArticleDetail returns to list view
func (nv *NewsView) HideArticleDetail() {
	nv.showingDetail = false
	nv.selectedArticle = nil
}

// GetSelectedArticleURL returns the URL of selected article
func (nv *NewsView) GetSelectedArticleURL() string {
	if nv.selectedArticle != nil {
		return nv.selectedArticle.URL
	}
	return ""
}

// Helper functions

func getSentimentColor(score float64) lipgloss.Color {
	switch {
	case score > 0.25:
		return lipgloss.Color("#00AA00") // Green
	case score < -0.25:
		return lipgloss.Color("#FF0000") // Red
	default:
		return lipgloss.Color("#FFAA00") // Yellow
	}
}

func renderSentimentBar(score float64, width int) string {
	// Normalize score from -1..1 to 0..width
	normalized := (score + 1) / 2 // Now 0..1
	filled := int(normalized * float64(width))

	if filled < 0 {
		filled = 0
	}
	if filled > width {
		filled = width
	}

	empty := width - filled

	bar := strings.Repeat("█", filled) + strings.Repeat("░", empty)

	// Color based on score
	color := getSentimentColor(score)
	return lipgloss.NewStyle().Foreground(color).Render(bar)
}
