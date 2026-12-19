import React from 'react';
import {
  Activity,
  AudioLines,
  Bell,
  Bird,
  Bug,
  CircleDot,
  Clock,
  CloudLightning,
  CloudRain,
  Coffee,
  Disc3,
  Droplets,
  Fan,
  Flame,
  Keyboard,
  Orbit,
  Plane,
  Radio,
  Sparkles,
  TrainFront,
  Trees,
  Umbrella,
  Volume2,
  Waves,
  Wind,
  type LucideProps,
} from 'lucide-react';

const ICON_COMPONENTS: Record<string, React.ComponentType<LucideProps>> = {
  CloudRain,
  Umbrella,
  CloudLightning,
  Waves,
  Droplets,
  Wind,
  Flame,
  Bird,
  Bug,
  Coffee,
  TrainFront,
  Clock,
  AudioLines,
  Sparkles,
  Radio,
  Trees,
  Fan,
  Plane,
  Keyboard,
  Disc3,
  Orbit,
  Bell,
  CircleDot,
  Activity,
};

interface SoundIconProps extends LucideProps {
  name: string;
}

export const SoundIcon: React.FC<SoundIconProps> = ({
  name,
  size = 15,
  strokeWidth = 1.45,
  ...rest
}) => {
  const Component = ICON_COMPONENTS[name] ?? Volume2;
  return <Component size={size} strokeWidth={strokeWidth} {...rest} />;
};
