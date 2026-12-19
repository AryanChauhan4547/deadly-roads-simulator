import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Minimal GLB (binary glTF 2.0) loader for the generated DEADLY ROADS
 * fleet models — deliberately no @babylonjs/loaders dependency.
 *
 * Scope (bounded by what tools/fleet generates, with headroom):
 * - JSON + BIN chunks, external buffers rejected with a clear error
 * - Accessors: all component types, normalized integers, interleaved
 *   bufferViews (byteStride), sparse accessor overrides
 * - Mesh primitives: triangles / triangle strip / fan, indexed or not,
 *   POSITION / NORMAL / TEXCOORD_0 / COLOR_0 / TANGENT
 * - Node hierarchy with TRS or matrix transforms
 * - PBR metallic-roughness materials: baseColorFactor, metallic,
 *   roughness, emissiveFactor, alphaMode (OPAQUE/MASK/BLEND),
 *   doubleSided, baseColor / metallicRoughness / normal / emissive
 *   textures from embedded images, KHR_texture_transform scale/offset
 * - KHR_mesh_quantization payloads: int16 positions dequantized by the
 *   node scale/translation, int8 normals, int16-normalized UVs
 *
 * Coordinate convention (fleet contract): models are authored ground-
 * centred, +Y up, +Z forward, wheel_a{i}_L at -X. Numeric coordinates
 * are copied straight into Babylon's left-handed scene; triangle winding
 * is flipped so authored outward faces stay outward. Node rotations are
 * copied as authored (generated wheel/body nodes are unrotated).
 *
 * Parsed files are cached (LRU, 6 entries) so garage preview switching
 * does not refetch; Babylon meshes/materials are instantiated fresh per
 * spawn and disposed with the bundle.
 */

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
  sparse?: {
    count: number;
    indices: { bufferView: number; byteOffset?: number; componentType: number };
    values: { bufferView: number; byteOffset?: number };
  };
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfMesh {
  name?: string;
  primitives: GltfPrimitive[];
}

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
}

interface GltfTextureInfo {
  index: number;
  texCoord?: number;
  extensions?: {
    KHR_texture_transform?: {
      offset?: number[];
      rotation?: number;
      scale?: number[];
      texCoord?: number;
    };
  };
}

interface GltfMaterial {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    baseColorTexture?: GltfTextureInfo;
    metallicFactor?: number;
    roughnessFactor?: number;
    metallicRoughnessTexture?: GltfTextureInfo;
  };
  normalTexture?: GltfTextureInfo & { scale?: number };
  emissiveTexture?: GltfTextureInfo;
  emissiveFactor?: number[];
  alphaMode?: string;
  alphaCutoff?: number;
  doubleSided?: boolean;
}

interface GltfImage {
  bufferView?: number;
  mimeType?: string;
  uri?: string;
  name?: string;
}

interface GltfRoot {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: GltfMesh[];
  materials?: GltfMaterial[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  buffers?: Array<{ byteLength: number; uri?: string }>;
  images?: GltfImage[];
  textures?: Array<{ source?: number }>;
}

export interface ParsedGlb {
  url: string;
  json: GltfRoot;
  bin: ArrayBuffer | null;
  imageUrls: Map<number, string>;
}

export interface GlbInstance {
  root: TransformNode;
  /** Every named node, by authored name (body, wheel_a0_L, ...). */
  nodesByName: Map<string, TransformNode>;
  meshes: Mesh[];
  /** Materials by authored material name (paint, glass, light_head...). */
  materialsByName: Map<string, PBRMaterial>;
  dispose(): void;
}

const COMPONENT_INFO: Record<
  number,
  { size: number; read: (view: DataView, offset: number) => number }
> = {
  5120: { size: 1, read: (v, o) => v.getInt8(o) },
  5121: { size: 1, read: (v, o) => v.getUint8(o) },
  5122: { size: 2, read: (v, o) => v.getInt16(o, true) },
  5123: { size: 2, read: (v, o) => v.getUint16(o, true) },
  5125: { size: 4, read: (v, o) => v.getUint32(o, true) },
  5126: { size: 4, read: (v, o) => v.getFloat32(o, true) },
};

const TYPE_COMPONENTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function normalizeValue(value: number, componentType: number): number {
  switch (componentType) {
    case 5120:
      return Math.max(value / 127, -1);
    case 5121:
      return value / 255;
    case 5122:
      return Math.max(value / 32767, -1);
    case 5123:
      return value / 65535;
    case 5125:
      return value / 4294967295;
    default:
      return value;
  }
}

export function parseGlbBuffer(url: string, buffer: ArrayBuffer): ParsedGlb {
  if (buffer.byteLength < 20) {
    throw new Error(`GLB ${url}: file too small (${buffer.byteLength} bytes)`);
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error(`GLB ${url}: bad magic, not a binary glTF file`);
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`GLB ${url}: unsupported glTF version ${version}`);
  }
  let offset = 12;
  let json: GltfRoot | null = null;
  let bin: ArrayBuffer | null = null;
  while (offset + 8 <= buffer.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkStart + chunkLength > buffer.byteLength) {
      throw new Error(`GLB ${url}: chunk overruns file`);
    }
    if (chunkType === 0x4e4f534a) {
      const text = new TextDecoder('utf-8').decode(
        new Uint8Array(buffer, chunkStart, chunkLength),
      );
      json = JSON.parse(text) as GltfRoot;
    } else if (chunkType === 0x004e4942) {
      bin = buffer.slice(chunkStart, chunkStart + chunkLength);
    }
    offset = chunkStart + chunkLength;
  }
  if (!json) {
    throw new Error(`GLB ${url}: missing JSON chunk`);
  }
  const externalBuffer = (json.buffers ?? []).find((b) => b.uri);
  if (externalBuffer) {
    throw new Error(
      `GLB ${url}: external buffers are not supported (fleet GLBs are self-contained)`,
    );
  }

  const imageUrls = new Map<number, string>();
  (json.images ?? []).forEach((image, index) => {
    if (image.bufferView !== undefined && bin) {
      const bv = json!.bufferViews?.[image.bufferView];
      if (bv) {
        const start = bv.byteOffset ?? 0;
        const bytes = new Uint8Array(bin, start, bv.byteLength);
        const blob = new Blob([bytes], {
          type: image.mimeType ?? 'image/png',
        });
        imageUrls.set(index, URL.createObjectURL(blob));
      }
    } else if (image.uri && !image.uri.startsWith('data:')) {
      imageUrls.set(index, new URL(image.uri, new URL(url, window.location.href)).href);
    } else if (image.uri) {
      imageUrls.set(index, image.uri);
    }
  });

  return { url, json, bin, imageUrls };
}

function readAccessor(parsed: ParsedGlb, accessorIndex: number): Float32Array {
  const accessor = parsed.json.accessors?.[accessorIndex];
  if (!accessor) {
    throw new Error(`GLB ${parsed.url}: missing accessor ${accessorIndex}`);
  }
  const components = TYPE_COMPONENTS[accessor.type] ?? 1;
  const out = new Float32Array(accessor.count * components);
  const info = COMPONENT_INFO[accessor.componentType];
  if (!info) {
    throw new Error(
      `GLB ${parsed.url}: unsupported componentType ${accessor.componentType}`,
    );
  }
  if (accessor.bufferView !== undefined) {
    if (!parsed.bin) {
      throw new Error(`GLB ${parsed.url}: accessor needs BIN chunk`);
    }
    const bv = parsed.json.bufferViews?.[accessor.bufferView];
    if (!bv) {
      throw new Error(`GLB ${parsed.url}: missing bufferView ${accessor.bufferView}`);
    }
    const view = new DataView(parsed.bin);
    const elementSize = info.size * components;
    const stride = bv.byteStride ?? elementSize;
    const base = (bv.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    for (let i = 0; i < accessor.count; i++) {
      for (let c = 0; c < components; c++) {
        const raw = info.read(view, base + i * stride + c * info.size);
        out[i * components + c] = accessor.normalized
          ? normalizeValue(raw, accessor.componentType)
          : raw;
      }
    }
  }
  if (accessor.sparse) {
    const sparse = accessor.sparse;
    const idxInfo = COMPONENT_INFO[sparse.indices.componentType];
    const idxBv = parsed.json.bufferViews?.[sparse.indices.bufferView];
    const valBv = parsed.json.bufferViews?.[sparse.values.bufferView];
    if (!idxInfo || !idxBv || !valBv || !parsed.bin) {
      throw new Error(`GLB ${parsed.url}: malformed sparse accessor`);
    }
    const view = new DataView(parsed.bin);
    const idxBase = (idxBv.byteOffset ?? 0) + (sparse.indices.byteOffset ?? 0);
    const valBase = (valBv.byteOffset ?? 0) + (sparse.values.byteOffset ?? 0);
    for (let s = 0; s < sparse.count; s++) {
      const target = idxInfo.read(view, idxBase + s * idxInfo.size);
      for (let c = 0; c < components; c++) {
        const raw = info.read(view, valBase + (s * components + c) * info.size);
        out[target * components + c] = accessor.normalized
          ? normalizeValue(raw, accessor.componentType)
          : raw;
      }
    }
  }
  return out;
}

function readIndices(parsed: ParsedGlb, accessorIndex: number): Uint32Array {
  const values = readAccessor(parsed, accessorIndex);
  const out = new Uint32Array(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = values[i];
  }
  return out;
}

/** Expand strip/fan primitives to a triangle list; flip winding for LH. */
function toTriangles(
  indices: Uint32Array,
  mode: number,
): Uint32Array {
  const tris: number[] = [];
  if (mode === 5) {
    // TRIANGLE_STRIP
    for (let i = 0; i + 2 < indices.length; i++) {
      if (i % 2 === 0) tris.push(indices[i], indices[i + 2], indices[i + 1]);
      else tris.push(indices[i], indices[i + 1], indices[i + 2]);
    }
  } else if (mode === 6) {
    // TRIANGLE_FAN
    for (let i = 1; i + 1 < indices.length; i++) {
      tris.push(indices[0], indices[i + 1], indices[i]);
    }
  } else {
    // TRIANGLES (default): swap 2nd/3rd vertex for left-handed scene.
    for (let i = 0; i + 2 < indices.length; i += 3) {
      tris.push(indices[i], indices[i + 2], indices[i + 1]);
    }
  }
  return new Uint32Array(tris);
}

const parsedCache = new Map<string, Promise<ParsedGlb>>();
const PARSED_CACHE_LIMIT = 6;

export function loadGlbParsed(url: string): Promise<ParsedGlb> {
  const cached = parsedCache.get(url);
  if (cached) {
    // Refresh LRU position.
    parsedCache.delete(url);
    parsedCache.set(url, cached);
    return cached;
  }
  const promise = (async (): Promise<ParsedGlb> => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`GLB ${url}: HTTP ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    return parseGlbBuffer(url, buffer);
  })();
  parsedCache.set(url, promise);
  promise.catch(() => {
    // Failed loads are not cached; a later spawn may retry.
    if (parsedCache.get(url) === promise) parsedCache.delete(url);
  });
  while (parsedCache.size > PARSED_CACHE_LIMIT) {
    const oldestKey = parsedCache.keys().next().value as string;
    const oldest = parsedCache.get(oldestKey);
    parsedCache.delete(oldestKey);
    void oldest
      ?.then((parsed) => {
        for (const objectUrl of parsed.imageUrls.values()) {
          if (objectUrl.startsWith('blob:')) URL.revokeObjectURL(objectUrl);
        }
      })
      .catch(() => undefined);
  }
  return promise;
}

export function clearGlbCache(): void {
  parsedCache.clear();
}

function makeTexture(
  scene: Scene,
  parsed: ParsedGlb,
  info: GltfTextureInfo | undefined,
  name: string,
  srgb: boolean,
): Texture | null {
  if (!info) return null;
  const textureDef = parsed.json.textures?.[info.index];
  const source = textureDef?.source;
  if (source === undefined) return null;
  const url = parsed.imageUrls.get(source);
  if (!url) return null;
  const texture = new Texture(url, scene, false, false);
  texture.anisotropicFilteringLevel = 8;
  texture.name = name;
  // KHR_texture_transform (fleet GLBs store int16-normalized UVs and
  // recover metre-scale UVs through this scale).
  const transform = info.extensions?.KHR_texture_transform;
  if (transform) {
    texture.uScale = transform.scale?.[0] ?? 1;
    texture.vScale = transform.scale?.[1] ?? 1;
    texture.uOffset = transform.offset?.[0] ?? 0;
    texture.vOffset = transform.offset?.[1] ?? 0;
    if (transform.rotation) texture.wAng = transform.rotation;
  }
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  if (srgb) {
    // Babylon PBR albedo/emissive textures are treated as sRGB when the
    // material opts in via gammaSpace on the texture.
    texture.gammaSpace = true;
  }
  return texture;
}

function buildMaterial(
  scene: Scene,
  parsed: ParsedGlb,
  materialIndex: number | undefined,
  namePrefix: string,
  created: PBRMaterial[],
): PBRMaterial {
  const def =
    materialIndex !== undefined ? parsed.json.materials?.[materialIndex] : undefined;
  const name = def?.name ?? `material-${materialIndex ?? 'default'}`;
  const material = new PBRMaterial(`${namePrefix}-${name}`, scene);
  material.metadata = { gltfMaterialName: name };
  const pbr = def?.pbrMetallicRoughness;
  const base = pbr?.baseColorFactor ?? [1, 1, 1, 1];
  material.albedoColor = new Color3(base[0] ?? 1, base[1] ?? 1, base[2] ?? 1);
  material.alpha = base[3] ?? 1;
  material.metallic = pbr?.metallicFactor ?? 1;
  material.roughness = pbr?.roughnessFactor ?? 1;
  material.environmentIntensity = 0.85;

  const albedoTex = makeTexture(
    scene,
    parsed,
    pbr?.baseColorTexture,
    `${namePrefix}-${name}-albedo`,
    true,
  );
  if (albedoTex) material.albedoTexture = albedoTex;
  const metalRoughTex = makeTexture(
    scene,
    parsed,
    pbr?.metallicRoughnessTexture,
    `${namePrefix}-${name}-metalrough`,
    false,
  );
  if (metalRoughTex) {
    material.metallicTexture = metalRoughTex;
    material.useRoughnessFromMetallicTextureGreen = true;
    material.useMetallnessFromMetallicTextureBlue = true;
  }
  const normalTex = makeTexture(
    scene,
    parsed,
    def?.normalTexture,
    `${namePrefix}-${name}-normal`,
    false,
  );
  if (normalTex) material.bumpTexture = normalTex;

  const emissive = def?.emissiveFactor ?? [0, 0, 0];
  material.emissiveColor = new Color3(emissive[0] ?? 0, emissive[1] ?? 0, emissive[2] ?? 0);
  const emissiveTex = makeTexture(
    scene,
    parsed,
    def?.emissiveTexture,
    `${namePrefix}-${name}-emissive`,
    true,
  );
  if (emissiveTex) material.emissiveTexture = emissiveTex;

  if (def?.alphaMode === 'BLEND') {
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  } else if (def?.alphaMode === 'MASK') {
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    material.alphaCutOff = def.alphaCutoff ?? 0.5;
  }
  if (def?.doubleSided) {
    material.backFaceCulling = false;
    material.twoSidedLighting = true;
  }
  created.push(material);
  return material;
}

export function instantiateGlb(
  scene: Scene,
  parsed: ParsedGlb,
  namePrefix: string,
): GlbInstance {
  const root = new TransformNode(`${namePrefix}-glb-root`, scene);
  const nodesByName = new Map<string, TransformNode>();
  const meshes: Mesh[] = [];
  const materials: PBRMaterial[] = [];
  const materialsByName = new Map<string, PBRMaterial>();
  const materialCache = new Map<number, PBRMaterial>();

  const materialFor = (index: number | undefined): PBRMaterial => {
    const key = index ?? -1;
    let material = materialCache.get(key);
    if (!material) {
      material = buildMaterial(scene, parsed, index, namePrefix, materials);
      materialCache.set(key, material);
      const authoredName =
        (material.metadata as { gltfMaterialName?: string } | null)
          ?.gltfMaterialName ?? material.name;
      if (!materialsByName.has(authoredName)) {
        materialsByName.set(authoredName, material);
      }
    }
    return material;
  };

  const buildMesh = (
    meshIndex: number,
    nodeName: string,
    parent: TransformNode,
  ): void => {
    const meshDef = parsed.json.meshes?.[meshIndex];
    if (!meshDef) return;
    meshDef.primitives.forEach((primitive, primIndex) => {
      const mode = primitive.mode ?? 4;
      if (mode !== 4 && mode !== 5 && mode !== 6) return;
      const positionAccessor = primitive.attributes.POSITION;
      if (positionAccessor === undefined) return;
      const positions = readAccessor(parsed, positionAccessor);
      const vertexCount = positions.length / 3;

      const vertexData = new VertexData();
      vertexData.positions = positions;
      if (primitive.attributes.NORMAL !== undefined) {
        vertexData.normals = readAccessor(parsed, primitive.attributes.NORMAL);
      }
      if (primitive.attributes.TEXCOORD_0 !== undefined) {
        vertexData.uvs = readAccessor(parsed, primitive.attributes.TEXCOORD_0);
      }
      if (primitive.attributes.COLOR_0 !== undefined) {
        const colors = readAccessor(parsed, primitive.attributes.COLOR_0);
        const colorAccessor =
          parsed.json.accessors?.[primitive.attributes.COLOR_0];
        if (colorAccessor?.type === 'VEC3') {
          const rgba = new Float32Array(vertexCount * 4);
          for (let i = 0; i < vertexCount; i++) {
            rgba[i * 4] = colors[i * 3];
            rgba[i * 4 + 1] = colors[i * 3 + 1];
            rgba[i * 4 + 2] = colors[i * 3 + 2];
            rgba[i * 4 + 3] = 1;
          }
          vertexData.colors = rgba;
        } else {
          vertexData.colors = colors;
        }
      }
      let indices: Uint32Array;
      if (primitive.indices !== undefined) {
        indices = readIndices(parsed, primitive.indices);
      } else {
        indices = new Uint32Array(vertexCount);
        for (let i = 0; i < vertexCount; i++) indices[i] = i;
      }
      vertexData.indices = toTriangles(indices, mode);
      if (!vertexData.normals) {
        const normals = new Float32Array(positions.length);
        VertexData.ComputeNormals(
          positions,
          vertexData.indices as Uint32Array,
          normals,
        );
        vertexData.normals = normals;
      }

      const material = materialFor(primitive.material);
      const authoredMaterialName =
        (material.metadata as { gltfMaterialName?: string } | null)
          ?.gltfMaterialName ?? '';
      const mesh = new Mesh(
        `${namePrefix}-${nodeName}-${authoredMaterialName}-${primIndex}`,
        scene,
      );
      vertexData.applyToMesh(mesh, false);
      mesh.material = material;
      mesh.parent = parent;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.metadata = {
        gltfNodeName: nodeName,
        gltfMaterialName: authoredMaterialName,
      };
      meshes.push(mesh);
    });
  };

  const buildNode = (nodeIndex: number, parent: TransformNode): void => {
    const nodeDef = parsed.json.nodes?.[nodeIndex];
    if (!nodeDef) return;
    const name = nodeDef.name ?? `node-${nodeIndex}`;
    const node = new TransformNode(`${namePrefix}-${name}`, scene);
    node.parent = parent;
    node.metadata = { gltfNodeName: name };
    if (nodeDef.matrix && nodeDef.matrix.length === 16) {
      const matrix = Matrix.FromArray(nodeDef.matrix);
      const scale = new Vector3();
      const rotation = new Quaternion();
      const translation = new Vector3();
      matrix.decompose(scale, rotation, translation);
      node.position.copyFrom(translation);
      node.rotationQuaternion = rotation;
      node.scaling.copyFrom(scale);
    } else {
      if (nodeDef.translation) {
        node.position.set(
          nodeDef.translation[0] ?? 0,
          nodeDef.translation[1] ?? 0,
          nodeDef.translation[2] ?? 0,
        );
      }
      if (nodeDef.rotation) {
        node.rotationQuaternion = new Quaternion(
          nodeDef.rotation[0] ?? 0,
          nodeDef.rotation[1] ?? 0,
          nodeDef.rotation[2] ?? 0,
          nodeDef.rotation[3] ?? 1,
        );
      }
      if (nodeDef.scale) {
        node.scaling.set(
          nodeDef.scale[0] ?? 1,
          nodeDef.scale[1] ?? 1,
          nodeDef.scale[2] ?? 1,
        );
      }
    }
    if (!nodesByName.has(name)) {
      nodesByName.set(name, node);
    }
    if (nodeDef.mesh !== undefined) {
      buildMesh(nodeDef.mesh, name, node);
    }
    for (const child of nodeDef.children ?? []) {
      buildNode(child, node);
    }
  };

  const sceneDef =
    parsed.json.scenes?.[parsed.json.scene ?? 0] ?? parsed.json.scenes?.[0];
  const rootNodes = sceneDef?.nodes ?? (parsed.json.nodes ?? []).map((_, i) => i);
  for (const nodeIndex of rootNodes) {
    buildNode(nodeIndex, root);
  }

  let disposed = false;
  return {
    root,
    nodesByName,
    meshes,
    materialsByName,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.dispose(false, true);
      for (const material of materials) {
        material.albedoTexture?.dispose();
        material.metallicTexture?.dispose();
        material.bumpTexture?.dispose();
        material.emissiveTexture?.dispose();
        material.dispose();
      }
    },
  };
}

export async function loadGlbInstance(
  scene: Scene,
  url: string,
  namePrefix: string,
): Promise<GlbInstance> {
  const parsed = await loadGlbParsed(url);
  return instantiateGlb(scene, parsed, namePrefix);
}

/** Resolve a catalog modelPath ('models/trucks/x.glb') against the app base. */
export function fleetModelUrl(modelPath: string): string {
  const clean = modelPath.replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
}
