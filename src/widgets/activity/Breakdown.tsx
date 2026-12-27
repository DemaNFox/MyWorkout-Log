import { useState } from 'react';
import { View } from 'react-native';
import { Card } from '@shared/ui/Card';
import { shortDate, type Report } from '@entities/analytics/lib/overview';
import { Bar, Choices, Label, Link, Row, type Panel } from './Controls';
type Props = { data: Report; go: (p: Panel) => void; choose: (key: string) => void };
export function Load({ data, go }: Props) {
  const [mode, set] = useState(0);
  const { groups, current } = data;
  return (
    <Card>
      <Label large>Основные группы мышц</Label>
      <Choices items={['Подходы', 'Последний раз']} value={mode} onChange={set} />
      {groups.map((g) => (
        <View key={g.name}>
          <Row>
            <Label>{g.name}</Label>
            <Label>{mode ? shortDate(g.last) : g.sets}</Label>
          </Row>
          {!mode ? <Bar max={groups[0]!.sets} value={g.sets} /> : null}
        </View>
      ))}
      <Label muted>Всего подходов · {current.sets}</Label>
      <Link label="Частота упражнений ›" onPress={() => go('Частота')} />
    </Card>
  );
}
export function Frequency({ data, go, choose }: Props) {
  const [mode, set] = useState(0);
  return (
    <Card>
      <Label large>По упражнениям</Label>
      <Choices items={['Частота', 'Интервалы']} value={mode} onChange={set} />
      <Label muted>
        {mode
          ? 'Среднее между тренировками с упражнением. Для расчёта нужно два занятия.'
          : 'В скольких тренировках встречалось упражнение'}
      </Label>
      {!data.frequency.length ? <Label>За этот период нет подходов.</Label> : null}
      {data.frequency.map((item) => (
        <View key={item.key}>
          <Link label={item.name + ' ›'} onPress={() => choose(item.key)} />
          <Row>
            <Label muted>
              {item.mode} · {shortDate(item.last)}
            </Label>
            <Label>
              {mode
                ? item.interval === null
                  ? '—'
                  : String(item.interval).replace('.', ',') + ' дн.'
                : item.count}
            </Label>
          </Row>
          {!mode ? <Bar value={item.count} max={data.current.count} /> : null}
        </View>
      ))}
      <Link label="Календарь ›" onPress={() => go('Регулярность')} />
    </Card>
  );
}
