import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { DesignTokens } from '../../theme/tokens';
import {
  Mic,
  MicOff,
  Send,
  MessageSquare,
  Settings,
  ArrowLeft,
  ArrowUp,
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
  LayoutGrid,
  Layers,
  FileText,
  CheckSquare,
  Calendar,
  Users,
  Folder,
  BookOpen,
  Globe,
  Edit3,
  Clipboard,
  BatteryCharging,
  Circle,
  Youtube,
  Music,
  MessageCircle,
  MapPin,
  Phone,
  Navigation,
  ExternalLink,
  Bell,
  Wifi,
  Paperclip,
  ChevronRight,
  Maximize2,
  Download,
  Copy,
  ThumbsUp,
  Image as ImageIcon,
} from 'lucide-react-native';

export type IconName =
  | 'mic'
  | 'mic-m3'
  | 'graphic-eq-m3'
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
  | 'close'
  | 'apps'
  | 'layers'
  | 'file-text'
  | 'check-square'
  | 'calendar'
  | 'users'
  | 'folder'
  | 'book-open'
  | 'globe'
  | 'edit-3'
  | 'clipboard'
  | 'battery-charging'
  | 'circle'
  | 'arrow-left'
  | 'arrow-up'
  | 'arrow-upward'
  | 'trash-2'
  | 'youtube'
  | 'music'
  | 'whatsapp'
  | 'telegram'
  | 'map-pin'
  | 'phone'
  | 'navigation'
  | 'message-circle'
  | 'external-link'
  | 'bell'
  | 'wifi'
  | 'paperclip'
  | 'chevron-right'
  | 'maximize'
  | 'maximize-2'
  | 'download'
  | 'copy'
  | 'thumbs-up'
  | 'image';

interface AppIconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 20,
  color = DesignTokens.colors.white,
  strokeWidth = 2,
}) => {
  switch (name) {
    case 'mic':
      return <Mic size={size} color={color} strokeWidth={strokeWidth} />;
    case 'mic-m3':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x={9} y={2.5} width={6} height={11} rx={3} fill={color} />
          <Path
            d="M5.5 11.5C5.5 15.09 8.41 18 12 18C15.59 18 18.5 15.09 18.5 11.5"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <Path
            d="M12 18V21.5M9 21.5H15"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'graphic-eq-m3':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x={3} y={9.5} width={2.4} height={5} rx={1.2} fill={color} />
          <Rect x={7} y={5.5} width={2.4} height={13} rx={1.2} fill={color} />
          <Rect x={10.8} y={3} width={2.4} height={18} rx={1.2} fill={color} />
          <Rect x={14.6} y={6.5} width={2.4} height={11} rx={1.2} fill={color} />
          <Rect x={18.6} y={9.5} width={2.4} height={5} rx={1.2} fill={color} />
        </Svg>
      );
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
    case 'image':
      return <ImageIcon size={size} color={color} strokeWidth={strokeWidth} />;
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
    case 'apps':
      return <LayoutGrid size={size} color={color} strokeWidth={strokeWidth} />;
    case 'layers':
      return <Layers size={size} color={color} strokeWidth={strokeWidth} />;
    case 'file-text':
      return <FileText size={size} color={color} strokeWidth={strokeWidth} />;
    case 'check-square':
      return <CheckSquare size={size} color={color} strokeWidth={strokeWidth} />;
    case 'calendar':
      return <Calendar size={size} color={color} strokeWidth={strokeWidth} />;
    case 'users':
      return <Users size={size} color={color} strokeWidth={strokeWidth} />;
    case 'folder':
      return <Folder size={size} color={color} strokeWidth={strokeWidth} />;
    case 'book-open':
      return <BookOpen size={size} color={color} strokeWidth={strokeWidth} />;
    case 'globe':
      return <Globe size={size} color={color} strokeWidth={strokeWidth} />;
    case 'edit-3':
      return <Edit3 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'clipboard':
      return <Clipboard size={size} color={color} strokeWidth={strokeWidth} />;
    case 'battery-charging':
      return <BatteryCharging size={size} color={color} strokeWidth={strokeWidth} />;
    case 'circle':
      return <Circle size={size} color={color} strokeWidth={strokeWidth} />;
    case 'arrow-left':
      return <ArrowLeft size={size} color={color} strokeWidth={strokeWidth} />;
    case 'arrow-up':
    case 'arrow-upward':
      return <ArrowUp size={size} color={color} strokeWidth={strokeWidth} />;
    case 'trash-2':
      return <Trash2 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'youtube':
      return <Youtube size={size} color={color} strokeWidth={strokeWidth} />;
    case 'music':
      return <Music size={size} color={color} strokeWidth={strokeWidth} />;
    case 'whatsapp':
    case 'message-circle':
      return <MessageCircle size={size} color={color} strokeWidth={strokeWidth} />;
    case 'telegram':
      return <Send size={size} color={color} strokeWidth={strokeWidth} />;
    case 'map-pin':
      return <MapPin size={size} color={color} strokeWidth={strokeWidth} />;
    case 'phone':
      return <Phone size={size} color={color} strokeWidth={strokeWidth} />;
    case 'navigation':
      return <Navigation size={size} color={color} strokeWidth={strokeWidth} />;
    case 'external-link':
      return <ExternalLink size={size} color={color} strokeWidth={strokeWidth} />;
    case 'bell':
      return <Bell size={size} color={color} strokeWidth={strokeWidth} />;
    case 'wifi':
      return <Wifi size={size} color={color} strokeWidth={strokeWidth} />;
    case 'paperclip':
      return <Paperclip size={size} color={color} strokeWidth={strokeWidth} />;
    case 'chevron-right':
      return <ChevronRight size={size} color={color} strokeWidth={strokeWidth} />;
    case 'maximize':
    case 'maximize-2':
      return <Maximize2 size={size} color={color} strokeWidth={strokeWidth} />;
    case 'download':
      return <Download size={size} color={color} strokeWidth={strokeWidth} />;
    case 'copy':
      return <Copy size={size} color={color} strokeWidth={strokeWidth} />;
    case 'thumbs-up':
      return <ThumbsUp size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <Activity size={size} color={color} strokeWidth={strokeWidth} />;
  }
};
