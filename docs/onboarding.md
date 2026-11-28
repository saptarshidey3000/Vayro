# VAYRO — Guest Onboarding & Welcome Experience Specification

> **Phase 03 Documentation**  
> **Tagline:** MOVE AS ONE.  
> **Product Vision:** Real-time group driving and convoy coordination Progressive Web Application.

---

## 1. Overview & Product Philosophy

VAYRO is engineered around **zero-friction guest access**. Convoy drivers and motorcycle groups gathering at fuel stations or highway trailheads cannot be delayed by traditional mandatory account registration, email confirmation links, or password setup.

Drivers must be able to open the PWA, set a callsign, pick their vehicle type, and immediately create or join a convoy room.

```
┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
│                 │  Tap  │                 │ Save  │                 │
│  Welcome Screen ├──────►│ Guest Onboard   ├──────►│  Room Creation  │
│       (/)       │       │  (/onboarding)  │       │ or Join (Ph 04) │
└─────────────────┘       └─────────────────┘       └─────────────────┘
```

---

## 2. Welcome Page Structure (`/`)

The welcome page acts as the premium gateway to VAYRO:

1. **Header HUD Bar:**
   - Compact `VayroLogo` with live beacon.
   - Live telemetry status pill (`NETWORK READY`).
   - Profile badge showing the active callsign if already onboarded.
2. **Hero Section:**
   - Display typography: **MOVE AS ONE.**
   - Supporting tagline: *Your crew. Your journey. Your connection.*
   - Contextual description explaining real-time convoy telemetry and group awareness.
3. **Automotive Radar Visual (`ConvoyRadarVisual`):**
   - 100% SVG and CSS-driven circular radar HUD display.
   - Concentric distance rings (`300m`, `800m`, `1.5km`) and cardinal crosshairs.
   - Real-time animated rotating sweep line.
   - 3 convoy nodes: Lead vehicle (Apex Lead, emerald chevron), Member 02 (Viper 02, blue), Tail Guard (amber, separation indicator).
   - Bottom telemetry HUD chip: `PACE: 112 KM/H • PTT CH 01 ACTIVE`.
4. **Primary Actions:**
   - **`CREATE A ROOM`:** Primary CTA (Button `size="xl"`, 56px touch height), navigates to `/onboarding?intent=create`.
   - **`JOIN A ROOM`:** Secondary CTA (Button `size="xl"`, variant `outline`), navigates to `/onboarding?intent=join`.
   - Guest footnote: "Instant guest access. No password, sign-up, or app store required."
5. **Feature Highlights:**
   - **LIVE TRACKING:** Real-time convoy radar, distance-to-lead calculations, and separation alerts.
   - **CREW RADIO:** Ultra low-latency Push-to-Talk voice channels right in the mobile browser.
   - **ONE CONVOY:** Automated convoy roles: Lead Navigator, Tail Guard, and synchronized roster.
6. **Footer:**
   - VAYRO identity mark, copyright, and developer link to `/dev/design-system`.

---

## 3. Guest Onboarding Flow (`/onboarding`)

### 3.1 Route & Parameters
- **Path:** `/onboarding`
- **Query Parameter:** `?intent=create` or `?intent=join`
- Handled via `React.Suspense` to preserve Next.js App Router static prerendering performance.

### 3.2 Form Fields & Validation
1. **Driver Callsign / Display Name (Required):**
   - Type: text input.
   - Limits: 2 to 24 characters.
   - Sanitization: Trims leading and trailing whitespace.
   - Rejection: Empty strings, pure whitespace, or single-character inputs.
   - Inline feedback: Real-time length counter (`X/24`) and contextual `FormHelper` alerts.
2. **Vehicle Class (Required):**
   - Options:
     - `car`: Car / Coupe / SUV (Sedan, 4x4, sports car, or wagon)
     - `motorcycle`: Motorcycle / Scooter (Sportbike, cruiser, adventure)
     - `other`: Support Vehicle / Other (Chase van, pickup truck, camper)
   - Visual: Custom tactile cards with Lucide icons, emerald border highlight, and checkmark badge.
3. **Vehicle Name or Label (Optional):**
   - Example: *"Black Mustang"*, *"Tiger 900"*, *"Lead Chase"*.
   - Purpose: Distinguishes multiple identical vehicle types in the convoy list.

### 3.3 Permission Isolation
- **Strict Rule:** **No location or microphone permissions are requested during onboarding.**
- Geolocation and WebRTC microphone access are requested contextually only when entering an active room (Phase 06 & 08).

---

## 4. Guest Profile Data Structure & Storage Abstraction

```typescript
export interface GuestProfile {
  displayName: string;     // e.g. "Apex Lead"
  callsign: string;        // Matches displayName
  vehicleType: "car" | "motorcycle" | "other";
  vehicleLabel?: string;   // e.g. "Black Mustang"
  avatarColor?: string;    // e.g. "#36C995"
  createdAt: number;       // Epoch timestamp
}
```

### 4.1 Storage Abstraction (`src/lib/storage/guest-storage.ts`)
- Client storage is cleanly encapsulated behind `guestStorage`:
  - `getProfile(): GuestProfile | null`
  - `saveProfile(profile: GuestProfile): boolean`
  - `clearProfile(): void`
  - `hasProfile(): boolean`
- Utilizes `localStorage` under key `vayro-guest-session`.
- Architectural Isolation: The rest of the application interacts with `useGuestStore` rather than directly reading/writing `localStorage`. This guarantees seamless replacement with Supabase anonymous sessions in Phase 05 without rewriting UI components.

---

## 5. Integration Points for Phase 04 (Room Creation & Joining)

In Phase 04, the onboarding completion state will seamlessly route to:
1. **`intent === "create"`:**
   - Calls room creation service to generate a cryptographically random 6-character room code (e.g., `VY-8924`).
   - Assigns role `lead` to the creator.
   - Transitions to the Convoy Lobby screen (`/room/[code]`).
2. **`intent === "join"`:**
   - Navigates to Room Code Entry screen (`/join`).
   - Validates the 6-character code against Supabase / memory.
   - Transitions to Convoy Lobby with role `member`.
