/* Types of the display's shared modules, for the type check (npm run check:types).
 * The display is plain JavaScript: each file in js/ attaches one object to `window`, and the others
 * read it from there. These declarations describe those objects; TypeScript checks both the files
 * that build them (they must match) and the files that use them. Nothing here is loaded at runtime. */

/* ---------------- shared value types ---------------- */
type Level = 'yellow' | 'red';
type FeedState = 'wait' | 'ok' | 'err' | 'stale';
/** A feed's light on the systems screen: a FeedState, or 'off' when feeds are disabled in the configuration. */
type FeedStatus = FeedState | 'off';
interface Vec3 { x: number; y: number; z: number }
interface AltAz { alt: number; az: number }
interface Equatorial { ra: number; dec: number }

/* ---------------- Astro (js/astro.js): offline ephemeris ---------------- */
interface SunState extends Equatorial, AltAz { lon: number; r: number }
interface MoonState extends Equatorial, AltAz {
  lon: number; lat: number; rEarth: number; distKm: number; altTopo: number; parallax: number;
}
interface SnapshotSun extends SunState { name: 'SOL'; altApp: number }
interface SnapshotMoon extends MoonState {
  name: 'LUNA'; altApp: number; elongation: number; illum: number; waxing: boolean;
  phaseAngleDeg: number; age: number; phaseName: string;
}
interface PlanetInfo { id: string; name: string; color: string; mag: (r: number, R: number, FV: number) => number }
interface SnapshotPlanet extends Equatorial, AltAz {
  id: string; name: string; color: string; dist: number; helioDist: number; altApp: number;
  mag: number; elongation: number; lightMin: number;
}
interface Snapshot {
  date: Date; jd: number; lst: number; gmst: number; obliquity: number;
  sun: SnapshotSun; moon: SnapshotMoon; planets: SnapshotPlanet[];
}
interface RiseSet {
  sunrise: Date | null; sunset: Date | null; civilDawn: Date | null; civilDusk: Date | null;
  astroDawn: Date | null; astroDusk: Date | null; moonrise: Date | null; moonset: Date | null;
}
interface HelioPosition extends Vec3 { r: number; lon: number; lat: number }
interface OrbitElements { N: number; i: number; w: number; a: number; e: number; M: number }
interface SkyEvent { t: Date; kind: string; body: string; title: string; detail: string }
interface AstroApi {
  helioXYZ(id: string, date: Date): HelioPosition;
  orbitElements(id: string, date: Date): OrbitElements;
  orbitPoints(id: string, date: Date, n: number): Vec3[];
  upcomingEvents(from: Date, days?: number): SkyEvent[];
  snapshot(date: Date, lat: number, lon: number): Snapshot;
  sunState(date: Date, lat: number, lon: number): SunState;
  moonState(date: Date, lat: number, lon: number): MoonState;
  altAz(ra: number, dec: number, lst: number, lat: number): AltAz;
  riseSetEvents(from: Date, lat: number, lon: number, hours: number): RiseSet;
  altitudeProfile(start: Date, lat: number, lon: number, samples: number): { t: Date; sun: number; moon: number }[];
  nextLunarPhase(from: Date, target: number): Date | null;
  nextSeasonMarker(from: Date): { t: Date; name: string } | null;
  lookAngles(obsLat: number, obsLon: number, obsAltKm: number, tgtLat: number, tgtLon: number, tgtAltKm: number): AltAz & { range: number };
  eclipticPoints(date: Date, stepDeg: number): Equatorial[];
  /** Fictional stardate: 1000 per year from 0.0 on 1 Jan 1987 UTC (see README, "Stardate"). */
  stardate(date: Date): number;
  julian(date: Date): number;
  gmst(date: Date): number;
  refraction(alt: number): number;
  rev(x: number): number;
  SYNODIC: number;
  PLANETS: PlanetInfo[];
}

/* ---------------- Feeds (js/feeds.js): public data feeds ---------------- */
interface SpaceWeather {
  ok: boolean; kp?: number; kpHistory?: { t: string; kp: number }[];
  /** solar wind speed (km/s) and field (nT, GSM): NOAA's latest summary values, whole numbers */
  windSpeed?: number; bz?: number; bt?: number;
}
interface IssNow { lat: number; lon: number; altKm: number; velKmh: number; visibility: string; footprintKm: number; t: Date }
interface Weather {
  temp: number; feels: number; humidity: number; pressure: number; cloud: number; wind: number; windDir: number;
  code: number; visibility: number; cloudForecast: number[];
}
interface FluxPoint { t: Date; flux: number }
interface Flare { begin: Date | null; max: Date | null; end: Date | null; cls: string; current: string }
interface NoaaScale { scale: number; text: string }
interface NoaaScales {
  R: NoaaScale; S: NoaaScale; G: NoaaScale;
  forecast: { date: string; rMinor: number; rMajor: number; s: number; g: number }[];
}
interface SolarCycle {
  observed: { x: number; ssn: number; smooth: number }[];
  predicted: { x: number; ssn: number; hi: number; lo: number }[];
}
interface FeedsApi {
  spaceWeather(): Promise<SpaceWeather>;
  iss(): Promise<IssNow>;
  weather(lat: number, lon: number): Promise<Weather>;
  WMO: Record<number, string>;
  _rows(json: unknown): Record<string, any>[];
  _solarWind(speedJson: unknown, magJson: unknown): { windSpeed?: number; bz?: number; bt?: number };
  xrays(): Promise<{ long: FluxPoint[]; short: FluxPoint[] }>;
  protons(): Promise<FluxPoint[]>;
  flaresLatest(): Promise<Flare | null>;
  flares7d(): Promise<Flare[]>;
  scales(): Promise<NoaaScales>;
  solarCycle(): Promise<SolarCycle>;
  auroraAt(lat: number, lon: number): Promise<{ prob: number; forecast: Date | null }>;
  flareClass(flux: number): string;
}

/* ---------------- Telemetry (js/telemetry.js): local helper client + alert rules ---------------- */
interface TempSensor { chip: string; label: string; current: number; high: number | null; critical: number | null }
/** nvidia-smi values; null where the GPU reports N/A. */
interface GpuStats {
  name: string; util: number | null; mem_used: number | null; mem_total: number | null; temp: number | null;
  power: number | null; power_limit: number | null; fan: number | null; clock: number | null;
}
/** What the helper's /stats returns (see Sampler.snapshot() in helper/stellar_helper.py). */
interface Stats {
  version: number; os: string; host: string; cpu_model: string; cores_physical: number | null; cores_logical: number;
  boot_time: number; time: number; uptime: number;
  cpu: { percent: number; per_core: number[]; freq: { current: number; max: number } | null; load: number[] | null };
  memory: { total: number; used: number; percent: number; swap_total: number; swap_used: number; swap_percent: number };
  disks: { mount: string; fs: string; total: number; used: number; percent: number }[];
  io: { net_rx: number; net_tx: number; disk_read: number; disk_write: number };
  net_total: { rx: number; tx: number };
  temps: TempSensor[];
  battery: { percent: number; plugged: boolean | null } | null;
  gpus: GpuStats[];
  processes: { name: string; cpu: number; mem: number }[];
}
type TelemetryStatus = 'wait' | 'ok' | 'off' | 'file' | 'nopsutil' | 'err';
/** An alert rule ('yellow' / 'red') or a caution ('caution': near a limit, advisory only). */
interface RuleHit { id: string; msg: string; level: Level | 'caution' }
interface Evaluation {
  raised: string[]; cleared: string[]; active: string[]; raisedRules: RuleHit[]; activeRules: RuleHit[]; cautionRules: RuleHit[];
}
/** Telemetry's state (the object listeners receive). */
interface TelemetryState {
  status: TelemetryStatus; data: Stats | null; enabled: boolean; url: string; served: boolean;
  hist: { cpu: number[]; rx: number[]; tx: number[]; gpu: number[] };
  listeners: ((t: TelemetryState) => void)[]; timer: ReturnType<typeof setTimeout> | null; fails: number;
}
interface TelemetryApi extends TelemetryState {
  /** [chip, headline, hint, status dot] for the current status. */
  describe(): string[];
  HELPER_URL: string;
  start(enabled: boolean): void;
  on(fn: (t: TelemetryState) => void): void;
  cpuTemp(d: Stats | null): TempSensor | null;
  evaluate(now: number): Evaluation;
}

/* ---------------- ISSPass (js/iss-pass.js): pass prediction ---------------- */
interface Tle { line1: string; line2: string; source: string; at: number }
interface IssPass {
  aos: Date; los: Date; aosAz: number; losAz: number; maxT: Date; maxEl: number; maxAz: number; range: number;
  visible: boolean; visStart: Date | null; visEnd: Date | null; mag: number;
}
/** ISSPass's state (what refresh() resolves to). */
interface IssPassState {
  tle: Tle | null; status: FeedState; passes: IssPass[]; computedAt: number; fetchedAt: number; source: string | null;
  lat?: number; lon?: number; epoch?: Date;
}
interface IssPassApi extends IssPassState {
  refresh(lat: number, lon: number, opts?: { feeds?: boolean; force?: boolean; forceTle?: boolean }): Promise<IssPassState>;
  predict(lat: number, lon: number, from: Date, hours: number, minEl: number): IssPass[];
  epochOf(line1: string): Date;
  _inShadow(r: Vec3, sunUnit: Vec3): boolean;
}

/* ---------------- Fmt (js/bridge.js): text formatting ---------------- */
interface FmtApi {
  pad2(n: number): string;
  /** Escape text for HTML (element content or quoted attributes). */
  esc(s: unknown): string;
  h12(): boolean;
  time(d: Date | null | undefined, sec?: boolean): string;
  dayTime(d: Date | null | undefined, now: Date): string;
  dateLong(d: Date): string;
  dateShort(d: Date | null | undefined): string;
  deg(x: number, p?: number): string;
  compass(az: number): string;
  az(az: number): string;
  dur(ms: number): string;
  until(d: Date, now: Date): string;
  hours(deg: number): string;
  latlon(lat: number, lon: number): string;
  num(x: number, p?: number): string;
}

/* ---------------- OPS (js/app.js): the shell ---------------- */
interface Settings {
  name: string; lat: number; lon: number; located: boolean; clock: '24' | '12'; units: 'metric' | 'imperial';
  mode: 'calm' | 'busy'; dim: 'auto' | 'off' | 'on'; feeds: boolean; rotate: number; helper: boolean; power: 'normal' | 'low'; wake: boolean;
}
interface RealAlert { id: string; msg: string; level: Level; at?: number; cleared?: number | null }
interface OpsState {
  alertLevel: 'green' | Level; /** the simulated busy-mode alerts alone */ simulatedAlert: 'green' | Level;
  manualAlert: 'green' | Level; wakeState: string;
  feedStatus: { swpc: FeedStatus; iss: FeedStatus; met: FeedStatus }; feedAt: Record<string, number>;
  lastKp: number; solarAdvisory: { until: number; [k: string]: any } | null; realAdvisories: string[];
  realActive: RealAlert[]; realCautions: RuleHit[]; realHistory: RealAlert[]; latestFlare: Flare | null; flareAt: number; bootAt: number;
}
interface OpsApi {
  settings: Settings;
  log(cat: string, msg: string, fiction?: boolean, color?: string): void;
  toast(msg: string): void;
  now(): Date;
  rotateRemaining(): number | null;
  version: string;
  /** The system's "reduce motion" setting, read live. */
  reducedMotion(): boolean;
  state(): OpsState;
}

/* ---------------- screens and the rest (loosely typed: mostly used inside their own files) ---------------- */
/** A screen. app.js calls frame() while it is shown, and the other hooks when the module has them. */
interface ScreenModule {
  frame(now: number): void; init?(): void; show?(): void; hide?(): void; setMode?(mode: string): void; resize?(): void;
  state?: any; [extra: string]: any;
}
interface StarEntry { name: string; ra: number; dec: number; mag: number }

declare var Astro: AstroApi;
declare var Feeds: FeedsApi;
declare var Telemetry: TelemetryApi;
declare var ISSPass: IssPassApi;
/** js/settings.js: checks the settings saved in localStorage. */
interface StoredSettingsApi {
  /** Saved settings with every unknown, wrongly typed or out-of-range value replaced by its default. */
  clean(raw: unknown, defaults: Settings): Settings;
  /** Allowed values of the settings that choose between fixed options. */
  CHOICES: { clock: string[]; units: string[]; mode: string[]; dim: string[]; power: string[] };
}
declare var StoredSettings: StoredSettingsApi;
declare var Fmt: FmtApi;
declare var OPS: OpsApi;
declare var Bridge: ScreenModule;
declare var Cartography: ScreenModule;
declare var Engineering: ScreenModule;
declare var Sensors: ScreenModule;
declare var Schematic: ScreenModule;
declare var Comms: ScreenModule;
declare var Space: any;
declare var DSN: any;
declare var STARS: StarEntry[];
declare var STAR_LINES: [string, string][];
/** satellite.js 5.0.0 (js/vendor), MIT. */
declare var satellite: any;
