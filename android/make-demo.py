"""Generate our silent, offline H.264 test clip and its matching poster. Pillow, ffmpeg."""
from PIL import Image, ImageDraw
import math,random,subprocess
W,H=768,432
def scene(t):
    im=Image.new("RGB",(W,H));d=ImageDraw.Draw(im)
    stops=[(0,(52,42,104)),(96,(175,89,138)),(172,(255,149,100)),(256,(255,209,133)),(257,(251,148,113)),(432,(32,38,81))]
    for (a,c),(b,v) in zip(stops,stops[1:]):
        for y in range(a,b):d.line((0,y,W,y),tuple(round(i+(j-i)*(y-a)/(b-a)) for i,j in zip(c,v)))
    rng=random.Random(42)
    for _ in range(48):
        x,y=rng.randrange(W),rng.randrange(105)
        d.point((x,y),'#ffdada')
    sun=514-1.2*t
    d.ellipse((sun-65,113+t*2,sun+65,243+t*2),fill='#fff0ad')
    for i in range(9):
        x=(60+127*i+t*4)%950-100;y=80+(i*31)%95
        d.polygon([(x,y),(x+50,y-6),(x+100,y)],'#ffbb91')
    for i,col in enumerate(['#c66970','#934f70','#623e67','#3b305a']):
        pts=[(0,257)]
        for x in range(0,W+4,4):
            u=x+t*(2+i)+130*i
            y=202+18*i-abs(x-500)*.18+math.sin(u*.022)*12+math.sin(u*.008)*25+math.sin(u*.17)*2
            pts.append((x,min(y,256)))
        d.polygon(pts+[(W,257)],col)
    for i in range(160):
        y=rng.randrange(258,432)
        x=(rng.randrange(W)+8*math.sin(i+t*1.6))
        d.line((x,y,x+rng.randrange(7,44),y),fill='#ffae89' if y<325 else '#a66a86')
    for i in range(92):
        y=258+i*1.6
        x=sun+math.sin(i*5+t*1.8)*(.4*i+8)
        r=2+rng.random()*(37-i*.28)
        d.line((x-r,y,x+r,y),fill='#ffce8d',width=2)
    x=245+t*10;y=343+3*math.sin(t*2)
    d.polygon([(x-52,y),(x+57,y-3),(x+41,y+10),(x-39,y+10)],'#211e40')
    d.line((x,y-114,x,y),fill='#2e2542',width=3)
    d.polygon([(x-5,y-111),(x-5,y-8),(x-48,y-6)],'#fff2cb')
    d.polygon([(x+4,y-91),(x+4,y-8),(x+44,y-11)],'#ff9964')
    for i in range(5):
        u=372+t*9+27*i;v=102+14*math.sin(i)
        a=5*math.cos(i+3*t)
        d.line([(u-10,v-a),(u,v+3),(u+10,v-a)],'#4c3651',2)
    for x in range(-20,W+20,3):
        h=max(0,100-min(x,W-x)*.57+18*math.sin((x+t*11)*.024))
        if h:
            d.line((x,H,x,H-h),fill='#171c38',width=5)
            if rng.random()<.19:
                d.polygon([(x-15,H-h+12),(x,H-h-rng.randrange(22,75)),(x+15,H-h+12)],'#171c38')
    return im
scene(4).save('panel/dusk.webp',quality=92)
with subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','768x432','-r','24','-i','-','-an','-c:v','libx264','-threads','2','-g','24','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart','app/src/main/res/raw/dusk.mp4'],stdin=subprocess.PIPE) as p:
    for i in range(24*24):p.stdin.write(scene(i/24).tobytes())
    p.stdin.close()
    assert p.wait()==0
