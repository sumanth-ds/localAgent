import React from 'react';
import {
  Mic,
  MicOff,
  Send,
  MessageSquare,
  Settings,
  ArrowLeft,
  Volume2,
  VolumeX,
  Play,
  Square,
  Activity,
  Cpu,
  Sliders,
  Palette,
  Shield,
  HardDrive,
  Info,
  Database,
  Check,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  RefreshCw,
  Search,
  Plus,
  Trash2,
  Clock,
  Battery,
  Zap,
  Brain,
  Menu,
  X,
} from 'lucide-react-native';

export type IconName =
  | 'mic'
  | 'mic-off'
  | 'send'
  | 'chat'
  | 'settings'
  | 'back'
  | 'volume'
  | 'volume-off'
  | 'play'
  | 'stop'
  | 'activity'
  | 'cpu'
  | 'sliders'
  | 'palette'
  | 'shield'
  | 'hard-drive'
  | 'info'
  | 'database'
  | 'check'
  | 'check-circle'
  | 'alert'
  | 'reset'
  | 'sparkles'
  | 'refresh'
  | 'search'
  | 'plus'
  | 'trash'
  | 'clock'
  | 'history'
  | 'battery'
  | 'zap'
  | 'brain'
  | 'menu'
  | 'x'
  | 'close';

interface AppIconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 20,
  color = '#FFFFFF',
  strokeWidth = 2,
}) => {
  switch (name) {
    case 'mic':
      return <Mic size={size} color={color} strokeWidth={strokeWidth} />;
    case 'mic-off':
      return <MicOff size={size} color={color} strokeWidth={strokeWidth} />;
    case 'send':
      return <Send size={size} color={color} strokeWidth={strokeWidth} />;
    case 'chat':
      return <MessageSquare size={size} color={color} strokeWidth={strokeWidth} />;
    case 'settings':
      return <Settings size={size} color={color} strokeWidth={strokeWidth} />;
    case 'back':
      return <ArrowLeft size={size} color={color} strokeWidth={strokeWidth} />;
    case 'volume':
      return <Volume2 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'volume-off':
      return <VolumeX size={size} color={color} strokeWidth={strokeWidth} />;
    case 'play':
      return <Play size={size} color={color} strokeWidth={strokeWidth} />;
    case 'stop':
      return <Square size={size} color={color} strokeWidth={strokeWidth} />;
    case 'activity':
      return <Activity size={size} color={color} strokeWidth={strokeWidth} />;
    case 'cpu':
      return <Cpu size={size} color={color} strokeWidth={strokeWidth} />;
    case 'sliders':
      return <Sliders size={size} color={color} strokeWidth={strokeWidth} />;
    case 'palette':
      return <Palette size={size} color={color} strokeWidth={strokeWidth} />;
    case 'shield':
      return <Shield size={size} color={color} strokeWidth={strokeWidth} />;
    case 'hard-drive':
      return <HardDrive size={size} color={color} strokeWidth={strokeWidth} />;
    case 'info':
      return <Info size={size} color={color} strokeWidth={strokeWidth} />;
    case 'database':
      return <Database size={size} color={color} strokeWidth={strokeWidth} />;
    case 'check':
      return <Check size={size} color={color} strokeWidth={strokeWidth} />;
    case 'check-circle':
      return <CheckCircle2 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'alert':
      return <AlertTriangle size={size} color={color} strokeWidth={strokeWidth} />;
    case 'reset':
      return <RotateCcw size={size} color={color} strokeWidth={strokeWidth} />;
    case 'sparkles':
      return <Sparkles size={size} color={color} strokeWidth={strokeWidth} />;
    case 'refresh':
      return <RefreshCw size={size} color={color} strokeWidth={strokeWidth} />;
    case 'search':
      return <Search size={size} color={color} strokeWidth={strokeWidth} />;
    case 'plus':
      return <Plus size={size} color={color} strokeWidth={strokeWidth} />;
    case 'trash':
      return <Trash2 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'clock':
    case 'history':
      return <Clock size={size} color={color} strokeWidth={strokeWidth} />;
    case 'battery':
      return <Battery size={size} color={color} strokeWidth={strokeWidth} />;
    case 'zap':
      return <Zap size={size} color={color} strokeWidth={strokeWidth} />;
    case 'brain':
      return <Brain size={size} color={color} strokeWidth={strokeWidth} />;
    case 'menu':
      return <Menu size={size} color={color} strokeWidth={strokeWidth} />;
    case 'x':
    case 'close':
      return <X size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <Activity size={size} color={color} strokeWidth={strokeWidth} />;
  }
};
