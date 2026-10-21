import React from 'react';
import {
  Anchor, ArrowDownWideNarrow, ArrowUpToLine, Boxes, CalendarCheck, CalendarRange, Castle, CloudLightning, Crown,
  Dumbbell, Flame, FlameKindling, Footprints, Gauge, Gift, Hammer, HeartPulse, Layers, Moon, Mountain, Orbit,
  PiggyBank, RefreshCcw, Route, Scale, Shield, ShieldCheck, ShieldHalf, Skull, Sunrise, Swords, Target, Timer,
  TrendingUp, Trophy, Wallet, Waves, Weight, Zap,
} from 'lucide-react';

const ICONS = {
  Anchor, ArrowDownWideNarrow, ArrowUpToLine, Boxes, CalendarCheck, CalendarRange, Castle, CloudLightning, Crown,
  Dumbbell, Flame, FlameKindling, Footprints, Gauge, Gift, Hammer, HeartPulse, Layers, Moon, Mountain, Orbit,
  PiggyBank, RefreshCcw, Route, Scale, Shield, ShieldCheck, ShieldHalf, Skull, Sunrise, Swords, Target, Timer,
  TrendingUp, Wallet, Waves, Weight, Zap,
};

// Icono de lucide-react a partir del nombre guardado en el catálogo
const AchievementIcon = ({ name, ...props }) => React.createElement(ICONS[name] || Trophy, props);

export default AchievementIcon;
