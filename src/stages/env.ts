// =============================================================
//  env.ts — 環境（空・光・霧）のプリセット
// =============================================================
import { Vec3, hexToRgb } from '../engine/math';
import type { Environment } from '../engine/renderer';

const c = hexToRgb;
export const ENV = {
  /** 南の島：濃い青空・ターコイズの海・遠くに島影 */
  tropical(): Environment {
    return {
      sunDir: new Vec3(0.45, 0.72, 0.35).normalize(), sunColor: [1.06, 0.97, 0.84],
      skyTop: c('#0f6fe0'), skyHorizon: c('#9fdcff'), skyBottom: c('#5fc2e6'),
      ambientSky: [0.42, 0.52, 0.66], ambientGround: [0.36, 0.33, 0.24], shadeTint: [0.86, 0.92, 1.18],
      fogColor: c('#a8dcfb'), fogDensity: 0.0008, fogHeight: 0.012, fogStart: 200, clouds: 0.55, night: 0,
      water: { level: 0, deep: c('#0560a8'), shallow: c('#22e0d2'), wave: 0.35 },
      ridge: { mode: 3, color: c('#3d8f78'), height: 0.045 },
    };
  },
  /** 夜のネオン街：紫の夜空・遠くのビル群 */
  city(): Environment {
    return {
      sunDir: new Vec3(-0.3, 0.6, -0.5).normalize(), sunColor: [0.5, 0.48, 0.78],
      skyTop: c('#07061f'), skyHorizon: c('#4a2a7a'), skyBottom: c('#120c2a'),
      ambientSky: [0.36, 0.32, 0.6], ambientGround: [0.3, 0.2, 0.36], shadeTint: [0.9, 0.85, 1.2],
      fogColor: c('#3a2468'), fogDensity: 0.0019, fogHeight: 0.006, fogStart: 80, clouds: 0.25, night: 1,
      water: { level: -6, deep: c('#0a0a30'), shallow: c('#2a2a7a'), wave: 0.15 },
      ridge: { mode: 2, color: c('#1a1040'), height: 0.09 },
    };
  },
  /** 高山：澄んだ青空・雪をかぶった遠い山並み */
  mountain(): Environment {
    return {
      sunDir: new Vec3(-0.2, 0.64, -0.74).normalize(), sunColor: [1.1, 0.98, 0.84],
      skyTop: c('#1c63c9'), skyHorizon: c('#cfe3f5'), skyBottom: c('#e6eef7'),
      ambientSky: [0.46, 0.54, 0.7], ambientGround: [0.36, 0.33, 0.3], shadeTint: [0.84, 0.9, 1.2],
      fogColor: c('#cfe0f0'), fogDensity: 0.0012, fogHeight: 0.006, fogStart: 140, clouds: 0.6, night: 0,
      water: { level: -30, deep: c('#14548a'), shallow: c('#3fb0c8'), wave: 0.2 },
      ridge: { mode: 1, color: c('#5b7aa6'), height: 0.11 },
    };
  },
  /** 晴れの公園・街：やわらかい青空・緑の丘 */
  park(): Environment {
    return {
      sunDir: new Vec3(0.35, 0.78, 0.45).normalize(), sunColor: [1.1, 1.0, 0.88],
      skyTop: c('#1d74e0'), skyHorizon: c('#b8e2fb'), skyBottom: c('#a8d8a0'),
      ambientSky: [0.42, 0.5, 0.64], ambientGround: [0.32, 0.34, 0.24], shadeTint: [0.88, 0.92, 1.16],
      fogColor: c('#bfe2f8'), fogDensity: 0.0009, fogHeight: 0.01, fogStart: 170, clouds: 0.45, night: 0,
      ridge: { mode: 1, color: c('#5f9a74'), height: 0.05 },
    };
  },
  indoor(): Environment {
    return {
      sunDir: new Vec3(0.15, 0.95, 0.2).normalize(), sunColor: [0.9, 0.87, 0.82],
      skyTop: c('#4a5568'), skyHorizon: c('#6b7a90'), skyBottom: c('#3a4252'),
      ambientSky: [0.58, 0.6, 0.66], ambientGround: [0.42, 0.37, 0.32], shadeTint: [0.95, 0.96, 1.05],
      fogColor: c('#5a6578'), fogDensity: 0.0, fogHeight: 0, fogStart: 200, clouds: 0, night: 0,
    };
  },
  /** 夕焼け：オレンジの地平線・紫の山影 */
  sunset(): Environment {
    return {
      sunDir: new Vec3(-0.7, 0.3, 0.3).normalize(), sunColor: [1.15, 0.74, 0.5],
      skyTop: c('#2f4fa8'), skyHorizon: c('#ffae7a'), skyBottom: c('#c98a7a'),
      ambientSky: [0.5, 0.44, 0.6], ambientGround: [0.4, 0.3, 0.28], shadeTint: [0.86, 0.82, 1.2],
      fogColor: c('#f0ad92'), fogDensity: 0.0014, fogHeight: 0.01, fogStart: 120, clouds: 0.6, night: 0,
      water: { level: 0, deep: c('#1a4f80'), shallow: c('#3fa0b8'), wave: 0.3 },
      ridge: { mode: 1, color: c('#6a4a7a'), height: 0.06 },
    };
  },
  /** 朝焼け（散策の時間帯変化用） */
  morning(): Environment {
    return {
      sunDir: new Vec3(0.8, 0.28, -0.2).normalize(), sunColor: [1.12, 0.88, 0.7],
      skyTop: c('#3a7ad8'), skyHorizon: c('#ffd2b0'), skyBottom: c('#c9b0a8'),
      ambientSky: [0.48, 0.5, 0.64], ambientGround: [0.38, 0.32, 0.3], shadeTint: [0.86, 0.86, 1.2],
      fogColor: c('#f4d6c4'), fogDensity: 0.0013, fogHeight: 0.012, fogStart: 110, clouds: 0.5, night: 0,
      water: { level: 0, deep: c('#2a5f98'), shallow: c('#58c0cc'), wave: 0.3 },
      ridge: { mode: 1, color: c('#7a6a8a'), height: 0.05 },
    };
  },
  /** 夜（散策の時間帯変化用・月明かり） */
  night(): Environment {
    return {
      sunDir: new Vec3(-0.4, 0.7, 0.3).normalize(), sunColor: [0.3, 0.38, 0.62],
      skyTop: c('#050a24'), skyHorizon: c('#22305e'), skyBottom: c('#0c1430'),
      ambientSky: [0.2, 0.25, 0.42], ambientGround: [0.12, 0.12, 0.2], shadeTint: [0.9, 0.95, 1.25],
      fogColor: c('#1c2850'), fogDensity: 0.0016, fogHeight: 0.01, fogStart: 90, clouds: 0.35, night: 1,
      water: { level: 0, deep: c('#06183a'), shallow: c('#1a4a78'), wave: 0.3 },
      ridge: { mode: 1, color: c('#121a3a'), height: 0.05 },
    };
  },
};

/** 2つの環境を補間（時間帯の移り変わり用） */
export function lerpEnv(a: Environment, b: Environment, t: number): Environment {
  const L = (x: number, y: number) => x + (y - x) * t;
  const L3 = (x: [number, number, number], y: [number, number, number]): [number, number, number] => [L(x[0], y[0]), L(x[1], y[1]), L(x[2], y[2])];
  const sd = new Vec3(L(a.sunDir.x, b.sunDir.x), L(a.sunDir.y, b.sunDir.y), L(a.sunDir.z, b.sunDir.z)).normalize();
  return {
    sunDir: sd, sunColor: L3(a.sunColor, b.sunColor), skyTop: L3(a.skyTop, b.skyTop), skyHorizon: L3(a.skyHorizon, b.skyHorizon), skyBottom: L3(a.skyBottom, b.skyBottom),
    ambientSky: L3(a.ambientSky, b.ambientSky), ambientGround: L3(a.ambientGround, b.ambientGround),
    shadeTint: L3(a.shadeTint || [0.92, 0.95, 1.12], b.shadeTint || [0.92, 0.95, 1.12]),
    fogColor: L3(a.fogColor, b.fogColor), fogDensity: L(a.fogDensity, b.fogDensity), fogHeight: L(a.fogHeight, b.fogHeight), fogStart: L(a.fogStart, b.fogStart),
    clouds: L(a.clouds, b.clouds), night: L(a.night, b.night),
    water: a.water && b.water ? { level: a.water.level, deep: L3(a.water.deep, b.water.deep), shallow: L3(a.water.shallow, b.water.shallow), wave: L(a.water.wave, b.water.wave) } : a.water,
    ridge: a.ridge && b.ridge ? { mode: a.ridge.mode, color: L3(a.ridge.color, b.ridge.color), height: L(a.ridge.height, b.ridge.height) } : a.ridge,
  };
}
