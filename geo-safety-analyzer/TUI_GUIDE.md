# Interactive TUI Guide - Geo Safety Analyzer

## 🚀 Launching the TUI

```bash
cd /Users/anzematelic/indi/llms/prototypes/ralph-glm5-tasks/geo-safety-analyzer
./safety-analyzer serve
```

## 📍 Navigation Overview

### Main Views
1. **Location List** - Browse all analyzed locations
2. **Location Detail** - View safety scores and breakdowns
3. **News Feed** - Read security and finance news
4. **Comparison** - Compare multiple locations
5. **Map** - ASCII world map view
6. **Help** - Keyboard shortcuts reference

---

## ⌨️ Step-by-Step Navigation

### 1. Location List (Starting View)

```
🌍 Geo Safety Analyzer - Locations

Location              Country          Score     Risk
─────────────────────────────────────────────────────
> Tokyo               Japan            3.5       moderate
  Paris               France           4.2       moderate
  London              UK               3.8       moderate
  New York            USA              4.5       moderate

↑↓ navigate • enter view • n news • c compare • m map • r refresh • h help • q quit
```

**Keybindings:**
- `↑/↓` or `k/j` - Move up/down in list
- `Enter` - View detailed safety data for selected location
- `c` - Compare first 4 locations
- `m` - Show world map
- `r` - Refresh data from database
- `h` - Show help screen
- `q` or `Ctrl+C` - Quit

---

### 2. Location Detail View

```
📍 Tokyo, Japan

Overall Danger Score: 3.5/10
Risk Level: MODERATE

Category Breakdown:
  crime:              5.0/10 ████████████████░░░░
  political:          3.0/10 ██████████░░░░░░░░░░
  health:             3.9/10 ████████████░░░░░░░░
  disaster:           2.4/10 ████████░░░░░░░░░░░░
  terrorism:          2.0/10 ██████░░░░░░░░░░░░░░
  infrastructure:     4.0/10 █████████████░░░░░░░

Recommendations:
  • ✓ Standard safety precautions recommended
  • ✓ Keep copies of important documents

esc back • n news • e export • q quit
```

**Keybindings:**
- `n` - **Open News Feed** (finance + security news)
- `e` - Export this location's data to file
- `Esc` - Back to location list
- `q` - Quit

---

### 3. News Feed View (Press 'n' from Detail View)

```
📰 News Feed: Tokyo, Japan

[  Finance ▼  ] [  Security  ]

Finance Sentiment: 🟢 Bullish 0.68 ↑ +12%
  ├─ Stocks:    🟢 0.72  ████████████████░░░ (3)
  ├─ Crypto:    🟢 0.65  ███████████████░░░░ (4)
  └─ DeFi/NFT:  🟡 0.15  ██████░░░░░░░░░░░░░ (3)

┌────────────────────────────────────────────────────┐
│ 🟢 📊 Nikkei 225 Hits 34-Year High on Tech Rally   │
│    Bloomberg • 2 hours ago                         │
├────────────────────────────────────────────────────┤
│ 🟢 ₿ Bitcoin Breaks $48k Resistance               │
│    CoinDesk • 3 hours ago                          │
├────────────────────────────────────────────────────┤
│ 🔴 📊 Tech stocks retreat on Fed concerns          │
│    Reuters • 4 hours ago                           │
└────────────────────────────────────────────────────┘

Tab: Switch | ↑↓: Navigate | Enter: Open | Esc: Back | Q: Quit
```

**Keybindings:**
- `Tab` or `←/→` - Switch between Finance and Security tabs
- `↑/↓` or `k/j` - Navigate articles
- `Enter` - Open article URL in browser
- `Esc` - Back to location detail
- `q` - Quit

---

### 4. Security Tab (Press 'Tab' in News View)

```
📰 News Feed: Tokyo, Japan

[  Finance  ] [  Security ▼  ]

Security Status: 🟡 Moderate Alert Level

┌────────────────────────────────────────────────────┐
│ ⚠️  Travel Advisory: Exercise Normal Precautions  │
│    US State Dept • 1 hour ago                      │
├────────────────────────────────────────────────────┤
│ ⚠️  Peaceful Protests Expected in Downtown        │
│    Local News • 6 hours ago                        │
├────────────────────────────────────────────────────┤
│ ✓  Minor Earthquake - No Damage Reported          │
│    USGS • 24 hours ago                             │
└────────────────────────────────────────────────────┘

Tab: Switch | ↑↓: Navigate | Enter: Open | Esc: Back | Q: Quit
```

---

## 📊 Sentiment Indicators

### Article Sentiment
- 🟢 **Positive** - Good news (score > 0.25)
- 🟡 **Neutral** - Balanced news (-0.25 to 0.25)
- 🔴 **Negative** - Bad news (score < -0.25)

### Category Icons
**Finance:**
- 📊 Stocks
- ₿ Crypto
- 🌊 DeFi
- 🎨 NFT

**Security:**
- ⚠️ Civil Unrest
- 🚨 Travel Warning
- ✓ General Advisory

### Trend Arrows
- ↑ - Sentiment improving
- ↓ - Sentiment declining
- → - Sentiment stable

---

## 🔄 Complete Workflow Example

```bash
# 1. Start the TUI
./safety-analyzer serve

# 2. You'll see the Location List
# Use ↑/↓ to select a location (e.g., Tokyo)

# 3. Press Enter to view details
# See safety scores: 3.5/10, risk breakdown, recommendations

# 4. Press 'n' to open News Feed
# Shows Finance tab by default

# 5. Press Tab to switch to Security tab
# View security alerts and advisories

# 6. Use ↑/↓ to browse articles
# Navigate through 10+ finance or 5+ security articles

# 7. Press Enter to open an article
# Opens URL in your default browser

# 8. Press Esc to go back
# Returns to previous view

# 9. Press 'q' to quit
# Exit the application
```

---

## 📁 Data Storage

All data is stored locally in SQLite:

**Database Location:** `~/.local/share/safety-analyzer/data.db`

**Tables:**
- `locations` - Cached locations
- `safety_data` - Safety scores and metrics
- `score_results` - Danger score calculations
- `news_articles` - News articles with sentiment
- `sentiment_history` - Historical sentiment trends

**Cache Duration:** 24 hours (configurable)

---

## 🎯 Quick Tips

1. **First Time Use:** Start by analyzing some locations:
   ```bash
   ./safety-analyzer analyze "Tokyo"
   ./safety-analyzer analyze "Paris"
   ./safety-analyzer analyze "London"
   ```

2. **Refresh Data:** Press `r` in TUI to reload from database

3. **Export Data:** Press `e` in detail view to export to JSON/CSV/PDF

4. **Compare Locations:** Press `c` from list view to compare first 4 locations

5. **View News:** Press `n` from detail view to see finance + security news

6. **Sentiment Trends:** Look for ↑/↓ arrows in news view to see sentiment changes

---

## 🆘 Troubleshooting

**Issue:** No locations shown
- **Fix:** Run `./safety-analyzer analyze "LocationName"` first to add data

**Issue:** Empty news feed
- **Fix:** News is generated from demo data. In production, would fetch from RSS feeds

**Issue:** Can't open URLs
- **Fix:** Ensure you have a default browser configured

**Issue:** TUI looks broken
- **Fix:** Resize terminal to at least 80x24 characters

---

## 📚 All Keybindings Reference

| Key | Action |
|-----|--------|
| `↑/↓` or `k/j` | Navigate list/articles |
| `Enter` | View details / Open article |
| `Tab` or `←/→` | Switch tabs (Finance/Security) |
| `n` | Open News Feed |
| `c` | Compare locations |
| `m` | Show map |
| `r` | Refresh data |
| `e` | Export data |
| `h` | Show help |
| `Esc` | Go back |
| `q` or `Ctrl+C` | Quit |

---

**Ready to explore?** Run `./safety-analyzer serve` and start navigating! 🗺️