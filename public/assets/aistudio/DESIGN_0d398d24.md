---
name: Pitch Specular Surface
colors:
  surface: '#111415'
  surface-dim: '#111415'
  surface-bright: '#363a3b'
  surface-container-lowest: '#0b0f10'
  surface-container-low: '#191c1e'
  surface-container: '#1d2022'
  surface-container-high: '#272a2c'
  surface-container-highest: '#323537'
  on-surface: '#e1e3e5'
  on-surface-variant: '#c6c6ca'
  inverse-surface: '#e1e3e5'
  inverse-on-surface: '#2e3133'
  outline: '#909094'
  outline-variant: '#45474a'
  surface-tint: '#c7c6c9'
  primary: '#c7c6c9'
  on-primary: '#303033'
  primary-container: '#0b0c0e'
  on-primary-container: '#7a7a7c'
  inverse-primary: '#5e5e61'
  secondary: '#c6c6c9'
  on-secondary: '#2f3133'
  secondary-container: '#454749'
  on-secondary-container: '#b4b5b7'
  tertiary: '#c5c6cc'
  on-tertiary: '#2e3135'
  tertiary-container: '#090c10'
  on-tertiary-container: '#787a7f'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e3e2e5'
  primary-fixed-dim: '#c7c6c9'
  on-primary-fixed: '#1b1c1e'
  on-primary-fixed-variant: '#464749'
  secondary-fixed: '#e2e2e5'
  secondary-fixed-dim: '#c6c6c9'
  on-secondary-fixed: '#1a1c1e'
  on-secondary-fixed-variant: '#454749'
  tertiary-fixed: '#e1e2e8'
  tertiary-fixed-dim: '#c5c6cc'
  on-tertiary-fixed: '#191c20'
  on-tertiary-fixed-variant: '#44474b'
  background: '#111415'
  on-background: '#e1e3e5'
  surface-variant: '#323537'
typography:
  headline-xl:
    fontFamily: Geist
    fontSize: 1.75rem
    fontWeight: '600'
    lineHeight: 2.25rem
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Geist
    fontSize: 1.375rem
    fontWeight: '600'
    lineHeight: 1.875rem
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Geist
    fontSize: 1.125rem
    fontWeight: '500'
    lineHeight: 1.5rem
    letterSpacing: -0.01em
  body-lg:
    fontFamily: JetBrains Mono
    fontSize: 0.9375rem
    fontWeight: '400'
    lineHeight: 1.375rem
  body-md:
    fontFamily: JetBrains Mono
    fontSize: 0.8125rem
    fontWeight: '400'
    lineHeight: 1.25rem
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 0.75rem
    fontWeight: '500'
    lineHeight: 1rem
    letterSpacing: 0.02em
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 0.6875rem
    fontWeight: '500'
    lineHeight: 0.875rem
    letterSpacing: 0.04em
  code-inline:
    fontFamily: JetBrains Mono
    fontSize: 0.75rem
    fontWeight: '400'
    lineHeight: 1rem
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-desktop: 1.25rem
  margin: 1rem
  margin-desktop: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
  space-2xl: 2rem
---

## Brand & Style

This design system establishes a high-performance Windows 11 developer control environment inspired by precision cockpit consoles and translucent optical instruments. The aesthetic blends rigorous dark-mode minimalism with tactile liquid glassmorphism: layered graphite planes, light-refracting specular rim highlights, and high-density telemetry readouts.

Designed exclusively for software engineers, systems programmers, and hardware power users, the UI rejects decorative saturation in favor of a strict achromatic palette. Visual hierarchy is communicated through optical refraction, tonal depth steps, luminance contrast, and tactile physical boundaries rather than hue variation. The interface evokes focused serenity, absolute mechanical precision, and immediate tactile control.

## Colors

The palette is strictly monochromatic and calibrated for sustained visual comfort in ultra-low-ambient workspaces. 

- **Base Canvas (`#0B0C0E`):** Pitch black foundation absorbing ambient distraction.
- **Base Glass Surface (`#151719`):** Graphite layer for primary structural partitions with 65–85% alpha backdrop blur.
- **Secondary Glass Panel (`#202327`):** Recessed containers, grouped interactive pads, and inset controls.
- **Elevated Interactive Surface (`#262A2E`):** Hover states, raised buttons, key switches, and modal flyouts.
- **Subtle Specular Borders (`#303439`):** Low-contrast structural 1px wireframes that catch top-lit specular highlights.
- **High-Contrast Pure Stroke (`#FFFFFF`):** High-light rims and active key borders applied with subtle 8% to 20% opacity.
- **Text & Telemetry Hierarchy:** 
  - Primary text: `#E5E7E9` (high-readability soft white)
  - Secondary text: `#AEB3B9` (medium-contrast metadata and labels)
  - Muted text: `#777D84` (low-priority telemetry and inactive hotkeys)
  - Pure White: `#FFFFFF` (selected button fills and primary active icons)

Zero synthetic accents (no blue, green, amber, or purple) are permitted within UI feedback states. State transitions rely entirely on pure luminance, opacity elevation, and stroke thickness.

## Typography

The typographic hierarchy pairs the geometric neutrality of Geist for application architecture headers with the clinical legibility of JetBrains Mono for system metrics, parameter configurations, and console outputs.

- **Geist (Headings & Navigation):** Delivers clean optical balance in top-level canvas titles, workspace indicators, and section grouping bars. Tighter negative letter-spacing (`-0.015em` to `-0.02em`) preserves compactness.
- **JetBrains Mono (Body, Telemetry & Keypad):** Monospaced rhythm ensures column alignment in keybind assignments, status logs, parameters, and action descriptions.
- **Optical Rendering:** Force `-webkit-font-smoothing: antialiased` and subpixel text rendering to maintain razor-sharp character stems against translucent glass backdrops.

## Layout & Spacing

The layout is built upon an anchored multi-pane desktop architecture adhering to Windows 11 app frame guidelines. 

- **Left Rail (Persistent Shell):** Fixed-width 240px navigation surface housing branding, workspace switching, integration hierarchies, and diagnostic status.
- **Main Workspace Area:** Fluid master viewport adapting to multi-monitor setups. It hosts the primary stage (e.g., interactive 3×3 keypad matrix) alongside inspector and configuration panels.
- **Status Deck (Bottom Dock):** Compact, persistent strip housing real-time event telemetry, device link status, and log streams.
- **Spacing Rhythm:** Standard spacing increments revolve around a strict 4px/8px mathematical base. Inset padding within key capsules and glass panels uses `12px` (`space-md`) and `16px` (`space-lg`), while layout separations use `20px` to `24px`.

## Elevation & Depth

Visual hierarchy is constructed through liquid frosted glassmorphism, multi-stop directional gradients, and crisp specular edge reflection.

- **Level 0 (App Canvas):** Pure solid `#0B0C0E` base with a subtle radial gradient wash centered behind the active interaction panel.
- **Level 1 (Structural Glass Panels):** `rgba(21, 23, 25, 0.72)` with `backdrop-filter: blur(24px) saturate(140%)`. Outlined with a top-to-bottom directional 1px stroke transitioning from `rgba(255, 255, 255, 0.12)` at the crest to `rgba(48, 52, 57, 0.35)` at the base.
- **Level 2 (Recessed Beds & Keypad Well):** Inset surfaces utilizing `rgba(11, 12, 14, 0.65)` with an inner drop shadow `inset 0 1px 3px rgba(0, 0, 0, 0.6)`.
- **Level 3 (Interactive Key Switches & Elevated Cards):** Multi-layered glass tokens utilizing `rgba(38, 42, 46, 0.85)` with ambient drop shadow `0 8px 24px -4px rgba(0, 0, 0, 0.5)` and a luminous outer rim: `box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1)`.
- **Active State Glow:** Active keys and focused inputs replace colored rings with a pure white specular highlight: `box-shadow: 0 0 0 1px #FFFFFF, 0 0 20px rgba(255, 255, 255, 0.15)`.

## Shapes

The design system embraces the fluid curvature of Windows 11 hardware consoles:

- **Standard Containers & Inset Panels:** `rounded` (0.5rem / 8px) for small control inputs, telemetry capsules, and code badges.
- **Interactive Control Keys & Flyouts:** `rounded-lg` (1rem / 16px) for tactile macro keys, modal sheets, and configuration cards.
- **Major Master Glass Panels:** `rounded-xl` (1.5rem / 24px) for the primary workspace viewports and app shell enclosures.
- **Capsule Pills:** Full circular curvature (`rounded-full`) used strictly for active profile switches, status badges, and segmented tab tracks.

## Components

### Hardware Action Keys (Macro Switch Matrix)
- **Geometry & Fill:** Aspect ratio 1:1 or 4:3 rounded rectangular keys (`16px` radius). Base fill is an optical vertical gradient: `linear-gradient(180deg, #262A2E 0%, #151719 100%)`.
- **Border & Rim:** 1px solid stroke with `rgba(255, 255, 255, 0.08)`.
- **Active / Selected Key:** Pure white 1.5px perimeter highlight (`#FFFFFF`) with a subtle inward glow `inset 0 0 12px rgba(255, 255, 255, 0.06)`.
- **Labeling:** Centered monospaced symbol/icon paired with a `label-md` uppercase descriptor in `#E5E7E9`.

### Segmented Controls & Profile Switches
- **Container Track:** Pill container (`rounded-full`) filled with `rgba(21, 23, 25, 0.8)` and a recessed `inset 0 1px 2px rgba(0,0,0,0.5)`.
- **Active Pill Indicator:** Solid `#FFFFFF` fill with primary text in `#0B0C0E` (bold monospaced) providing immediate inverted visual dominance without colored indicators.

### Input Fields & Search Bars
- **Styling:** Inset graphite glass container (`rgba(11, 12, 14, 0.7)`) with a 1px border of `#303439`.
- **Icons & Hotkey Badges:** Leading monospaced search icon with a trailing key indicator (e.g., `Ctrl K`) set in `code-inline` typography on a raised `#202327` keycap badge.
- **Focus:** Border transitions smoothly to `rgba(255, 255, 255, 0.45)` with zero color tinting.

### Action Buttons & Primary Triggers
- **Primary CTA ("Save Changes", "Deploy"):** Solid high-contrast `#FFFFFF` pill or soft-corner rectangle with `#0B0C0E` bold typography.
- **Secondary CTA:** Translucent graphite surface (`#202327`) with 1px `#303439` perimeter stroke and `#E5E7E9` typography. Hover elevates the fill to `#262A2E`.

### Telemetry Stream & Status Pills
- **Connection Tokens:** Compact pill capsules displaying hardware metrics (`Desktop ● Connected`). Status pips use pure `#FFFFFF` with 100% opacity for connected states and `#777D84` for idle/disconnected.