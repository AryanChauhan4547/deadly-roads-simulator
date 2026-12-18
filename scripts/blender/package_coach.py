"""Generate an offline four-view proof gallery. Python 3.10+; Pillow >=10.1 for the contact sheet."""
import argparse
import base64
import html
import io
import json
import zipfile
from pathlib import Path
from inspect_coach import audit

VIEWS=[('front','01','Front quarter','Glazed brow, departure display, and split headlamp optics.'),
       ('rear','02','Rear quarter','Heat-exchanger slats and separate ruby tail-light lenses.'),
       ('side','03','Side elevation','Wheel-arch cutouts, luggage lockers, two entrance leaves.'),
       ('driver','04','Driver’s seat','Right-hand steering, gloved hands and a modeled twin-dial cluster.')]

def make(out,skip_sheet,standalone=False,pack=False):
    manifest=audit(out/'ridgeglass-34.glb')
    (out/'manifest.json').write_text(json.dumps(manifest,indent=2,sort_keys=True)+'\n',encoding='utf8')
    for key,_,_,_ in VIEWS:
        if not (out/f'coach-{key}.png').is_file():
            raise FileNotFoundError(f'Render coach-{key}.png before creating the gallery')
    triangles=manifest['indexed_triangles_on_vehicle'];size_mb=manifest['bytes']/1_000_000
    if not skip_sheet:
        from PIL import Image,ImageDraw,ImageFont,ImageOps
        def font(n):return ImageFont.load_default(size=n)
        w,h=568,355;gap=20;m=28;header=94;cap=52;footer=31
        im=Image.new('RGB',(m*2+w*2+gap,header+(h+cap)*2+gap+footer),'#0E1B1C')
        dr=ImageDraw.Draw(im)
        dr.text((m,16),'DEADLY ROADS    /    VEHICLE DESIGN STUDY     /     01',fill='#D5AD78',font=font(14))
        dr.text((m,38),'Ridgeglass 34',fill='#F2F0E3',font=font(37))
        right=f'{triangles:,} TRIANGLES   /   ORIGINAL PROCEDURAL MODEL'
        dr.text((im.width-m,64),right,fill='#A8BDB9',font=font(12),anchor='rs')
        for i,(key,num,title,_) in enumerate(VIEWS):
            x=m+(i%2)*(w+gap);y=header+(i//2)*(h+cap+gap)
            with Image.open(out/f'coach-{key}.png') as pic:
                # Preserve framing; centre pad only if a nondefault aspect ratio was supplied.
                pic=ImageOps.contain(pic.convert('RGB'),(w,h),method=Image.Resampling.LANCZOS)
                im.paste(pic,(x+(w-pic.width)//2,y+(h-pic.height)//2))
            dr.rectangle((x,y+h,x+w-1,y+h+cap-1),fill='#182929')
            dr.text((x+12,y+h+12),num,fill='#D5AD78',font=font(19))
            dr.text((x+52,y+h+12),title,fill='#E9EFEA',font=font(20))
        dr.text((m,im.height-23),'STUDIO RENDERS OF THE EXPORTED DESIGN   /   NOT GAMEPLAY OR AN FPS BENCHMARK',fill='#A8BDB9',font=font(12))
        im.save(out/'ridgeglass-four-views.png',optimize=True)
        im.save(out/'ridgeglass-four-views.jpg',quality=88,optimize=True,progressive=True)
    cards=''.join(f'''<figure><button class="zoom" data-index="{i}" aria-label="Enlarge {html.escape(title)}">
      <img src="coach-{key}.png" alt="{html.escape(caption)}" width="960" height="600"></button>
      <figcaption><span>{num}</span><div><h2>{html.escape(title)}</h2><p>{html.escape(caption)}</p></div></figcaption></figure>''' for i,(key,num,title,caption) in enumerate(VIEWS))
    template="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ridgeglass 34 | DEADLY ROADS vehicle proof</title><style>
*{box-sizing:border-box}html{color-scheme:dark}body{margin:0;background:#101b1b;color:#edf1e9;font:16px/1.5 system-ui,sans-serif}main{max-width:1216px;margin:auto;padding:clamp(18px,4vw,54px)}small,.tag,.metric dt,figcaption>span{font-size:.76rem;letter-spacing:.13em;text-transform:uppercase;color:#d8b27d;font-weight:650}h1{font-size:clamp(2.9rem,7vw,6rem);line-height:.96;letter-spacing:-.07em;margin:.30em 0 .20em}header>p{max-width:60ch;color:#b5c5bf;margin:0 0 1.8em}.facts{display:flex;flex-wrap:wrap;gap:.85em 2.8em;border-top:1px solid #344843;border-bottom:1px solid #344843;padding:1em 0;margin:0 0 2em}.metric dd{margin:0;font-size:1.25rem}.metric dt{color:#b0beb8}.gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.2em}figure{margin:0;background:#1a2927;overflow:hidden;border-radius:6px}.zoom{padding:0;border:0;display:block;width:100%;cursor:zoom-in;background:#364746}.zoom img{display:block;width:100%;height:auto}figcaption{display:flex;gap:1.1em;padding:1em}figcaption h2{margin:0 0 .15em;font-size:1.05rem}figcaption p,footer p{margin:0;color:#b9c8c0;font-size:.91rem}.actions{display:flex;flex-wrap:wrap;gap:.7em;margin:1.8em 0 1em}.actions a,dialog button{color:#f1f1df;padding:.6em 1em;border:1px solid #5e766f;border-radius:5px;background:#233731;text-decoration:none;font:inherit}.actions a:first-child{background:#e4cba7;color:#172522;border-color:transparent}.actions a:hover,dialog button:hover{filter:brightness(1.12)}:focus-visible{outline:3px solid #f2b967;outline-offset:3px}dialog{max-width:min(100vw - 1.5rem,1050px);padding:0;border:1px solid #637970;background:#182825;border-radius:8px}dialog::backdrop{background:#081110e6}dialog img{display:block;max-width:100%;height:auto;max-height:70vh;object-fit:contain;margin:auto}dialog nav{display:flex;align-items:center;justify-content:space-between;gap:.3em;padding:.5em}dialog button{cursor:pointer;padding:.35em .65em}footer{padding:1em 0;border-top:1px solid #344843;margin-top:1.5em}@media(max-width:660px){.gallery{grid-template-columns:1fr}.facts{gap:.65em 1.4em}}@media(prefers-reduced-motion:no-preference){a,button{transition:filter .12s}}
</style><main><header><small>Deadly Roads / vehicle design study 01</small><h1>Ridgeglass 34</h1>
<p>An original right-hand-drive mountain coach in fjord green, porcelain and copper. Built entirely from code: wheel wells, glazing, 34 passenger seats, instrument needles and driver.</p></header>
<dl class="facts"><div class="metric"><dt>Indexed triangles</dt><dd>@TRIS@</dd></div><div class="metric"><dt>Envelope</dt><dd>10.22 × 3.04 × 3.20 m</dd></div><div class="metric"><dt>Wheelbase</dt><dd>5.30 m</dd></div><div class="metric"><dt>Glazing + lighting</dt><dd>Zero image assets</dd></div></dl>
<section class="gallery" aria-label="Four studio views">@CARDS@</section>
<div class="actions"><a href="ridgeglass-34.glb" download="ridgeglass-34.glb">Download GLB · @SIZE@ MB</a>@SHEET@<a href="manifest.json" download="manifest.json">Geometry manifest</a></div>
<footer><p>Studio proof, not a gameplay capture. Width includes mirrors. The instruments are posed at rest; their pivots are available for a runtime adapter. No frame-rate or console certification is implied.</p></footer>
</main><dialog aria-labelledby="dt"><nav><strong id="dt"></strong><div><button id="prev" aria-label="Previous view">←</button> <button id="next" aria-label="Next view">→</button> <button id="done">Close</button></div></nav><img id="large" alt=""></dialog>
<script>const cards=[...document.querySelectorAll('.zoom')],modal=document.querySelector('dialog'),img=document.querySelector('#large'),title=document.querySelector('#dt');let index=0;function show(i){index=(i+cards.length)%cards.length;const c=cards[index];img.src=c.firstElementChild.src;img.alt=c.firstElementChild.alt;title.textContent=c.closest('figure').querySelector('h2').textContent;if(!modal.open)modal.showModal()}cards.forEach((b,i)=>b.addEventListener('click',()=>show(i)));document.querySelector('#prev').onclick=()=>show(index-1);document.querySelector('#next').onclick=()=>show(index+1);document.querySelector('#done').onclick=()=>modal.close();modal.onkeydown=e=>{if(e.key==='ArrowLeft')show(index-1);if(e.key==='ArrowRight')show(index+1)};modal.onclick=e=>{if(e.target===modal)modal.close()};</script></html>"""
    sheet='<a href="ridgeglass-four-views.png" download="ridgeglass-four-views.png">Four-view sheet</a>' if not skip_sheet else ''
    html_string=template.replace('@TRIS@',f'{triangles:,}').replace('@SIZE@',f'{size_mb:.2f}').replace('@CARDS@',cards).replace('@SHEET@',sheet)
    (out/'index.html').write_text(html_string,encoding='utf8')
    if standalone:
        embedded=html_string
        files={f'coach-{key}.png':'image/png' for key,*_ in VIEWS}
        files.update({'ridgeglass-34.glb':'model/gltf-binary','manifest.json':'application/json'})
        if not skip_sheet:files['ridgeglass-four-views.png']='image/png'
        for name,mime in files.items():
            if not skip_sheet and name.startswith('coach-') and name.endswith('.png'):
                # Compact standalone page for phones. The kit retains lossless source renders.
                dst=io.BytesIO()
                with Image.open(out/name) as source:source.convert('RGB').save(dst,'JPEG',quality=90,optimize=True)
                data=dst.getvalue();mime='image/jpeg'
            elif not skip_sheet and name=='ridgeglass-four-views.png':
                data=(out/'ridgeglass-four-views.jpg').read_bytes();mime='image/jpeg'
                embedded=embedded.replace('download="ridgeglass-four-views.png"','download="ridgeglass-four-views.jpg"')
            else:data=(out/name).read_bytes()
            encoded=base64.b64encode(data).decode('ascii')
            uri='data:'+mime+';base64,'+encoded
            embedded=embedded.replace('src="'+name+'"','src="'+uri+'"').replace('href="'+name+'"','href="'+uri+'"')
        (out/'ridgeglass-gallery.html').write_text(embedded,encoding='utf8')
    if pack:
        src=Path(__file__).resolve().parent
        with zipfile.ZipFile(out/'ridgeglass-coach-kit.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            z.writestr('README-FIRST.txt','Open proof/index.html for the four-view gallery. The model and verified manifest are in proof/. To rebuild from source, follow scripts/blender/README.md from this extracted folder. No web connection needed.\n')
            for name in ['build_mountain_coach.py','inspect_coach.py','smoke_coach_rig.py','smoke_gallery.cjs','package_coach.py','README.md']:
                z.write(src/name,'scripts/blender/'+name)
            proof=['index.html','manifest.json','ridgeglass-34.glb']+[f'coach-{k}.png' for k,*_ in VIEWS]
            if not skip_sheet:
                proof+=['ridgeglass-four-views.png']
                z.write(out/'ridgeglass-four-views.jpg','docs/gameplay/ridgeglass-four-views.jpg')
            for name in proof:z.write(out/name,'proof/'+name)
            if (out/'ridgeglass-34.blend').is_file():z.write(out/'ridgeglass-34.blend','source/ridgeglass-34.blend')
    print(f'Gallery: {out/"index.html"}; {triangles:,} triangles')
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('directory',type=Path);ap.add_argument('--no-sheet',action='store_true',help='No Pillow dependency; creates HTML and manifest only')
    ap.add_argument('--standalone',action='store_true',help='also embed all images, GLB and manifest into a self-contained HTML file')
    ap.add_argument('--pack',action='store_true',help='zip source, instructions, GLB, four renders and gallery for handoff')
    a=ap.parse_args();make(a.directory.resolve(),a.no_sheet,a.standalone,a.pack)
