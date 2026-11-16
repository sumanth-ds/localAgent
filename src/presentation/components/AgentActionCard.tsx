import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useTheme, DesignTokens, Typography, FontFamily, FontSizes, FontWeights, LineHeights, LetterSpacings } from '../../constants/DesignTokens';
import { AppIcon, type IconName } from './AppIcon';
import type { AgentActionPayload } from '../../types/agentControl';

interface AgentActionCardProps {
  action: AgentActionPayload;
  onConfirm?: () => void;
  onCancel?: () => void;
  compact?: boolean;
}

export const AgentActionCard: React.FC<AgentActionCardProps> = ({
  action,
  onConfirm,
  onCancel,
  compact = false,
}) => {
  const theme = useTheme();

  const getAppTheme = (app: string) => {
    switch (app) {
      case 'youtube':
        return { icon: 'youtube' as IconName, color: '#FF0000', label: 'YouTube' };
      case 'whatsapp':
        return { icon: 'whatsapp' as IconName, color: '#25D366', label: 'WhatsApp' };
      case 'telegram':
        return { icon: 'telegram' as IconName, color: '#229ED9', label: 'Telegram' };
      case 'google':
        return { icon: 'search' as IconName, color: '#4285F4', label: 'Google Search' };
      case 'music':
        return { icon: 'music' as IconName, color: '#A855F7', label: 'Music Player' };
      case 'maps':
        return { icon: 'map-pin' as IconName, color: '#10B981', label: 'Google Maps' };
      case 'phone':
        return { icon: 'phone' as IconName, color: '#3B82F6', label: 'Phone' };
      case 'sms':
        return { icon: 'chat' as IconName, color: '#06B6D4', label: 'Messages' };
      default:
        return { icon: 'apps' as IconName, color: theme.accentPrimary, label: 'System Action' };
    }
  };

  const appMeta = getAppTheme(action.app);
  const actionLabel = action.action.toLowerCase();
  const confirmLabel = actionLabel.includes('call')
    ? 'Call'
    : actionLabel.includes('send') || actionLabel.includes('message')
      ? 'Send'
      : actionLabel.includes('open') ? 'Open' : 'Continue';

  const renderStateBadge = () => {
    switch (action.state) {
      case 'CONFIRMATION_REQUIRED':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: theme.accentWarning }]}>
            <Text style={[styles.stateBadgeText, { color: theme.accentWarning }]}>CONFIRMATION</Text>
          </View>
        );
      case 'EXECUTING':
        return (
          <View style={styles.executingRow}>
            <ActivityIndicator size="small" color={appMeta.color} />
            <Text style={[styles.stateBadgeText, { color: theme.textSecondary, marginLeft: 6 }]}>Opening...</Text>
          </View>
        );
      case 'SUCCESS':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: theme.accentSecondary }]}>
            <AppIcon name="check" size={12} color={theme.accentSecondary} />
            <Text style={[styles.stateBadgeText, { color: theme.accentSecondary, marginLeft: 4 }]}>Done</Text>
          </View>
        );
      case 'FAILED':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderColor: theme.accentDanger }]}>
            <Text style={[styles.stateBadgeText, { color: theme.accentDanger }]}>Failed</Text>
          </View>
        );
      default:
        return (
          <Text style={[styles.stateBadgeText, { color: theme.textMuted }]}>Ready</Text>
        );
    }
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: action.state === 'CONFIRMATION_REQUIRED' ? theme.accentWarning : theme.cardBorder,
        },
      ]}
    >
      {/* App Header */}
      <View style={styles.header}>
        <View style={styles.appRow}>
          <View style={[styles.iconBox, { backgroundColor: `${appMeta.color}20` }]}>
            <AppIcon name={appMeta.icon} size={18} color={appMeta.color} />
          </View>
          <View style={styles.appTitleWrap}>
            <Text style={[styles.appName, { color: theme.textPrimary }]}>{appMeta.label}</Text>
            <Text style={[styles.actionTitle, { color: theme.textSecondary }]}>{action.title.split('·')[1]?.trim() || action.action}</Text>
          </View>
        </View>

        {renderStateBadge()}
      </View>

      {/* Action Content Details */}
      <View style={styles.body}>
        {action.details.contact ? (
          <View style={styles.detailRow}>
            <Text style={[styles.detailKey, { color: theme.textMuted }]}>To:</Text>
            <Text style={[styles.detailVal, { color: theme.textPrimary }]}>{action.details.contact}</Text>
          </View>
        ) : null}

        {action.details.phone ? (
          <View style={styles.detailRow}>
            <Text style={[styles.detailKey, { color: theme.textMuted }]}>Number:</Text>
            <Text style={[styles.detailVal, { color: theme.textPrimary }]}>{action.details.phone}</Text>
          </View>
        ) : null}

        {action.details.query ? (
          <View style={styles.queryBox}>
            <Text style={[styles.queryText, { color: theme.textPrimary }]}>"{action.details.query}"</Text>
          </View>
        ) : null}

        {action.details.songOrArtist ? (
          <View style={styles.queryBox}>
            <Text style={[styles.queryText, { color: theme.textPrimary }]}>"{action.details.songOrArtist}"</Text>
          </View>
        ) : null}

        {action.details.message ? (
          <View style={[styles.messageBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.messageText, { color: theme.textPrimary }]}>
              "{action.details.message}"
            </Text>
          </View>
        ) : null}

        {action.errorMessage ? (
          <Text style={[styles.errorText, { color: theme.accentDanger }]}>
            {action.errorMessage}
          </Text>
        ) : null}
      </View>

      {/* Confirmation Actions */}
      {action.state === 'CONFIRMATION_REQUIRED' && (
        <View style={[styles.actionFooter, { borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={[styles.btn, styles.cancelBtn, { borderColor: theme.border }]}
            onPress={onCancel}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Cancel action"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.cancelBtnText, { color: theme.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, styles.confirmBtn, { backgroundColor: appMeta.color }]}
            onPress={onConfirm}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Confirm ${confirmLabel}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.confirmBtnText}>{confirmLabel}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    padding: DesignTokens.spacing.md,
    marginVertical: DesignTokens.spacing.sm,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: DesignTokens.spacing.xs,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appTitleWrap: {
    justifyContent: 'center',
  },
  appName: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.md,
  },
  actionTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    lineHeight: LineHeights.sm,
  },
  stateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  stateBadgeText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.tiny,
    fontWeight: FontWeights.bold,
    letterSpacing: LetterSpacings.wider,
  },
  executingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  body: {
    marginTop: DesignTokens.spacing.xs,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  detailKey: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
  },
  detailVal: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
  },
  queryBox: {
    paddingVertical: 4,
  },
  queryText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontStyle: 'italic',
    fontWeight: FontWeights.medium,
  },
  messageBox: {
    padding: DesignTokens.spacing.sm,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    marginTop: 4,
  },
  messageText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    lineHeight: LineHeights.sub,
  },
  errorText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    marginTop: 4,
  },
  actionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    borderWidth: 1,
  },
  cancelBtnText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.semibold,
  },
  confirmBtn: {
    minWidth: 100,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.bold,
  },
});
