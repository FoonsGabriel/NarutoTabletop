import json,sys,subprocess,time
from playwright.sync_api import sync_playwright
C=json.load(open('out/catalogo.json'));so=sys.argv[1:]
C=[c for c in C if not so or c['key'] in so or c['cat'] in so]
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','ver'],stdout=-3,stderr=-3);time.sleep(1)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']);g=b.new_page(viewport=dict(width=1600,height=1000));g.on('console',lambda m:print(m.text[:600]));g.on('pageerror',lambda m:print('ERRO',m));g.goto('http://localhost:8123/');g.wait_for_function('window.pronto')
    L=[];x=z=0;lin=0;larg=16 if not so else 11
    for c in C:
        w=max(1.3,c['w']+.5)
        if x+w>larg:x=0;z+=lin+.9;lin=0
        L.append(dict(k=c['key'],x=x+w/2,z=z+0,g=-.35,t=1));x+=w;lin=max(lin,c['d']+(1 if c['alt']>3 else .2))
    zz=z;d=max(larg,zz+4)*1.25
    print(g.evaluate("([l,a,d,w])=>foto(l,[[w/2,d*.75,a/2+d*.9],[w/2,.5,a/2]],0x86a25e).then(i=>JSON.stringify(i))",[L,zz,d,larg]));g.screenshot(path='/tmp/g.png');b.close()
srv.kill()
