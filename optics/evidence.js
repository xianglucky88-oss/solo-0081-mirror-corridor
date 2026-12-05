export function evidence(hit) {
  return {
    name: hit.object.id,
    kind: hit.object.kind,
    distance: hit.t,
    point: hit.point,
    normal: hit.normal,
    uv: hit.uv ?? null,
    part: hit.part ?? null,
    reason: hit.reason ?? null,
    faceIndex: hit.faceIndex ?? null,
    edgeFaces: hit.edgeFaces ?? null
  };
}
