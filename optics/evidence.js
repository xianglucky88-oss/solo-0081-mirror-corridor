export function evidence(hit) {
  return {
    name: hit.object.id,
    kind: hit.object.kind,
    distance: hit.t,
    point: hit.point,
    normal: hit.normal,
    uv: hit.uv ?? null,
    face: hit.face ?? null
  };
}
