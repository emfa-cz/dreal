import {
  CircleHelp,
  Cloud,
  Compass,
  Eye,
  Ghost,
  Heart,
  HeartHandshake,
  Lock,
  MoonStar,
  Repeat2,
  Shapes,
  Sparkles,
  Star,
  Sunrise,
  Telescope,
  UserRound,
  Users,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import type { DreamType, Reaction, Visibility } from './types';

export interface DreamTypeMeta {
  label: string;
  description: string;
  icon: LucideIcon;
  tone: string;
}

export const DREAM_TYPE_ORDER: DreamType[] = [
  'ordinary',
  'vivid',
  'lucid',
  'false_lucid',
  'recurring',
  'nightmare',
  'sleep_paralysis',
  'false_awakening',
  'surreal',
  'premonition',
];

export const DREAM_TYPE_META: Record<DreamType, DreamTypeMeta> = {
  ordinary: {
    label: 'Ordinary',
    description: 'A regular dream — everyday scenes and people.',
    icon: Cloud,
    tone: 'tone-neutral',
  },
  vivid: {
    label: 'Vivid',
    description: 'Exceptionally bright, detailed and sensory.',
    icon: Sparkles,
    tone: 'tone-vivid',
  },
  lucid: {
    label: 'Lucid',
    description: 'You realised you were dreaming while inside it.',
    icon: Compass,
    tone: 'tone-lucid',
  },
  false_lucid: {
    label: 'False lucid',
    description: 'You believed you were lucid, but had little real control.',
    icon: CircleHelp,
    tone: 'tone-neutral',
  },
  recurring: {
    label: 'Recurring',
    description: 'A dream that keeps returning.',
    icon: Repeat2,
    tone: 'tone-recurring',
  },
  nightmare: {
    label: 'Nightmare',
    description: 'Frightening, threatening or deeply unsettling.',
    icon: Ghost,
    tone: 'tone-nightmare',
  },
  sleep_paralysis: {
    label: 'Sleep paralysis',
    description: 'Awake in mind but unable to move your body.',
    icon: Waves,
    tone: 'tone-neutral',
  },
  false_awakening: {
    label: 'False awakening',
    description: 'You dreamed that you woke up.',
    icon: Sunrise,
    tone: 'tone-vivid',
  },
  surreal: {
    label: 'Surreal',
    description: 'Strange, impossible or dream-logic scenes.',
    icon: Shapes,
    tone: 'tone-surreal',
  },
  premonition: {
    label: 'Premonition',
    description: 'A dream that felt prophetic or meaningful.',
    icon: Telescope,
    tone: 'tone-premonition',
  },
};

export const REACTION_ORDER: Reaction[] = ['heart', 'moon', 'star', 'hug', 'eyes'];

export const REACTION_META: Record<Reaction, { label: string; icon: LucideIcon }> = {
  heart: { label: 'Moved', icon: Heart },
  moon: { label: 'Dreamy', icon: MoonStar },
  star: { label: 'Spotlight', icon: Star },
  hug: { label: 'Comfort', icon: HeartHandshake },
  eyes: { label: 'Watching', icon: Eye },
};

export const VISIBILITY_ORDER: Visibility[] = ['private', 'members', 'users'];

export const VISIBILITY_META: Record<
  Visibility,
  { label: string; short: string; description: string; icon: LucideIcon }
> = {
  private: {
    label: 'Only me',
    short: 'Private',
    description: 'Stays in your journal. Nobody else can see it.',
    icon: Lock,
  },
  members: {
    label: 'All members',
    short: 'All members',
    description: 'Every active member of this Dreal can read it and join in.',
    icon: Users,
  },
  users: {
    label: 'Selected people',
    short: 'Selected people',
    description: 'Only the people you choose can read it.',
    icon: UserRound,
  },
};

export function typeLabel(type: DreamType): string {
  return DREAM_TYPE_META[type].label;
}
