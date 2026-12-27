import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { Card } from '@shared/ui/Card';
import { useThemeColors } from '@shared/ui/theme';
import { difference, fmt, labelFor, localDate, valueFor, type Metric, type Result } from './results';

interface Props {
  rows: Result[];
  index: number;
  select: (index: number) => void;
  options: Metric[];
  metric: Metric;
  setMetric: (key: Metric) => void;
}
export function TrendChart({ rows, index, select, options, metric, setMetric }: Props) {
  const c = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  const start = Math.max(0, rows.length - 4 * (Math.floor((rows.length - 1 - index) / 4) + 1));
  const end = Math.min(rows.length, start + (start === 0 ? rows.length % 4 || 4 : 4));
  const visible = rows.slice(start, end);
  const values = visible.flatMap((row) => (row[metric] === null ? [] : [row[metric]]));
  const min = Math.min(...values),
    max = Math.max(...values);
  const y = (v: number) => (max === min ? 74 : 125 - ((v - min) * 100) / (max - min));
  const path = visible
    .map((row, i) => {
      const v = row[metric];
      return v === null
        ? ''
        : (visible[i - 1]?.[metric] != null ? 'L' : 'M') + ((i + 0.5) * 100) / visible.length + ' ' + y(v);
    })
    .join(' ');
  const selected = rows[index]!;
  const prev = rows[index - 1];
  const delta = difference(selected, prev, metric, options.includes('weight'));
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 21, color: c.text, fontWeight: '800' }}>
          {valueFor(selected[metric], metric)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={{
            flex: 1,
            minHeight: 44,
            justifyContent: 'center',
            backgroundColor: c.secondarySurface,
            borderRadius: 12,
            padding: 8,
          }}
        >
          <Text style={{ color: c.secondaryText, fontWeight: '700', textAlign: 'center' }}>
            {labelFor(metric)} {expanded ? '▴' : '▾'}
          </Text>
        </Pressable>
      </View>
      {expanded
        ? options.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: key === metric }}
              style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() => {
                setMetric(key);
                setExpanded(false);
              }}
            >
              <Text style={{ color: key === metric ? c.primary : c.text, fontWeight: '700' }}>
                {labelFor(key)}
                {key === metric ? ' ✓' : ''}
              </Text>
            </Pressable>
          ))
        : null}
      <View style={{ height: 168 }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          <Svg height={168} width="100%" viewBox="0 0 100 168" preserveAspectRatio="none">
            {[25, 75, 125].map((n) => (
              <Line key={n} x1={0} x2={100} y1={n} y2={n} stroke={c.border} strokeWidth={1} />
            ))}
            {path.trim() ? (
              <Path
                d={path}
                stroke={c.primary}
                fill="none"
                strokeWidth={2.5}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </Svg>
        </View>
        <View style={{ flexDirection: 'row', flex: 1 }}>
          {visible.map((row, i) => {
            const v = row[metric],
              active = i + start === index,
              height = v === null ? 75 : y(v);
            return (
              <Pressable
                key={row.sessionId}
                onPress={() => select(i + start)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={localDate(row.date) + ': ' + valueFor(v, metric)}
                style={{ flex: 1, alignItems: 'center' }}
              >
                <Text
                  style={{
                    position: 'absolute',
                    top: height - 25,
                    color: active ? c.primary : c.text,
                    fontWeight: '800',
                    fontSize: 12,
                  }}
                >
                  {v === null ? '—' : fmt(v)}
                </Text>
                {v === null ? null : (
                  <View
                    style={{
                      position: 'absolute',
                      top: height - 7,
                      borderWidth: active ? 3 : 0,
                      borderColor: c.primary,
                      backgroundColor: active ? c.surface : c.primary,
                      borderRadius: 7,
                      width: 14,
                      height: 14,
                    }}
                  />
                )}
                <Text
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    fontSize: 12,
                    fontWeight: active ? '800' : '500',
                    color: active ? c.primary : c.muted,
                  }}
                >
                  {localDate(row.date, false)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: c.secondarySurface,
          borderRadius: 12,
        }}
      >
        <Pressable
          disabled={index === 0}
          accessibilityRole="button"
          accessibilityLabel="Предыдущее выполнение"
          onPress={() => select(index - 1)}
          style={{ padding: 12 }}
        >
          <Text style={{ fontSize: 22, color: index === 0 ? c.muted : c.primary }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}>
          <Text style={{ color: c.secondaryText, fontWeight: '800' }}>{localDate(selected.date)}</Text>
          <Text style={{ color: c.secondaryText, fontSize: 12, textAlign: 'center' }}>
            {selected[metric] === null
              ? 'Нет замера'
              : !prev
                ? 'Первое выполнение'
                : delta === null
                  ? 'Нет сопоставимых данных'
                  : delta === 0
                    ? 'Без изменений'
                    : (delta > 0 ? '+' : '') + valueFor(delta, metric) + ' к ' + localDate(prev.date)}
          </Text>
        </View>
        <Pressable
          disabled={index === rows.length - 1}
          accessibilityRole="button"
          accessibilityLabel="Следующее выполнение"
          onPress={() => select(index + 1)}
          style={{ padding: 12 }}
        >
          <Text style={{ fontSize: 22, color: index === rows.length - 1 ? c.muted : c.primary }}>›</Text>
        </Pressable>
      </View>
    </Card>
  );
}
