"""Render public README examples from fictional data. Run with Python and Pillow."""
from functools import lru_cache
from pathlib import Path
from math import sin, cos, pi
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / 'docs' / 'screenshots'
OUT.mkdir(exist_ok=True)
BG, CARD, SOFT, EDGE = '#101a18', '#1b2825', '#233e32', '#31423b'
INK, SUB, MINT, DARK = '#f1f6f2', '#afc2ba', '#6dd8af', '#10271d'
S = 2
W, H = 480, 960
screens = []
days = [1, 3, 5, 8, 10, 12, 14, 15, 17, 22, 24, 26]
titles = ['Верх тела', 'Ноги и корпус', 'Спина и плечи']


@lru_cache(None)
def font(size, bold):
    name = 'segoeuib' if bold else 'segoeui'
    path = Path('C:/Windows/Fonts') / (name + '.ttf')
    if not path.exists():
        path = 'DejaVuSans' + ('-Bold' if bold else '') + '.ttf'
    return ImageFont.truetype(str(path), size * S)


def text(x, y, value, size=19, color=INK, bold=False, anchor='l', width=None):
    face = font(size, bold)
    if width:
        while face.getlength(str(value)) > width*S:
            size -= 1
            assert size >= 13, value
            face = font(size, bold)
    rect = d.textbbox((x*S, y*S), str(value), font=face, anchor=anchor+'m')
    assert rect[0] >= 0 and rect[2] <= W*S and rect[3] <= H*S, value
    d.text((x*S, y*S), str(value), font=face, fill=color, anchor=anchor+'m')


def mid(x, y, label, size=19, color=INK, bold=True, width=None):
    text(x, y, label, size, color, bold, 'm', width)


def box(x, y, w, h, fill=CARD, r=22, edge=None):
    d.rounded_rectangle((x*S, y*S, (x+w)*S, (y+h)*S), r*S, fill, edge, width=S)


def line(points, color=EDGE, weight=2):
    d.line([(x*S, y*S) for x, y in points], fill=color, width=weight*S, joint='curve')


def circle(x, y, radius, color, outline=None, weight=2):
    d.ellipse(((x-radius)*S, (y-radius)*S, (x+radius)*S, (y+radius)*S),
              fill=color, outline=outline, width=weight*S)


def clock(x, y, color, r=12):
    circle(x, y, r, None, color, 2)
    line([(x, y-r*.6), (x, y), (x+r*.48, y+r*.22)], color, 2)


def screen(title='', eyebrow='', tab=None):
    global im, d
    im = Image.new('RGB', (W*S, H*S), BG)
    d = ImageDraw.Draw(im)
    text(28, 27, '18:40', 16, INK, True)
    for i in range(4):
        box(386+i*5, 30-i*3, 3, 4+i*3, INK, 1)
    box(416, 21, 31, 14, None, 4, INK)
    box(419, 24, 21, 8, INK, 2)
    box(449, 25, 3, 6, INK, 1)
    if title:
        text(25, 74, eyebrow.upper(), 15, SUB, True)
        text(24, 116, title, 37, INK, True)
    if tab is None:
        return
    box(0, 864, W, 96, CARD, 0)
    line([(0, 864), (480, 864)], EDGE, 1)
    for i, label in enumerate(['Сегодня', 'Программы', 'История', 'Прогресс']):
        x, y = 60+i*120, 892
        c = MINT if tab == i else SUB
        if i == 0:
            box(x-12, y-10, 24, 22, None, 5, c)
            line([(x-12, y-3), (x+12, y-3)], c)
            for dx in [-6, 6]:
                line([(x+dx, y-13), (x+dx, y-7)], c, 3)
        elif i == 1:
            line([(x-17, y), (x+17, y)], c, 3)
            for dx in [-12, -7, 7, 12]:
                h = 6 if abs(dx) == 12 else 10
                box(x+dx-2, y-h, 4, 2*h, c, 2)
        elif i == 2:
            clock(x, y, c)
        else:
            line([(x-14,y+9), (x-4,y-3), (x+3,y+3), (x+14,y-10)], c, 3)
            for dx, dy in [(-14,9),(-4,-3),(3,3),(14,-10)]:
                circle(x+dx, y+dy, 3, c)
        mid(x, 922, label, 15, c, i == tab)
    grip()


def grip():
    box(172, 947, 136, 4, SUB, 2)


def save(name):
    screens.append(name)
    im.save(OUT/(name + '.png'), optimize=True)


def rail(y, labels, selected=0, x=24):
    w = (480-2*x-6*(len(labels)-1))/len(labels)
    for i, label in enumerate(labels):
        left = x+i*(w+6)
        box(left, y, w, 45, MINT if i == selected else SOFT, 13)
        mid(left+w/2, y+21, label, 17, DARK if i == selected else '#b3e9d0', True, w-10)


def scope(y):
    rail(y, ['Все программы', 'Текущая'])


def analytics(tab):
    screen('Прогресс', 'Динамика', 3)
    rail(157, ['Обзор','Упражнения','Регулярность'], tab)
    scope(214)


def row(y, left, right, size=22):
    text(45, y, left, size, INK, True)
    text(435, y, right, 17, MINT, True, 'r')


def stats(y, data):
    for x, (value, label) in zip([104, 240, 376], data):
        mid(x, y, value, 24, INK, True, 132)
        mid(x, y+30, label, 16, SUB, False, 130)


def calendar(y, weeks):
    for i, day in enumerate(['Пн','Вт','Ср','Чт','Пт','Сб','Вс']):
        x = 72+i*56
        mid(x, y, day, 16, SUB)
        for j in range(weeks):
            n = i+1+7*(j+4-weeks)
            active = n in days
            selected = n == 26 and weeks > 1
            cy = y+44+53*j
            box(x-23, cy-22, 46, 46, MINT if selected else SOFT if active else BG, 13)
            if weeks == 1:
                if active:
                    line([(x-9,cy),(x-3,cy+6),(x+9,cy-7)],MINT,3)
                else:
                    circle(x,cy,2,SUB)
                continue
            mid(x, cy-2, n, 18, DARK if selected else MINT if active else SUB, active)
            if active:
                circle(x, cy+15, 2, DARK if selected else MINT)


screen(tab=0)
text(24, 70, 'СЕГОДНЯ', 15, SUB, True)
text(24, 110, 'Хорошая тренировка', 34, INK, True)
text(24, 151, 'начинается здесь.', 34, INK, True)
text(24, 201, 'Программа «Сила и форма»', 18, SUB)
for x in [369,426]:
    box(x-24, 177, 48, 48, CARD, 13)
line([(353,201),(385,201)], MINT, 3)
for x in (358,362,376,380):
    box(x-1, 192, 3, 18, MINT, 1)
for i in range(8):
    a = pi*i/4
    line([(426+cos(a)*r,201+sin(a)*r) for r in (9,14)],MINT,4)
circle(426,201,11,MINT)
circle(426,201,5,CARD)
box(24, 247, 432, 242, MINT, 25)
text(48, 279, 'АКТИВНАЯ ПРОГРАММА', 15, DARK, True)
text(48, 327, 'День 1 · Верх тела', 31, DARK, True)
text(48, 367, 'Сила и форма', 19, DARK)
box(48, 397, 384, 56, DARK, 15)
mid(240, 424, 'Начать тренировку', 21, MINT)
mid(240, 470, 'Посмотреть программу ›', 16, DARK)
box(24, 511, 432, 241)
row(546, 'Эта неделя','Прогресс ›')
calendar(592, 1)
stats(689, [('3 из 3','Тренировки'),('2 ч 30 мин','Время'),('54','Подходы')])
text(24, 790, 'Другие дни', 22, INK, True)
box(24, 817, 432, 62)
text(46, 839, 'День 2 · Ноги и корпус', 18, INK, True)
save('today')

screen('Программы','Планирование',1)
text(24,165,'Тренируйся по своему плану.',19,SUB)
box(398, 143, 58, 54, SOFT, 14)
mid(427, 167,'+',32,MINT)
text(24, 239, 'Активная программа', 22, INK, True)
for i, title in enumerate(['Сила и форма','Домашний сплит','Базовый курс','Круговые тренировки']):
    y = 275+i*146
    box(24,y,432,128,MINT if not i else CARD,21)
    text(45,y+39,title,24,DARK if not i else INK,True,width=260)
    box(316,y+22,120,35,DARK if not i else EDGE,15)
    mid(376,y+38,'Неактивна' if i else 'Активна',15,SUB if i else MINT)
    text(45,y+88,'Открыть программу и тренировочные дни →',17,SUB if i else DARK,width=390)
save('programs')

screen('История','Журнал',2)
text(24,165,'Завершённые тренировки.',19,SUB)
scope(204)
text(24,292,'Тренировки · 12',23,INK,True)
for i,(day,duration) in enumerate([(26,52),(24,48),(22,50),(17,46)]):
    y=324+134*i
    box(24,y,432,120)
    text(45,y+28,titles[(2-i)%3],22,INK,True)
    text(45,y+60,f'Сила и форма  ·  {duration}:00',17,SUB)
    text(45,y+93,f'2027-02-{day}',16,SUB)
    box(305,y+74,130,33,SOFT,14)
    mid(370,y+89,'Завершена',16,MINT)
    for dy in [22,29,36]:
        circle(416,y+dy,2,SUB)
save('history')

screen('Верх тела','Тренировка')
text(24,169,'Упражнение 2 из 6',19,SUB)
text(456,169,'17%',18,MINT,True,'r')
box(24,197,432,8,EDGE,4)
box(24,197,72,8,MINT,4)
box(24,230,432,495)
row(269,'Жим гантелей лёжа','',25)
circle(420,270,13,None,MINT)
mid(420,269,'i',18,MINT)
text(45,311,'Готово',18,MINT,True)
text(435,311,'16 кг × 10',19,INK,True,'r')
text(45,348,'Отдых · 1:30',17,SUB)
line([(45,377),(435,377)])
text(45,406,'СЕЙЧАС · ПОДХОД 2 / 3',16,MINT,True)
for x,label,val in [(45,'Вес, кг',16),(247,'Повторения',10)]:
    text(x,448,label,18,SUB,True)
    box(x,469,188,61,BG,13,EDGE)
    text(x+16,498,val,25,INK,True)
box(45,551,390,51,SOFT,12)
text(64,575,'Нормально',18,INK,True)
line([(400,574),(407,581),(414,574)],MINT,3)
box(45,620,390,57,MINT,14)
mid(240,647,'Завершить подход',20,DARK)
text(45,700,'Подход 3 · далее',16,SUB)
box(24,747,432,172,CARD,16,EDGE)
text(42,789,'Отдых',17,SUB,True)
text(111,786,'1:24',32,INK,True)
for i,val in enumerate(['1:00','1:30','2:00']):
    x=197+i*83
    box(x,764,75,47,MINT if i==1 else SOFT,13)
    mid(x+37,787,val,18,DARK if i==1 else MINT)
box(42,839,167,56,BG,14,EDGE)
mid(125,865,'01  :  30',22,INK)
for x in [262,332,402]:
    box(x-28,839,56,56,SOFT,14)
d.polygon([(255*S,855*S),(273*S,867*S),(255*S,879*S)],fill=SUB)
box(323,858,18,18,MINT,3)
d.arc((391*S,856*S,413*S,878*S),-90,205,fill=MINT,width=3*S)
line([(396,850),(401,856),(396,862)],MINT,3)
grip()
save('workout')


def wallpaper(dim=False):
    screen()
    for y in range(960):
        t = (1+sin(y/183-1.3))/2
        rgb = tuple(int((a+b*t)*(.41 if dim else 1)) for a,b in [(10,47),(26,104),(38,79)])
        line([(0,y),(480,y)], rgb, 1)
    for layer, fill in enumerate(['#317771','#20565c','#174247','#102e36','#0c202b']):
        pts = [(x, 528+layer*80+50*sin(x/92+layer*2)+23*sin(x/49+layer)+sin(x/8)) for x in range(481)]
        d.polygon([(x*S,y*S) for x,y in pts+[(480,960),(0,960)]],fill=fill if not dim else '#0b1a20')
    c = '#547172' if dim else INK
    circle(240,65,10,None,c,3)
    box(226,65,28,21,c,5)
    mid(240,139,'Воскресенье, 28 февраля',21,c,False)
    mid(240,235,'18:42' if dim else '18:40',107,c,False)
    grip()


def alarm(x,y,r):
    clock(x,y,MINT,r)
    for side in (-1,1):
        line([(x+side*r*.55,y-r*1.1),(x+side*r*1.05,y-r*.62)],MINT,3)
        line([(x+side*r*.55,y+r*.84),(x+side*r*.82,y+r*1.12)],MINT,3)


wallpaper()
box(19,346,442,166,'#132828',29)
circle(60,386,21,SOFT)
alarm(60,386,10)
text(94,385,'Workout Logger',18,INK,True)
text(431,385,'01:24',24,MINT,True,'r')
text(42,437,'Отдых между подходами',24,INK,True)
text(42,476,'До 18:42:00',19,SUB)
save('countdown')

wallpaper(True)
box(32,326,416,312,CARD,31)
circle(240,403,44,SOFT)
alarm(240,404,21)
mid(240,480,'WORKOUT LOGGER',16,MINT)
mid(240,521,'Отдых завершён',30)
box(57,551,366,63,MINT,17)
mid(240,581,'Остановить сигнал',21,DARK)
save('alert')

analytics(0)
rail(226+48,['7 дней','14 дней','4 недели','12 недель'],2)
text(29,356,'‹ Ранее',18,MINT,True)
text(450,356,'01.02 — 28.02.2027',19,INK,True,'r')
box(24,388,432,454)
row(422,'По неделям','Сравнить ›')
stats(472,[('12','Занятия'),('10 ч 00 мин','Время'),('216','Подходы')])
rail(532,['Занятия','Время','Подходы'],0,46)
for i,n in enumerate([3,4,2,3]):
    x=94+i*97
    h=n*28
    box(x-25,733-h,50,h,MINT if i==3 else '#447660',8)
    mid(x,713-h,n,18,MINT if i==3 else INK)
    mid(x,754,f'{1+i*7:02}.02',17,MINT if i==3 else SUB)
box(45,782,390,46,SOFT,12)
text(61,804,'22.02 — 28.02',17,INK,True)
text(420,804,'3 трен.',17,MINT,True,'r')
save('overview')

analytics(1)
box(24,280,432,125)
text(45,308,'Жим гантелей лёжа',23,INK,True)
text(45,344,'Вес одной гантели',17,SUB)
text(45,378,'Сменить упражнение',18,MINT,True)
line([(245,376),(251,382),(257,376)],MINT,3)
box(24,424,432,350)
text(45,471,'30 повт.',26,INK,True)
box(187,445,248,50,SOFT,14)
mid(300,469,'Сумма повторений',18,MINT)
line([(399,467),(405,473),(411,467)],MINT,3)
for y in (551,599,647):
    line([(50,y),(430,y)],EDGE,1)
points=[(93+i*98,647-(n-25)*19) for i,n in enumerate([25,28,27,30])]
line(points,MINT,4)
for i,(x,y) in enumerate(points):
    circle(x,y,9 if i==3 else 6,CARD if i==3 else MINT,MINT,3)
    mid(x,y-26,[25,28,27,30][i],19,MINT if i==3 else INK)
    mid(x,677,f'{1+i*7:02}.02',17,MINT if i==3 else SUB)
box(45,701,390,59,SOFT,12)
mid(240,717,'22.02.2027',17,INK)
mid(240,741,'+3 повт. к 15.02.2027',16,MINT)
mid(68,727,'‹',27,MINT)
mid(412,727,'›',27,SUB)
box(24,790,432,65)
text(45,821,'Все подходы · 22.02.2027',21,INK,True)
save('progress')

analytics(2)
box(24,280,432,428)
mid(240,321,'1 февр. — 28 февр. 2027',20)
for x,v in [(69,'‹'),(411,'›')]:
    box(x-21,300,42,43,SOFT,11)
    mid(x,318,v,25,MINT)
calendar(375,4)
box(45,610,390,79,SOFT,15)
text(61,633,'Спина и плечи',20,INK,True)
text(61,665,'26 февр. · 52 мин · Подходы: 18',16,SUB)
mid(411,648,'›',26,MINT)
box(24,726,432,128)
row(754,'Ритм тренировок','Упражнения ›',21)
stats(798,[('3','В неделю'),('2,3','Интервал, дн.'),('5','Макс., дн.')])
save('regularity')

# The overview is a public, generated index of the same nine previews.
sheet = Image.new('RGB',(1504,2980),'#091311')
for i,name in enumerate(screens):
    with Image.open(OUT/(name+'.png')) as img:
        sheet.paste(img.resize((480,960),Image.Resampling.LANCZOS),
                    (16+496*(i%3),25+975*(i//3)))
sheet.save(OUT/'contact-sheet.png',optimize=True)
