import json,sys,subprocess,time
from playwright.sync_api import sync_playwright
n=sys.argv[1];vis=json.loads(sys.argv[2]) if len(sys.argv)>2 else [[[13,9.5,20],[13,0,7.6]],[[5,5,13],[10,.6,6]]]
L=[dict(k=p[0],x=p[1],z=p[2],g=-p[3]*3.14159/180,t=p[4]) for p in json.load(open(f'out/{n}.json'))]
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','ver'],stdout=-3,stderr=-3);time.sleep(1)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']);g=b.new_page(viewport=dict(width=1400,height=850));g.on('pageerror',lambda m:print('ERRO',m));g.goto('http://localhost:8123/');g.wait_for_function('window.pronto')
    g.evaluate("(n)=>new Promise(ok=>new T.TextureLoader().load(n+'.png',t=>{t.colorSpace=T.SRGBColorSpace;const w=t.image.width/64,h=t.image.height/64;const m=new T.Mesh(new T.PlaneGeometry(w,h).rotateX(-Math.PI/2).translate(w/2,0,h/2),new T.MeshBasicMaterial({map:t}));C.add(m);ok()}))",n)
    for i,v in enumerate(vis):print(g.evaluate("([l,v])=>foto(l,v,0x22301c).then(i=>JSON.stringify(i))",[L,v]));g.screenshot(path=f'/tmp/c{i}.png')
    b.close()
srv.kill()
