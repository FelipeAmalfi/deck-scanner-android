"""CPU model/catalog smoke test. Requires numpy, Pillow and onnxruntime.
Pass the prepared asset directory and upstream examples/images. Does not use a network.
"""
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

files, samples = map(Path, sys.argv[1:3])
ids = json.loads((files / "cards.json").read_text())
oracles = json.loads((files / "oracle.json").read_text())
table = np.fromfile(files / "embeddings.bin", dtype="<f2").astype(np.float32).reshape(len(ids), 128)
options = ort.SessionOptions()
options.intra_op_num_threads = 4
options.inter_op_num_threads = 1
detector = ort.InferenceSession(str(files / "detector.onnx"), options, ["CPUExecutionProvider"])
embedder = ort.InferenceSession(str(files / "milo.onnx"), options, ["CPUExecutionProvider"])

def model(session, img, side):
    x = np.asarray(img.resize((side, side), Image.Resampling.BILINEAR), dtype=np.float32) / 255
    x = (x - np.array([.485,.456,.406], dtype=np.float32)) / np.array([.229,.224,.225], dtype=np.float32)
    return dict(zip((o.name for o in session.get_outputs()),session.run(None,{session.get_inputs()[0].name:x.transpose(2,0,1)[None]})))

def detect(img):
    r = model(detector,img,384)
    if float(r["sharpness"].flatten()[0]) < .02:
        return None
    w,h = img.size
    pts=np.clip(r["corners"].reshape(4,2),0,1)*[w-1,h-1]
    center=pts.mean(axis=0)
    angles=np.arctan2(pts[:,1]-center[1],pts[:,0]-center[0])
    pts=pts[np.argsort(angles)]
    pts=np.roll(pts,-int(np.argmin(pts[:,0]/w+pts[:,1]/h)),axis=0)
    step=pts-np.roll(pts,1,axis=0)
    if np.linalg.norm(step,axis=1).min()<min(w,h)*.14:return None
    area=abs(np.dot(pts[:,0],np.roll(pts[:,1],-1))-np.dot(pts[:,1],np.roll(pts[:,0],-1)))/2
    if not w*h*.11<=area<=w*h*.97:return None
    width=np.linalg.norm(pts[1]-pts[0])+np.linalg.norm(pts[3]-pts[2])
    height=np.linalg.norm(pts[3]-pts[0])+np.linalg.norm(pts[2]-pts[1])
    if not .44<width/height<1.05:return None
    crop=warp(img,pts,(448,448))
    emb=next(iter(model(embedder,crop,448).values())).reshape(128)
    emb=emb/np.linalg.norm(emb)
    scores=table@emb
    best=int(scores.argmax())
    margin=next((scores[best]-scores[i] for i in np.argsort(-scores) if oracles[i]!=oracles[best]),2.)
    return (ids[best],oracles[best],float(scores[best]),float(margin))

def warp(img, pts, out):
    a,b=[],[]
    right,bottom=out[0]-1,out[1]-1
    for (x,y),(u,v) in zip(((0,0),(right,0),(right,bottom),(0,bottom)),pts):
        a.extend(([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]))
        b.extend((u,v))
    return img.transform(out,Image.Transform.PERSPECTIVE,np.linalg.solve(a,b),Image.Resampling.BILINEAR)

def accepted(result, expected):
    return result is not None and result[1]==expected and result[2]>=.55 and result[3]>=.045

def small_card_in_guide(img, expected):
    # Canonical card at half the guide width, on a phone-shaped frame.
    # No title OCR or reference API is available here.
    pts=model(detector,img,384)["corners"].reshape(4,2)*np.array(img.size)
    mid=pts.mean(axis=0)
    pts=pts[np.argsort(np.arctan2(pts[:,1]-mid[1],pts[:,0]-mid[0]))]
    pts=np.roll(pts,-int(np.argmin((pts/np.array(img.size)).sum(axis=1))),axis=0)
    w,h=540,1200
    gw=min(w*.78,h*.61*.715)
    gh=gw/.715
    cx,cy=w/2,(h-gh)*.44+gh/2
    tw,th=round(gw*.50),round(gh*.50)
    frame=Image.new("RGB",(w,h),(55,55,55))
    frame.paste(warp(img,pts,(tw,th)),(round(cx-tw/2),round(cy-th/2)))
    roi=tuple(round(v) for v in (cx-gw*.60,cy-gh*.60,cx+gw*.60,cy+gh*.60))
    assert not accepted(detect(frame),expected),"fixture did not reproduce distance failure"
    assert accepted(detect(frame.crop(roi)),expected),"small card in guide not recognized"
    assert not accepted(detect(Image.new("RGB",frame.size,(55,55,55)).crop(roi)),expected)

passed=0
titles_passed=0
for path in sorted(samples.glob("*.jpg")):
    match=re.match(r"([0-9a-f-]{36})_",path.name)
    if not match or match[1] not in ids:continue
    img=Image.open(path).convert("RGB")
    img.thumbnail((720,960))
    t=time.perf_counter()
    result=detect(img)
    dt=(time.perf_counter()-t)*1000
    expected=oracles[ids.index(match[1])]
    ok=accepted(result,expected)
    if "--guide" in sys.argv[3:]:
        small_card_in_guide(img,expected)
        print("  Half-guide card: full frame misses, guide crop matches.")
    passed+=ok
    if "hidden_name" in path.name:titles_passed+=ok
    print(f"{path.name}: {result} {dt:.0f} ms on desktop CPU; {'correct card identity' if ok else 'not accepted'}")
blank=detect(Image.new("RGB",(720,960),(127,127,127)))
assert blank is None or blank[2]<.55 or blank[3]<.045, f"blank accepted: {blank}"
assert passed>=2 and titles_passed, "expected at least two correct identities including the obscured title"
