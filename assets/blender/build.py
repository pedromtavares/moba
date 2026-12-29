"""Blender 5.3 authoring reel and WebGL export. Run with --background --python."""
import argparse
import json
from math import cos, sin, sqrt
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

from models import GLOW, GLASS, LACQUER, RIM, build_models
from spells import choreography
from items import equipment


# Ambient occlusion for the solid props. Pack four bits in the unused high
# half of the material byte. The shader still lights moving parts in real time.
def cavity_sampler(mesh):
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons],
                                all_triangles=True)
    rays = []
    for i in range(40):
        z = (i+.5)/20-1
        r = sqrt(1-z*z)
        rays.append(Vector((r*cos(i*2.399963), r*sin(i*2.399963), z)))

    def sample(point, n):
        weight = 0
        origin = point + n*.003
        for d in rays:
            cosine = d.dot(n)
            if cosine <= 0:
                continue
            distance = tree.ray_cast(origin, d, .27)[3]
            if distance is not None:
                weight += cosine*(1-distance/.27)
        return min(15, round(weight*1.5))

    return sample


def bake_meshes():
    """Share one indexed vertex buffer, keeping hard normals and material seams."""
    models = {}
    vertices = bytearray()
    indices = bytearray()
    lookup = {}
    for mesh in bpy.data.meshes:
        if mesh.validate():
            raise ValueError("Invalid mesh: " + mesh.name)
        start = len(indices)//2
        normals = mesh.corner_normals
        occlusion = cavity_sampler(mesh)
        cache = {}
        for face in mesh.polygons:
            assert face.loop_total == 3
            for corner in face.loop_indices:
                pt = mesh.vertices[mesh.loops[corner].vertex_index].co
                normal = normals[corner].vector
                packed = struct.pack("<3h3b", *(round(x*8192) for x in pt), *(round(n*127) for n in normal))
                slot = face.material_index
                if slot in (0, 1, 2, 3, 7):
                    if packed not in cache:
                        cache[packed] = occlusion(pt, normal)
                    slot += 16*cache[packed]
                key = packed + bytes([slot])
                if key not in lookup:
                    lookup[key] = len(lookup)
                    vertices.extend(key)
                indices.extend(struct.pack("<H", lookup[key]))
        models[mesh.name] = [start, len(indices)//2 - start]
    return models, vertices, indices


class Reel:
    # Capture an action in its own 101-frame range. Frame 50 in each action
    # corresponds to the engine's contact, independently of the playback speed.
    def __init__(self):
        self.scene = bpy.context.scene
        self.clips = {}
        self.scene.render.fps = 50
        self.scene.render.resolution_x = 1600
        self.scene.render.resolution_y = 800
        data = bpy.data.cameras.new("Duel camera")
        camera = bpy.data.objects.new(data.name, data)
        self.scene.collection.objects.link(camera)
        camera.location = (0, 0, 5)
        data.lens = 45
        self.scene.camera = camera
        self.scene.render.engine = 'BLENDER_WORKBENCH'
        shading = self.scene.display.shading
        shading.light = 'STUDIO'
        shading.color_type = 'MATERIAL'
        shading.show_cavity = True
        shading.show_shadows = True
        self.scene.world = bpy.data.worlds.new("Night")
        self.scene.world.color = (.01,.016,.033)

    def take(self, name, palette, focus="t", force=1):
        if name in self.clips:
            raise ValueError("Duplicate clip " + name)
        self.hit = 51 + 110*len(self.clips)
        self.collection = bpy.data.collections.new(name)
        self.scene.collection.children.link(self.collection)
        self.scene.timeline_markers.new(name, frame=self.hit-50)
        self.scene.frame_end = self.hit+50
        self.clip = dict(palette=palette, focus=focus, force=force, parts=[], bursts=[])
        self.clips[name] = self.clip

    def part(self, model, anchor, *keys, accent=0):
        obj = bpy.data.objects.new(model, bpy.data.meshes[model])
        self.collection.objects.link(obj)
        origin = {"a": -1, "t": 1, "w": 0, "b": 0}[anchor]
        obj["anchor"] = anchor
        obj["accent"] = accent
        for frame, visible in [(keys[0][0]-1,False),(keys[0][0],True),(keys[-1][0]+1,False)]:
            obj.hide_render = obj.hide_viewport = not visible
            obj.keyframe_insert(data_path="hide_render", frame=self.hit+frame)
            obj.keyframe_insert(data_path="hide_viewport", frame=self.hit+frame)
        for t, x,y,z, sx,sy,sz, rx,ry,rz, opacity in keys:
            obj.location = (origin+x,y,z)
            obj.scale = (sx,sy,sz)
            obj.rotation_euler = (rx,ry,rz)
            obj["intensity"] = float(opacity)
            for prop in ("location","scale","rotation_euler",'["intensity"]'):
                obj.keyframe_insert(data_path=prop, frame=self.hit+t)

        # Read the channels back from the actual action. Long rotations must
        # stay unwrapped (a 720-degree spin is not two identical poses).
        anim = obj.animation_data
        action = anim.action
        action.name = self.collection.name + " • " + model
        curves = action.layers[0].strips[0].channelbag(anim.action_slot).fcurves
        channels = [c for c in curves if not c.data_path.startswith('hide_')]
        for curve in channels:
            for point in curve.keyframe_points:
                point.interpolation = 'LINEAR'
        frames = []
        for i, point in enumerate(channels[0].keyframe_points):
            row = [c.keyframe_points[i].co.y for c in channels]
            row[0] -= origin
            frames.append([int(point.co.x)-self.hit, *[int(v) if v.is_integer() else round(v,4) for v in row]])
        if len(frames) != len(keys) or [r[0] for r in frames] != sorted(k[0] for k in keys):
            raise ValueError(f"Invalid keys in {action.name}")
        self.clip["parts"].append([model,anchor,int(accent),frames])

    def burst(self, side, kind="sparks", count=18, time=0, size=1, accent=0, x=0, y=0, z=0):
        # A seeded emitter at runtime avoids baking thousands of rigid bodies
        # into the download. Origins use the same anchor space as props.
        self.clip["bursts"].append([side,kind,count,time,size,accent,x,y,z])

    def save(self, path):
        # The same mesh appears under many colours. Link per-object pigments
        # for the Workbench preview so inspecting one take leaves others intact.
        for code, clip in self.clips.items():
            for obj in bpy.data.collections[code].objects:
                for index in (LACQUER, GLOW, GLASS, RIM):
                    rgb = clip["palette"][obj["accent"] ^ (index == RIM)]
                    key = "Pigment " + rgb
                    mat = bpy.data.materials.get(key)
                    if mat is None:
                        mat = bpy.data.materials.new(key)
                        mat.diffuse_color = [pow(b/255, 2.2) for b in bytes.fromhex(rgb)] + [1]
                    obj.material_slots[index].link = 'OBJECT'
                    obj.material_slots[index].material = mat
        self.scene.frame_set(51)
        for area in bpy.context.screen.areas:
            if area.type == 'VIEW_3D':
                space = area.spaces.active
                space.region_3d.view_perspective = 'CAMERA'
                space.overlay.show_overlays = False
                space.shading.color_type = 'MATERIAL'
                space.shading.show_cavity = True
                space.shading.show_shadows = True
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(path.resolve()), compress=True)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--blend", type=Path, help="also save the editable Blender timeline")
    cli.add_argument("--output", type=Path, default=ROOT.parent/"static/assets/combat/duel.fxb")
    args = cli.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_models()
    meshes, vertices, indices = bake_meshes()
    reel = Reel()
    choreography(reel)
    equipment(reel)
    header = json.dumps(dict(models=meshes, clips=reel.clips, vertexBytes=len(vertices)), separators=(',',':')).encode()
    header += b' ' * (-len(header) % 4)
    data = struct.pack('<4sI',b'FXB1',len(header)) + header + vertices + indices
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(data)
    print(f"{len(meshes)} meshes, {len(indices)//6} triangles, {len(reel.clips)} clips, {len(data):,} bytes")
    if args.blend:
        reel.save(args.blend)


if __name__ == "__main__":
    main()
