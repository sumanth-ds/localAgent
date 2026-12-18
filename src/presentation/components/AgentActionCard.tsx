import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useTheme, DesignTokens, FontFamily, FontSizes, FontWeights, LineHeights, LetterSpacings, brandColors } from '../../shared/theme';
import { AppIcon, type IconName } from './AppIcon';
import { ContactDisambiguationCard } from './ContactDisambiguationCard';
import { openDeviceNetworkSettings } from '../../engine/orchestrator/AgenticWorkflowEngine';
import type { AgentActionPayload, ContactCandidate } from '../../types/agentControl';

interface AgentActionCardProps {
  action: AgentActionPayload;
  onConfirm?: () => void;
  onCancel?: () => void;
  onSelectCandidate?: (candidate: ContactCandidate) => void;
  onRetry?: () => void;
  onOpenNetworkSettings?: () => void;
  onTriggerAction?: () => void;
  compact?: boolean;
}

export const AgentActionCard: React.FC<AgentActionCardProps> = ({
  action,
  onConfirm,
  onCancel,
  onSelectCandidate,
  onRetry,
  onOpenNetworkSettings,
  onTriggerAction,
  compact: _compact = false,
}) => {
  const theme = useTheme();
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setIsSubmitting(false);
  }, [action.id, action.state]);

  const handleConfirmPress = () => {
    if (isSubmitting || action.state !== 'CONFIRMATION_REQUIRED') return;
    setIsSubmitting(true);
    onConfirm?.();
  };

  const handleCancelPress = () => {
    if (isSubmitting || action.state !== 'CONFIRMATION_REQUIRED') return;
    setIsSubmitting(true);
    onCancel?.();
  };

  const getAppTheme = (app: string) => {
    switch (app) {
      case 'youtube':
        return { icon: 'youtube' as IconName, color: brandColors.youtube, label: 'YouTube' };
      case 'whatsapp':
        return { icon: 'whatsapp' as IconName, color: brandColors.whatsapp, label: 'WhatsApp' };
      case 'telegram':
        return { icon: 'telegram' as IconName, color: brandColors.telegram, label: 'Telegram' };
      case 'google':
        return { icon: 'search' as IconName, color: brandColors.google, label: 'Google Search' };
      case 'music':
        return { icon: 'music' as IconName, color: brandColors.music, label: 'Music Player' };
      case 'maps':
        return { icon: 'map-pin' as IconName, color: brandColors.maps, label: 'Google Maps' };
      case 'phone':
        return { icon: 'phone' as IconName, color: brandColors.phone, label: 'Phone' };
      case 'sms':
        return { icon: 'chat' as IconName, color: brandColors.sms, label: 'Messages' };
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
      case 'AWAITING_SELECTION':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: theme.accentWarning }]}>
            <Text style={[styles.stateBadgeText, { color: theme.accentWarning }]}>SELECT CONTACT</Text>
          </View>
        );
      case 'AWAITING_PERMISSION':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: theme.accentWarning }]}>
            <Text style={[styles.stateBadgeText, { color: theme.accentWarning }]}>PERMISSION NEEDED</Text>
          </View>
        );
      case 'WAITING_FOR_NETWORK':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: theme.accentWarning }]}>
            <Text style={[styles.stateBadgeText, { color: theme.accentWarning }]}>NETWORK OFF</Text>
          </View>
        );
      case 'CONFIRMATION_REQUIRED':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)', borderColor: theme.accentWarning }]}>
            <Text style={[styles.stateBadgeText, { color: theme.accentWarning }]}>CONFIRMATION</Text>
          </View>
        );
      case 'EXECUTING':
      case 'ATTEMPTED':
        return (
          <View style={styles.executingRow}>
            <ActivityIndicator size="small" color={appMeta.color} />
            <Text style={[styles.stateBadgeText, { color: theme.textSecondary, marginLeft: 6 }]}>Working...</Text>
          </View>
        );
      case 'HANDED_OFF':
        return (
          <View style={[styles.stateBadge, { backgroundColor: theme.activeTabBg, borderColor: theme.accentPrimary }]}>
            <AppIcon name="external-link" size={12} color={theme.accentPrimary} />
            <Text style={[styles.stateBadgeText, { color: theme.accentPrimary, marginLeft: 4 }]}>
              {action.handedOffApp ? `Opened ${action.handedOffApp}` : 'Handed Off'}
            </Text>
          </View>
        );
      case 'COMPLETED':
      case 'SUCCESS':
        return (
          <View style={[styles.stateBadge, { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: theme.accentSecondary }]}>
            <AppIcon name="check" size={12} color={theme.accentSecondary} />
            <Text style={[styles.stateBadgeText, { color: theme.accentSecondary, marginLeft: 4 }]}>Done</Text>
          </View>
        );
      case 'CANCELLED':
        return (
          <View style={[styles.stateBadge, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.stateBadgeText, { color: theme.textMuted }]}>Cancelled</Text>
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

  if (action.state === 'AWAITING_SELECTION' && action.disambiguation?.candidates?.length) {
    return (
      <ContactDisambiguationCard
        query={action.disambiguation.query || action.details.contact || ''}
        candidates={action.disambiguation.candidates}
        actionLabel={action.title}
        onSelect={(candidate) => onSelectCandidate?.(candidate)}
        onCancel={onCancel}
      />
    );
  }

  const isCardTappable =
    Boolean(onTriggerAction) &&
    (action.state === 'COMPLETED' || action.state === 'HANDED_OFF');

  const cardInner = (
    <>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: StyleSheet.hairlineWidth * 2,
          backgroundColor: theme.glassHighlight,
        }}
      />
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

        {action.details.lastCalledAt ? (
          <View style={styles.detailRow}>
            <Text style={[styles.detailKey, { color: theme.textMuted }]}>Last called:</Text>
            <Text style={[styles.detailVal, { color: theme.textPrimary }]}>
              {new Date(action.details.lastCalledAt).toLocaleString()}
            </Text>
          </View>
        ) : null}

        {action.details.callStatus ? (
          <View style={styles.detailRow}>
            <Text style={[styles.detailKey, { color: theme.textMuted }]}>Status:</Text>
            <Text style={[styles.detailVal, { color: theme.textPrimary }]}>{action.details.callStatus}</Text>
          </View>
        ) : null}

        {action.details.callDurationSeconds !== undefined ? (
          <View style={styles.detailRow}>
            <Text style={[styles.detailKey, { color: theme.textMuted }]}>Duration:</Text>
            <Text style={[styles.detailVal, { color: theme.textPrimary }]}>
              {Math.floor(action.details.callDurationSeconds / 60) > 0
                ? `${Math.floor(action.details.callDurationSeconds / 60)}m ${action.details.callDurationSeconds % 60}s`
                : `${action.details.callDurationSeconds}s`}
            </Text>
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

        {action.workflowSteps && action.workflowSteps.length > 0 ? (
          <View style={styles.body}>
            {action.workflowSteps.map((step) => (
              <View key={step.id} style={styles.detailRow}>
                <Text style={[styles.detailKey, { color: theme.textMuted }]}>{step.stage}:</Text>
                <Text style={[styles.detailVal, { color: theme.textPrimary }]}>
                  {step.label} ({step.status})
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {/* Network Required Actions */}
      {action.state === 'WAITING_FOR_NETWORK' && (
        <View style={[styles.actionFooter, { borderTopColor: theme.border }]}>
          {onCancel ? (
            <TouchableOpacity
              style={[styles.btn, styles.cancelBtn, { borderColor: theme.border }]}
              onPress={onCancel}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Cancel network-dependent task"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={[styles.cancelBtnText, { color: theme.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.btn, styles.confirmBtn, { backgroundColor: theme.accentPrimary }]}
            onPress={() => {
              if (onOpenNetworkSettings) {
                onOpenNetworkSettings();
                return;
              }
              const opened = openDeviceNetworkSettings();
              if (!opened) {
                void import('react-native').then(({ Linking }) => Linking.openSettings());
              }
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Turn on device network settings"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={[styles.confirmBtnText, { color: DesignTokens.colors.white }]}>Turn On Network</Text>
          </TouchableOpacity>
          {onRetry ? (
            <TouchableOpacity
              style={[styles.btn, styles.confirmBtn, { backgroundColor: theme.accentSecondary }]}
              onPress={onRetry}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Resume task after enabling network"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={[styles.confirmBtnText, { color: DesignTokens.colors.white }]}>Resume</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Permission Required Actions */}
      {action.state === 'AWAITING_PERMISSION' && (
        <View style={[styles.actionFooter, { borderTopColor: theme.border }]}>
          {onCancel ? (
            <TouchableOpacity
              style={[styles.btn, styles.cancelBtn, { borderColor: theme.border }]}
              onPress={onCancel}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Dismiss permission prompt"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={[styles.cancelBtnText, { color: theme.textSecondary }]}>Dismiss</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.btn, styles.confirmBtn, { backgroundColor: theme.accentPrimary }]}
            onPress={() => {
              void import('react-native').then(({ Linking }) => Linking.openSettings());
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open App Settings to grant permission"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={[styles.confirmBtnText, { color: DesignTokens.colors.white }]}>Open Settings</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Retry on Failure */}
      {action.state === 'FAILED' && onRetry && (
        <View style={[styles.actionFooter, { borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={[styles.btn, styles.confirmBtn, { backgroundColor: appMeta.color }]}
            onPress={onRetry}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Retry action"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={[styles.confirmBtnText, { color: DesignTokens.colors.white }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Confirmation Actions */}
      {action.state === 'CONFIRMATION_REQUIRED' && (
        <View style={[styles.actionFooter, { borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={[styles.btn, styles.cancelBtn, { borderColor: theme.border, opacity: isSubmitting ? 0.55 : 1 }]}
            onPress={handleCancelPress}
            disabled={isSubmitting}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Cancel action"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={[styles.cancelBtnText, { color: theme.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btn, styles.confirmBtn, { backgroundColor: appMeta.color, opacity: isSubmitting ? 0.55 : 1 }]}
            onPress={handleConfirmPress}
            disabled={isSubmitting}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Confirm ${confirmLabel}`}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={[styles.confirmBtnText, { color: DesignTokens.colors.white }]}>{confirmLabel}</Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  const cardStyle = [
    styles.card,
    {
      backgroundColor: theme.glassTintElevated,
      borderColor: action.state === 'CONFIRMATION_REQUIRED' ? theme.accentWarning : theme.glassBorderStrong,
      overflow: 'hidden' as const,
    },
  ];

  if (isCardTappable) {
    return (
      <TouchableOpacity
        style={cardStyle}
        onPress={onTriggerAction}
        activeOpacity={0.78}
        accessibilityRole="button"
        accessibilityLabel={`${appMeta.label} ${action.details.contact || action.details.query || 'action'}`}
      >
        {cardInner}
      </TouchableOpacity>
    );
  }

  return <View style={cardStyle}>{cardInner}</View>;
};

const styles = StyleSheet.create({
  card: {
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    padding: DesignTokens.spacing.md,
    marginVertical: DesignTokens.spacing.sm,
    shadowColor: DesignTokens.colors.backgroundDark,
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
    flexWrap: 'wrap',
    gap: 10,
    marginTop: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  btn: {
    minHeight: 48,
    minWidth: 80,
    paddingHorizontal: 16,
    paddingVertical: 10,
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
    minWidth: 104,
  },
  confirmBtnText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.bold,
  },
});
