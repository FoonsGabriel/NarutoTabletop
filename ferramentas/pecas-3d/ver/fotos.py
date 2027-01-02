import os;REPO=os.path.abspath('../..')
import json,subprocess,time,io
from PIL import Image
from playwright.sync_api import sync_playwright
C=json.load(open('out/catalogo.json'));O=REPO+'/public/pecas/'
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','ver'],stdout=-3,stderr=-3);time.sleep(1);tot=0
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']);g=b.new_page(viewport=dict(width=640,height=640));g.on('pageerror',lambda m:print('ERRO',m));g.goto('http://localhost:8123/');g.wait_for_function('window.pronto');g.add_style_tag(content='body{background:transparent!important}')
    def tira(k,cam,orto):
        g.evaluate("([k,c,o])=>foto([{k,x:0,z:0,g:0,t:1}],c,null,o).then(()=>1)",[k,cam,orto]);return Image.open(io.BytesIO(g.screenshot(omit_background=True))).convert('RGBA')
    for c in C:
        k=c['key'];m=c['m'];im=tira(k,[[0,20,0],[0,0,0],[0,0,-1]],[m,m]);px=min(512,max(64,round(m*2*72)));im.resize((px,px),Image.LANCZOS).save(O+f'2d/{k}.webp',quality=84)
        r=max(m,c['alt']/2)*1.25;im=tira(k,[[-6,7.5,11],[0,c['alt']/2,0]],[r,r]);bb=im.getbbox();im=im.crop(bb);l=max(im.size);q=Image.new('RGBA',(l,l));q.paste(im,((l-im.size[0])//2,(l-im.size[1])//2));q.resize((112,112),Image.LANCZOS).save(O+f'icones/{k}.webp',quality=84)
    b.close()
srv.kill()
S=Image.new('RGB',(15*116,5*116+4*240),(40,42,48))
for i,c in enumerate(C):
    q=Image.open(O+f"icones/{c['key']}.webp");S.paste(q,(116*(i%15),116*(i//15)),q)
for i,k in enumerate(['arvore','casa','pinheiro','cerca','mesa','estante','ponte','telhado','parede','memorial','barraca','torii']):
    q=Image.open(O+f"2d/{k}.webp");q.thumbnail((230,230));S.paste(q,(240*(i%7),590+240*(i//7)),q)
S.save('/tmp/icones.png')
