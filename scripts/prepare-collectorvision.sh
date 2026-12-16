#!/bin/bash
# Pinned input set for the optional Mana CollectorVision test build.
# Only run where you can comply with the upstream model and catalog terms.
set -euo pipefail
dest=${1:?Usage: prepare-collectorvision.sh output-directory}
mkdir -p "$dest"
cd "$dest"
base=https://hanclinto.github.io/CollectorVision/assets
gitbase=https://raw.githubusercontent.com/HanClinto/CollectorVision/5b562f4ec62fed6938891c4f2209426ff5a07c0a
ort=https://raw.githubusercontent.com/microsoft/onnxruntime/v1.24.3
fetch(){ curl -fLsS --retry 2 --max-time 120 "$1" -o "$2.tmp"; mv "$2.tmp" "$2"; }
fetch "$base/models/detector.onnx" detector.onnx
fetch "$base/models/milo.onnx" milo.onnx
fetch "$base/catalog/scryfall-mtg-embeddings.f16.bin" embeddings.bin
fetch "$base/catalog/scryfall-mtg-card-ids.json" cards.json
fetch "$base/catalog/scryfall-mtg-oracle-ids.json" oracle.json
fetch https://repo.maven.apache.org/maven2/com/microsoft/onnxruntime/onnxruntime-android/1.24.3/onnxruntime-android-1.24.3.aar onnx.aar
fetch "$gitbase/LICENSE" LICENSE
fetch "$ort/LICENSE" ONNX-LICENSE
fetch "$ort/ThirdPartyNotices.txt" ONNX-NOTICES
sha256sum -c <<'CHECKSUMS'
650da3cc3e9ac778c6951de631f824ec1e63bdabf3aaa39a35d7435af625612e  detector.onnx
bd13d8d60383c69da04dce261f32e93fdaeaa8fd618fbc991e7385f71b3d45df  milo.onnx
50db45bb77ca753357b48ae715edf3209016a0f28ab2f4506f302258c4fde800  embeddings.bin
48b26f73e6f65d0591e18ea0b335091eed28d219f26ae097428f9a3dc77d0f22  cards.json
b2fb9a1c70a4f4a372758c5fb10d3733beb50625f5c4dc7cb49c1d3bd2a865d8  oracle.json
67397e4a970e75617f765d2015ceaf911917e1d822276cfb5792744e8085cbce  onnx.aar
CHECKSUMS
