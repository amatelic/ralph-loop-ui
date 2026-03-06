.PHONY: build run test clean install deps fmt lint

# Variables
BINARY_NAME=safety-analyzer
BUILD_DIR=./build
CMD_PATH=./cmd/safety-analyzer

# Default target
all: build

# Build the binary
build:
	@echo "🔨 Building $(BINARY_NAME)..."
	@mkdir -p $(BUILD_DIR)
	go build -o $(BUILD_DIR)/$(BINARY_NAME) $(CMD_PATH)/main.go
	@echo "✓ Build complete: $(BUILD_DIR)/$(BINARY_NAME)"

# Run the application
run: build
	@echo "🚀 Running $(BINARY_NAME)..."
	$(BUILD_DIR)/$(BINARY_NAME) serve

# Run with specific command
analyze:
	$(BUILD_DIR)/$(BINARY_NAME) analyze $(LOCATION)

# Compare locations
compare:
	$(BUILD_DIR)/$(BINARY_NAME) compare $(LOCATIONS)

# Install dependencies
deps:
	@echo "📦 Installing dependencies..."
	go mod download
	go mod tidy
	@echo "✓ Dependencies installed"

# Run tests
test:
	@echo "🧪 Running tests..."
	go test -v ./...
	@echo "✓ Tests complete"

# Format code
fmt:
	@echo "📝 Formatting code..."
	go fmt ./...
	@echo "✓ Formatting complete"

# Run linter
lint:
	@echo "🔍 Running linter..."
	@if command -v golangci-lint >/dev/null 2>&1; then \
		golangci-lint run; \
	else \
		echo "⚠️  golangci-lint not installed, using go vet"; \
		go vet ./...; \
	fi
	@echo "✓ Linting complete"

# Clean build artifacts
clean:
	@echo "🧹 Cleaning..."
	@rm -rf $(BUILD_DIR)
	@go clean
	@echo "✓ Clean complete"

# Install locally
install: build
	@echo "📥 Installing $(BINARY_NAME) to GOPATH/bin..."
	@cp $(BUILD_DIR)/$(BINARY_NAME) $(GOPATH)/bin/$(BINARY_NAME) 2>/dev/null || \
	cp $(BUILD_DIR)/$(BINARY_NAME) $(HOME)/go/bin/$(BINARY_NAME) 2>/dev/null || \
	echo "⚠️  Could not find GOPATH, please manually copy $(BUILD_DIR)/$(BINARY_NAME) to your PATH"
	@echo "✓ Installation complete"

# Build for multiple platforms
build-all:
	@echo "🔨 Building for multiple platforms..."
	@mkdir -p $(BUILD_DIR)
	
	# macOS AMD64
	GOOS=darwin GOARCH=amd64 go build -o $(BUILD_DIR)/$(BINARY_NAME)-darwin-amd64 $(CMD_PATH)/main.go
	
	# macOS ARM64 (M1/M2)
	GOOS=darwin GOARCH=arm64 go build -o $(BUILD_DIR)/$(BINARY_NAME)-darwin-arm64 $(CMD_PATH)/main.go
	
	# Linux AMD64
	GOOS=linux GOARCH=amd64 go build -o $(BUILD_DIR)/$(BINARY_NAME)-linux-amd64 $(CMD_PATH)/main.go
	
	# Windows AMD64
	GOOS=windows GOARCH=amd64 go build -o $(BUILD_DIR)/$(BINARY_NAME)-windows-amd64.exe $(CMD_PATH)/main.go
	
	@echo "✓ Cross-platform builds complete"

# Generate mocks (if needed)
mocks:
	@echo "🎭 Generating mocks..."
	@if command -v mockery >/dev/null 2>&1; then \
		mockery --all --inpackage; \
	else \
		echo "⚠️  mockery not installed"; \
	fi

# Check for security issues
security:
	@echo "🔒 Running security checks..."
	@if command -v gosec >/dev/null 2>&1; then \
		gosec ./...; \
	else \
		echo "⚠️  gosec not installed, install with: go install github.com/securego/gosec/v2/cmd/gosec@latest"; \
	fi

# Show help
help:
	@echo "Available targets:"
	@echo "  make build        - Build the binary"
	@echo "  make run          - Build and run in TUI mode"
	@echo "  make analyze      - Analyze a location (use: make analyze LOCATION='Paris')"
	@echo "  make compare      - Compare locations (use: make compare LOCATIONS='Paris London Tokyo')"
	@echo "  make deps         - Download dependencies"
	@echo "  make test         - Run tests"
	@echo "  make fmt          - Format code"
	@echo "  make lint         - Run linter"
	@echo "  make clean        - Clean build artifacts"
	@echo "  make install      - Install to GOPATH/bin"
	@echo "  make build-all    - Build for multiple platforms"
	@echo "  make help         - Show this help"

.DEFAULT_GOAL := build