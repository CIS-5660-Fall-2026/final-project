"""Original pixel assets. Deterministic, editable shapes; no extracted game art."""
from PIL import Image,ImageDraw,ImageFilter
from pathlib import Path
import random,json,base64,hashlib,math
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets';OUT.mkdir(exist_ok=True)
sprites={}; ink='#101b23'; dark='#263b43'; green='#648f61';light='#b7d99b';gold='#edbd70';red='#d96859';steel='#91b6b7';white='#e5eace'
def canvas(w,h):
    im=Image.new('RGBA',(w,h));return im,ImageDraw.Draw(im)
def box(d,xy,c):d.rectangle(tuple(round(n) for n in xy),fill=c)
def poly(d,pts,c,outline=None):d.polygon(pts,fill=c,outline=outline)
def ell(d,xy,c):d.ellipse(tuple(round(n) for n in xy),fill=c)
def put(name,im):sprites[name]=im
def outlined(im):
    mask=im.getchannel('A');edge=mask.filter(ImageFilter.MaxFilter(3));o=Image.new('RGBA',im.size,ink);o.putalpha(edge);o.alpha_composite(im);return o

# Hand-painted tile families: quiet floor, stone courses, chipped edges and moss.
for i in range(16):
    rng=random.Random(71+i);im,d=canvas(16,16);base=rng.choice(['#34494a','#354b4b','#384e4b','#344a48']);box(d,(0,0,15,15),base)
    for y in (0,8):
        d.line((0,y,15,y),fill='#2c4042');d.line((0,y+1,15,y+1),fill='#415651')
        x=3 if y==0 else 11;d.line((x,y+1,x,y+7),fill='#2e4343')
    for n in range(7):
        x,y=rng.randint(1,14),rng.randint(1,14);box(d,(x,y,x+1,y),rng.choice(['#3f5650','#3a514b','#2f4443']))
    if i%3==0:
        d.line((6,3,7,5,5,7,6,9),fill='#273c3c');d.point((8,5),fill='#4e6356')
    if i>10:
        for n in range(10):x,y=rng.randint(0,8),rng.randint(8,15);box(d,(x,y,x+1,y),rng.choice(['#486247','#516e4b','#314b3c']))
    put('floor'+str(i),im)
for i in range(4):
    im,d=canvas(16,24);box(d,(0,0,15,23),'#182b31');box(d,(0,1,15,6),'#52695f');box(d,(1,1,14,2),'#809080');box(d,(1,7,15,22),'#30494a')
    for y in (8,15):
        d.line((0,y,15,y),fill='#182c32');d.line((0,y+1,15,y+1),fill='#455e59');d.line(((i*5+y)%12,y,(i*5+y)%12,y+6),fill='#243b40')
    box(d,(0,22,15,23),'#13272f');box(d,(0,7,1,20),'#223b40')
    if i!=0:
        for x,y in [(3,3),(4,4),(9,6),(10,7),(10,8),(11,9),(4,7),(5,9)]:box(d,(x,y,x+2,y+1),green if y<7 else '#436b50')
    put('wall'+str(i),im)

def knight(frame,back=False):
    im,d=canvas(32,38);step=[0,1,2,1,0,-1,-2,-1][frame];bob=1 if frame in (1,2,5,6) else 0
    # Legs and leather boots.
    box(d,(10,27,14,32+step),dark);box(d,(18,27,21,32-step),dark)
    box(d,(9,31+step,14,34+step),ink);box(d,(18,31-step,23,34-step),ink)
    box(d,(10,31+step,14,32+step),'#728b87');box(d,(18,31-step,22,32-step),'#728b87')
    # Scarf tails have an independent wave.
    poly(d,[(12,18+bob),(7,20+bob),(3,18+step//2),(5,24+step//2),(12,24+bob)],'#7d3340',ink)
    d.line((5,21+step//2,10,22+bob),fill=red,width=2)
    poly(d,[(10,19+bob),(22,19+bob),(24,27+bob),(19,31),(11,30),(8,25+bob)],'#496b73',ink)
    box(d,(12,20+bob,20,26+bob),steel);box(d,(12,20+bob,14,25+bob),'#c3d5c0');box(d,(9,27,22,29),'#553c38');box(d,(15,27,17,29),gold)
    ell(d,(7,19+bob,12,25+bob),'#759596');ell(d,(21,19+bob,25,25+bob),'#759596')
    box(d,(8,22+bob,10,25+bob),'#adc9b6');box(d,(22,23+bob,24,27+bob),'#a7c1ac')
    # Helmet silhouette, segmented crown and very dark visor.
    poly(d,[(8,10+bob),(11,6+bob),(21,6+bob),(25,10+bob),(24,18+bob),(21,21+bob),(10,20+bob),(7,16+bob)],'#63888f',ink)
    box(d,(11,7+bob,20,8+bob),'#dce2c8');box(d,(9,9+bob,13,12+bob),'#b9cfbd');box(d,(14,8+bob,22,10+bob),'#a1beb4')
    d.line((16,7+bob,16,12+bob),fill='#44646f');box(d,(8,13+bob,24,16+bob),'#182731')
    if not back:
        box(d,(12,14+bob,14,15+bob),'#f4d991');box(d,(20,14+bob,22,15+bob),'#f4d991');box(d,(17,13+bob,18,19+bob),'#91afb1')
    else:
        box(d,(11,12+bob,22,17+bob),'#63888f');d.line((16,10+bob,16,18+bob),fill='#a4bcb5');box(d,(13,23+bob,20,28+bob),'#384e54')
    box(d,(9,19+bob,23,21+bob),'#b34d4f');box(d,(11,19+bob,20,19+bob),'#ed8270')
    return im
for back in (False,True):
    for f in range(8):put(('knight-up' if back else 'knight-')+str(f),knight(f,back))

def monster(kind,f):
    im,d=canvas(36,40);bob=f%4 in (1,2);b=int(bob);s=[0,1,2,1,0,-1,-2,-1][f]
    if kind in ('grunt','guard','shaman'):
        for x,k in [(11,s),(22,-s)]:box(d,(x,30,x+4,35+k),ink);box(d,(x,30,x+3,32+k),'#73894e')
        robe='#8b5c43' if kind=='grunt' else '#56746f' if kind=='guard' else '#72588b'
        poly(d,[(10,21+b),(26,21+b),(29,31),(24,34),(9,33),(7,30)],robe,ink)
        box(d,(12,24+b,23,30),('#a38059' if kind=='grunt' else '#829889' if kind=='guard' else '#98729e'))
        box(d,(9,30,26,32),'#3c3635');box(d,(17,30,20,32),gold)
        poly(d,[(10,10+b),(7,8+b),(5,15+b),(11,19+b),(25,19+b),(32,13+b),(30,9+b),(25,11+b)],'#68945b',ink)
        ell(d,(10,7+b,27,24+b),'#6e9b61');box(d,(13,9+b,22,10+b),'#9cba74');box(d,(12,16+b,16,18+b),ink);box(d,(22,16+b,26,18+b),ink)
        box(d,(14,16+b,15,17+b),'#f8d887');box(d,(23,16+b,24,17+b),'#f8d887');box(d,(19,18+b,22,21+b),'#a3b975');box(d,(14,23+b,23,24+b),'#263e37')
        box(d,(15,23+b,16,25+b),white);box(d,(23,23+b,24,25+b),white)
        if kind=='guard':
            poly(d,[(10,12+b),(12,6+b),(24,5+b),(28,12+b)],'#526b73',ink);d.line((12,8+b,24,7+b),fill=steel,width=2)
            poly(d,[(3,23),(10,21),(13,24),(11,34),(7,37),(3,32)],'#715b48',ink);box(d,(5,24,9,31),'#bd9563');d.line((30,17,29,34),fill='#b7c9b6',width=2)
        if kind=='shaman':
            poly(d,[(8,12+b),(15,0+b),(23,4+b),(29,13+b)],'#554c77',ink);box(d,(12,10+b,28,13+b),'#9c739a');ell(d,(18,4+b,21,8+b),gold)
            d.line((32,10,31,35),fill='#74523e',width=3);ell(d,(28,4+b,35,12+b),'#345c61');ell(d,(30,5+b,34,9+b),'#b7edd2')
        if kind=='grunt':box(d,(25,25+b,34,28+b),ink);box(d,(27,24+b,33,26+b),'#b6b9a0');box(d,(27,28+b,29,31+b),'#69513e')
    elif kind=='boar':
        for x,k in [(9,s),(25,-s)]:box(d,(x,29,x+4,35+k),'#3e3537');box(d,(x,34+k,x+5,36+k),ink)
        ell(d,(3,13+b,33,33+b),'#765446');ell(d,(7,13+b,30,29+b),'#a08059');poly(d,[(5,18+b),(9,7+b),(13,17+b),(18,7+b),(21,16+b),(27,9+b),(30,20+b)],'#415a47',ink)
        ell(d,(8,21+b,31,33+b),'#ad8964');box(d,(17,27+b,32,32+b),'#cfaa7c');box(d,(23,28+b,25,29+b),dark);box(d,(29,28+b,30,29+b),dark)
        box(d,(12,24+b,16,26+b),ink);box(d,(13,24+b,15,25+b),'#f5c976');poly(d,[(15,28+b),(12,25+b),(11,31+b),(16,33+b)],white,ink);poly(d,[(29,30+b),(33,25+b),(34,32+b),(30,34+b)],white,ink)
    elif kind=='flower':
        poly(d,[(17,20),(11,30),(4,28),(8,35),(17,36),(30,34),(32,27),(23,31),(22,19)],'#4b7756',ink);d.line((19,20,18,33),fill='#a0b879',width=3)
        for a in range(6):
            x=18+math.cos(a*math.pi/3)*10;y=17+b+math.sin(a*math.pi/3)*8;ell(d,(x-5,y-6,x+5,y+6),'#826086');ell(d,(x-3,y-4,x+3,y+3),'#b887a0')
        ell(d,(11,12+b,25,24+b),'#252e3b');ell(d,(14,15+b,23,21+b),'#ecbf82');box(d,(17,17+b,21,20+b),'#70485f');box(d,(13,10+b,15,12+b),white)
    return im
for k in ('grunt','guard','shaman','boar','flower'):
    for f in range(8):put(k+str(f),monster(k,f))

def boss(f,rage=False):
    im,d=canvas(72,80);b=f%4 in(1,2);b=int(b);robe='#75485b' if rage else '#315b53';trim='#e3a078' if rage else '#9bba78'
    ell(d,(17,65,58,76),ink);poly(d,[(20,35+b),(51,33+b),(59,67),(51,72),(41,68),(32,74),(16,70),(11,64)],robe,ink)
    poly(d,[(29,39+b),(40,40+b),(48,67),(37,69),(29,63)],'#945563' if rage else '#538373')
    d.line((22,40+b,17,66,24,69,31,65,37,70,46,66,53,68),fill=trim,width=2)
    for y in (47,54,61):poly(d,[(35,y),(38,y+3),(35,y+5),(32,y+3)],gold)
    # Knotted antlers.
    for side in (-1,1):
        pts=[(35+side*10,26+b),(35+side*20,16+b),(35+side*22,6),(35+side*27,3)]
        d.line(pts,fill=ink,width=6);d.line(pts,fill='#b9aa79',width=3)
        d.line((35+side*20,16+b,35+side*29,13,35+side*30,7),fill='#b9aa79',width=3)
        d.line((35+side*22,7,35+side*16,3,35+side*16,0),fill='#d1c699',width=2)
    poly(d,[(22,19+b),(33,14+b),(46,18+b),(50,31+b),(43,44+b),(34,48+b),(24,40+b),(19,27+b)],'#9d9e75',ink)
    poly(d,[(25,21+b),(32,18+b),(35,22+b),(36,43+b),(29,37+b)],'#e0d7a8')
    poly(d,[(25,27+b),(31,29+b),(29,34+b),(24,32+b)],ink);poly(d,[(38,29+b),(45,26+b),(44,32+b),(39,34+b)],ink)
    box(d,(26,29+b,29,31+b),'#ffa55b' if rage else '#b5f7b5');box(d,(40,29+b,43,31+b),'#ffa55b' if rage else '#b5f7b5')
    d.line((32,36+b,33,41+b,38,40+b),fill='#555b51',width=2)
    # Arms and staff.
    poly(d,[(19,39+b),(8,48+b),(10,58+b),(20,53+b)],robe,ink);box(d,(9,49+b,15,55+b),'#d8c393')
    poly(d,[(49,38+b),(62,43+b),(63,51+b),(51,51+b)],robe,ink);box(d,(57,44+b,64,50+b),'#d8c393')
    d.line((65,20,61,73),fill=ink,width=6);d.line((65,20,61,73),fill='#8f7150',width=3)
    poly(d,[(61,23),(56,14),(61,5),(69,7),(71,17),(66,23)],trim,ink)
    ell(d,(61,10,68,18),'#ff8d6a' if rage else '#b6f0c0');box(d,(63,10,65,13),'#fff1be')
    return im
for rage in (False,True):
    for f in range(8):put(('boss-rage' if rage else 'boss')+str(f),boss(f,rage))

# Readable weapon silhouettes; highlights are single source pixels.
for kind in ('pistol','smg','shotgun','sniper','bow','rocket','wand','sword'):
    im,d=canvas(40,22)
    if kind in ('pistol','smg','shotgun','sniper'):
        length={'pistol':21,'smg':26,'shotgun':32,'sniper':37}[kind]
        box(d,(4,8,length,13),ink);box(d,(6,8,length-2,10),'#b3c4b9');box(d,(7,11,length-1,12),'#6c8c92');box(d,(7,12,11,18),'#684b3a');box(d,(8,13,10,17),'#b08657');box(d,(length,9,length+1,12),'#53666b')
        if kind=='smg':box(d,(15,13,19,19),ink);box(d,(16,14,18,18),steel);box(d,(6,6,23,7),dark)
        if kind=='shotgun':box(d,(0,11,10,15),'#785039');box(d,(17,12,24,14),gold);box(d,(21,6,31,7),steel)
        if kind=='sniper':box(d,(16,3,27,6),ink);box(d,(17,3,24,4),'#86b6bb');box(d,(14,6,29,7),dark);box(d,(0,11,8,15),'#576b53')
    if kind=='bow':
        d.line((19,2,27,5,30,10,27,17,19,20),fill=ink,width=4);d.line((19,2,26,6,28,10,26,16,19,20),fill='#c1a479',width=2);d.line((19,2,18,20),fill='#dce5ce');d.line((4,11,37,11),fill='#c1a479');poly(d,[(33,8),(39,11),(33,14)],steel)
    if kind=='rocket':
        poly(d,[(3,5),(8,3),(33,4),(38,7),(38,13),(33,16),(6,16),(2,12)],'#344e51',ink);box(d,(8,5,31,7),'#8b9c70');box(d,(5,10,33,14),'#556f59');box(d,(10,5,12,15),gold);box(d,(30,4,33,16),gold);box(d,(10,16,16,20),'#624a3f');box(d,(37,7,39,13),'#121d26')
    if kind=='wand':
        d.line((4,12,29,10),fill=ink,width=5);d.line((4,11,29,9),fill='#9c7951',width=2);poly(d,[(26,5),(31,1),(37,4),(39,10),(34,16),(28,15),(24,10)],'#62906e',ink);poly(d,[(30,5),(35,5),(36,10),(32,13),(28,10)],'#b5efba');box(d,(30,5,32,7),white)
    if kind=='sword':
        box(d,(2,10,11,13),'#77513c');box(d,(9,5,12,18),gold);poly(d,[(13,8),(33,8),(39,11),(33,14),(13,14)],steel,ink);d.line((14,9,32,9,37,11),fill='#f0efd1');d.line((13,12,33,12),fill='#72989b');box(d,(3,9,4,14),gold)
    put(kind,im)

for f in range(4):
    im,d=canvas(18,36);box(d,(7,16,10,31),'#593f33');box(d,(5,26,12,30),'#293840');box(d,(5,17,12,20),gold)
    poly(d,[(5,18),(2,12),(5,7),(6,3+f%2),(9,8),(12,1+f),(14,9),(15,13),(12,19)],'#b55239');poly(d,[(6,17),(5,11),(8,6+f%2),(10,11),(12,7),(12,15),(10,18)],'#efac54');poly(d,[(8,16),(8,12),(10,10),(11,16)],'#ffe3a0');put('torch'+str(f),im)
for i in range(4):
    im,d=canvas(32,26)
    for j in range(6):
        x=3+j*4;y=20-(j+i)%4;poly(d,[(x,24),(x-3,y-7),(x+2,y-2),(x+3,y-8),(x+4,23)],['#477253','#527e54','#628957'][j%3])
    if i%2:box(d,(12,13,14,15),'#dcbd80');box(d,(23,16,25,17),'#9fca72')
    put('grass'+str(i),im)
    im,d=canvas(24,20);d.line((3,16,18,8),fill='#94a995',width=2);ell(d,(14,5,22,11),'#c4c8a0');box(d,(17,7,18,8),ink);box(d,(21,8,22,10),ink);d.line((6,5,11,15),fill='#718c80',width=2);put('bones'+str(i),im)
    im,d=canvas(24,20);ell(d,(3,9,18,17),'#293f41');box(d,(7,9,14,11),'#5e786b');box(d,(16,15,20,17),'#769078');put('pebble'+str(i),im)
    im,d=canvas(24,22);box(d,(8,12,11,20),'#b7b994');ell(d,(3,5,17,13),'#927367');box(d,(6,7,8,9),'#dcc8a2');box(d,(12,9,14,10),'#dac59d');put('mushroom'+str(i),im)

im,d=canvas(40,58);ell(d,(1,44,38,56),ink);box(d,(4,42,35,51),'#46645b');box(d,(7,40,32,44),'#93a78a');box(d,(9,9,29,40),'#526d64');box(d,(10,10,14,38),'#8c9e83');box(d,(26,10,29,40),'#304e4c');box(d,(5,5,34,12),'#657e6d');box(d,(6,5,32,7),'#a3af8d');box(d,(8,2,31,5),'#485f5a')
d.line((20,14,18,21,21,25,18,30,20,37),fill='#2c4949');box(d,(6,6,13,9),'#769851');box(d,(25,12,31,16),'#5a874f');d.line((29,15,30,28,26,31),fill='#5c8653',width=2);put('pillar',im)
for state in (0,1):
    im,d=canvas(38,30);box(d,(3,12,34,26),ink);box(d,(5,14,32,24),'#986c44');box(d,(6,15,31,16),'#c89e61');box(d,(6,22,31,24),'#684934');box(d,(8,12,11,25),gold);box(d,(26,12,29,25),gold)
    if not state:
        poly(d,[(3,12),(6,5),(31,5),(35,12),(35,16),(3,16)],'#a57948',ink);box(d,(6,6,31,8),'#e3b96f');box(d,(8,5,11,16),gold);box(d,(26,5,29,16),gold);box(d,(17,13,22,19),ink);box(d,(18,14,21,17),gold)
    else:
        box(d,(5,0,32,10),'#744f33');box(d,(6,1,31,3),gold);box(d,(6,12,31,14),'#30262a');box(d,(8,10,11,12),gold);box(d,(26,10,29,12),gold)
    put('chest'+str(state),im)
im,d=canvas(32,34);box(d,(2,3,29,30),ink);box(d,(4,5,27,28),'#8c6546');box(d,(5,6,26,8),'#c39c64');box(d,(4,24,27,27),'#594532');d.line((6,10,25,24),fill='#c39c64',width=3);d.line((6,24,25,10),fill='#684a36',width=3)
for x in (6,24):
    for y in (6,26):box(d,(x,y,x+1,y+1),'#e0bd75')
put('crate',im)
im,d=canvas(28,36);ell(d,(3,4,24,32),'#815148');box(d,(4,10,23,27),'#976554');ell(d,(3,3,24,12),'#b28861');ell(d,(6,5,21,10),'#594136');box(d,(3,11,24,14),'#384c51');box(d,(3,26,24,29),'#384c51');box(d,(6,15,7,25),'#c0885d');poly(d,[(13,16),(9,22),(12,25),(17,25),(20,21),(16,17)],'#da9b61');put('barrel',im)
for f in range(4):
    im,d=canvas(40,48);b=f%2;poly(d,[(7,22),(30,22),(34,42),(5,42)],'#675477',ink);box(d,(11,24,27,36),'#9b7488');box(d,(8,38,30,41),'#bf9b73');box(d,(11,41,16,45),dark);box(d,(23,41,29,45),dark)
    ell(d,(10,9+b,30,27+b),'#ceab84');box(d,(11,17+b,16,20+b),ink);box(d,(23,17+b,28,20+b),ink);d.line((17,19+b,22,19+b),fill=ink);box(d,(17,24+b,24,25+b),'#785e51')
    poly(d,[(5,13+b),(12,5+b),(24,6+b),(31,11+b),(34,14+b)],'#58716a',ink);box(d,(8,11+b,33,14+b),'#75937b');box(d,(11,8+b,16,10+b),gold);put('merchant'+str(f),im)
im,d=canvas(50,70);box(d,(4,57,44,65),'#344f50');box(d,(8,53,40,59),'#7e9780');poly(d,[(14,48),(18,19),(31,17),(37,48)],'#617a6e',ink);ell(d,(16,5,33,23),'#95a48a');box(d,(19,10,23,13),'#334c4c');box(d,(28,10,31,13),'#334c4c');d.line((26,13,23,18,28,19),fill='#3d5552');d.line((15,30,31,27),fill='#a0ae8e',width=3);box(d,(22,30,25,47),'#9bad83');box(d,(34,32,39,55),'#6d8563');put('statue',im)
im,d=canvas(54,50);ell(d,(3,27,50,45),'#243b42');ell(d,(6,25,47,41),'#8b9b7d');ell(d,(9,26,44,38),'#385d5b');poly(d,[(23,24),(16,16),(21,2),(30,4),(36,16),(29,26)],'#87caa4',ink);poly(d,[(24,5),(22,16),(26,22),(29,15)],'#e0edb5');put('shrine',im)

def icon(kind):
    im,d=canvas(20,20)
    if kind=='heart':poly(d,[(2,4),(6,2),(10,6),(14,2),(18,4),(18,10),(10,18),(2,10)],'#c65459',ink);box(d,(4,4,6,7),'#ffad92');d.line((7,14,10,16,15,11),fill='#863b4e',width=2)
    if kind=='shield':poly(d,[(2,3),(10,1),(18,3),(17,13),(10,19),(3,13)],'#679bb1',ink);poly(d,[(4,5),(9,3),(9,15),(6,13)],'#bddad5');d.line((11,4,15,5,15,12,11,15),fill='#91c3c5')
    if kind=='energy':poly(d,[(10,1),(17,6),(15,14),(10,19),(4,14),(3,6)],'#518dc0',ink);poly(d,[(10,3),(11,10),(5,7)],'#c3eef0');poly(d,[(11,10),(15,7),(14,13),(11,16)],'#8abddb')
    if kind=='gold':ell(d,(2,2,17,17),'#6d4b32');ell(d,(3,2,16,15),'#e5ab55');ell(d,(5,3,14,12),'#f8d87d');d.line((9,5,7,7,12,9,10,12),fill='#bd813e',width=2)
    if kind=='heal':box(d,(7,1,13,4),'#b59161');poly(d,[(6,4),(14,4),(14,8),(18,12),(17,18),(3,18),(2,12),(6,8)],'#adc7be',ink);box(d,(5,11,15,16),'#cf675e');box(d,(8,9,11,17),'#f8d99d');box(d,(5,12,14,14),'#f8d99d');box(d,(4,10,5,14),'#f5e8c2')
    if kind=='eye':poly(d,[(1,10),(6,5),(14,5),(19,10),(14,15),(6,15)],'#dccc94',ink);ell(d,(7,6,13,14),'#527e78');box(d,(9,8,11,12),ink)
    if kind=='wing':poly(d,[(3,16),(5,5),(18,2),(15,7),(19,5),(14,12),(17,10),(10,17)],'#c4d5b5',ink);d.line((5,16,13,7),fill='#728f87')
    if kind=='flame':poly(d,[(10,1),(12,7),(16,4),(18,12),(14,18),(5,18),(2,12),(6,6),(6,11)],'#de7759',ink);poly(d,[(10,8),(14,13),(11,17),(6,15)],'#f5cf7b')
    if kind=='sword':poly(d,[(4,18),(2,16),(6,12),(4,10),(6,8),(8,10),(15,1),(19,1),(18,5),(10,12),(12,14),(10,16),(8,14)],steel,ink);d.line((9,10,16,3),fill=white)
    if kind=='shotgun':
        for x in (3,8,13):box(d,(x,4,x+3,14),'#e5bb6d');box(d,(x,4,x+3,6),'#e3e0c3');box(d,(x,13,x+3,15),'#825544')
    return im
for k in ('heart','shield','energy','gold','heal','eye','wing','flame','sword','shotgun'):put('icon-'+k,icon(k))
im,d=canvas(10,10);ell(d,(1,1,8,8),'#211f32');ell(d,(2,2,7,7),'#ed718e');box(d,(3,2,5,3),'#ffcfad');put('bullet-enemy',im)
im,d=canvas(12,6);box(d,(1,1,9,4),'#b36f42');box(d,(3,1,10,3),'#f6c67c');box(d,(4,1,10,2),'#fff0b6');put('bullet-player',im)
im,d=canvas(16,8);poly(d,[(1,1),(11,1),(15,4),(11,6),(1,6)],'#727f6b',ink);box(d,(2,2,10,3),gold);put('bullet-rocket',im)
im,d=canvas(12,12);poly(d,[(6,0),(8,4),(12,6),(8,8),(6,12),(4,8),(0,6),(4,4)],'#f3c994');box(d,(5,4,7,7),white);put('spark',im)
im,d=canvas(32,12);ell(d,(0,0,31,11),(6,18,26,120));put('shadow',im)

# Pack with transparent gutters, keep source dimensions for nearest-neighbor display.
width=1024;x=y=2;row=0;frames={};placements=[]
for name,im in sprites.items():
    w,h=im.size
    if x+w+2>width:x=2;y+=row+4;row=0
    frames[name]={'frame':{'x':x,'y':y,'w':w,'h':h},'rotated':False,'trimmed':False,'spriteSourceSize':{'x':0,'y':0,'w':w,'h':h},'sourceSize':{'w':w,'h':h}}
    placements.append((im,x,y));x+=w+4;row=max(row,h)
height=2**math.ceil(math.log2(y+row+2));atlas=Image.new('RGBA',(width,height))
for im,x,y in placements:atlas.alpha_composite(im,(x,y))
atlas.save(OUT/'atlas.png');data={'frames':frames,'meta':{'app':'Mossfire pixel atelier','version':'1','image':'atlas.png','format':'RGBA8888','size':{'w':width,'h':height},'scale':'1'}}
(OUT/'atlas.json').write_text(json.dumps(data),encoding='utf-8')
(OUT/'atlas-data.js').write_text('window.MOSS_ART='+json.dumps({'image':'data:image/png;base64,'+base64.b64encode((OUT/'atlas.png').read_bytes()).decode(),'atlas':data})+';',encoding='utf-8')
iconim=Image.new('RGBA',(64,64),'#1b3035');iconim.alpha_composite(knight(0).resize((48,57),Image.Resampling.NEAREST),(8,3));iconim.save(OUT/'icon.png');iconim.save(OUT/'icon.ico')
preview=Image.new('RGB',(800,600),'#172b32');dr=ImageDraw.Draw(preview)
for i,(name,im) in enumerate(sprites.items()):
    if i>=140:break
    thumb=im.copy();thumb.thumbnail((42,45),Image.Resampling.NEAREST);xx=(i%16)*50;yy=(i//16)*65;preview.paste(thumb,(xx+2,yy+2),thumb);dr.text((xx+1,yy+49),name[:9],fill='#b9cdb4')
preview.save(OUT/'art-contact-sheet.png')
manifest={'name':'mossfire-original-pixel-atlas','version':'1.0.0','source':'tools/paint_assets.py','author':'Original assets authored for this project','license':'Project-owned original art; no third-party game sprites','spec':{'style':'Hand-shaped pixel fantasy forest ruins','tileSourcePixels':16,'frames':len(frames),'textureSize':[width,height],'filter':'nearest','alpha':'straight'},'files':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [OUT/'atlas.png',OUT/'atlas.json']}}
(OUT/'asset-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
print('Painted',len(frames),'frames /',atlas.size)
