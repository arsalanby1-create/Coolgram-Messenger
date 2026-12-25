import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface AvatarBadgeProps {
  uri?: string;
  name: string;
  size?: number;
  isSaved?: boolean;
}

const COLORS = ['#3390EC', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899', '#0EA5E9'];

function pickColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}

export function AvatarBadge({ uri, name, size = 48, isSaved = false }: AvatarBadgeProps) {
  if (isSaved) {
    return (
      <View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: '#3390EC' },
        ]}
      >
        <Ionicons name="bookmark" size={size * 0.46} color="#FFFFFF" />
      </View>
    );
  }

  if (uri && (uri.startsWith('http') || uri.startsWith('data:image'))) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#CBD5E1' }}
      />
    );
  }

  const initial = (name.trim().charAt(0) || 'C').toUpperCase();
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: pickColor(name || 'C'),
        },
      ]}
    >
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
