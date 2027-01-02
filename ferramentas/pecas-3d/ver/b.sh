R=$PWD/../..

$R/node_modules/.bin/rolldown ver/main.js --format esm --file ver/dist.js 2>&1 | grep -i error
mkdir -p ver/pecas; cp out/pecas/*.glb ver/pecas/
python3 -c "
from PIL import Image;a=Image.open('atlas.png');a.save('ver/pecas/atlas.webp',quality=88,method=6);a.resize((1024,1024),Image.LANCZOS).save('ver/pecas/atlas-leve.webp',quality=86,method=6)"
echo '<body style="margin:0;overflow:hidden"><script type=module src=dist.js></script>' > ver/index.html; ls -la ver/pecas/*.webp
