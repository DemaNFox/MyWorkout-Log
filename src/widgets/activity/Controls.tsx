import { Pressable, Text, View } from 'react-native';
import type { PropsWithChildren } from 'react';
import { useThemeColors } from '@shared/ui/theme';
export type Panel = 'Обзор' | 'Упражнения' | 'Регулярность' | 'Сравнение' | 'Нагрузка' | 'Частота';
export function Choices({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: number;
  onChange: (index: number) => void;
}) {
  const c = useThemeColors();
  return (
    <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
      {items.map((label, i) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          accessibilityState={{ selected: value === i }}
          onPress={() => onChange(i)}
          style={{
            flexGrow: 1,
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: 42,
            paddingHorizontal: 7,
            paddingVertical: 6,
            borderRadius: 12,
            backgroundColor: i === value ? c.primary : c.secondarySurface,
          }}
        >
          <Text
            style={{ color: i === value ? c.primaryText : c.secondaryText, fontSize: 13, fontWeight: '700' }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Row({ children }: PropsWithChildren) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
      }}
    >
      {children}
    </View>
  );
}
export function Label({ children, large, muted }: PropsWithChildren<{ large?: boolean; muted?: boolean }>) {
  const c = useThemeColors();
  return (
    <Text
      style={{
        color: muted ? c.muted : c.text,
        fontSize: large ? 18 : muted ? 13 : 14,
        fontWeight: large ? '800' : muted ? '500' : '700',
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ paddingVertical: 9 }}>
      <Text style={{ color: c.primary, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}
export function Bar({ value, max, faint = false }: { value: number; max: number; faint?: boolean }) {
  const c = useThemeColors();
  return (
    <View style={{ backgroundColor: c.border, height: 9, borderRadius: 8, marginTop: 5 }}>
      <View
        style={{
          width: `${(100 * value) / Math.max(1, max)}%`,
          height: 9,
          borderRadius: 8,
          backgroundColor: c.primary,
          opacity: faint ? 0.45 : 1,
        }}
      />
    </View>
  );
}
