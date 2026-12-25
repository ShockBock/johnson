"""Builds the red brick tiles, which go with the gothic concrete ones: the same building, but for the outside.

    blender -b --factory-startup --python tools/build_red_brick.py

Writes assets/red_brick/ and assets/source/red_brick.blend (not in git). Both are overwritten. How it is done is in build_goth_conc.py.
"""
import os, sys

os.environ["GOTH_SET"] = "red_brick"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_goth_conc

if __name__ == "__main__": build_goth_conc.main()
