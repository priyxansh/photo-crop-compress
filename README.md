# photo-crop-compress

Takes a photo, crops it to portrait 4:6, compresses it under 2 MB, shows the before and after size, and gives you the file back.

Live: https://priyxansh.github.io/photo-crop-compress/

## How it works

- The file is decoded with `createImageBitmap`, which applies EXIF orientation, so a sideways phone photo comes out upright. HEIC and HEIF files are converted to JPEG first with heic2any (libheif compiled to wasm), because Chrome can't decode them.
- A centre crop is taken at 2:3, scaled so the long edge is at most 2400 px.
- It is encoded to JPEG, stepping the quality down from 0.92 in 0.1 steps until the file is under 2 MB. If even the lowest quality is too big, the canvas is scaled down 20% and the loop runs again.
- The download is the same blob shown in the preview, so what you see is what you get.
- For HEIC files the Before panel shows the converted copy, because browsers can't render HEIC. It is labelled as converted.

Everything runs in the browser. Nothing is uploaded anywhere.

## Run it locally

    python3 -m http.server 8000

Then open http://localhost:8000.

## Third party

`heic2any.min.js` is heic2any 0.0.4, MIT licence, used for HEIC decoding.
