import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  CRITICAL_ARKIT_MORPHTARGETS,
  SUPPORTED_ARKIT_MORPHTARGETS,
  verifyAvatarMorphTargets,
} from "./realisticHeadGlb";

describe("realisticHeadGlb morph target verification", () => {
  it("verifies a Three.js scene containing all critical ARKit morph targets", () => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    const mesh = new THREE.Mesh(geom);
    const dict: Record<string, number> = {};
    SUPPORTED_ARKIT_MORPHTARGETS.forEach((name, idx) => {
      dict[name] = idx;
    });
    mesh.morphTargetDictionary = dict;
    mesh.morphTargetInfluences = new Array(SUPPORTED_ARKIT_MORPHTARGETS.length).fill(0);

    const group = new THREE.Group();
    group.add(mesh);

    const report = verifyAvatarMorphTargets(group);
    expect(report.valid).toBe(true);
    expect(report.meshCount).toBe(1);
    expect(report.totalMorphTargets).toBe(SUPPORTED_ARKIT_MORPHTARGETS.length);
    expect(report.missingCritical).toEqual([]);
  });

  it("rejects static GLB meshes missing ARKit facial morph targets", () => {
    const geom = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(geom);
    const group = new THREE.Group();
    group.add(mesh);

    const report = verifyAvatarMorphTargets(group);
    expect(report.valid).toBe(false);
    expect(report.meshCount).toBe(0);
    expect(report.missingCritical).toEqual([...CRITICAL_ARKIT_MORPHTARGETS]);
  });
});
