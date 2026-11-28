# VAYRO — Design System Specification

> **Brand Direction:** Premium automotive technology. Minimal. Dark. Confident. Modern. Technology-driven.  
> **Tagline:** MOVE AS ONE.  
> **Priority Target:** Mobile-First Progressive Web Application (PWA).

---

## 1. Mobile-First Experience & Design Principles

VAYRO is engineered primarily as a mobile-first application delivered as an automotive Progressive Web App (PWA). The interface is designed from the ground up for smartphone users, especially within **360px–430px** viewport widths, and then gracefully expands to tablets and dashboard landscape screens.

### 1.1 Mobile-First Rules
1. **Smartphone Priority:** Design and test on mobile viewports first (360px, 375px, 390px, 430px). Desktop is an expanded presentation, not the primary canvas.
2. **Glanceable Telemetry:** High-contrast, tabular digits allowing drivers or navigators to read convoy gaps, vehicle speeds, and member statuses within 200ms glance times.
3. **Touch-First Target Hierarchy:**
   - **Minimum Touch Target:** `44×44px` (Apple & Android accessibility standard).
   - **Primary Action Touch Target:** `48×48px` (comfortable thumb interaction while vehicle is stationary or mounted).
   - **Critical Driving Triggers:** `64px–80px` (prominent Push-To-Talk button with sound wave feedback).
4. **Thumb-Zone Navigation:** Important navigation items and active channel controls are concentrated in the bottom quadrant of the viewport using fixed or sticky bottom navigation.
5. **Safe-Area Insets:** Dynamic support for `env(safe-area-inset-bottom)` and `env(safe-area-inset-top)` ensuring content is never clipped by iOS home indicators or device camera notches.
6. **Zero Horizontal Overflow:** Strict containment rules prevent horizontal scrolling across any viewport starting at 360px.

---

## 2. Official Color System & Semantic Tokens

The VAYRO palette combines a deep dark canvas with muted slate surfaces and a single-purpose high-luminance emerald accent. Green is reserved strictly for meaningful action and connectivity states—never scattered arbitrarily.

| Semantic Token | Hex Value | CSS Variable | Purpose & Contrast |
| :--- | :--- | :--- | :--- |
| **Main Background** | `#0B1219` | `--background` | Root canvas, dark night-driving base. |
| **Secondary Background** | `#111C27` | `--surface` / `--background-secondary` | Elevated headers, navigation docks, inputs. |
| **Card Surface** | `#1B2936` | `--card` / `--surface-elevated` | Floating cards, telemetry modals, driver tiles. |
| **Glass Surface** | `rgba(27, 41, 54, 0.75)` | `--surface-glass` | Semi-transparent HUD overlay with 12px blur. |
| **Border Default** | `#293B4B` | `--border` | Subtle tactile dividers, card framing. |
| **Border Subtle** | `rgba(41, 59, 75, 0.6)` | `--border-subtle` | Micro-dividers and secondary edges. |
| **Primary Text** | `#E5EDF4` | `--foreground` | High-contrast glanceable typography (> 12:1 ratio). |
| **Secondary Text** | `#91A2B2` | `--muted-foreground` | Subheadings, timestamps, inactive labels. |
| **Primary Accent** | `#36C995` | `--primary` | Convoy pulse, primary actions, lead vehicle badge, PTT transmitting. |
| **Success / Online** | `#36C995` | `--success` | Member online, active connection, healthy telemetry. |
| **Warning / Separated** | `#F0B65B` | `--warning` | Convoy gap separation warning, cautionary alerts. |
| **Danger / SOS** | `#EF6868` | `--destructive` | Emergency beacon, critical separation, disconnected. |
| **Information** | `#70A9E8` | `--info` | GPS 3D lock, system notifications, voice frequency. |

---

## 3. Typography System

- **Primary Interface Font:** `Inter`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `Roboto`, `sans-serif`
- **Telemetry & Numerics Font:** Monospace with Tabular Numerics (`font-mono tabular-nums`) to ensure numbers don't jump horizontally during high-speed updates.

### Type Scale

| Role | Font Size | Line Height | Weight | Letter Spacing | Target Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Display** | 36px / 2.25rem | 44px | 800 (ExtraBold) | -0.025em | Brand splash, major milestones |
| **Heading 1** | 28px / 1.75rem | 36px | 700 (Bold) | -0.02em | Page headers, lobby titles |
| **Heading 2** | 22px / 1.375rem | 28px | 700 (Bold) | -0.015em | Section headers, modal titles |
| **Heading 3** | 18px / 1.125rem | 24px | 600 (SemiBold) | -0.01em | Card titles, telemetry groups |
| **Body (Default)** | 14px / 0.875rem | 20px | 400 (Regular) | Normal | Standard UI text, descriptions |
| **Body (Medium)** | 14px / 0.875rem | 20px | 500 (Medium) | Normal | Button labels, interactive text |
| **Small** | 12px / 0.75rem | 16px | 400 (Regular) | Normal | Form helper text, secondary badges |
| **Metadata / HUD** | 11px / 0.6875rem | 14px | 600 (SemiBold) | +0.06em | Uppercase badges, channel numbers, telemetry units |

---

## 4. Spacing, Geometry & Radii

### 4.1 4px Spacing Scale
Layouts follow a predictable 4px incremental scale:
`4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `40px`, `48px`, `64px`.

### 4.2 Radii Tokens
- **Micro / Badges (`--radius-xs`):** `4px`
- **Small Controls (`--radius-sm`):** `8px` — Status dots, micro badges.
- **Buttons & Inputs (`--radius`):** `12px` — Standard action buttons, input fields.
- **Cards & Dialogs (`--radius-md`):** `16px` — Standard surface cards, modal dialogs.
- **Large Containers (`--radius-lg`):** `20px` — Bottom navigation sheet, PTT dock, map containers.
- **Circular (`--radius-full`):** `9999px` — Avatars, status beacons, PTT circle.

---

## 5. Responsive Breakpoints

| Breakpoint Name | Viewport Width | Device Target | Layout Adaptation |
| :--- | :--- | :--- | :--- |
| `mobileSm` | `360px` | Compact Android / iPhone SE | Single column, tight 12px padding, bottom navigation. |
| `mobileBase` | `375px` | Standard iPhone | Primary design benchmark, 16px screen padding. |
| `mobileMd` | `390px` | Modern iPhone / Pixel | Standard mobile PWA layout. |
| `mobileLg` | `430px` | Pro Max / Plus phones | Expanded mobile cards, generous thumb zones. |
| `tablet` | `768px` | iPad / Tablet / Landscape dash | 2-column grid, split telemetry and map views. |
| `laptop` | `1024px` | Small desktop / In-car screen | 3-column dashboard, sticky channel selector. |
| `desktop` | `1280px+` | Wide desktop | Centered container max-w-7xl, expansive views. |

---

## 6. Reusable Component Inventory

### 6.1 Buttons (`src/components/ui/button.tsx`)
- Variants: `default` (emerald action), `secondary` (slate surface), `outline` (subtle border), `ghost`, `glass` (frosted), `destructive` (SOS emergency).
- Sizes: `sm` (36px), `default` (44px touch min), `lg` (48px automotive thumb), `xl` (56px primary drive trigger), `icon` (44×44px / 48×48px).
- Capabilities: Built-in `loading` spinner, `leftIcon`, `rightIcon`, active haptic scaling (`scale-[0.98]`).

### 6.2 Inputs & Forms (`src/components/ui/`)
- `Input`: Dark theme input with focus ring `#36C995`.
- `PasswordInput`: Built-in show/hide eye toggle button.
- `SearchInput`: Built-in search icon and instant clear button.
- `Textarea`: High-contrast route note and hazard message area.
- `Select`: Automotive dropdown with custom chevron and styled options.
- `Checkbox`: Custom tactile checkmark box with primary fill.
- `Switch`: High-contrast automotive toggle switch with smooth pill sliding.
- `Label`: Form label with optional required asterisk indicator.
- `FormHelper`: Contextual helper text with Error, Warning, Success, and Info icons.

### 6.3 Surfaces (`src/components/ui/card.tsx`, `section-container.tsx`)
- `Card`: Variants `default`, `elevated`, `interactive` (tactile press), `glass` (backdrop blur), `subtle`.
- `SectionContainer`: Responsive auto-centered wrapper with responsive padding.

### 6.4 Feedback Primitives (`src/components/ui/`)
- `Badge`: Variants `default`, `secondary`, `outline`, `success`, `warning`, `destructive`, `info`, `glass` with optional indicator dot.
- `StatusIndicator`: Live glowing pulse beacon for online, warning, danger, info, and offline states.
- `Alert`: High-contrast alert boxes with dismiss trigger and semantic color borders.
- `Toast`: Floating notification primitive with auto-positioning.
- `Tooltip`: Lightweight, accessible hover and focus tooltip.
- `Spinner`: Automotive circular radar spinner with optional telemetry label.
- `Skeleton`: Shimmering placeholder blocks for cards, text, and avatars.
- `EmptyState`: Centered empty room/roster state with icon, description, and call to action.

### 6.5 Navigation Primitives (`src/components/ui/navigation.tsx`)
- `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`: Segmented controls with scroll containment.
- `Breadcrumb`: Linear navigation trail with chevron dividers.
- `PageHeader`: Clean header with title, subtitle, status badge slot, and action slot.
- `MobileBottomNav`, `MobileBottomNavItem`: Fixed bottom dock designed for one-handed thumb interaction with badge counters and safe-area padding.

### 6.6 Identity Components (`src/components/ui/avatar.tsx`, `member-status-badge.tsx`)
- `Avatar`: Fallback initials with presence beacon (online/offline).
- `AvatarGroup`: Overlapping driver group with `+N` overflow badge.
- `MemberStatusBadge`: Role badges for `LEAD` (shield icon), `TAIL` (flag icon), and `CREW` (user icon).

### 6.7 Specialized VAYRO Automotive Primitives (`src/components/shared/`)
1. **`VayroLogo`:** Geometric wordmark with emerald beacon dot, optional "MOVE AS ONE." tagline, sizes `sm`, `md`, `lg`, `xl`.
2. **`ConnectionIndicator`:** 4-bar cellular signal meter + ping telemetry (ms) + GPS 3D lock status.
3. **`MemberStatus`:** Convoy driver card displaying callsign, role badge, speaking waveform status, and distance from lead (`+140m`).
4. **`LiveIndicator`:** Pulsing emerald radar beacon badge with "LIVE CONVOY" telemetry tag.
5. **`DistanceDisplay`:** Tabular numeric distance meter with direction arrow (`ahead` / `behind` convoy gap).
6. **`SpeedDisplay`:** Tabular numeric speed meter with unit toggle and animated speed limit warning badge.
7. **`VehicleAvatar`:** Vehicle class glyph (Car, Motorcycle, SUV, Truck, Lead) with driver-assigned accent color ring.
8. **`RadioButton`:** Tactile automotive voice channel selector (`CH 01 Lead`, `CH 02 Tail`, etc.) with active driver count.
9. **`PTTButtonVisual`:** Prominent `72px+` thumb-friendly Push-To-Talk button with resting, pressing, transmitting states, and sound wave echo rings.
10. **`SectionHeader`:** Automotive HUD-style header with emerald pulse indicator, title, subtitle, and action slot.

---

## 7. Developer Verification Showcase

The complete component inventory is rendered and testable at:
```
/dev/design-system
```
Accessible only in development for visual regression testing and responsive quality checks across all viewport sizes.
