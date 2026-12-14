"""Build a video for the Android virtual camera from the upstream sample photos.
The imports reuse exactly the pinned detector and perspective used by the CPU smoke test.
"""
import sys
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

out = Path(sys.argv[3]).resolve()
sys.argv = sys.argv[:3]
from collectorvision_smoke import detector, model, samples, warp  # noqa: E402

# The back sensor is landscape. Rotate the upright scene to neutralize its 90° mount.
def scan_scene(path):
    img = Image.open(path).convert("RGB")
    pts = model(detector,img,384)["corners"].reshape(4,2) * np.array(img.size)
    center=pts.mean(axis=0)
    pts=pts[np.argsort(np.arctan2(pts[:,1]-center[1],pts[:,0]-center[0]))]
    pts=np.roll(pts,-int(np.argmin((pts/np.array(img.size)).sum(axis=1))),axis=0)
    background=Image.new("RGB",(480,640),(49,56,66))
    card=warp(img,pts,(171,239))
    background.paste(card,((480-171)//2,(640-239)//2))
    return background.transpose(Image.Transpose.ROTATE_90)

empty = out / "empty.png"
Image.new("RGB",(640,480),(49,56,66)).save(empty)
paths = sorted(samples.glob("*.jpg"))
assert len(paths)==2
a,b=[out/f"card-{i}.png" for i in (1,2)]
for src,dst in zip(paths,[a,b]):
    scan_scene(src).save(dst)
# 10 s to check blank, a 20 s hold, 6 s gap, then a different card. Last card
# stays on screen so the test never loops back to the first one mid-assertion.
concat=out/"camera.txt"
concat.write_text(f"file '{empty.name}'\nduration 10\nfile '{a.name}'\nduration 20\nfile '{empty.name}'\nduration 6\nfile '{b.name}'\nduration 90\nfile '{b.name}'\n")
subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-safe","0","-f","concat","-i",str(concat),"-vf","fps=12","-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",str(out/"camera.mp4")],check=True)
