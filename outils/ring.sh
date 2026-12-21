#!/bin/bash
# ring.sh id : télécharge, convertit, simplifie, nettoie
id=$1; s=${id:0:3}; e=${id:3:3}
[ -f /home/user/ring/$id.glb ] && { echo have $id; exit 0; }
d=$(( (s-170)<0 ? 170-s : s-170 )); d2=$(( (e-173)<0 ? 173-e : e-173 )); [ $d2 -gt $d ] && d=$d2
if [ $d -le 10 ]; then sz=1024; r=0.3; else sz=512; r=0.12; fi
z=/home/user/pm/$id.zip
if [ ! -f $z ]; then
  for k in 1 2 3; do
    code=$(curl -s -o $z -w "%{http_code}" --max-time 600 "https://s3.eu-west-2.wasabisys.com/ems-sgct-photomaillage/DATA/PM3D_2022/TEXTURED_MESH_OBJ/$id.zip")
    [ "$code" = 404 ] || [ "$code" = 403 ] && { rm -f $z; echo none $id; exit 0; }
    python3 -I -c "import zipfile,sys;zipfile.ZipFile(sys.argv[1])" $z 2>/dev/null && break; rm -f $z
  done
fi
[ -f $z ] || { echo FAIL $id; exit 1; }
t=/home/user/ringtmp/$id; mkdir -p $t; unzip -q -o $z -d $t
obj=$(find $t -name '*.obj' | head -1)
python3 -I /home/user/scripts/obj2glb.py "$obj" $t/raw.glb >/dev/null && (cd /home/user/tool && node ring.mjs $t/raw.glb /home/user/ring/$id.glb $sz $r 2>/dev/null | tail -1)
rm -rf $t
EXIST=0; [ $s -ge 165 ] && [ $s -le 175 ] && [ $e -ge 168 ] && [ $e -le 178 ] && EXIST=1
[ $EXIST = 0 ] && rm -f $z
echo ok $id
