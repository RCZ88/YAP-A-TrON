# Debug Prompt: Process Terminal Minimize Button Not Visible

## User's Original Request

The user requested a minimize button for the process terminal that:
1. Allows the terminal to be minimized with an animation
2. Animation style: "glitching effect" or "being pushed away to the right"
3. Similar collapse animation style to the existing log panel

## What Was Implemented

### Files Modified:

**1. `frontend/system-log-styles.css`**
- Added `.minimized` class with transform to slide terminal to right edge
- Added `.minimizing` class with `@keyframes glitch-push` animation (hue rotation, shake, scale)
- Added `.expanding` class with `@keyframes glitch-expand` animation (reverse effect)
- Changed transition to use spring easing for bouncy effect

**2. `frontend/app.js` - ProcessManagerUI**
- Added `isMinimized` state variable
- Updated minimize button click handler to toggle minimized state
- Added animation class switching with setTimeout for timing
- Changed minimize icon to `fullscreen_exit` when minimized

**3. `frontend/index.html`**
- Minimize button exists at line ~1283:
```html
<button id="process-terminal-minimize" class="mono-font text-[12px] opacity-60 hover:opacity-100 px-2" title="Minimize">
    <span class="material-symbols-outlined text-sm">expand_less</span>
</button>
```

## The Problem

**The minimize button is NOT visible in the UI.**

### Expected Behavior:
- Process terminal appears at bottom of screen when processing starts
- Minimize button (with `expand_less` icon) should be visible in the top-right corner of the terminal header
- Clicking it should trigger glitch animation, sliding terminal to right edge

### Actual Behavior:
- No minimize button visible
- Terminal may not be appearing at all, or button is hidden

## Possible Causes to Investigate

1. **Terminal only shows when jobs exist**: The terminal has `class="hidden"` by default and only appears when `ProcessManager.render()` is called with active jobs.

2. **Button might be rendered but not visible**: Check if:
   - The button has proper z-index
   - The button isn't being hidden by CSS
   - The Material Icons font is loaded

3. **Terminal header layout issue**: The flexbox layout in header might be collapsing or hiding the button

4. **JavaScript initialization order**: ProcessManagerUI.init() might be called before the DOM element exists

## Debug Steps

### Step 1: Check if terminal renders at all
Run a test processing job to trigger terminal visibility:
```javascript
// In browser console
ProcessManager.createJob("voice", "summary", true, "TEST JOB");
ProcessManagerUI.render();
```

### Step 2: Check if button element exists
```javascript
// In browser console
console.log("Minimize button:", document.getElementById('process-terminal-minimize'));
console.log("Terminal element:", document.getElementById('process-terminal'));
console.log("Terminal header:", document.getElementById('process-terminal-header'));
```

### Step 3: Check computed styles
```javascript
// In browser console
const btn = document.getElementById('process-terminal-minimize');
if (btn) {
    console.log("Button display:", getComputedStyle(btn).display);
    console.log("Button visibility:", getComputedStyle(btn).visibility);
    console.log("Button opacity:", getComputedStyle(btn).opacity);
    console.log("Button rect:", btn.getBoundingClientRect());
}
```

### Step 4: Force terminal visible
```javascript
// In browser console
const terminal = document.getElementById('process-terminal');
terminal.classList.remove('hidden');
```

## Required Fixes

Please:

1. **Verify the HTML structure** - Check that the minimize button is properly nested in the terminal header

2. **Check CSS specificity** - Ensure no other CSS rules are hiding the button

3. **Verify Material Icons** - Check that Material Icons font is loaded and working

4. **Test button visibility** - Make terminal visible and check if button appears

5. **Check flexbox layout** - The header uses `flex items-center gap-3`, ensure the button isn't being squeezed out

6. **Add debug logging** - Add console.log in ProcessManagerUI.init() to confirm it runs

7. **Consider making button always visible** - Even when terminal is empty, show header with minimize button

## Code Snippets for Fix

### If button needs to be forced visible:
```css
#process-terminal-minimize {
  display: flex !important;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 9000;
}
```

### If terminal needs to be visible for testing:
```css
#process-terminal {
  /* Remove hidden for testing */
  /* display: none; */ 
}
```

### Add debug logging:
```javascript
init() {
  console.log("[ProcessManagerUI] init() called");
  this.panelEl = document.getElementById('process-terminal');
  console.log("[ProcessManagerUI] panelEl:", this.panelEl);
  
  const minBtn = document.getElementById('process-terminal-minimize');
  console.log("[ProcessManagerUI] minBtn:", minBtn);
  
  // ... rest of init
}
```

## Success Criteria

- [ ] Minimize button visible in terminal header when terminal is shown
- [ ] Clicking button triggers glitch animation
- [ ] Terminal slides to right edge with visual effects
- [ ] Button icon changes to `fullscreen_exit`
- [ ] Clicking again restores terminal with reverse animation
