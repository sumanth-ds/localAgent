import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';
import { DesignTokens } from '../../constants/DesignTokens';

export const SimulationModeBanner: React.FC = () => {
  if (!isExpoGo) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.badge}>EXPO GO v58.0.5</Text>
      <Text style={styles.text}>
        Simulation Mode Active. Build with <Text style={styles.bold}>npx expo run:android</Text> for C++ NDK inference.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#1E1B4B',
    borderColor: '#4338CA',
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    backgroundColor: '#6366F1',
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  text: {
    color: '#C7D2FE',
    fontSize: 11,
    flex: 1,
  },
  bold: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
