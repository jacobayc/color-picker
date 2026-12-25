/**
 * High-Resolution Asphalt & Real Road Marking Overlay for VWorld 3D (CesiumJS)
 *
 * Fetches real Ministry of Land Sangam DMC road polygons (LT_C_UPISUQ151) &
 * traffic centerlines (LT_L_MOCTLINK) via /api/dmc-roads, then drapes crisp
 * procedural asphalt surfaces + yellow centerlines + dashed white lanes cleanly
 * onto VWorld terrain using ClassificationType.TERRAIN (so 3D buildings stay untouched!).
 */

function createAsphaltDataUrl() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;

  // Deterministic crisp dark charcoal asphalt micro-aggregate grain
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < d.length; i += 4) {
    const r = nextRand();
    const v = 38 + Math.floor(r * 22) + (r > 0.94 ? 14 : 0);
    d[i] = v;
    d[i + 1] = v + 2;
    d[i + 2] = v + 6;
    d[i + 3] = 242; // Crisp opaque asphalt masking blurry aerial ground mud
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function flattenRing(ring) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      out.push(pt[0], pt[1]);
    }
  }
  return out;
}

/**
 * Brightens VWorld's default aerial imagery layers so daytime streets & parks look vivid,
 * not dark green/brown mud.
 */
export function tuneVWorldVisuals(viewer) {
  if (!viewer || !viewer.scene) return;
  try {
    const layers = viewer.imageryLayers;
    if (layers) {
      for (let i = 0; i < layers.length; i++) {
        const layer = layers.get(i);
        if (!layer) continue;
        layer.brightness = 1.24;
        layer.contrast = 1.12;
        layer.saturation = 1.08;
        layer.gamma = 1.05;
      }
    }
    if (viewer.scene.skyAtmosphere) {
      viewer.scene.skyAtmosphere.brightnessShift = 0.14;
      viewer.scene.skyAtmosphere.saturationShift = 0.08;
    }
  } catch (err) {
    console.warn('Imagery tuning skipped:', err);
  }
}

export async function loadSangamAsphaltOverlay(viewer) {
  const state = {
    roadLinks: [],
    primitives: [],
    visible: true,
    setVisible(v) {
      this.visible = Boolean(v);
      for (const p of this.primitives) {
        if (p) p.show = this.visible;
      }
    },
    findNearestRoadName(lon, lat) {
      let bestName = '';
      let bestSq = 0.00045 * 0.00045; // ~45m max match
      for (let i = 0; i < this.roadLinks.length; i++) {
        const link = this.roadLinks[i];
        if (!link.name) continue;
        const pts = link.coords;
        for (let k = 0; k < pts.length; k++) {
          const dx = pts[k][0] - lon;
          const dy = pts[k][1] - lat;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestSq) {
            bestSq = dSq;
            bestName = link.name;
          }
        }
      }
      return bestName;
    }
  };

  if (!viewer || !window.Cesium) return state;
  const Cesium = window.Cesium;

  let data = { roadPolys: [], roadLinks: [] };
  try {
    const headers = {};
    try {
      const lk = localStorage.getItem('dmc_vworld_key');
      if (lk) headers['x-vworld-key'] = lk;
    } catch (_) {}
    const res = await fetch('/api/dmc-roads', { headers });
    if (res.ok) {
      data = await res.json();
    }
  } catch (err) {
    console.warn('Road overlay fetch skipped:', err);
    return state;
  }

  const roadPolys = Array.isArray(data.roadPolys) ? data.roadPolys : [];
  const roadLinks = Array.isArray(data.roadLinks) ? data.roadLinks : [];
  state.roadLinks = roadLinks;

  const asphaltUrl = createAsphaltDataUrl();
  const terrainOnly = Cesium.ClassificationType ? Cesium.ClassificationType.TERRAIN : undefined;

  // 1. Drape crisp dark charcoal asphalt across all real urban road polygons (LT_C_UPISUQ151)
  const asphaltInstances = [];
  for (let i = 0; i < roadPolys.length; i++) {
    const flat = flattenRing(roadPolys[i]);
    if (flat.length < 6) continue;
    try {
      const positions = Cesium.Cartesian3.fromDegreesArray(flat);
      asphaltInstances.push(
        new Cesium.GeometryInstance({
          geometry: new Cesium.PolygonGeometry({
            polygonHierarchy: new Cesium.PolygonHierarchy(positions),
            vertexFormat: Cesium.MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat
          })
        })
      );
    } catch (_) {}
  }

  // Fallback: if LT_C_UPISUQ151 returned empty, drape asphalt corridors along LT_L_MOCTLINK
  if (asphaltInstances.length === 0 && roadLinks.length > 0) {
    for (let i = 0; i < roadLinks.length; i++) {
      const flat = flattenRing(roadLinks[i].coords);
      if (flat.length < 4) continue;
      try {
        const width = Math.max(8, Math.min(30, roadLinks[i].lanes * 3.5 + 3.0));
        asphaltInstances.push(
          new Cesium.GeometryInstance({
            geometry: new Cesium.CorridorGeometry({
              positions: Cesium.Cartesian3.fromDegreesArray(flat),
              width,
              cornerType: Cesium.CornerType.ROUNDED,
              vertexFormat: Cesium.MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat
            })
          })
        );
      } catch (_) {}
    }
  }

  if (asphaltInstances.length > 0 && Cesium.GroundPrimitive) {
    try {
      const asphaltMaterial = Cesium.Material.fromType('Image', {
        image: asphaltUrl,
        repeat: new Cesium.Cartesian2(120, 120)
      });
      const asphaltPrim = new Cesium.GroundPrimitive({
        geometryInstances: asphaltInstances,
        appearance: new Cesium.MaterialAppearance({
          material: asphaltMaterial,
          faceForward: true
        }),
        classificationType: terrainOnly,
        asynchronous: true
      });
      viewer.scene.groundPrimitives.add(asphaltPrim);
      state.primitives.push(asphaltPrim);
    } catch (err) {
      console.warn('GroundPrimitive asphalt fallback:', err);
      // Ultra-safe entity fallback if GroundPrimitive textured material is restricted
      try {
        const solidPrim = new Cesium.GroundPrimitive({
          geometryInstances: asphaltInstances,
          appearance: new Cesium.PerInstanceColorAppearance({ flat: true }),
          classificationType: terrainOnly,
          asynchronous: true
        });
        viewer.scene.groundPrimitives.add(solidPrim);
        state.primitives.push(solidPrim);
      } catch (_) {}
    }
  }

  // 2. Crisp yellow centerlines & dashed white lane markings along real LT_L_MOCTLINK centerlines
  if (roadLinks.length > 0 && Cesium.GroundPolylinePrimitive && Cesium.GroundPolylineGeometry) {
    const centerLineInstances = [];
    const dashedLineInstances = [];

    for (let i = 0; i < roadLinks.length; i++) {
      const link = roadLinks[i];
      const flat = flattenRing(link.coords);
      if (flat.length < 4) continue;

      try {
        const positions = Cesium.Cartesian3.fromDegreesArray(flat);
        if (link.lanes >= 2) {
          centerLineInstances.push(
            new Cesium.GeometryInstance({
              geometry: new Cesium.GroundPolylineGeometry({
                positions,
                width: link.lanes >= 4 ? 2.6 : 1.8
              })
            })
          );
        } else {
          dashedLineInstances.push(
            new Cesium.GeometryInstance({
              geometry: new Cesium.GroundPolylineGeometry({
                positions,
                width: 1.6
              })
            })
          );
        }
      } catch (_) {}
    }

    if (centerLineInstances.length > 0) {
      try {
        const yellowPrim = new Cesium.GroundPolylinePrimitive({
          geometryInstances: centerLineInstances,
          appearance: new Cesium.PolylineMaterialAppearance({
            material: Cesium.Material.fromType('Color', {
              color: Cesium.Color.fromCssColorString('#facc15').withAlpha(0.92)
            })
          }),
          classificationType: terrainOnly,
          asynchronous: true
        });
        viewer.scene.groundPrimitives.add(yellowPrim);
        state.primitives.push(yellowPrim);
      } catch (err) {
        console.warn('Centerline primitive skipped:', err);
      }
    }

    if (dashedLineInstances.length > 0) {
      try {
        const whitePrim = new Cesium.GroundPolylinePrimitive({
          geometryInstances: dashedLineInstances,
          appearance: new Cesium.PolylineMaterialAppearance({
            material: Cesium.Material.fromType('PolylineDash', {
              color: Cesium.Color.fromCssColorString('#f1f5f9').withAlpha(0.85),
              dashLength: 16.0
            })
          }),
          classificationType: terrainOnly,
          asynchronous: true
        });
        viewer.scene.groundPrimitives.add(whitePrim);
        state.primitives.push(whitePrim);
      } catch (err) {
        console.warn('Dashed lane primitive skipped:', err);
      }
    }
  }

  return state;
}
