/**
 * @file CustomOptionSelectModal.tsx
 * @description A modern dark-themed custom selection modal replacing native Alert.alert pickers.
 */

import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  ScrollView,
} from 'react-native';
import { useTheme, DesignTokens } from '../../shared/theme';
import { AppIcon, type IconName } from './AppIcon';

export interface SelectOptionItem {
  key: string;
  label: string;
  description?: string;
  badge?: string;
  selected?: boolean;
}

export interface CustomOptionSelectModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  icon?: IconName;
  options: SelectOptionItem[];
  onSelect: (key: string) => void;
  onClose: () => void;
}

export const CustomOptionSelectModal: React.FC<CustomOptionSelectModalProps> = ({
  visible,
  title,
  subtitle,
  icon = 'sliders',
  options,
  onSelect,
  onClose,
}) => {
  const theme = useTheme();

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View
              style={[
                styles.dialog,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              {/* Header */}
              <View style={styles.header}>
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: theme.surfaceElevated,
                    },
                  ]}
                >
                  <AppIcon name={icon} size={20} color={theme.accentPrimary} />
                </View>
                <View style={styles.headerText}>
                  <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
                  {subtitle ? (
                    <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  onPress={onClose}
                  style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
                  accessibilityRole="button"
                  accessibilityLabel="Close selection dialog"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <AppIcon name="stop" size={14} color={theme.textMuted} />
                </TouchableOpacity>
              </View>

              {/* Options List */}
              <ScrollView style={styles.optionsList} contentContainerStyle={styles.optionsContent}>
                {options.map((item) => {
                  const isSelected = Boolean(item.selected);
                  return (
                    <TouchableOpacity
                      key={item.key}
                      style={[
                        styles.optionRow,
                        {
                          backgroundColor: isSelected
                            ? theme.surfaceElevated
                            : 'rgba(255, 255, 255, 0.02)',
                          borderColor: isSelected ? theme.accentPrimary : theme.border,
                        },
                      ]}
                      onPress={() => {
                        onSelect(item.key);
                        onClose();
                      }}
                      activeOpacity={0.7}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`${item.label}${item.description ? ': ' + item.description : ''}`}
                      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    >
                      <View style={styles.optionLeft}>
                        <View
                          style={[
                            styles.radioCircle,
                            {
                              borderColor: isSelected ? theme.accentPrimary : theme.border,
                              backgroundColor: isSelected ? theme.accentPrimary : 'transparent',
                            },
                          ]}
                        >
                          {isSelected ? (
                            <View style={styles.radioInner} />
                          ) : null}
                        </View>
                        <View style={styles.optionTextContainer}>
                          <Text
                            style={[
                              styles.optionLabel,
                              {
                                color: isSelected ? theme.textPrimary : theme.textSecondary,
                                fontWeight: isSelected ? '700' : '500',
                              },
                            ]}
                          >
                            {item.label}
                          </Text>
                          {item.description ? (
                            <Text
                              style={[styles.optionDescription, { color: theme.textMuted }]}
                              numberOfLines={2}
                            >
                              {item.description}
                            </Text>
                          ) : null}
                        </View>
                      </View>

                      {item.badge ? (
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                          ]}
                        >
                          <Text style={[styles.badgeText, { color: theme.accentSecondary }]}>
                            {item.badge}
                          </Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Cancel Button */}
              <TouchableOpacity
                style={[
                  styles.cancelButton,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.border,
                  },
                ]}
                onPress={onClose}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Cancel selection"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.cancelButtonText, { color: theme.textSecondary }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '82%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    elevation: 10,
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsList: {
    maxHeight: 340,
  },
  optionsContent: {
    gap: 10,
    paddingBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: DesignTokens.colors.white,
  },
  optionTextContainer: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 14,
  },
  optionDescription: {
    fontSize: 11,
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    marginLeft: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cancelButton: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
