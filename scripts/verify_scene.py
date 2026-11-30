"""Check the saved scene and its interactive controls with Houdini's hython."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import hou


def digest(values):
    return hashlib.sha256(repr(values).encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scene", type=Path, default=Path(__file__).resolve().parents[1] / "B612.hipnc")
    args = parser.parse_args()
    hou.hipFile.load(str(args.scene.resolve()), suppress_save_prompt=True)
    hou.setFrame(1)
    planet = hou.node("/obj/B612_PLANET")
    source=Path(__file__).resolve().parent
    expected=(source/"parts.py").read_text()
    for node in hou.node('/obj').allSubChildren():
        if node.type().name()=="python":
            assert node.evalParm("python").startswith(expected), "Scene and source must match"
    assert planet.node("shape_and_paint_terrain").evalParm("snippet") == (source/"terrain.vfl").read_text()
    for name in ("grass_positions", "flower_positions"):
        assert planet.node(name).evalParm("snippet") == (source/"planting.vfl").read_text()

    terrain = planet.node("plantable_slopes")
    sites = [planet.node(name + "_positions") for name in ("grass", "flower")]
    report = {}

    def signature():
        return digest([node.geometry().pointFloatAttribValues("P") for node in [terrain] + sites])

    base_relief = planet.evalParm("relief")
    base_density = planet.evalParm("density")
    base = signature()
    counts = [len(node.geometry().points()) for node in sites]
    assert min(counts) > 0, "Default scene must contain both grass and flowers"
    report["default_instance_counts"] = dict(zip(["grass", "flowers"], counts))
    lower_counts = [sum(point.position()[1] < 0 for point in node.geometry().points()) for node in sites]
    assert lower_counts[0] > 0, "The lower hemisphere must retain grass"
    assert lower_counts[1] < counts[1] * .2, "Most flowers should stay on the upper hemisphere"
    report["lower_hemisphere_counts"] = dict(zip(["grass", "flowers"], lower_counts))

    for seed in (0, 47, 255):
        planet.parm("seed").set(seed)
        assert signature() != base, "Seed must change terrain or planting"
        for node in sites:
            geo = node.geometry()
            assert not node.errors(), node.errors()
            assert all(math.isfinite(x) for x in geo.pointFloatAttribValues("P"))
            for point in geo.points():
                radial = point.position().normalized()
                assert radial.distanceTo(hou.Vector3((-.30, .80, .52)).normalized()) > .240
                assert radial.distanceTo(hou.Vector3((.49, .85, .20)).normalized()) > .515
                assert radial.distanceTo(hou.Vector3((.10,.82,.57)).normalized()) > .125
    planet.parm("seed").set(12)
    assert signature() == base, "Returning to a seed must reproduce the exact geometry"

    planet.parm("density").set(0)
    assert all(len(node.geometry().points()) == 0 for node in sites)
    planet.parm("density").set(1.35)
    assert all(len(node.geometry().points()) >= count for node, count in zip(sites, counts))
    planet.parm("density").set(base_density)

    planet.parm("relief").set(0)
    assert max(abs(point.position().length() - 2) for point in terrain.geometry().points()) < 1e-5
    planet.parm("relief").set(.48)
    assert max(abs(point.position().length() - 2) for point in terrain.geometry().points()) > .1
    for node in sites:
        assert not node.errors()
        assert all(math.isfinite(x) for x in node.geometry().pointFloatAttribValues("orient"))
    planet.parm("relief").set(base_relief)
    assert signature() == base

    dome = planet.node("clear_bell_jar").geometry()
    axis = hou.Vector3((-.30, .80, .52)).normalized()
    side_normals = []
    for primitive in dome.prims():
        center = sum((v.point().position() for v in primitive.vertices()), hou.Vector3()) / len(primitive.vertices())
        relative = center-axis*2
        height = relative.dot(axis)
        side = relative-axis*height
        if .1 < height < .45:
            sign = 1 if side.length() > .2989 else -1
            side_normals.append(sign*primitive.normal().dot(side.normalized()))
    assert side_normals and min(side_normals) > .99, "Glass walls must face outward from the solid shell"

    assert max((p.position()-axis*2).dot(axis) for p in dome.points()) < .85

    rose=planet.node("red_rose_and_brass_base").geometry()
    rose_heights=[(point.position()-axis*2).dot(axis) for point in rose.points()]
    assert .84 < max(rose_heights) < .89, "Final rose assembly must use its reduced scale"
    assert hou.node("/obj/gentle_front_fill") is not None
    assert hou.node("/obj/NIGHT_SKY/stars_and_night_sky").geometry().intrinsicValue("primitivecount") > 7000

    assert planet.node("little_prince").geometry().intrinsicValue("primitivecount") > 1000
    assert hou.node("/obj/rose_detail_camera") is not None
    assert hou.node("/obj/prince_face_camera") is not None
    hair_object = hou.node("/obj/PRINCE_HAIR")
    assert hair_object is not None and hair_object.inputs()[0] == planet
    assert hair_object.isDisplayFlagSet()
    hair = hair_object.displayNode().geometry()
    widths = hair.pointFloatAttribValues("width")
    assert min(widths) > 0 and max(widths) < .001, "Hair must use fine strands"
    assert all(math.isfinite(x) for x in hair.pointFloatAttribValues("P"))
    assert hair.intrinsicValue("primitivecount") > 5000
    assert all(not primitive.isClosed() for primitive in hair.prims())
    assert hair.findPrimAttrib("shop_materialpath").strings() == ("/mat/soft_hair",)
    assert hou.node("/mat/soft_hair").type().name() == "hairshader::2.0"
    report["hair_curves"] = hair.intrinsicValue("primitivecount")
    prince=planet.node("little_prince").geometry()
    parts=prince.primStringAttribValues("face_part")
    for feature in ("eye_L","eye_R","brow_L","brow_R","nose","mouth","ear_L","ear_R"):
        assert parts.count(feature)>0, "Missing facial feature: "+feature
    face_camera=hou.node("/obj/prince_face_camera")
    camera_position=hou.Vector3((0,0,0))*face_camera.worldTransform()
    for feature in ("eye_L","eye_R","brow_L","brow_R","nose","mouth"):
        centers=[]
        for primitive in prince.prims():
            if primitive.attribValue("face_part")==feature:
                center=sum((v.point().position() for v in primitive.vertices()),hou.Vector3())/len(primitive.vertices())
                centers.append(center)
        target=min(centers,key=lambda point:(point-camera_position).length())
        position,normal,uvw=hou.Vector3(),hou.Vector3(),hou.Vector3()
        hit=prince.intersect(camera_position,(target-camera_position).normalized(),
                             position,normal,uvw,min_hit=.0001,tolerance=.000001)
        assert hit>=0 and prince.prim(hit).attribValue("face_part")==feature, "Feature hidden from the portrait camera: "+feature



    volcano=planet.node("volcano").geometry()
    vent=hou.Vector3((.49,.85,.20)).normalized()
    heights=[(point.position()-vent*2).dot(vent) for point in volcano.points()]
    assert max(heights)>1.05, "The enlarged crater rim must reach its intended height"
    assert min(heights)<0, "The volcano foot must meet the ground"
    assert volcano.intrinsicValue("primitivecount")>9000, "The crater and scree must be present"

    glass = hou.node("/mat/glass")
    render = hou.node("/out/STORYBOOK_RENDER")
    assert glass.evalParm("transparency") == 1
    assert glass.evalParm("fakecausticsenabled") == 1
    assert glass.evalParm("opacpointalpha") == 0
    assert render.evalParm("vm_refractlimit") >= 4
    assert planet.node("clear_bell_jar").geometry().findPrimAttrib("shop_materialpath").strings() == ("/mat/glass",)
    for node in ("shape_and_paint_terrain", "red_rose_and_brass_base", "grass_model", "flower_model"):
        assert min(planet.node(node).geometry().pointFloatAttribValues("Alpha")) == 1
    for frame, angle in ((1, 0), (97, 180), (193, 360)):
        hou.setFrame(frame)
        assert abs(planet.evalParm("ry") - angle) < 1e-6
        assert all(abs(a-b) < 1e-7 for a,b in zip(hair_object.worldTransform().asTuple(),
                                                planet.worldTransform().asTuple())), "Hair must follow the rotating planet"
    assert hou.fps() == 24
    assert tuple(hou.playbar.frameRange()) == (1, 192)
    assert not planet.node("OUT_PLANET").errors()
    report["checked"] = ["standalone load", "seed reproducibility", "multiple layouts", "landmark clearings",
                         "density limits", "relief limits", "finite geometry", "glass transmission", "glass wall orientation", "prince geometry and clearing", "facial features", "face-camera visibility", "volcano scale and detail",
                         "opaque ground and plants", "rose scale and final lighting", "sparse lower flowers",
                         "fine curly hair and rotation attachment", "eight-second loop"]
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    main()
