#!/bin/sh
# Makes everything in art/ and the app icons again, from nothing: no outside pictures.
# Needs Python 3.11 or newer with `pip install bpy pillow numpy`, Node.js and ffmpeg.
# Takes an hour or two without a graphics card. What it makes on the way goes in out/.
set -e
cd "$(dirname "$0")"
node poses.mjs
python stills.py hit pitch wide widep kit icon spin
python medal.py
for shot in rest contact macro; do python film.py $shot .8 1 30; done
python park.py 640 48
for move in hitting pitching; do python player.py $move 640 26; done
python export.py
python encode.py
python pack.py
