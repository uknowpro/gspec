function normal(a, b, c) {
  const first = vector(a, b), second = vector(a, c);
  return unit(perpendicular(first, second));
}

function vector(a, b) {
  return a.map((value, i) => b[i] - value);
}

function perpendicular(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(value) {
  const magnitude = Math.hypot(...value);
  return magnitude ? value.map((part) => part / magnitude) : [0, 0, 1];
}

export function buildGameMesh(spec) {
  const { kind, width, height, radius, segments, path, uv: [offsetU, offsetV, scaleU, scaleV] } = spec;
  const vertices = [], uvs = [], faces = [];
  const add = (at, u, v) => {
    vertices.push(at.map((value, i) => value + spec.offset[i]));
    uvs.push([offsetU + u * scaleU, offsetV + v * scaleV]);
    return vertices.length - 1;
  };
  if (kind === 'plane' || kind === 'billboard') {
    add([-width / 2, -height / 2, 0], 0, 0);
    add([width / 2, -height / 2, 0], 1, 0);
    add([width / 2, height / 2, 0], 1, 1);
    add([-width / 2, height / 2, 0], 0, 1);
    faces.push([0, 1, 2], [0, 2, 3]);
  }
  if (kind === 'cylinder') {
    for (let i = 0; i <= segments; i++) {
      const angle = i * 2 * Math.PI / segments;
      const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
      add([x, -height / 2, z], i / segments, 0);
      add([x, height / 2, z], i / segments, 1);
      if (i) {
        const previous = (i - 1) * 2, next = i * 2;
        faces.push([previous, previous + 1, next], [previous + 1, next + 1, next]);
      }
    }
    for (const surface of [-1, 1]) {
      const center = add([0, surface * height / 2, 0], .5, .5);
      for (let i = 0; i <= segments; i++) {
        const angle = i * 2 * Math.PI / segments;
        const x = Math.cos(angle), z = Math.sin(angle);
        add([radius * x, surface * height / 2, radius * z], .5 + x / 2, .5 + z / 2);
        const outer = center + i;
        if (i) faces.push(surface < 0 ? [center, outer, outer + 1] : [center, outer + 1, outer]);
      }
    }
  }
  if (kind === 'ribbon') {
    const arc = [0];
    for (let i = 1; i < path.length; i++) arc.push(arc.at(-1) + Math.hypot(...vector(path[i - 1], path[i])));
    for (const [index, point] of path.entries()) {
      const incoming = unit(vector(path[Math.max(0, index - 1)], point));
      const outgoing = unit(vector(point, path[Math.min(path.length - 1, index + 1)]));
      const chord = vector(path[Math.max(0, index - 1)], path[Math.min(path.length - 1, index + 1)]);
      const tangent = Math.hypot(...chord) > 1e-8 ? unit(chord) : index === 0 ? outgoing : incoming;
      let side = unit(perpendicular(Math.abs(tangent[2]) > .91 ? [0, 1, 0] : [0, 0, 1], tangent));
      if (index && side.reduce((sum, amount, i) => sum + amount * vector(vertices.at(-2), vertices.at(-1))[i], 0) < 0) {
        side = side.map((value) => -value);
      }
      for (const orientation of [-1, 1]) {
        add(point.map((value, i) => value + side[i] * orientation * width / 2), arc[index] / arc.at(-1), (orientation + 1) / 2);
      }
      if (index) {
        const previous = (index - 1) * 2, next = index * 2;
        faces.push([previous, next, next + 1], [previous, next + 1, previous + 1]);
      }
    }
  }
  const normals = faces.map(([a, b, c]) => normal(vertices[a], vertices[b], vertices[c]));
  return { vertices, uvs, faces, normals };
}

export function meshOBJ(spec, model) {
  const row = (label, entries) => entries.map((entry) =>
    label + ' ' + entry.map((value) => Number(value.toFixed(6))).join(' '));
  return ['o ' + spec.name, 'mtllib ' + spec.name + '.mtl', 'usemtl ' + spec.name,
    ...row('v', model.vertices), ...row('vt', model.uvs), ...row('vn', model.normals),
    ...model.faces.map((face, index) => 'f ' + face.map((i) => (i + 1) + '/' + (i + 1) + '/' + (index + 1)).join(' ')),
    ''].join('\n');
}
