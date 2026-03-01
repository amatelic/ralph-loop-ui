# Plan: Fix Ralph Edit Mode and Implement Detailed Pixelated Globe

## Issues to Fix

### Issue 1: File Truncation Bug
**Problem:** Ralph edit mode cuts off files mid-content (only 173 lines instead of 391)
**Solution:** Implement file completeness validation with auto-retry

### Issue 2: Pixelation Implementation Wrong
**Problem:** Current implementation uses simple rectangle blocks
**Required:** 300-500 individual pixels per continent with structured patterns

---

## Requirements Summary

1. **Structured pixel patterns** forming recognizable continent shapes
2. **Multiple grey shades** for texture variation
3. **256x128 canvas** (32,768 total pixels, allows ~1000+ per continent)
4. **Auto-retry policy** for file truncation issues

---

## Part 1: Fix Ralph Edit Mode - Add Validation & Retry

### Changes to `ralph-task.js`:

#### 1. Add File Completeness Check

```javascript
/**
 * Validate that edited file is complete
 */
async validateFileCompleteness(filePath, expectedEndings = ['</html>', '</body>', '</script>']) {
  const { readFile } = await import('fs/promises');
  const content = await readFile(filePath, 'utf8');
  
  // Check if file ends with expected closing tags
  const trimmed = content.trim();
  const hasProperEnding = expectedEndings.some(ending => trimmed.endsWith(ending));
  
  // Check line count is reasonable (not truncated mid-line)
  const lines = content.split('\n');
  const lastLine = lines[lines.length - 1];
  const lastLineComplete = lastLine.trim().length === 0 || 
                           lastLine.includes(';') || 
                           lastLine.includes('}') ||
                           lastLine.includes('</');
  
  return {
    isComplete: hasProperEnding && lastLineComplete,
    lineCount: lines.length,
    lastLine: lastLine.substring(0, 50),
    missingEndings: expectedEndings.filter(e => !trimmed.includes(e))
  };
}
```

#### 2. Modify `runEditMode()` with Retry Logic

```javascript
async runEditMode(task) {
  const filePath = this.options.editFile;
  const maxRetries = 3;
  let attempt = 0;
  let success = false;
  
  while (attempt < maxRetries && !success) {
    attempt++;
    this.log(`\n--- Edit Attempt ${attempt}/${maxRetries} ---`, 'cyan');
    
    try {
      // ... existing edit logic ...
      
      // Write back to file
      await writeFile(filePath, modifiedContent, 'utf8');
      
      // VALIDATE FILE COMPLETENESS
      const validation = await this.validateFileCompleteness(filePath);
      
      if (!validation.isComplete) {
        this.log(`⚠️  File appears incomplete:`, 'yellow');
        this.log(`  Last line: "${validation.lastLine}..."`, 'gray');
        this.log(`  Missing: ${validation.missingEndings.join(', ')}`, 'gray');
        
        if (attempt < maxRetries) {
          this.log(`  → Retrying...`, 'cyan');
          continue; // Retry
        } else {
          throw new Error(`File incomplete after ${maxRetries} attempts`);
        }
      }
      
      this.log(`✓ File validated (${validation.lineCount} lines)`, 'green');
      success = true;
      
    } catch (error) {
      if (attempt >= maxRetries) {
        throw error;
      }
      this.log(`⚠️  Attempt ${attempt} failed: ${error.message}`, 'yellow');
    }
  }
  
  // ... rest of method ...
}
```

---

## Part 2: Implement Detailed Pixelated Globe

### Task Description for Ralph:

```
Update the createEarthTexture() function in the globe project to create a detailed
pixelated earth map using 256x128 canvas resolution. Each continent should be composed
of 300-500 individual pixels arranged in structured patterns that form recognizable 
shapes.

CONTINENT PIXEL SPECIFICATIONS:
- North America: ~500 pixels in scattered pattern from Alaska to Panama
- South America: ~400 pixels forming tapering shape  
- Europe: ~300 pixels clustered in western region
- Africa: ~450 pixels forming large vertical shape
- Asia: ~600 pixels covering largest area
- Australia: ~200 pixels as smaller cluster
- Antarctica: ~400 pixels as horizontal strip at bottom

TECHNICAL REQUIREMENTS:
1. Canvas: 256x128 pixels (32,768 total)
2. Ocean: Dark grey #1a1a1a
3. Land: Multiple grey shades #666666 to #999999 for texture
4. Implementation: Use ctx.fillRect() for individual pixels
5. Each continent uses different grey shade ranges for distinction
6. Add subtle random variation within each continent's color range

DELIVERABLE:
- Complete createEarthTexture() function
- All 7 continents visible with pixel detail
- File must be complete (ends with </html>)
- Test that http://localhost:9000 displays the globe
```

### Implementation Strategy:

1. **Use Ralph agent with edit mode**
2. **Set max-retries to 3** for auto-retry on truncation
3. **Validate file completeness** before accepting
4. **Test immediately** after completion

---

## Part 3: Execution Command

```bash
node ralph-task.js "Update createEarthTexture() function to use 256x128 canvas with detailed pixelated continents. Each continent should have 300-500 individual pixels in structured patterns: North America (~500px), South America (~400px), Europe (~300px), Africa (~450px), Asia (~600px), Australia (~200px), Antarctica (~400px). Use multiple grey shades (#666666-#999999) for texture. Ocean should be dark grey #1a1a1a. After modifying file, restart server on port 9000 and verify http://localhost:9000 loads correctly." --edit --file outputs/2026-02-28T10-45-29_presentation-webpage-with-globe-where-we-see-marke/build/code/index.html --execute --max-attempts 3
```

---

## Success Criteria:

- [ ] Ralph edit mode validates file completeness
- [ ] Auto-retry works if file is truncated
- [ ] Globe shows 256x128 pixelated texture
- [ ] Each continent has 300-500 visible pixels
- [ ] Multiple grey shades create texture
- [ ] Server runs on port 9000
- [ ] Globe displays without "Loading..." stuck

---

## Questions:

1. Should I add the validation/retry code to Ralph first, or use Ralph to generate it as part of the task?
2. Do you want to test the current server first, or kill it and let Ralph restart it?
3. Any specific color preferences for each continent (e.g., Europe lighter, Africa darker)?
