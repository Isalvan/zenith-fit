import {
  Activity,
  CalendarCheck,
  Flame,
  Dumbbell,
  HeartPulse,
  Scale,
  Clock,
  Mountain,
  ShieldCheck,
  Sunrise,
  Lock,
  Footprints,
  Trophy,
  TrendingUp,
  Timer,
  CalendarDays,
  BicepsFlexed,
  Weight,
  Medal as Award,
  Layers,
  Moon,
  Repeat,
  NotebookPen,
  Zap,
  Route,
  ArrowUpFromLine,
  ArrowDownToLine,
  MoveVertical,
  Wind,
  Ruler,
  Orbit,
  PersonStanding,
  type LucideIcon,
} from 'lucide-react'
const symbols: Record<string, LucideIcon> = {
  discipline: CalendarCheck,
  fire: Flame,
  architect: CalendarDays,
  dawn: Sunrise,
  scale: Scale,
  deload: Wind,
  shield: ShieldCheck,
  bench: Dumbbell,
  squat: ArrowDownToLine,
  deadlift: Weight,
  ohp: ArrowUpFromLine,
  pullups: MoveVertical,
  row: BicepsFlexed,
  dips: PersonStanding,
  leviathan: Mountain,
  forge: Layers,
  tonnage: Weight,
  steelweek: ShieldCheck,
  density: Orbit,
  asphalt: Route,
  endurance: Timer,
  combustion: Flame,
  cadence: Footprints,
  aerobic: HeartPulse,
  hunter: Trophy,
  storm: Zap,
  growth: TrendingUp,
  relative: Ruler,
  night: Moon,
  weekend: Sunrise,
  effort: NotebookPen,
  repeat: Repeat,
  lightning: Clock,
  T1: Dumbbell,
  T2: BicepsFlexed,
  T3: Weight,
  G1: CalendarCheck,
  G2: Flame,
  G3: ShieldCheck,
  M1: Activity,
  M2: HeartPulse,
  M3: Route,
  APEX: Mountain,
}
export const roman = ['—', 'I', 'II', 'III', 'IV']
export function Medal({
  id,
  level,
  secret = false,
  tag,
}: {
  id: string
  level: number
  secret?: boolean
  tag?: string
}) {
  const Glyph = secret ? Lock : symbols[id] || Award
  return (
    <span aria-hidden className={'zf-medal grade-' + level}>
      <svg viewBox="0 0 100 110">
        <path fill="var(--lo)" d="M50 1 89 15 98 52 85 84 50 108 15 84 2 52 11 15Z" />
        <path fill="var(--mid)" d="M50 2 89 15 98 51 84 82 50 101 16 82 2 51 11 15Z" />
        <path fill="var(--hi)" d="M50 2 89 15 77 25 50 14 23 25 11 15ZM2 51 14 48 29 76 16 82Z" />
        <path fill="var(--lo)" d="M89 15 98 51 86 48 77 25ZM16 82 29 68 50 92 71 68 84 82 50 101Z" />
        <path
          stroke="var(--hi)"
          strokeWidth="2"
          fill="var(--field)"
          d="M50 11 81 22 89 50 77 74 50 92 23 74 11 50 19 22Z"
        />
        <path d="M17 51 24 26 50 17 76 26 83 51" fill="none" stroke="var(--mid)" strokeWidth="1.5" />
        <path fill="var(--lo)" d="M4 71 25 75 50 85 75 75 96 71 86 89 50 99 14 89Z" />
        <path fill="var(--mid)" d="M4 69 50 77 96 69 85 79 50 89 15 79Z" />
        <path fill="var(--hi)" d="M23 70H77L71 91 50 98 29 91Z" />
      </svg>
      <Glyph className="zf-symbol" strokeWidth={2.25} />
      <span>{tag ?? roman[level]}</span>
    </span>
  )
}
