# Pixelated Globe Algorithm Design

## 1. PSEUDOCODE

```
// Configuration
CANVAS_WIDTH = 256
CANVAS_HEIGHT = 128
OCEAN_COLOR = "#1a1a1a"
CONTINENT_COLORS = ["#666666", "#777777", "#888888", "#999999"]

// Initialize canvas
Initialize 2D array world[CANVAS_HEIGHT][CANVAS_WIDTH] with OCEAN_COLOR

// Define continent templates with boundary polygons
continents = {
    "north_america": {
        center: (45, 35),        // (longitude, latitude) in canvas coords
        shape_boundary: POLYGON_NORTH_AMERICA,
        target_pixels: 500
    },
    "south_america": {
        center: (55, 75),
        shape_boundary: POLYGON_SOUTH_AMERICA,
        target_pixels: 400
    },
    "europe": {
        center: (125, 32),
        shape_boundary: POLYGON_EUROPE,
        target_pixels: 300
    },
    "africa": {
        center: (125, 60),
        shape_boundary: POLYGON_AFRICA,
        target_pixels: 450
    },
    "asia": {
        center: (160, 35),
        shape_boundary: POLYGON_ASIA,
        target_pixels: 600
    },
    "australia": {
        center: (180, 85),
        shape_boundary: POLYGON_AUSTRALIA,
        target_pixels: 200
    },
    "antarctica": {
        center: (128, 118),
        shape_boundary: POLYGON_ANTARCTICA,
        target_pixels: 400
    }
}

// Main algorithm
FUNCTION generateGlobe():
    FOR each continent in continents:
        pixels_drawn = 0
        attempts = 0
        max_attempts = continent.target_pixels * 3
        
        WHILE pixels_drawn < continent.target_pixels AND attempts < max_attempts:
            // Generate candidate pixel within bounding box
            x = RANDOM_IN_RANGE(continent.bounds.x_min, continent.bounds.x_max)
            y = RANDOM_IN_RANGE(continent.bounds.y_min, continent.bounds.y_max)
            
            // Check if point is inside continent polygon
            IF pointInPolygon(x, y, continent.shape_boundary):
                // Check if pixel is already occupied
                IF world[y][x] == OCEAN_COLOR:
                    // Apply color with random variation
                    color = getRandomContinentColor()
                    world[y][x] = color
                    pixels_drawn++
                    
                    // Add neighboring pixels for clustering (natural look)
                    IF RANDOM() < 0.3:
                        addNeighborPixel(x, y, continent, world)
            
            attempts++
    
    RETURN world

FUNCTION renderCanvas(world):
    FOR y = 0 TO CANVAS_HEIGHT - 1:
        FOR x = 0 TO CANVAS_WIDTH - 1:
            ctx.fillStyle = world[y][x]
            ctx.fillRect(x, y, 1, 1)

FUNCTION pointInPolygon(x, y, polygon):
    // Ray casting algorithm
    inside = false
    j = len(polygon) - 1
    FOR i = 0 TO len(polygon) - 1:
        IF ((polygon[i].y > y) != (polygon[j].y > y)) AND 
           (x < (polygon[j].x - polygon[i].x) * (y - polygon[i].y) / 
                (polygon[j].y - polygon[i].y) + polygon[i].x):
            inside = NOT inside
        j = i
    RETURN inside

FUNCTION getRandomContinentColor():
    base_index = RANDOM_INT(0, len(CONTINENT_COLORS) - 1)
    RETURN CONTINENT_COLORS[base_index]

FUNCTION addNeighborPixel(x, y, continent, world):
    // Add adjacent pixels to create clustered, organic shapes
    neighbors = [(x+1,y), (x-1,y), (x,y+1), (x,y-1)]
    FOR (nx, ny) in neighbors:
        IF isValidCoordinate(nx, ny) AND world[ny][nx] == OCEAN_COLOR:
            IF RANDOM() < 0.5 AND continent.pixels_drawn < continent.target_pixels:
                world[ny][nx] = getRandomContinentColor()
                continent.pixels_drawn++
```

## 2. CONTINENT SHAPE STRUCTURE

### Polygon-Based Boundaries

Define each continent as a polygon with 8-15 vertices for recognizable shapes:

**North America (~500 pixels):**
```
Vertices (normalized 0-255, 0-127):
(20,25), (35,20), (55,18), (70,25), (75,35), (70,50), (55,55), 
(40,50), (30,40), (20,35), (15,30)
```

**South America (~400 pixels):**
```
Vertices:
(50,60), (60,58), (70,65), (75,80), (70,95), (60,100), 
(55,95), (50,80), (48,70)
```

**Europe (~300 pixels):**
```
Vertices:
(105,25), (120,22), (135,25), (140,35), (135,45), 
(125,48), (115,45), (108,35)
```

**Africa (~450 pixels):**
```
Vertices:
(110,50), (125,48), (140,55), (145,75), (140,95), 
(125,105), (115,100), (108,80), (105,60)
```

**Asia (~600 pixels):**
```
Vertices:
(135,25), (160,20), (190,25), (210,35), (215,50), 
(200,65), (180,70), (160,65), (145,55), (140,40)
```

**Australia (~200 pixels):**
```
Vertices:
(165,80), (180,78), (195,82), (200,90), (195,100), 
(180,102), (170,98), (165,90)
```

**Antarctica (~400 pixels):**
```
Vertices:
(30,115), (80,112), (128,110), (176,112), (226,115), 
(226,125), (128,127), (30,125)
```

### Structured Pixel Placement Strategy

1. **Core Definition**: Start with polygon boundary
2. **Density Map**: Higher density near center, tapering to edges
3. **Noise Injection**: Add 10-20% random pixels outside polygon for "coastal" variation
4. **Connectivity Rule**: 90% of pixels must be adjacent to another continent pixel
5. **Island Generation**: Add 2-4 small island clusters per continent (5-15 pixels each)

## 3. COLOR DISTRIBUTION STRATEGY

### Base Color Palette
```javascript
const CONTINENT_PALETTES = {
    north_america: ["#6b6b6b", "#757575", "#7f7f7f", "#858585"],
    south_america: ["#686868", "#727272", "#7a7a7a", "#828282"],
    europe:        ["#6e6e6e", "#787878", "#808080", "#888888"],
    africa:        ["#666666", "#707070", "#7a7a7a", "#848484"],
    asia:          ["#696969", "#737373", "#7d7d7d", "#878787"],
    australia:     ["#6c6c6c", "#767676", "#7e7e7e", "#868686"],
    antarctica:    ["#9a9a9a", "#959595", "#909090", "#a0a0a0"]  // Lighter for ice
};
```

### Color Selection Algorithm

```
FUNCTION selectColor(continent_name, x, y, continent_center):
    // Distance from continent center (0.0 to 1.0)
    distance = calculateDistance(x, y, continent_center) / max_continent_radius
    
    // Base color selection with distance bias
    palette = CONTINENT_PALETTES[continent_name]
    
    // Closer to center = darker (interior), edges = lighter
    IF distance < 0.3:
        color_pool = [palette[0], palette[1]]  // Darker
    ELSE IF distance < 0.7:
        color_pool = [palette[1], palette[2]]  // Mid
    ELSE:
        color_pool = [palette[2], palette[3]]  // Lighter (coastal)
    
    // Add randomness
    base_color = RANDOM_CHOICE(color_pool)
    
    // Micro-variation for texture
    IF RANDOM() < 0.2:
        base_color = adjustBrightness(base_color, RANDOM(-10, 10))
    
    RETURN base_color
```

### Distribution Rules

1. **Continent-Level**: Each continent gets a slightly different palette for visual distinction
2. **Distance-Based**: Darker colors toward interior, lighter toward coasts
3. **Random Scatter**: 20% of pixels get brightness ±5-10% for texture
4. **Ocean Variation**: Optional - add subtle #1f1f1f or #151515 noise to ocean (2-5% of ocean pixels)

## 4. IMPLEMENTATION APPROACH

### Approach A: Coordinate Arrays (Recommended)

Pre-calculate and store continent pixels:

```javascript
// Define continent as array of {x, y, priority} objects
const NORTH_AMERICA_PIXELS = [
    {x: 30, y: 30, priority: 1.0},  // Core
    {x: 31, y: 30, priority: 0.9},
    {x: 32, y: 30, priority: 0.8},
    // ... 500 entries
];

// Render function
function renderGlobe(ctx) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    
    // Fill ocean
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, 256, 128);
    
    // Draw continents from coordinate arrays
    Object.keys(CONTINENTS).forEach(continent => {
        const pixels = CONTINENT_DATA[continent];
        pixels.forEach(pixel => {
            ctx.fillStyle = selectColor(continent, pixel.x, pixel.y);
            ctx.fillRect(pixel.x, pixel.y, 1, 1);
        });
    });
}
```

### Approach B: Nested Loop with Boundary Check

```javascript
function renderGlobeProcedural(ctx) {
    const width = 256;
    const height = 128;
    
    // Ocean background
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, width, height);
    
    // Process each pixel
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const continent = identifyContinent(x, y);
            
            if (continent) {
                // Check if this exact coordinate is "land" (using noise/threshold)
                const landThreshold = getLandThreshold(continent, x, y);
                const noiseValue = simplexNoise(x * 0.1, y * 0.1);
                
                if (noiseValue > landThreshold) {
                    ctx.fillStyle = selectColor(continent, x, y);
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
    }
}

function identifyContinent(x, y) {
    // Check which continent polygon contains this point
    if (pointInPolygon(x, y, POLYGON_NORTH_AMERICA)) return "north_america";
    if (pointInPolygon(x, y, POLYGON_SOUTH_AMERICA)) return "south_america";
    // ... etc
    return null;
}
```

### Approach C: Hybrid (Polygon + Noise) - Best Visual Quality

```javascript
class PixelGlobe {
    constructor() {
        this.width = 256;
        this.height = 128;
        this.grid = new Array(this.height).fill(null)
            .map(() => new Array(this.width).fill(null));
        
        this.continents = this.defineContinents();
    }
    
    defineContinents() {
        return [
            {
                name: "north_america",
                polygon: [[20,25], [35,20], [55,18], [70,25], [75,35], 
                         [70,50], [55,55], [40,50], [30,40], [20,35]],
                center: [45, 35],
                targetPixels: 500,
                colorPalette: ["#6b6b6b", "#757575", "#7f7f7f", "#858585"]
            },
            // ... other continents
        ];
    }
    
    generate() {
        // Step 1: Fill with ocean
        this.fillOcean();
        
        // Step 2: Generate each continent
        this.continents.forEach(continent => {
            this.generateContinent(continent);
        });
        
        // Step 3: Add islands
        this.addIslands();
        
        // Step 4: Apply noise for texture
        this.applyTexture();
        
        return this.grid;
    }
    
    generateContinent(continent) {
        const { polygon, center, targetPixels } = continent;
        let pixelsPlaced = 0;
        const maxAttempts = targetPixels * 4;
        let attempts = 0;
        
        // Get bounding box
        const bounds = this.getBoundingBox(polygon);
        
        while (pixelsPlaced < targetPixels && attempts < maxAttempts) {
            // Random point in bounding box
            const x = Math.floor(bounds.x + Math.random() * bounds.w);
            const y = Math.floor(bounds.y + Math.random() * bounds.h);
            
            if (this.pointInPolygon(x, y, polygon)) {
                // Distance-based probability (denser in center)
                const dist = this.distance(x, y, center[0], center[1]);
                const probability = 1.0 - (dist / bounds.maxDist) * 0.5;
                
                if (Math.random() < probability && !this.grid[y][x]) {
                    this.grid[y][x] = this.selectColor(continent, x, y);
                    pixelsPlaced++;
                    
                    // Clustering: try to add neighbors
                    if (Math.random() < 0.4) {
                        this.addRandomNeighbor(x, y, continent);
                    }
                }
            }
            
            attempts++;
        }
    }
    
    addRandomNeighbor(x, y, continent) {
        const neighbors = [
            [x+1, y], [x-1, y], [x, y+1], [x, y-1]
        ].filter(([nx, ny]) => 
            nx >= 0 && nx < this.width && 
            ny >= 0 && ny < this.height && 
            !this.grid[ny][nx]
        );
        
        if (neighbors.length > 0 && Math.random() < 0.3) {
            const [nx, ny] = neighbors[Math.floor(Math.random() * neighbors.length)];
            this.grid[ny][nx] = this.selectColor(continent, nx, ny);
        }
    }
    
    selectColor(continent, x, y) {
        const palette = continent.colorPalette;
        const dist = this.distance(x, y, continent.center[0], continent.center[1]);
        const maxDist = 40; // approximate max radius
        
        let colorIndex;
        if (dist < maxDist * 0.3) {
            colorIndex = Math.floor(Math.random() * 2); // Darker
        } else if (dist < maxDist * 0.7) {
            colorIndex = 1 + Math.floor(Math.random() * 2); // Mid
        } else {
            colorIndex = 2 + Math.floor(Math.random() * 2); // Lighter
        }
        
        return palette[Math.min(colorIndex, palette.length - 1)];
    }
    
    render(ctx) {
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const color = this.grid[y][x] || "#1a1a1a";
                ctx.fillStyle = color;
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }
}

// Usage
const globe = new PixelGlobe();
const grid = globe.generate();
globe.render(ctx);
```

## Summary

**Recommended Approach**: Use **Approach C (Hybrid)** for best results:

1. **Structure**: Define continents as polygons with bounding boxes
2. **Generation**: Random placement within polygons with distance-based probability
3. **Clustering**: Add neighbor pixels for organic shapes
4. **Color**: Distance-based palette selection with micro-variation
5. **Rendering**: Single pass through grid array with ctx.fillRect(1,1)

This produces recognizable continent shapes while maintaining the pixelated aesthetic and meeting all technical requirements.
