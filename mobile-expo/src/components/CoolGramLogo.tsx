import React from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

interface CoolGramLogoProps {
  size?: number;
}

export function CoolGramLogo({ size = 84 }: CoolGramLogoProps) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        shadowColor: '#1E6FD9',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.28,
        shadowRadius: 18,
        elevation: 8,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 512 512" fill="none">
        <Defs>
          <LinearGradient id="cgGrad" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <Stop offset="0%" stopColor="#40A7E3" />
            <Stop offset="100%" stopColor="#1E6FD9" />
          </LinearGradient>
        </Defs>
        <Rect width="512" height="512" rx="140" fill="url(#cgGrad)" />
        <Path
          d="M393 139.4L109.5 248.8c-19.3 7.8-19.2 18.6-3.5 23.4l72.8 22.7 168.4-106.2c8-4.9 15.2-2.2 9.2 3.1L220 315.1l-5 75.5c7.4 0 10.6-3.4 14.8-7.4l35.5-34.5 73.9 54.6c13.6 7.5 23.4 3.6 26.8-12.6l48.5-228.5c4.9-19.9-7.6-28.9-21.5-22.8z"
          fill="#FFFFFF"
        />
        <Path
          d="M214.9 390.6c7.4 0 10.6-3.4 14.8-7.4l35.5-34.5-44.3-26.7-6 68.6z"
          fill="#CFE5FB"
        />
      </Svg>
    </View>
  );
}
