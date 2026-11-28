"use client";

import * as React from "react";
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Input,
  PasswordInput,
  SearchInput,
  Label,
  Textarea,
  FormHelper,
  Select,
  Checkbox,
  Switch,
  Badge,
  StatusIndicator,
  Alert,
  AlertTitle,
  AlertDescription,
  Toast,
  Tooltip,
  Spinner,
  Skeleton,
  EmptyState,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Breadcrumb,
  PageHeader,
  MobileBottomNav,
  MobileBottomNavItem,
  Avatar,
  AvatarFallback,
  AvatarGroup,
  MemberStatusBadge,
  SectionContainer,
} from "@/components/ui";

import {
  VayroLogo,
  ConnectionIndicator,
  MemberStatus,
  LiveIndicator,
  DistanceDisplay,
  SpeedDisplay,
  VehicleAvatar,
  RadioButton,
  PTTButtonVisual,
  PTTState,
  SectionHeader,
} from "@/components/shared";

import {
  Compass,
  Radio,
  MapPin,
  Users,
  Settings,
  Sparkles,
  Layers,
  Type,
  LayoutGrid,
} from "lucide-react";

export default function DesignSystemShowcasePage() {
  const [activeTab, setActiveTab] = React.useState("brand");
  const [activeBottomNav, setActiveBottomNav] = React.useState("radar");
  const [pttState, setPttState] = React.useState<PTTState>("idle");
  const [activeChannel, setActiveChannel] = React.useState("ch-1");
  const [checkboxState, setCheckboxState] = React.useState(true);
  const [switchState, setSwitchState] = React.useState(true);
  const [searchValue, setSearchValue] = React.useState("Alpha Lead");
  const [showToast, setShowToast] = React.useState(true);

  const radioChannels = [
    { id: "ch-1", channelNumber: "01", name: "Lead & Convoy", activeDrivers: 8 },
    { id: "ch-2", channelNumber: "02", name: "Rear & Tail Guard", activeDrivers: 3 },
    { id: "ch-3", channelNumber: "03", name: "General Crew Chat", activeDrivers: 14 },
    { id: "ch-4", channelNumber: "04", name: "Emergency Broadcast", activeDrivers: 24 },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground pb-24 md:pb-12">
      {/* Top Mobile-First HUD Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface-elevated/90 backdrop-blur-md px-4 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <VayroLogo variant="compact" size="sm" />
            <span className="hidden sm:inline-block text-xs font-mono font-semibold text-muted-foreground border-l border-border pl-2">
              DESIGN SYSTEM v0.2.0
            </span>
          </div>
          <div className="flex items-center gap-2">
            <LiveIndicator label="DEV SHOWCASE" />
            <ConnectionIndicator signalStrength={4} pingMs={24} gpsStatus="locked" compact />
          </div>
        </div>
      </header>

      {/* Main Container */}
      <SectionContainer className="py-6 space-y-8">
        {/* Showcase Banner Header */}
        <PageHeader
          title="VAYRO Design System"
          subtitle="Production-grade automotive technology UI primitives, mobile-first touch components, and visual tokens."
          badge={<Badge variant="default">Phase 02 UI Foundation</Badge>}
        />

        {/* Segmented Showcase Tab Navigation */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="w-full flex justify-start overflow-x-auto pb-1">
            <TabsTrigger value="brand" icon={<Sparkles className="h-3.5 w-3.5" />}>
              Brand & Tokens
            </TabsTrigger>
            <TabsTrigger value="typography" icon={<Type className="h-3.5 w-3.5" />}>
              Typography
            </TabsTrigger>
            <TabsTrigger value="buttons" icon={<LayoutGrid className="h-3.5 w-3.5" />}>
              Buttons & Inputs
            </TabsTrigger>
            <TabsTrigger value="surfaces" icon={<Layers className="h-3.5 w-3.5" />}>
              Surfaces & Feedback
            </TabsTrigger>
            <TabsTrigger value="navigation" icon={<Compass className="h-3.5 w-3.5" />}>
              Navigation & Identity
            </TabsTrigger>
            <TabsTrigger value="specialized" icon={<Radio className="h-3.5 w-3.5" />}>
              Specialized VAYRO
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Brand & Colors */}
          <TabsContent value="brand" className="space-y-8 pt-4">
            <SectionHeader
              title="Official Brand Treatment"
              subtitle="Distinctive, geometric wordmark and confident typography"
            />
            <Card className="p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-end">
                <div className="p-4 rounded-[var(--radius)] border border-border bg-surface flex flex-col gap-2">
                  <span className="text-[10px] font-mono font-bold text-muted-foreground uppercase">
                    Full Logo — Extra Large
                  </span>
                  <VayroLogo variant="full" size="xl" />
                </div>
                <div className="p-4 rounded-[var(--radius)] border border-border bg-surface flex flex-col gap-2">
                  <span className="text-[10px] font-mono font-bold text-muted-foreground uppercase">
                    Full Logo — Large
                  </span>
                  <VayroLogo variant="full" size="lg" />
                </div>
                <div className="p-4 rounded-[var(--radius)] border border-border bg-surface flex flex-col gap-2">
                  <span className="text-[10px] font-mono font-bold text-muted-foreground uppercase">
                    Full Logo — Medium
                  </span>
                  <VayroLogo variant="full" size="md" />
                </div>
                <div className="p-4 rounded-[var(--radius)] border border-border bg-surface flex flex-col gap-2">
                  <span className="text-[10px] font-mono font-bold text-muted-foreground uppercase">
                    Compact Wordmark — Small
                  </span>
                  <VayroLogo variant="compact" size="sm" />
                </div>
              </div>
            </Card>

            <SectionHeader
              title="Official Color Palette & Elevation"
              subtitle="Dark automotive hierarchy, high-contrast text, and single-purpose emerald action glow"
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {[
                { name: "Main Background", hex: "#0B1219", varName: "--background", usage: "Base canvas" },
                { name: "Secondary Background", hex: "#111C27", varName: "--surface", usage: "Dock & HUD" },
                { name: "Card Surface", hex: "#1B2936", varName: "--surface-elevated", usage: "Cards & Modals" },
                { name: "Border Subtle", hex: "#293B4B", varName: "--border", usage: "Framing & Dividers" },
                { name: "Primary Accent", hex: "#36C995", varName: "--primary", usage: "Convoy pulse & Action" },
                { name: "Primary Text", hex: "#E5EDF4", varName: "--foreground", usage: "Glanceable metrics" },
                { name: "Secondary Text", hex: "#91A2B2", varName: "--muted-foreground", usage: "Labels & Metadata" },
                { name: "Warning / Gap", hex: "#F0B65B", varName: "--warning", usage: "Separation alert" },
                { name: "Danger / SOS", hex: "#EF6868", varName: "--destructive", usage: "Emergency status" },
                { name: "Info / Satellite", hex: "#70A9E8", varName: "--info", usage: "GPS & Lock status" },
              ].map((c) => (
                <div
                  key={c.name}
                  className="flex flex-col p-3 rounded-[var(--radius)] border border-border bg-card shadow-sm"
                >
                  <div
                    className="h-12 w-full rounded-[var(--radius-sm)] mb-2 border border-border/40"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span className="text-xs font-bold text-foreground truncate">{c.name}</span>
                  <span className="text-[11px] font-mono font-semibold text-muted-foreground">
                    {c.hex}
                  </span>
                  <span className="text-[10px] text-muted-foreground mt-1 truncate">{c.usage}</span>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* TAB 2: Typography & Spacing */}
          <TabsContent value="typography" className="space-y-8 pt-4">
            <SectionHeader
              title="Typography Scale (Inter & Tabular Numerics)"
              subtitle="Optimized for instant readability under movement and varying lighting conditions"
            />
            <Card>
              <CardContent className="p-6 space-y-6">
                <div className="border-b border-border/60 pb-4">
                  <span className="text-[10px] font-mono text-muted-foreground uppercase block mb-1">
                    Display Heading — 36px / ExtraBold
                  </span>
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                    MOVE AS ONE.
                  </h1>
                </div>

                <div className="border-b border-border/60 pb-4">
                  <span className="text-[10px] font-mono text-muted-foreground uppercase block mb-1">
                    Heading 1 — 28px / Bold
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                    Convoy Telemetry Active
                  </h2>
                </div>

                <div className="border-b border-border/60 pb-4">
                  <span className="text-[10px] font-mono text-muted-foreground uppercase block mb-1">
                    Heading 2 — 22px / Bold
                  </span>
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    Mountain Route Stage 03
                  </h3>
                </div>

                <div className="border-b border-border/60 pb-4">
                  <span className="text-[10px] font-mono text-muted-foreground uppercase block mb-1">
                    Heading 3 — 18px / SemiBold
                  </span>
                  <h4 className="text-lg font-semibold tracking-tight text-foreground">
                    12 Active Vehicles in Formation
                  </h4>
                </div>

                <div className="border-b border-border/60 pb-4">
                  <span className="text-[10px] font-mono text-muted-foreground uppercase block mb-1">
                    Body Text — 14px / Regular
                  </span>
                  <p className="text-sm text-foreground max-w-2xl leading-relaxed">
                    VAYRO delivers real-time group driving coordination with instant voice
                    communication, dynamic convoy separation tracking, and private guest travel rooms.
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-mono text-muted-foreground uppercase block mb-1">
                    Tabular Numerics for Distance & Speed Telemetry
                  </span>
                  <div className="flex flex-wrap gap-6 font-mono tabular-nums text-foreground">
                    <div>
                      <span className="text-2xl font-black text-primary">128.4</span>
                      <span className="text-xs text-muted-foreground ml-1">KM/H</span>
                    </div>
                    <div>
                      <span className="text-2xl font-black text-foreground">+240</span>
                      <span className="text-xs text-muted-foreground ml-1">METERS</span>
                    </div>
                    <div>
                      <span className="text-2xl font-black text-warning">01:42:18</span>
                      <span className="text-xs text-muted-foreground ml-1">ELAPSED</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <SectionHeader
              title="Touch Targets & Spacing System"
              subtitle="4px incremental spacing scale and 44–48px tactile touch zones"
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-[var(--radius)] border border-border bg-card text-center">
                <span className="text-2xl font-mono font-bold text-primary">44px</span>
                <span className="block text-xs font-semibold text-foreground mt-1">Min Touch Target</span>
                <span className="text-[10px] text-muted-foreground">Standard buttons & inputs</span>
              </div>
              <div className="p-4 rounded-[var(--radius)] border border-border bg-card text-center">
                <span className="text-2xl font-mono font-bold text-primary">48px</span>
                <span className="block text-xs font-semibold text-foreground mt-1">Automotive Primary</span>
                <span className="text-[10px] text-muted-foreground">Thumb-friendly action controls</span>
              </div>
              <div className="p-4 rounded-[var(--radius)] border border-border bg-card text-center">
                <span className="text-2xl font-mono font-bold text-primary">72px+</span>
                <span className="block text-xs font-semibold text-foreground mt-1">PTT Push Zone</span>
                <span className="text-[10px] text-muted-foreground">Tactile voice transmission button</span>
              </div>
              <div className="p-4 rounded-[var(--radius)] border border-border bg-card text-center">
                <span className="text-2xl font-mono font-bold text-primary">12–16px</span>
                <span className="block text-xs font-semibold text-foreground mt-1">Card Curvature</span>
                <span className="text-[10px] text-muted-foreground">Consistent automotive radii</span>
              </div>
            </div>
          </TabsContent>

          {/* TAB 3: Buttons & Inputs */}
          <TabsContent value="buttons" className="space-y-8 pt-4">
            <SectionHeader
              title="Button Component Variants"
              subtitle="High-contrast surfaces, tactile active states, loading and icon support"
            />
            <Card>
              <CardContent className="p-6 space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-3">
                    Style Variants
                  </span>
                  <div className="flex flex-wrap gap-3">
                    <Button variant="default">Primary Action</Button>
                    <Button variant="secondary">Secondary Surface</Button>
                    <Button variant="outline">Outline Frame</Button>
                    <Button variant="ghost">Ghost Trigger</Button>
                    <Button variant="glass">Glass Surface</Button>
                    <Button variant="destructive">Emergency SOS</Button>
                  </div>
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-3">
                    Mobile Touch Sizes
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button size="sm">Small (36px)</Button>
                    <Button size="default">Default Touch (44px)</Button>
                    <Button size="lg">Automotive Large (48px)</Button>
                    <Button size="xl">Primary Drive (56px)</Button>
                  </div>
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-3">
                    States & Icons
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button loading>Connecting...</Button>
                    <Button leftIcon={<Compass className="h-4 w-4" />}>Navigate</Button>
                    <Button rightIcon={<Radio className="h-4 w-4" />}>Join Voice</Button>
                    <Button disabled>Disabled Action</Button>
                    <Button size="icon" aria-label="Settings">
                      <Settings className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <SectionHeader
              title="Form Input Primitives"
              subtitle="Dark automotive inputs with clear focus rings, icons, and validation support"
            />
            <Card>
              <CardContent className="p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="callsign" required>
                      Driver Callsign
                    </Label>
                    <Input
                      id="callsign"
                      placeholder="e.g. Ghost Rider"
                      className="mt-1.5"
                    />
                    <FormHelper type="info">Visible to all convoy members.</FormHelper>
                  </div>

                  <div>
                    <Label htmlFor="search-crew">Search Convoy Member</Label>
                    <SearchInput
                      id="search-crew"
                      value={searchValue}
                      onChange={(e) => setSearchValue(e.target.value)}
                      onClear={() => setSearchValue("")}
                      className="mt-1.5"
                    />
                    <FormHelper type="success">Active search filter applied.</FormHelper>
                  </div>

                  <div>
                    <Label htmlFor="room-pass">Private Room Key</Label>
                    <PasswordInput
                      id="room-pass"
                      defaultValue="secret convoy 2026"
                      className="mt-1.5"
                    />
                    <FormHelper type="warning">Key required to enter private convoy.</FormHelper>
                  </div>

                  <div>
                    <Label htmlFor="vehicle-select">Select Vehicle Class</Label>
                    <Select
                      id="vehicle-select"
                      className="mt-1.5"
                      options={[
                        { label: "Sport Coupe / Sedan", value: "car" },
                        { label: "Sportbike / Cruiser", value: "motorcycle" },
                        { label: "SUV / All-Terrain", value: "suv" },
                        { label: "Lead Vehicle Transponder", value: "lead" },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="notes">Convoy Route Note</Label>
                  <Textarea
                    id="notes"
                    placeholder="Enter waypoint advisory, road hazards, or fuel stop instructions..."
                    className="mt-1.5"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-6 pt-2">
                  <Checkbox
                    id="gps-share"
                    label="Share Live High-Accuracy Telemetry"
                    description="Broadcast coordinates to convoy map every 2.5 seconds."
                    checked={checkboxState}
                    onCheckedChange={setCheckboxState}
                  />

                  <Switch
                    label="Audio Squelch Suppression"
                    description="Filter out ambient wind and engine exhaust noise."
                    checked={switchState}
                    onCheckedChange={setSwitchState}
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Surfaces & Feedback */}
          <TabsContent value="surfaces" className="space-y-8 pt-4">
            <SectionHeader
              title="Surface & Card Containers"
              subtitle="Standard, elevated, interactive, and glassmorphic layers"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card variant="default">
                <CardHeader>
                  <CardTitle className="text-base">Standard Surface</CardTitle>
                  <CardDescription>Default card container with subtle border.</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Used for basic info panels and roster tiles.
                </CardContent>
              </Card>

              <Card variant="elevated">
                <CardHeader>
                  <CardTitle className="text-base">Elevated Surface</CardTitle>
                  <CardDescription>Elevated surface with deeper shadow.</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Used for active telemetry docks and modals.
                </CardContent>
              </Card>

              <Card variant="interactive">
                <CardHeader>
                  <CardTitle className="text-base">Interactive Card</CardTitle>
                  <CardDescription>Hover and active tactile press effects.</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Used for clickable rooms and convoy stages.
                </CardContent>
              </Card>

              <Card variant="glass">
                <CardHeader>
                  <CardTitle className="text-base">Glassmorphism</CardTitle>
                  <CardDescription>Backdrop blur and semi-transparency.</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Used over maps and floating quick controls.
                </CardContent>
              </Card>
            </div>

            <SectionHeader
              title="Feedback, Badges & Status Indicators"
              subtitle="Glanceable alerts, status beacons, and skeleton loaders"
            />
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant="default" dot>
                  Convoy Active
                </Badge>
                <Badge variant="secondary">Waypoint 04</Badge>
                <Badge variant="outline">Tail Guard</Badge>
                <Badge variant="success" dot>
                  Online (12)
                </Badge>
                <Badge variant="warning" dot>
                  Gap Separated
                </Badge>
                <Badge variant="destructive" dot>
                  SOS Alert
                </Badge>
                <Badge variant="info">GPS Locked</Badge>
                <Badge variant="glass">HUD Overlay</Badge>
              </div>

              <div className="flex flex-wrap items-center gap-6 p-4 rounded-[var(--radius)] border border-border bg-card">
                <StatusIndicator status="online" pulse label="Lead Online" />
                <StatusIndicator status="warning" pulse label="Separated" />
                <StatusIndicator status="danger" pulse label="SOS Active" />
                <StatusIndicator status="info" label="GPS Telemetry" />
                <StatusIndicator status="offline" label="Offline" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Alert variant="warning">
                  <AlertTitle>Convoy Gap Warning</AlertTitle>
                  <AlertDescription>
                    Tail vehicle is currently 850 meters behind the pack. Consider slowing the pace.
                  </AlertDescription>
                </Alert>

                <Alert variant="info">
                  <AlertTitle>Telemetry Stream Established</AlertTitle>
                  <AlertDescription>
                    Connected to room #VY-8924 with 4 convoy members transmitting.
                  </AlertDescription>
                </Alert>
              </div>

              {/* Toast & Tooltip & Skeleton & Spinner */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-start">
                {showToast && (
                  <Toast
                    type="success"
                    title="Room Created"
                    description="Convoy code VY-9021 ready to share."
                    onClose={() => setShowToast(false)}
                  />
                )}

                <div className="p-4 rounded-[var(--radius)] border border-border bg-card flex flex-col items-center justify-center gap-3">
                  <span className="text-xs font-bold text-muted-foreground uppercase">
                    Tooltip Test
                  </span>
                  <Tooltip content="Live Push-to-Talk active on Channel 01">
                    <Button variant="outline" size="sm">
                      Hover / Focus for Tooltip
                    </Button>
                  </Tooltip>
                </div>

                <div className="p-4 rounded-[var(--radius)] border border-border bg-card flex flex-col items-center justify-center gap-3">
                  <span className="text-xs font-bold text-muted-foreground uppercase">
                    Radar Spinner
                  </span>
                  <Spinner size="lg" label="Locking GPS" />
                </div>

                <div className="p-4 rounded-[var(--radius)] border border-border bg-card space-y-2">
                  <span className="text-xs font-bold text-muted-foreground uppercase block">
                    Skeleton Placeholder
                  </span>
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>

              {/* Empty State */}
              <EmptyState
                icon={<MapPin className="h-6 w-6" />}
                title="No Active Convoy Rooms"
                description="Create a new room or enter a 6-character code to link with your crew."
                action={<Button size="sm">Create Convoy Room</Button>}
              />
            </div>
          </TabsContent>

          {/* TAB 5: Navigation & Identity */}
          <TabsContent value="navigation" className="space-y-8 pt-4">
            <SectionHeader
              title="Identity & Driver Avatars"
              subtitle="Driver callsigns, vehicle badges, and overlapping convoy group presence"
            />
            <Card>
              <CardContent className="p-6 space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-3">
                    Avatar Sizes & Presence Dots
                  </span>
                  <div className="flex flex-wrap items-center gap-4">
                    <Avatar size="sm" online>
                      <AvatarFallback>AL</AvatarFallback>
                    </Avatar>
                    <Avatar size="default" online>
                      <AvatarFallback>GR</AvatarFallback>
                    </Avatar>
                    <Avatar size="lg" online>
                      <AvatarFallback>NV</AvatarFallback>
                    </Avatar>
                    <Avatar size="xl" online={false}>
                      <AvatarFallback>TG</AvatarFallback>
                    </Avatar>
                  </div>
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-3">
                    Convoy Avatar Group (+Overflow)
                  </span>
                  <AvatarGroup max={4} total={12}>
                    <Avatar online>
                      <AvatarFallback className="text-primary">L1</AvatarFallback>
                    </Avatar>
                    <Avatar online>
                      <AvatarFallback>D2</AvatarFallback>
                    </Avatar>
                    <Avatar online>
                      <AvatarFallback>D3</AvatarFallback>
                    </Avatar>
                    <Avatar online={false}>
                      <AvatarFallback>D4</AvatarFallback>
                    </Avatar>
                  </AvatarGroup>
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-3">
                    Member Role Badges
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <MemberStatusBadge role="lead" />
                    <MemberStatusBadge role="tail" />
                    <MemberStatusBadge role="member" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <SectionHeader
              title="Navigation Primitives"
              subtitle="Breadcrumbs, page headers, and mobile thumb bottom navigation"
            />
            <Card>
              <CardContent className="p-6 space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-2">
                    Breadcrumb Navigation
                  </span>
                  <Breadcrumb
                    items={[
                      { label: "Dashboard", href: "#" },
                      { label: "Pacific Highway Convoy", href: "#" },
                      { label: "Live Telemetry", active: true },
                    ]}
                  />
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-2">
                    Mobile Bottom Nav Simulation (Fixed at bottom on mobile)
                  </span>
                  <div className="p-2 rounded-[var(--radius)] border border-border bg-surface-elevated max-w-md">
                    <div className="flex items-center justify-around">
                      <MobileBottomNavItem
                        icon={<Compass />}
                        label="Radar"
                        active={activeBottomNav === "radar"}
                        onClick={() => setActiveBottomNav("radar")}
                      />
                      <MobileBottomNavItem
                        icon={<Users />}
                        label="Crew"
                        badgeCount={8}
                        active={activeBottomNav === "crew"}
                        onClick={() => setActiveBottomNav("crew")}
                      />
                      <MobileBottomNavItem
                        icon={<Radio />}
                        label="PTT Voice"
                        active={activeBottomNav === "voice"}
                        onClick={() => setActiveBottomNav("voice")}
                      />
                      <MobileBottomNavItem
                        icon={<Settings />}
                        label="Settings"
                        active={activeBottomNav === "settings"}
                        onClick={() => setActiveBottomNav("settings")}
                      />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 6: Specialized VAYRO Components */}
          <TabsContent value="specialized" className="space-y-8 pt-4">
            <SectionHeader
              title="Specialized VAYRO Automotive Primitives"
              subtitle="Visual foundations for voice, GPS gap calculations, vehicle avatars, and radio channels"
            />

            {/* PTT Visual & Radio Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <Card className="p-6 flex flex-col items-center justify-center">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">
                  Push-To-Talk Visual Primitive
                </span>
                <PTTButtonVisual
                  state={pttState}
                  onMouseDown={() => setPttState("transmitting")}
                  onMouseUp={() => setPttState("idle")}
                  onTouchStart={() => setPttState("transmitting")}
                  onTouchEnd={() => setPttState("idle")}
                />
                <div className="flex items-center gap-2 mt-4">
                  <Button
                    size="sm"
                    variant={pttState === "idle" ? "secondary" : "outline"}
                    onClick={() => setPttState("idle")}
                  >
                    Resting
                  </Button>
                  <Button
                    size="sm"
                    variant={pttState === "transmitting" ? "default" : "outline"}
                    onClick={() =>
                      setPttState(pttState === "transmitting" ? "idle" : "transmitting")
                    }
                  >
                    Toggle Transmit
                  </Button>
                </div>
              </Card>

              <Card className="p-6">
                <RadioButton
                  channels={radioChannels}
                  activeChannelId={activeChannel}
                  onSelectChannel={setActiveChannel}
                />
              </Card>
            </div>

            {/* Telemetry Displays: Speed, Distance, Member Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <SpeedDisplay speed={118} unit="km/h" limit={120} label="Convoy Speed" />
              <SpeedDisplay speed={134} unit="km/h" limit={120} label="Tail Speed (Catching Up)" />
              <DistanceDisplay
                value="2.4"
                unit="km"
                delta={{ value: "140m", direction: "behind" }}
                label="Distance to Lead"
              />
            </div>

            {/* Vehicle Avatars & Crew Member Status Tiles */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="p-4 space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                  Vehicle Class Avatars
                </span>
                <div className="flex flex-wrap gap-3">
                  <VehicleAvatar type="lead" accentColor="#36C995" />
                  <VehicleAvatar type="car" accentColor="#70A9E8" initials="GT" />
                  <VehicleAvatar type="motorcycle" accentColor="#F0B65B" />
                  <VehicleAvatar type="truck" accentColor="#EF6868" initials="S1" />
                </div>
              </Card>

              <div className="space-y-3">
                <MemberStatus
                  callsign="Apex Leader"
                  role="lead"
                  isOnline
                  isSpeaking={pttState === "transmitting"}
                  distanceDelta="0m"
                  avatarNode={<VehicleAvatar type="lead" accentColor="#36C995" size="sm" />}
                />
                <MemberStatus
                  callsign="Ghost Tail"
                  role="tail"
                  isOnline
                  distanceDelta="+180m"
                  avatarNode={<VehicleAvatar type="car" accentColor="#F0B65B" size="sm" />}
                />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </SectionContainer>

      {/* Floating Mobile Bottom Nav on small screens */}
      <MobileBottomNav>
        <MobileBottomNavItem
          icon={<Compass />}
          label="Radar"
          active={activeBottomNav === "radar"}
          onClick={() => setActiveBottomNav("radar")}
        />
        <MobileBottomNavItem
          icon={<Users />}
          label="Crew"
          badgeCount={8}
          active={activeBottomNav === "crew"}
          onClick={() => setActiveBottomNav("crew")}
        />
        <MobileBottomNavItem
          icon={<Radio />}
          label="PTT Voice"
          active={activeBottomNav === "voice"}
          onClick={() => setActiveBottomNav("voice")}
        />
        <MobileBottomNavItem
          icon={<Settings />}
          label="Settings"
          active={activeBottomNav === "settings"}
          onClick={() => setActiveBottomNav("settings")}
        />
      </MobileBottomNav>
    </div>
  );
}
