import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FramePipeline, MAN_FRAME_COUNT, FIRE_FRAME_COUNT, HORSE_FRAME_COUNT } from './FramePipeline';
import {
  VirtualCameraRig,
  ACT123_END,
  FIRE_PORTAL_PEAK,
  SHADOWS_END,
  ZOETROPE_IRIS_START,
  ZOETROPE_FULL,
  ZOETROPE_END,
  LANTERN_FULL,
  LANTERN_END,
  CINEMA_FLASH_PEAK,
  CINEMA_FULL,
  CINEMA_END,
  STUDIO_PORTAL_PEAK,
  STUDIO_FULL,
} from './VirtualCameraRig';
import { ParticleSystem } from './ParticleSystem';
import { synthesizeRockPbrMaps, SynthesizedPbrMaps } from './PbrTextureSynth';
import { processChromaKeyTexture } from './ChromaKeyProcessor';
import caveWallLeftUrl from '../assets/images/cave_wall_left_1796993588268.jpg';
import caveWallRightUrl from '../assets/images/cave_wall_right_1796993587076.jpg';
import s3CampfireHearthUrl from '../assets/images/s3_campfire_hearth_1796994066178.jpg';
import s3DesertEdgeLeftUrl from '../assets/images/s3_desert_edge_left_1796994063530.jpg';
import s3DesertEdgeRightUrl from '../assets/images/s3_desert_edge_right_1796994063288.jpg';
import { createEnvironmentMaterial } from '../shaders/environmentShader';
import { createCavePbrMaterial } from '../shaders/cavePbrShader';
import { createOpticalDofMaterial } from '../shaders/opticalDofShader';
import { CinematicGradeShader } from '../shaders/cinematicGradeShader';
import { createRgbaGradeMaterial } from '../shaders/rgbaGradeShader';
import {
  createCavemanShadowMaterial,
  createGodRayMaterial,
} from '../shaders/shadowAndEmberShader';
import {
  createPhotorealisticFireMaterial,
  createCharredWoodEmberMaterial,
} from '../shaders/photorealisticFireShader';
import {
  createVolumetricFogMaterial,
  createDepthTextTexture,
  createDepthTextMaterial,
} from '../shaders/fogAndTextShader';
import {
  createShadowNightSkyMaterial,
  createShadowTheatreMaterial,
  createShadowPuppetsMaterial,
  createShadowForegroundMaterial,
  createShadowDesertGroundMaterial,
  createShadowFirepitMaterial,
} from '../shaders/shadowTheatreShader';
import {
  createWalnutWorkbenchTexture,
  createZoetropeWoodMaterial,
  createZoetropeShadowMaterial,
  createZoetropeDrumMaterial,
} from '../shaders/zoetropeShader';
import {
  createLanternBgMaterial,
  createLanternDrumLensMaterial,
  createLanternLampMaterial,
  createLanternBeamsMaterial,
} from '../shaders/lanternShader';
import {
  createCinemaRoomMaterial,
  createCinemaHorseMaterial,
  createCinemaProjectorBeamMaterial,
  createCinemaAudienceMaterial,
  createCinemaFlashMaterial,
} from '../shaders/cinemaShader';
import {
  createStudioStageMaterial,
  createStudioLogoMaterial,
  createCinemaToStudioPortalMaterial,
  createStudioEmbersMaterial,
} from '../shaders/studioShader';

export class CinematicStage {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;

  // Dual-scene architecture for zero-halo optical depth of field:
  // bgScene renders the 3D displaced PBR cave & backdrop into an HDR+Depth target,
  // then opticalDofMesh composites it cleanly behind crisp hands, flint stones & typography.
  private bgScene: THREE.Scene;
  private bgRenderTarget!: THREE.WebGLRenderTarget;
  private dofBackdropMesh!: THREE.Mesh;
  private dofBackdropMat!: THREE.ShaderMaterial;

  private scene: THREE.Scene;
  private rig: VirtualCameraRig;
  private pipeline: FramePipeline;
  private particles: ParticleSystem;

  private isMobile: boolean;
  private reducedMotion = false;
  private dofEnabled = true;
  public readonly isSoftwareGl: boolean;

  private manTexture: THREE.Texture;
  private currentManFrame = -1;
  private fireTexture: THREE.Texture;
  private currentFireFrame = -1;
  private horseTexture: THREE.Texture;
  private currentHorseFrame = -1;

  // Background depth-aware scene layers (rendered into bgRenderTarget)
  private skyMesh!: THREE.Mesh;
  private skyMat!: THREE.ShaderMaterial;

  private mountainsMesh!: THREE.Mesh;
  private mountainsMat!: THREE.ShaderMaterial;

  private valleyMesh!: THREE.Mesh;
  private valleyMat!: THREE.ShaderMaterial;

  private valleyMistMesh!: THREE.Mesh;
  private valleyMistMat!: THREE.ShaderMaterial;

  private cliffMesh!: THREE.Mesh;
  private cliffMat!: THREE.ShaderMaterial;
  private cliffGeo!: THREE.PlaneGeometry;

  // Scene 01 atmospheric volumetric mist & behind-hands typography
  private s1DeepMistMesh!: THREE.Mesh;
  private s1DeepMistMat!: THREE.ShaderMaterial;

  private quote1Mesh!: THREE.Mesh;
  private quote1Mat!: THREE.ShaderMaterial;

  private s1CollisionHazeMesh!: THREE.Mesh;
  private s1CollisionHazeMat!: THREE.ShaderMaterial;

  // Scene 03 layers (preserved intact)
  private caveMoundMesh!: THREE.Mesh;
  private caveMoundMat!: THREE.ShaderMaterial;

  private backMistMesh!: THREE.Mesh;
  private backMistMat!: THREE.ShaderMaterial;

  private godRayMesh!: THREE.Mesh;
  private godRayMat!: THREE.ShaderMaterial;

  private clearingGroundMesh!: THREE.Mesh;
  private clearingGroundMat!: THREE.ShaderMaterial;

  private quote3Mesh!: THREE.Mesh;
  private quote3Mat!: THREE.ShaderMaterial;

  private cavemanShadowMesh!: THREE.Mesh;
  private cavemanShadowMat!: THREE.ShaderMaterial;

  private midSmokeMesh!: THREE.Mesh;
  private midSmokeMat!: THREE.ShaderMaterial;

  private cavemanMesh!: THREE.Mesh;
  private cavemanMat!: THREE.ShaderMaterial;

  private charEmberMesh!: THREE.Mesh;
  private charEmberMat!: THREE.ShaderMaterial;

  private photorealFireMesh!: THREE.Mesh;
  private photorealFireMat!: THREE.ShaderMaterial;

  private fireMesh!: THREE.Mesh;
  private fireMat!: THREE.ShaderMaterial;

  private fgFogMesh!: THREE.Mesh;
  private fgFogMat!: THREE.ShaderMaterial;

  private handLeftMesh!: THREE.Mesh;
  private handLeftMat!: THREE.ShaderMaterial;
  private handRightMesh!: THREE.Mesh;
  private handRightMat!: THREE.ShaderMaterial;

  private caveCurtainLeftMesh!: THREE.Mesh;
  private caveCurtainLeftMat!: THREE.ShaderMaterial;
  private caveCurtainRightMesh!: THREE.Mesh;
  private caveCurtainRightMat!: THREE.ShaderMaterial;

  // Section 3 ("Shadows" — Outdoor Shadow-Puppet Theatre) multi-layer 3D depth elements
  private s3SkyMesh!: THREE.Mesh;
  private s3SkyMat!: THREE.ShaderMaterial;
  private s3TitleMesh!: THREE.Mesh;
  private s3TitleMat!: THREE.ShaderMaterial;
  private s3GroundExtMesh!: THREE.Mesh;
  private s3GroundExtMat!: THREE.ShaderMaterial;
  private s3TheatreMesh!: THREE.Mesh;
  private s3TheatreMat!: THREE.ShaderMaterial;
  private s3PuppetsMesh!: THREE.Mesh;
  private s3PuppetsMat!: THREE.ShaderMaterial;
  private s3FirepitMesh!: THREE.Mesh;
  private s3FirepitMat!: THREE.ShaderMaterial;
  private s3FgLeftMesh!: THREE.Mesh;
  private s3FgLeftMat!: THREE.ShaderMaterial;
  private s3FgRightMesh!: THREE.Mesh;
  private s3FgRightMat!: THREE.ShaderMaterial;

  // Section 04 ("04 THE ZOETROPE — STILL FRAMES BEGAN TO BREATHE.")
  private s4WoodBgMesh!: THREE.Mesh;
  private s4WoodBgMat!: THREE.ShaderMaterial;
  private s4DrumShadowMesh!: THREE.Mesh;
  private s4DrumShadowMat!: THREE.ShaderMaterial;
  private s4DrumMesh!: THREE.Mesh;
  private s4DrumMat!: THREE.ShaderMaterial;
  private s4ContinuousAngle = 0;
  private s4PrevTotalAngle = 0;
  private s4SmoothSpinVel = 0;

  // Section 05 ("05 THE LANTERN — A BEAM CUT THROUGH THE DUSK.")
  private s5BgMesh!: THREE.Mesh;
  private s5BgMat!: THREE.ShaderMaterial;
  private s5TitleMesh!: THREE.Mesh;
  private s5TitleMat!: THREE.ShaderMaterial;
  private s5DrumLensMesh!: THREE.Mesh;
  private s5DrumLensMat!: THREE.ShaderMaterial;
  private s5LampMesh!: THREE.Mesh;
  private s5LampMat!: THREE.ShaderMaterial;
  private s5BeamsMesh!: THREE.Mesh;
  private s5BeamsMat!: THREE.ShaderMaterial;

  // Section 06 ("06 THE CINEMA — A HUNDRED STRANGERS DREAMED AS ONE.") & Heavy Flash Bridge
  private s6RoomMesh!: THREE.Mesh;
  private s6RoomMat!: THREE.ShaderMaterial;
  private s6HorseMesh!: THREE.Mesh;
  private s6HorseMat!: THREE.ShaderMaterial;
  private s6ProjectorBeamMesh!: THREE.Mesh;
  private s6ProjectorBeamMat!: THREE.ShaderMaterial;
  private s6TitleMesh!: THREE.Mesh;
  private s6TitleMat!: THREE.ShaderMaterial;
  private s6AudienceMesh!: THREE.Mesh;
  private s6AudienceMat!: THREE.ShaderMaterial;
  private s56FlashMesh!: THREE.Mesh;
  private s56FlashMat!: THREE.ShaderMaterial;

  // Section 07 ("07 THE STUDIO — FIRE LIGHT FILMS") & Cinema-to-Studio Burning Silver-Screen Portal
  private s7StageMesh!: THREE.Mesh;
  private s7StageMat!: THREE.ShaderMaterial;
  private s7EmbersMesh!: THREE.Mesh;
  private s7EmbersMat!: THREE.ShaderMaterial;
  private s7LogoMesh!: THREE.Mesh;
  private s7LogoMat!: THREE.ShaderMaterial;
  private s67PortalMesh!: THREE.Mesh;
  private s67PortalMat!: THREE.ShaderMaterial;

  private heroSparkPos = new THREE.Vector3(0, 21.6, 3.5);
  private strikeOriginPos = new THREE.Vector3(0, 21.6, 3.5);
  private fireCenterPos = new THREE.Vector3(0, -1.62, 0.08);
  private camForward = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  private camRight = new THREE.Vector3();
  private tmpDropStart = new THREE.Vector3();
  private needsRender = true;
  private lastTime = performance.now();
  private elapsed = 0;

  private loadedTextures: THREE.Texture[] = [];
  private synthMaps: SynthesizedPbrMaps[] = [];

  constructor(canvas: HTMLCanvasElement, isMobile: boolean, reducedMotion: boolean) {
    this.isMobile = isMobile;
    this.reducedMotion = reducedMotion;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    // Optional URL override ?dof=0 for visual inspection of raw 4K PBR cave textures
    const params = new URLSearchParams(window.location.search);
    if (params.get('dof') === '0') {
      this.dofEnabled = false;
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile && !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setClearColor(0x0d0806, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Tone mapping & sRGB output are performed cleanly in CinematicGradePass on HDR HalfFloat buffer
    this.renderer.toneMapping = THREE.NoToneMapping;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.bgScene = new THREE.Scene();
    this.scene = new THREE.Scene();
    this.rig = new VirtualCameraRig(window.innerWidth / Math.max(1, window.innerHeight));
    this.pipeline = new FramePipeline(isMobile);
    this.particles = new ParticleSystem(isMobile);
    this.scene.add(this.particles.group);

    this.manTexture = this.createSeqTexture();
    this.fireTexture = this.createSeqTexture();
    this.horseTexture = this.createSeqTexture();

    this.setupBackgroundDofTarget();
    this.buildLayers();
    this.setupPostProcessing();
    this.setSize(window.innerWidth, window.innerHeight);
  }

  public afterDraw(cb: () => void): number {
    const gl = this.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          window.setTimeout(cb, 85);
        }
      };
      return window.setTimeout(poll, 8);
    }
    return window.setTimeout(cb, 95);
  }

  private setupBackgroundDofTarget(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.bgRenderTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    this.bgRenderTarget.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);

    this.dofBackdropMat = createOpticalDofMaterial(this.isMobile);
    this.dofBackdropMat.uniforms.tColor.value = this.bgRenderTarget.texture;
    this.dofBackdropMat.uniforms.tDepth.value = this.bgRenderTarget.depthTexture;

    const fullQuad = new THREE.PlaneGeometry(2, 2);
    this.dofBackdropMesh = new THREE.Mesh(fullQuad, this.dofBackdropMat);
    this.dofBackdropMesh.frustumCulled = false;
    this.dofBackdropMesh.renderOrder = 0;
    this.scene.add(this.dofBackdropMesh);
  }

  private setupPostProcessing(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);

    // HDR HalfFloat multisampled render target enables true selective bloom (> 1.05 radiance)
    // and razor-sharp antialiasing on hands, stones, and typography.
    const hdrTarget = new THREE.WebGLRenderTarget(
      Math.round(width * dpr),
      Math.round(height * dpr),
      {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        samples: this.isMobile || this.isSoftwareGl ? 0 : 4,
      }
    );

    this.composer = new EffectComposer(this.renderer, hdrTarget);
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));

    // Selective HDR Bloom: threshold > 1.06 blooms ONLY white-hot collision sparks,
    // hottest spark trails & fire cores — zero glow halo on headline, hands, or cave rocks!
    const bloomRes = new THREE.Vector2(
      Math.max(1, Math.round(width * (this.isMobile ? 0.45 : 0.65))),
      Math.max(1, Math.round(height * (this.isMobile ? 0.45 : 0.65)))
    );
    this.bloomPass = new UnrealBloomPass(
      bloomRes,
      this.isMobile ? 0.22 : 0.30, // restrained optical bloom strictly around white-hot cores
      0.42,                        // tight cinema lens halo spread
      1.16                         // strict HDR threshold: only incandescent cores bloom
    );
    this.composer.addPass(this.bloomPass);

    // Final ACES Filmic Tone Mapping + Warm Cinema Grade + Subtle Lens Vignette + 35mm Grain
    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);
  }

  private createSeqTexture(): THREE.Texture {
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.flipY = false;
    return tex;
  }

  private createPlaceholderTex(hex: number, alpha = 255, linear = false): THREE.DataTexture {
    const c = new THREE.Color(hex);
    const data = new Uint8Array([
      Math.round(c.r * 255),
      Math.round(c.g * 255),
      Math.round(c.b * 255),
      alpha,
    ]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildLayers(): void {
    const planeGeo = new THREE.PlaneGeometry(1, 1);

    // --- BACKGROUND DEPTH-AWARE SCENE (rendered into bgRenderTarget with DepthTexture) ---
    // True back-to-front world-space depth layers with generous overscan & real depth writing
    // so distant sky/mountains/valley receive subtle optical defocus while nearby rocks stay crisp.

    // Layer 1: Distant Sunset / Twilight Sky & Clouds (slowest parallax, z = -52)
    this.skyMat = createEnvironmentMaterial(this.createPlaceholderTex(0x140a07), {
      fogAmount: 0.08,
      skyExtend: true,
      depthWrite: true,
      depthTest: true,
      gradeTint: 0xffe8d2,
    });
    this.skyMat.uniforms.uFogColor.value.setHex(0x160b07);
    this.skyMesh = new THREE.Mesh(planeGeo, this.skyMat);
    this.skyMesh.scale.set(200, 114, 1);
    this.skyMesh.position.set(0, 26.0, -52);
    this.skyMesh.renderOrder = 1;

    // Layer 2: Far Mountain Ranges (pre-keyed zero-green RGBA, z = -34)
    this.mountainsMat = createEnvironmentMaterial(this.createPlaceholderTex(0x000000, 0), {
      preKeyed: true,
      fogAmount: 0.16,
      depthWrite: true,
      depthTest: true,
      gradeTint: 0xf2d9c2,
    });
    this.mountainsMat.uniforms.uFogColor.value.setHex(0x1c0f09);
    this.mountainsMesh = new THREE.Mesh(planeGeo, this.mountainsMat);
    this.mountainsMesh.scale.set(148, 72, 1);
    this.mountainsMesh.position.set(0, 14.0, -34);
    this.mountainsMesh.renderOrder = 2;

    // Layer 3: Midground Prehistoric Rocky Landscape & Valley (pre-keyed zero-green RGBA, z = -20)
    this.valleyMat = createEnvironmentMaterial(this.createPlaceholderTex(0x000000, 0), {
      preKeyed: true,
      fogAmount: 0.14,
      fireResponse: 0.16,
      depthWrite: true,
      depthTest: true,
      gradeTint: 0xead2bc,
    });
    this.valleyMat.uniforms.uFogColor.value.setHex(0x1a0e09);
    this.valleyMesh = new THREE.Mesh(planeGeo, this.valleyMat);
    this.valleyMesh.scale.set(102, 54, 1);
    this.valleyMesh.position.set(0, 9.0, -20);
    this.valleyMesh.renderOrder = 3;

    // Subtle drifting twilight valley mist between distant mountains and prehistoric valley
    this.valleyMistMat = createVolumetricFogMaterial({
      coolColor: 0x2a160e,
      warmColor: 0x9e5628,
      speed: 0.015,
      lightUv: [0.35, 0.52],
      lightRadius: 2.2,
      noiseScale: 1.05,
    });
    this.valleyMistMat.depthTest = true;
    this.valleyMistMat.depthWrite = false;
    this.valleyMistMesh = new THREE.Mesh(planeGeo, this.valleyMistMat);
    this.valleyMistMesh.scale.set(92, 24, 1);
    this.valleyMistMesh.position.set(0, 5.0, -17.5);
    this.valleyMistMesh.renderOrder = 3.5;

    // Layer 4a: Upper 3D Displaced PBR Cave & Cliff Overhang (solid opaque rock with jagged lower arch)
    // Moves naturally upward out of the viewport as camera descends — zero opacity crossfade!
    this.cliffGeo = new THREE.PlaneGeometry(
      1,
      1,
      this.isMobile ? 48 : 96,
      this.isMobile ? 72 : 144
    );
    const flatNormal = this.createPlaceholderTex(0x8080ff, 255, true);
    const defaultOrm = this.createPlaceholderTex(0xc8c880, 255, true);
    this.cliffMat = createCavePbrMaterial(
      this.createPlaceholderTex(0x1b130e),
      flatNormal,
      defaultOrm,
      this.createPlaceholderTex(0x28211c),
      flatNormal,
      defaultOrm
    );
    this.cliffMat.uniforms.uPlaneSize.value.set(48.0, 36.0);
    this.cliffMat.uniforms.uOverhangCutout.value = 1.0;
    this.cliffMesh = new THREE.Mesh(this.cliffGeo, this.cliffMat);
    this.cliffMesh.scale.set(48, 36, 1);
    this.cliffMesh.position.set(0, 24.8, -7.5);
    this.cliffMesh.renderOrder = 4;

    this.bgScene.add(
      this.skyMesh,
      this.mountainsMesh,
      this.valleyMesh,
      this.valleyMistMesh,
      this.cliffMesh
    );

    // --- MAIN FOREGROUND SCENE (composited sharply over the optically defocused cave backdrop) ---

    // 4b. Scene 01 Deep Warm Amber Volumetric Cave Mist (behind typography, subtle so cave stays crisp)
    this.s1DeepMistMat = createVolumetricFogMaterial({
      coolColor: 0x160c08,
      warmColor: 0x6b3214,
      speed: 0.018,
      lightUv: [0.5, 0.48],
      lightRadius: 3.9,
      noiseScale: 1.15,
    });
    this.s1DeepMistMesh = new THREE.Mesh(planeGeo, this.s1DeepMistMat);
    this.s1DeepMistMesh.scale.set(22, 13, 1);
    this.s1DeepMistMesh.position.set(0, 21.8, -1.8);
    this.s1DeepMistMesh.renderOrder = 4.2;

    // 4c. Scene 01 Behind-Hands Title ("THE FIRST SPARK" + supporting sentence)
    // Placed behind the hands & in front of the cave, crisp edges, zero bloom halo
    this.quote1Mat = createDepthTextMaterial(this.createPlaceholderTex(0x000000, 0), 0.84);
    this.quote1Mesh = new THREE.Mesh(planeGeo, this.quote1Mat);
    this.quote1Mesh.scale.set(6.5, 3.96, 1);
    this.quote1Mesh.position.set(0, 21.75, 1.2);
    this.quote1Mesh.renderOrder = 4.6;

    // 4d. Scene 01 Midground Localized Collision Scattering Mist (illuminates near flint strike ONLY)
    this.s1CollisionHazeMat = createVolumetricFogMaterial({
      coolColor: 0x1b0d08,
      warmColor: 0x994212,
      speed: -0.024,
      lightUv: [0.5, 0.50],
      lightRadius: 5.4,
      noiseScale: 1.45,
    });
    this.s1CollisionHazeMesh = new THREE.Mesh(planeGeo, this.s1CollisionHazeMat);
    this.s1CollisionHazeMesh.scale.set(10.5, 6.2, 1);
    this.s1CollisionHazeMesh.position.set(0, 21.65, 2.55);
    this.s1CollisionHazeMesh.renderOrder = 9.2;

    // Layer 4b: Co-planar 4K Rocky Earth Apron locked to the EXACT same Z-plane as caveMoundMesh (z = -4.44, rotation.x = 0)
    // so the ground NEVER slides, shears, or drifts relative to the cave boulders and campfire as the camera zooms!
    this.clearingGroundMat = createEnvironmentMaterial(this.createPlaceholderTex(0x120907), {
      fogAmount: 0.06,
      fireResponse: 1.15,
      sparkResponse: 0.75,
      softHorizon: true,
      gradeTint: 0xccb6a1,
    });
    this.clearingGroundMat.uniforms.uFogColor.value.setHex(0x140a07);
    this.clearingGroundMat.uniforms.uFireCenter.value.set(0.5, 0.75);
    this.clearingGroundMesh = new THREE.Mesh(planeGeo, this.clearingGroundMat);
    this.clearingGroundMesh.scale.set(66, 17.5, 1);
    this.clearingGroundMesh.rotation.x = 0;
    this.clearingGroundMesh.position.set(0, -6.2, -4.44);
    this.clearingGroundMesh.renderOrder = 5.0;
    this.clearingGroundMesh.visible = false;

    // Layer 5: Preserved 4K Mossy Stone Cave Mound & Integrated Rocky Clearing Ground
    // Minimal bottom feather (0.04) keeps the entire 4K mossy ground solid and locked as ONE piece during camera zoom!
    this.caveMoundMat = createRgbaGradeMaterial(this.createPlaceholderTex(0x000000, 0), {
      twilight: 0.40,
      fireResponse: 1.25,
      sparkResponse: 0.92,
      fogAmount: 0.06,
      featherBottom: 0.04,
      featherSides: 0.045,
    });
    this.caveMoundMat.uniforms.uFireCenter.value.set(0.5, 0.34);
    this.caveMoundMesh = new THREE.Mesh(planeGeo, this.caveMoundMat);
    this.caveMoundMesh.scale.set(29.0, 21.75, 1);
    this.caveMoundMesh.position.set(0, 2.15, -4.4);
    this.caveMoundMesh.renderOrder = 5.3;
    this.caveMoundMesh.visible = false;

    // Layer 5b: Background Atmospheric Haze drifting gently around cave entrance (co-planar with cave mound)
    this.backMistMat = createVolumetricFogMaterial({
      coolColor: 0x3a1d12,
      warmColor: 0xa65a36,
      speed: 0.022,
    });
    this.backMistMesh = new THREE.Mesh(planeGeo, this.backMistMat);
    this.backMistMesh.scale.set(36, 15, 1);
    this.backMistMesh.position.set(0, 0.55, -4.38);
    this.backMistMesh.renderOrder = 5.6;
    this.backMistMesh.visible = false;

    this.godRayMat = createGodRayMaterial();
    this.godRayMesh = new THREE.Mesh(planeGeo, this.godRayMat);
    this.godRayMesh.scale.set(30, 19, 1);
    this.godRayMesh.position.set(0, 3.2, -4.37);
    this.godRayMesh.renderOrder = 5.7;
    this.godRayMesh.visible = false;

    // Layer 4 (Scene 02): Oversized #FFF8EF "THE BIRTH OF FIRE" Typography (physically BEHIND caveman at z = -4.36)
    this.quote3Mat = createDepthTextMaterial(this.createPlaceholderTex(0x000000, 0), 0.90);
    this.quote3Mesh = new THREE.Mesh(planeGeo, this.quote3Mat);
    this.quote3Mesh.scale.set(14.20, 5.44, 1);
    this.quote3Mesh.position.set(0, 4.06, -4.36);
    this.quote3Mesh.renderOrder = 6.3;
    this.quote3Mesh.visible = false;

    // Ground Contact & Cast Shadow locked co-planar beneath caveman & logs on the cave floor (z = -4.33)
    this.cavemanShadowMat = createCavemanShadowMaterial();
    this.cavemanShadowMesh = new THREE.Mesh(planeGeo, this.cavemanShadowMat);
    this.cavemanShadowMesh.scale.set(7.4, 2.35, 1);
    this.cavemanShadowMesh.rotation.x = 0;
    this.cavemanShadowMesh.position.set(0, -2.95, -4.33);
    this.cavemanShadowMesh.renderOrder = 6.5;
    this.cavemanShadowMesh.visible = false;

    // Layer 5 (Scene 02): Midground Volumetric Smoke drifting behind & partially around caveman
    this.midSmokeMat = createVolumetricFogMaterial({
      coolColor: 0x331a10,
      warmColor: 0xa65a36,
      speed: -0.028,
    });
    this.midSmokeMesh = new THREE.Mesh(planeGeo, this.midSmokeMat);
    this.midSmokeMesh.scale.set(28, 7.6, 1);
    this.midSmokeMesh.position.set(0, -0.65, -4.32);
    this.midSmokeMesh.renderOrder = 6.6;
    this.midSmokeMesh.visible = false;

    // Layer 6 (Scene 02): Caveman Character locked co-planar to cave floor (z = -4.30) so he NEVER slides across the ground during scroll
    this.cavemanMat = createRgbaGradeMaterial(this.manTexture, {
      twilight: 0.16,
      despill: 0.94,
      fireResponse: 1.05,
      sparkResponse: 0.85,
      rimLight: 0.92,
      suppressBakedFlame: 0.85,
    });
    this.cavemanMat.uniforms.uFireCenter.value.set(0.5, 0.14);
    this.cavemanMesh = new THREE.Mesh(planeGeo, this.cavemanMat);
    this.cavemanMesh.scale.set(5.31, 7.47, 1);
    this.cavemanMesh.position.set(0, 0.12, -4.30);
    this.cavemanMesh.renderOrder = 7;
    this.cavemanMesh.visible = false;

    // Layer 7a: Charred Wooden Log Emissive Cracks & Charcoal Coals (co-planar at z = -4.27)
    this.charEmberMat = createCharredWoodEmberMaterial();
    this.charEmberMesh = new THREE.Mesh(planeGeo, this.charEmberMat);
    this.charEmberMesh.scale.set(2.39, 1.13, 1);
    this.charEmberMesh.position.set(0, -2.88, -4.27);
    this.charEmberMesh.renderOrder = 7.5;
    this.charEmberMesh.visible = false;

    // Layer 7b: Multi-Layer Procedural Turbulent Photorealistic Fire Shader (co-planar at z = -4.25)
    this.photorealFireMat = createPhotorealisticFireMaterial();
    this.photorealFireMesh = new THREE.Mesh(planeGeo, this.photorealFireMat);
    this.photorealFireMesh.scale.set(3.38, 3.69, 1);
    this.photorealFireMesh.position.set(0, -1.65, -4.25);
    this.photorealFireMesh.renderOrder = 7.8;
    this.photorealFireMesh.visible = false;

    // Layer 7c: Animated Fire Texture Overlay (co-planar at z = -4.24)
    this.fireMat = createRgbaGradeMaterial(this.fireTexture, {
      despill: 0.98,
      featherBottom: 0.30,
    });
    this.fireMat.blending = THREE.AdditiveBlending;
    this.fireMesh = new THREE.Mesh(planeGeo, this.fireMat);
    this.fireMesh.scale.set(3.69, 2.98, 1);
    this.fireMesh.position.set(0, -1.85, -4.24);
    this.fireMesh.renderOrder = 8.0;
    this.fireMesh.visible = false;

    // Layer 8 (Scene 02): Dense Foreground Volumetric Fog
    this.fgFogMat = createVolumetricFogMaterial({
      coolColor: 0x3b1f13,
      warmColor: 0xa65a36,
      speed: 0.036,
    });
    this.fgFogMesh = new THREE.Mesh(planeGeo, this.fgFogMat);
    this.fgFogMesh.scale.set(24, 6.0, 1);
    this.fgFogMesh.position.set(0, -1.25, -3.65);
    this.fgFogMesh.renderOrder = 8.4;
    this.fgFogMesh.visible = false;

    // Scene 01 Foreground Hands (Exceptionally sharp at focal plane, with physical micro-normal spark lighting)
    this.handLeftMat = createRgbaGradeMaterial(this.createPlaceholderTex(0x000000, 0), {
      twilight: 0.28,
      sparkResponse: 1.45,
      handLighting: 1.0,
    });
    this.handLeftMesh = new THREE.Mesh(planeGeo, this.handLeftMat);
    this.handLeftMesh.renderOrder = 10;

    this.handRightMat = createRgbaGradeMaterial(this.createPlaceholderTex(0x000000, 0), {
      twilight: 0.28,
      sparkResponse: 1.45,
      handLighting: 1.0,
    });
    this.handRightMesh = new THREE.Mesh(planeGeo, this.handRightMat);
    this.handRightMesh.renderOrder = 11;

    // Layer 6: Left & Right Scene-Matched Stylized 3D Mossy Boulder Cave Walls (blue-screen pre-keyed, 3:4 high-res)
    // Rigidly anchored at static 3D world coordinates (z = +1.2) so pure camera dolly frames and parts them with ZERO wobble!
    this.caveCurtainLeftMat = createEnvironmentMaterial(this.createPlaceholderTex(0x000000, 0), {
      preKeyed: true,
      mirrorRepeatY: false,
      repeatY: 1.0,
      fogAmount: 0.04,
      fireResponse: 0.92,
      sparkResponse: 1.05,
      gradeTint: 0xebd7c4,
      sharpen: 0.28,
    });
    this.caveCurtainLeftMat.uniforms.uFogColor.value.setHex(0x160b07);
    this.caveCurtainLeftMesh = new THREE.Mesh(planeGeo, this.caveCurtainLeftMat);
    this.caveCurtainLeftMesh.scale.set(18.0, 24.0, 1);
    this.caveCurtainLeftMesh.position.set(-10.2, 2.6, 1.2);
    this.caveCurtainLeftMesh.renderOrder = 12;
    this.caveCurtainLeftMesh.visible = false;

    this.caveCurtainRightMat = createEnvironmentMaterial(this.createPlaceholderTex(0x000000, 0), {
      preKeyed: true,
      mirrorRepeatY: false,
      repeatY: 1.0,
      fogAmount: 0.04,
      fireResponse: 0.92,
      sparkResponse: 1.05,
      gradeTint: 0xebd7c4,
      sharpen: 0.28,
    });
    this.caveCurtainRightMat.uniforms.uFogColor.value.setHex(0x160b07);
    this.caveCurtainRightMesh = new THREE.Mesh(planeGeo, this.caveCurtainRightMat);
    this.caveCurtainRightMesh.scale.set(18.0, 24.0, 1);
    this.caveCurtainRightMesh.position.set(10.56, 2.6, 1.2);
    this.caveCurtainRightMesh.renderOrder = 12;
    this.caveCurtainRightMesh.visible = false;

    // --- SECTION 3 ("SHADOWS" — Fire Light Outdoor Shadow-Puppet Screen) ---
    // Layer S3-1: Starry Night Desert Sky (#070B10) with slow parallax
    this.s3SkyMat = createShadowNightSkyMaterial(this.createPlaceholderTex(0x070b10));
    this.s3SkyMesh = new THREE.Mesh(planeGeo, this.s3SkyMat);
    this.s3SkyMesh.scale.set(68, 51, 1);
    this.s3SkyMesh.position.set(0, 2.5, -24.0);
    this.s3SkyMesh.renderOrder = 1.2;
    this.s3SkyMesh.visible = false;

    // Layer S3-2: Monumental Layered Headline ("03 SHADOW THEATRE" + "LIGHT LEARNED TO / CAST EMPIRES")
    // Rendered IN FRONT OF woven cloth & wooden posts (5.8) and BEHIND the backlit shadow puppets (6.2)!
    this.s3TitleMat = createDepthTextMaterial(this.createPlaceholderTex(0x000000, 0), 0.92);
    this.s3TitleMesh = new THREE.Mesh(planeGeo, this.s3TitleMat);
    this.s3TitleMesh.scale.set(17.5, 6.7, 1);
    this.s3TitleMesh.position.set(0, 3.0, -7.8);
    this.s3TitleMesh.renderOrder = 5.8;
    this.s3TitleMesh.visible = false;

    // Layer S3-2b: Seamless Nocturnal Desert Ground Extension (zero bottom/side seam on any aspect ratio)
    this.s3GroundExtMat = createShadowDesertGroundMaterial();
    this.s3GroundExtMesh = new THREE.Mesh(planeGeo, this.s3GroundExtMat);
    this.s3GroundExtMesh.scale.set(44, 18, 1);
    this.s3GroundExtMesh.position.set(0, -11.0, -8.7);
    this.s3GroundExtMesh.renderOrder = 5.0;
    this.s3GroundExtMesh.visible = false;

    // Layer S3-3: Outdoor Desert Ground, Rope-Tied Wooden Posts & Rippling Woven Canvas Screen
    this.s3TheatreMat = createShadowTheatreMaterial(
      this.createPlaceholderTex(0x000000, 0),
      this.createPlaceholderTex(0x000000, 0)
    );
    this.s3TheatreMesh = new THREE.Mesh(planeGeo, this.s3TheatreMat);
    this.s3TheatreMesh.scale.set(24.4, 18.3, 1);
    this.s3TheatreMesh.position.set(0, -0.35, -8.5);
    this.s3TheatreMesh.renderOrder = 5.4;
    this.s3TheatreMesh.visible = false;

    // Layer S3-3b: Dual Backlit Shadow Puppets (King + Queen) Clipped Inside Cloth Matte,
    // Rendered cleanly OVER "CAST EMPIRES" letters for dimensional cinema depth!
    this.s3PuppetsMat = createShadowPuppetsMaterial(
      this.createPlaceholderTex(0x000000, 0),
      this.createPlaceholderTex(0x000000, 0),
      this.createPlaceholderTex(0x000000, 0)
    );
    this.s3PuppetsMesh = new THREE.Mesh(planeGeo, this.s3PuppetsMat);
    this.s3PuppetsMesh.scale.set(24.4, 18.3, 1);
    this.s3PuppetsMesh.position.set(0, -0.35, -8.45);
    this.s3PuppetsMesh.renderOrder = 6.2;
    this.s3PuppetsMesh.visible = false;

    // Layer S3-3c: Photorealistic 3D Stone Campfire Ring + Stacked Charred Burning Logs + Glowing Ember Bed
    this.s3FirepitMat = createShadowFirepitMaterial(this.createPlaceholderTex(0x000000, 0));
    this.s3FirepitMesh = new THREE.Mesh(planeGeo, this.s3FirepitMat);
    this.s3FirepitMesh.scale.set(5.2, 2.92, 1);
    this.s3FirepitMesh.position.set(0, -3.55, -3.85);
    this.s3FirepitMesh.renderOrder = 7.4;
    this.s3FirepitMesh.visible = false;

    // Layer S3-4a & 4b: Realistic Nocturnal Desert Sandstone Framing Outcrops positioned strictly OUTSIDE the wooden stage posts
    this.s3FgLeftMat = createShadowForegroundMaterial(this.createPlaceholderTex(0x000000, 0), -1);
    this.s3FgLeftMesh = new THREE.Mesh(planeGeo, this.s3FgLeftMat);
    this.s3FgLeftMesh.renderOrder = 13.0;
    this.s3FgLeftMesh.visible = false;

    this.s3FgRightMat = createShadowForegroundMaterial(this.createPlaceholderTex(0x000000, 0), 1);
    this.s3FgRightMesh = new THREE.Mesh(planeGeo, this.s3FgRightMat);
    this.s3FgRightMesh.renderOrder = 13.0;
    this.s3FgRightMesh.visible = false;

    // --- SECTION 05 ("05 THE LANTERN — A BEAM CUT THROUGH THE DUSK.") ---
    // Rendered at renderOrder 14.0..15.1 so during the Zoetrope golden-ring zoom transition,
    // the real zooming golden brass center ring of Section 04 (16.0..16.8) cleanly masks Section 05 inside it!
    this.s5BgMat = createLanternBgMaterial(this.createPlaceholderTex(0x16120c, 1));
    this.s5BgMesh = new THREE.Mesh(planeGeo, this.s5BgMat);
    this.s5BgMesh.position.set(0, 0, -4.0);
    this.s5BgMesh.renderOrder = 14.0;
    this.s5BgMesh.visible = false;

    this.s5TitleMat = createDepthTextMaterial(this.createPlaceholderTex(0x000000, 0), 0.90);
    this.s5TitleMesh = new THREE.Mesh(planeGeo, this.s5TitleMat);
    this.s5TitleMesh.position.set(0, 0.85, -3.96);
    this.s5TitleMesh.renderOrder = 14.3;
    this.s5TitleMesh.visible = false;

    this.s5DrumLensMat = createLanternDrumLensMaterial(this.createPlaceholderTex(0x000000, 0));
    this.s5DrumLensMesh = new THREE.Mesh(planeGeo, this.s5DrumLensMat);
    this.s5DrumLensMesh.position.set(0, -0.5, -3.92);
    this.s5DrumLensMesh.renderOrder = 14.6;
    this.s5DrumLensMesh.visible = false;

    this.s5LampMat = createLanternLampMaterial(this.createPlaceholderTex(0x000000, 0));
    this.s5LampMesh = new THREE.Mesh(planeGeo, this.s5LampMat);
    this.s5LampMesh.position.set(0, -0.5, -3.90);
    this.s5LampMesh.renderOrder = 14.8;
    this.s5LampMesh.visible = false;

    this.s5BeamsMat = createLanternBeamsMaterial();
    this.s5BeamsMesh = new THREE.Mesh(planeGeo, this.s5BeamsMat);
    this.s5BeamsMesh.position.set(0, -0.5, -3.88);
    this.s5BeamsMesh.renderOrder = 15.1;
    this.s5BeamsMesh.visible = false;

    // --- SECTION 04 ("04 THE ZOETROPE — STILL FRAMES BEGAN TO BREATHE.") ---
    // Layer S4-1: Walnut Wood Workbench (renderOrder 16.0..16.8 so it opens cleanly over Section 03
    // and acts as the zooming foreground golden-ring portal framing Section 05!)
    const walnutTex = createWalnutWorkbenchTexture();
    this.loadedTextures.push(walnutTex);
    this.s4WoodBgMat = createZoetropeWoodMaterial(walnutTex);
    this.s4WoodBgMesh = new THREE.Mesh(planeGeo, this.s4WoodBgMat);
    this.s4WoodBgMesh.position.set(0, 0, -4.0);
    this.s4WoodBgMesh.renderOrder = 16.0;
    this.s4WoodBgMesh.visible = false;

    // Layer S4-2: Soft Grounded Drop Shadow beneath the Spinning Zoetrope Wheel
    this.s4DrumShadowMat = createZoetropeShadowMaterial();
    this.s4DrumShadowMesh = new THREE.Mesh(planeGeo, this.s4DrumShadowMat);
    this.s4DrumShadowMesh.position.set(0.08, -0.14, -3.92);
    this.s4DrumShadowMesh.renderOrder = 16.4;
    this.s4DrumShadowMesh.visible = false;

    // Layer S4-3: Spinning Brass-Centered Zoetrope Drum (`s4_drum_acb9ca21.webp`)
    this.s4DrumMat = createZoetropeDrumMaterial(this.createPlaceholderTex(0x000000, 0));
    this.s4DrumMesh = new THREE.Mesh(planeGeo, this.s4DrumMat);
    this.s4DrumMesh.position.set(0, 0, -3.85);
    this.s4DrumMesh.renderOrder = 16.8;
    this.s4DrumMesh.visible = false;

    // --- SECTION 06 ("06 THE CINEMA — A HUNDRED STRANGERS DREAMED AS ONE.") ---
    // Rendered at renderOrder 18.0..19.2 with 4-tier scroll parallax (Room -> Horse -> Beam -> Title -> Audience)
    // bridged seamlessly from Section 05 via the Heavy Lantern-Beam Optical Flash (renderOrder 20.5)!
    this.s6RoomMat = createCinemaRoomMaterial(this.createPlaceholderTex(0x140e09, 1));
    this.s6RoomMesh = new THREE.Mesh(planeGeo, this.s6RoomMat);
    this.s6RoomMesh.position.set(0, 0, -4.0);
    this.s6RoomMesh.renderOrder = 18.0;
    this.s6RoomMesh.visible = false;

    this.s6HorseMat = createCinemaHorseMaterial(this.horseTexture);
    this.s6HorseMesh = new THREE.Mesh(planeGeo, this.s6HorseMat);
    this.s6HorseMesh.position.set(0, 0, -3.96);
    this.s6HorseMesh.renderOrder = 18.3;
    this.s6HorseMesh.visible = false;

    this.s6ProjectorBeamMat = createCinemaProjectorBeamMaterial();
    this.s6ProjectorBeamMesh = new THREE.Mesh(planeGeo, this.s6ProjectorBeamMat);
    this.s6ProjectorBeamMesh.position.set(0, 0, -3.93);
    this.s6ProjectorBeamMesh.renderOrder = 18.6;
    this.s6ProjectorBeamMesh.visible = false;

    this.s6TitleMat = createDepthTextMaterial(this.createPlaceholderTex(0x000000, 0), 0.92);
    this.s6TitleMesh = new THREE.Mesh(planeGeo, this.s6TitleMat);
    this.s6TitleMesh.position.set(0, 0.4, -3.97);
    this.s6TitleMesh.renderOrder = 18.25;
    this.s6TitleMesh.visible = false;

    this.s6AudienceMat = createCinemaAudienceMaterial(this.createPlaceholderTex(0x000000, 0));
    this.s6AudienceMesh = new THREE.Mesh(planeGeo, this.s6AudienceMat);
    this.s6AudienceMesh.position.set(0, -0.5, -3.86);
    this.s6AudienceMesh.renderOrder = 19.2;
    this.s6AudienceMesh.visible = false;

    this.s56FlashMat = createCinemaFlashMaterial();
    this.s56FlashMesh = new THREE.Mesh(planeGeo, this.s56FlashMat);
    this.s56FlashMesh.position.set(0, 0, -3.80);
    this.s56FlashMesh.renderOrder = 20.5;
    this.s56FlashMesh.visible = false;

    // --- SECTION 07 ("07 THE STUDIO — FIRE LIGHT FILMS") ---
    // Emerges seamlessly through the burning silver-screen golden aperture portal into the live wooden soundstage
    // with signature Fire Light Films crest ignition & floating golden embers!
    this.s7StageMat = createStudioStageMaterial(this.createPlaceholderTex(0x16100a, 1));
    this.s7StageMesh = new THREE.Mesh(planeGeo, this.s7StageMat);
    this.s7StageMesh.position.set(0, 0, -4.0);
    this.s7StageMesh.renderOrder = 21.0;
    this.s7StageMesh.visible = false;

    this.s7EmbersMat = createStudioEmbersMaterial();
    this.s7EmbersMesh = new THREE.Mesh(planeGeo, this.s7EmbersMat);
    this.s7EmbersMesh.position.set(0, 0, -3.90);
    this.s7EmbersMesh.renderOrder = 21.5;
    this.s7EmbersMesh.visible = false;

    this.s7LogoMat = createStudioLogoMaterial(this.createPlaceholderTex(0x000000, 0));
    this.s7LogoMesh = new THREE.Mesh(planeGeo, this.s7LogoMat);
    this.s7LogoMesh.position.set(0, 0.45, -3.84);
    this.s7LogoMesh.renderOrder = 22.0;
    this.s7LogoMesh.visible = false;

    this.s67PortalMat = createCinemaToStudioPortalMaterial();
    this.s67PortalMesh = new THREE.Mesh(planeGeo, this.s67PortalMat);
    this.s67PortalMesh.position.set(0, 0, -3.76);
    this.s67PortalMesh.renderOrder = 23.0;
    this.s67PortalMesh.visible = false;

    this.scene.add(
      this.s1DeepMistMesh,
      this.quote1Mesh,
      this.s1CollisionHazeMesh,
      this.caveMoundMesh,
      this.backMistMesh,
      this.godRayMesh,
      this.clearingGroundMesh,
      this.quote3Mesh,
      this.cavemanShadowMesh,
      this.midSmokeMesh,
      this.cavemanMesh,
      this.charEmberMesh,
      this.photorealFireMesh,
      this.fireMesh,
      this.fgFogMesh,
      this.handLeftMesh,
      this.handRightMesh,
      this.caveCurtainLeftMesh,
      this.caveCurtainRightMesh,
      this.s3SkyMesh,
      this.s3TitleMesh,
      this.s3GroundExtMesh,
      this.s3TheatreMesh,
      this.s3PuppetsMesh,
      this.s3FirepitMesh,
      this.s3FgLeftMesh,
      this.s3FgRightMesh,
      this.s5BgMesh,
      this.s5TitleMesh,
      this.s5DrumLensMesh,
      this.s5LampMesh,
      this.s5BeamsMesh,
      this.s4WoodBgMesh,
      this.s4DrumShadowMesh,
      this.s4DrumMesh,
      this.s6RoomMesh,
      this.s6HorseMesh,
      this.s6ProjectorBeamMesh,
      this.s6TitleMesh,
      this.s6AudienceMesh,
      this.s56FlashMesh,
      this.s7StageMesh,
      this.s7EmbersMesh,
      this.s7LogoMesh,
      this.s67PortalMesh
    );
  }

  public async loadAssets(onProgress: (ratio: number) => void): Promise<void> {
    const envFolder = this.isMobile ? '/assets/env/mobile' : '/assets/env/desktop';
    const loader = new THREE.TextureLoader();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const loadTex = (
      url: string,
      opts?: { repeat?: boolean; mipmaps?: boolean }
    ): Promise<THREE.Texture> =>
      new Promise((resolve, reject) => {
        loader.load(
          url,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            const useMips = opts?.mipmaps ?? true;
            tex.generateMipmaps = useMips;
            tex.minFilter = useMips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.anisotropy = maxAniso;
            if (opts?.repeat) {
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
            }
            this.loadedTextures.push(tex);
            resolve(tex);
          },
          undefined,
          reject
        );
      });

    let staticDone = 0;
    const totalStatic = 27;
    const track = async (
      url: string,
      opts?: { repeat?: boolean; mipmaps?: boolean }
    ): Promise<THREE.Texture> => {
      const tex = await loadTex(url, opts);
      staticDone++;
      onProgress((staticDone / totalStatic) * 0.45);
      return tex;
    };

    const vistaFile = `${envFolder}/twilight_vista.webp`;
    const groundFile = this.isMobile
      ? `${envFolder}/rocky_ground.webp`
      : `${envFolder}/rocky_ground_4k.webp`;
    const caveArchFile = this.isMobile
      ? '/assets/img/s2_farhills.webp'
      : `${envFolder}/s2_farhills_4k.webp`;

    const [
      vista,
      mtn,
      valley,
      cliffAlbedo,
      microRockAlbedo,
      curtainL,
      curtainR,
      rockyGround,
      caveMound,
      handL,
      handR,
      s3Sky,
      s3Theatre,
      s3ClothMatte,
      s3King,
      s3Queen,
      s3FirepitRaw,
      s3FgLeftRaw,
      s3FgRightRaw,
      s4Drum,
      s5Bg,
      s5DrumLens,
      s5Lamp,
      s6Room,
      s6Audience,
      s7Stage,
      s7Logo,
    ] = await Promise.all([
      track(vistaFile, { mipmaps: false }),
      track(`${envFolder}/distant_mountains.webp`, { mipmaps: false }),
      track(`${envFolder}/landscape_valley.webp`, { mipmaps: false }),
      track(`${envFolder}/cliff_wall_albedo.webp`, { mipmaps: true }),
      track(`${envFolder}/cave_micro_detail.webp`, { repeat: true, mipmaps: true }),
      track(caveWallLeftUrl, { mipmaps: true }),
      track(caveWallRightUrl, { mipmaps: true }),
      track(groundFile, { mipmaps: true }),
      track(caveArchFile, { mipmaps: true }),
      track('/assets/img/s1_handL.webp', { mipmaps: true }),
      track('/assets/img/s1_handR.webp', { mipmaps: true }),
      track('/assets/aistudio/s3_sky_bbfd0657.webp', { mipmaps: false }),
      track('/assets/aistudio/s3_theatre_3978d16f.webp', { mipmaps: true }),
      track('/assets/aistudio/s3_cloth_matte_ad693cde.webp', { mipmaps: false }),
      track('/assets/aistudio/s3_king_7cb13e55.webp', { mipmaps: true }),
      track('/assets/aistudio/s3_queen_cac24cbc.webp', { mipmaps: true }),
      track(s3CampfireHearthUrl, { mipmaps: true }),
      track(s3DesertEdgeLeftUrl, { mipmaps: true }),
      track(s3DesertEdgeRightUrl, { mipmaps: true }),
      track('/assets/aistudio/s4_drum_acb9ca21.webp', { mipmaps: true }),
      track('/assets/aistudio/s5_bg_dee043cb.webp', { mipmaps: true }),
      track('/assets/aistudio/s5_drum_lens_ed82f59a.webp', { mipmaps: true }),
      track('/assets/aistudio/s5_lamp_9e1d8bf3.webp', { mipmaps: true }),
      track('/assets/aistudio/s6_room_screen_93f22747.webp', { mipmaps: true }),
      track('/assets/aistudio/s6_audience_d61cefbd.webp', { mipmaps: true }),
      track('/assets/aistudio/07-Studio_Output_3de2cd93.png', { mipmaps: true }),
      track('/assets/aistudio/logo_a9eaed47.webp', { mipmaps: true }),
    ]);

    // Synthesize genuine linear PBR maps (Tangent-Space Normal, Cavity AO, Roughness, Displacement)
    const macroPbr = synthesizeRockPbrMaps(cliffAlbedo, {
      maxWidth: this.isMobile ? 512 : 1024,
      maxHeight: this.isMobile ? 912 : 1824,
      normalStrength: 2.35,
      repeat: false,
      anisotropy: maxAniso,
      roughnessMin: 0.36,
      roughnessMax: 0.94,
      aoStrength: 0.95,
    });
    const microPbr = synthesizeRockPbrMaps(microRockAlbedo, {
      maxWidth: this.isMobile ? 512 : 1024,
      maxHeight: this.isMobile ? 512 : 1024,
      normalStrength: 2.65,
      repeat: true,
      anisotropy: maxAniso,
      roughnessMin: 0.30,
      roughnessMax: 0.92,
      aoStrength: 0.85,
    });
    this.synthMaps.push(macroPbr, microPbr);

    // Process green-screen environment plates on CPU with edge cleanup + RGB color dilation
    // so hardware bilinear filtering & mipmaps produce ZERO green outlines at every zoom level.
    const keyMaxW = this.isMobile ? 1280 : 2560;
    const cleanMtn = processChromaKeyTexture(mtn, {
      maxWidth: keyMaxW,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
    });
    const cleanValley = processChromaKeyTexture(valley, {
      maxWidth: keyMaxW,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
    });
    // Blue-screen key the custom scene-matched mossy boulder cave walls so 100% of olive moss stays vivid with zero halo
    const curtainMaxW = this.isMobile ? 1280 : 2560;
    const cleanCurtainL = processChromaKeyTexture(curtainL, {
      maxWidth: curtainMaxW,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
      keyColor: 'blue',
    });
    const cleanCurtainR = processChromaKeyTexture(curtainR, {
      maxWidth: curtainMaxW,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
      keyColor: 'blue',
    });
    const cleanS3Firepit = processChromaKeyTexture(s3FirepitRaw, {
      maxWidth: this.isMobile ? 1024 : 1920,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
      keyColor: 'blue',
    });
    const cleanS3FgLeft = processChromaKeyTexture(s3FgLeftRaw, {
      maxWidth: this.isMobile ? 1024 : 1800,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
      keyColor: 'blue',
    });
    const cleanS3FgRight = processChromaKeyTexture(s3FgRightRaw, {
      maxWidth: this.isMobile ? 1024 : 1800,
      anisotropy: maxAniso,
      dilationPasses: 6,
      aggressiveDespill: true,
      keyColor: 'blue',
    });
    this.loadedTextures.push(
      cleanMtn,
      cleanValley,
      cleanCurtainL,
      cleanCurtainR,
      cleanS3Firepit,
      cleanS3FgLeft,
      cleanS3FgRight
    );

    this.skyMat.uniforms.uMap.value = vista;
    this.mountainsMat.uniforms.uMap.value = cleanMtn;
    this.valleyMat.uniforms.uMap.value = cleanValley;

    this.cliffMat.uniforms.uAlbedoMap.value = cliffAlbedo;
    this.cliffMat.uniforms.uMacroNormalMap.value = macroPbr.normalMap;
    this.cliffMat.uniforms.uMacroOrmMap.value = macroPbr.ormMap;
    this.cliffMat.uniforms.uMicroAlbedoMap.value = microRockAlbedo;
    this.cliffMat.uniforms.uMicroNormalMap.value = microPbr.normalMap;
    this.cliffMat.uniforms.uMicroOrmMap.value = microPbr.ormMap;

    this.caveCurtainLeftMat.uniforms.uMap.value = cleanCurtainL;
    this.caveCurtainRightMat.uniforms.uMap.value = cleanCurtainR;
    this.clearingGroundMat.uniforms.uMap.value = rockyGround;
    this.caveMoundMat.uniforms.uMap.value = caveMound;
    this.handLeftMat.uniforms.uMap.value = handL;
    this.handRightMat.uniforms.uMap.value = handR;

    this.s3SkyMat.uniforms.uMap.value = s3Sky;
    this.s3TheatreMat.uniforms.uTheatreMap.value = s3Theatre;
    this.s3TheatreMat.uniforms.uClothMatteMap.value = s3ClothMatte;
    this.s3PuppetsMat.uniforms.uClothMatteMap.value = s3ClothMatte;
    this.s3PuppetsMat.uniforms.uKingMap.value = s3King;
    this.s3PuppetsMat.uniforms.uQueenMap.value = s3Queen;
    this.s3FirepitMat.uniforms.uMap.value = cleanS3Firepit;
    this.s3FgLeftMat.uniforms.uMap.value = cleanS3FgLeft;
    this.s3FgRightMat.uniforms.uMap.value = cleanS3FgRight;
    this.s4DrumMat.uniforms.uMap.value = s4Drum;
    this.s5BgMat.uniforms.uMap.value = s5Bg;
    this.s5DrumLensMat.uniforms.uMap.value = s5DrumLens;
    this.s5LampMat.uniforms.uMap.value = s5Lamp;
    this.s6RoomMat.uniforms.uMap.value = s6Room;
    this.s6AudienceMat.uniforms.uMap.value = s6Audience;
    this.s7StageMat.uniforms.uMap.value = s7Stage;
    this.s7LogoMat.uniforms.uMap.value = s7Logo;

    // Guarantee Montserrat 900 & Manrope 500 are loaded before baking high-res canvas typography
    if (document.fonts) {
      await Promise.all([
        document.fonts.load('900 310px Montserrat'),
        document.fonts.load('600 50px Manrope'),
        document.fonts.load('500 50px Manrope'),
        document.fonts.load('italic 500 54px "Cormorant Garamond"'),
      ]).catch(() => {});
      await document.fonts.ready;
    }

    // Unified Cinematic Typography Scale across all 07 Sections (~78px desktop heading, ~14.5px eyebrow, ~15.4px subtitle at 1280px)
    // Scene 01: "THE FIRST / SPARK" + "Before stories had screens, they had sparks."
    const q1Tex = createDepthTextTexture(
      ['THE FIRST', 'SPARK'],
      'Before stories had screens, they had sparks.',
      {
        modernSansSubtitle: true,
        subtitlePosition: 'lower-clearing',
        headlineSize: 246,
        subtitleFontSize: 49,
        trackingEm: -0.025,
      }
    );
    // Scene 02: "THE BIRTH / OF FIRE"
    const q3Tex = createDepthTextTexture(['THE BIRTH', 'OF FIRE'], undefined, {
      headlineSize: 180,
      trackingEm: -0.025,
    });
    // Scene 03 ("03 SHADOW THEATRE") monumental layered display typography
    const s3TitleTex = createDepthTextTexture(
      ['LIGHT LEARNED TO', 'CAST EMPIRES'],
      '03 SHADOW THEATRE',
      {
        eyebrowAmber: true,
        heavyDropShadow: true,
        subtitlePosition: 'above',
        headlineSize: 194,
        eyebrowFontSize: 36,
        trackingEm: -0.025,
      }
    );
    // Scene 05 ("05 THE LANTERN") monumental left-aligned depth title behind mahogany drum & gears
    const s5TitleTex = createDepthTextTexture(
      ['A BEAM CUT', 'THROUGH THE DUSK.'],
      '05 THE LANTERN',
      {
        eyebrowAmber: true,
        heavyDropShadow: true,
        subtitlePosition: 'above',
        align: 'left',
        headlineSize: 166,
        eyebrowFontSize: 31,
        trackingEm: -0.025,
      }
    );
    // Scene 06 ("06 THE CINEMA") monumental 3-line left-aligned parallax headline matching 06_The_Cinema_output.jpg
    const s6TitleTex = createDepthTextTexture(
      ['A HUNDRED', 'STRANGERS', 'DREAMED AS ONE.'],
      '06 THE CINEMA',
      {
        eyebrowAmber: true,
        heavyDropShadow: true,
        subtitlePosition: 'above',
        align: 'left',
        headlineSize: 200,
        eyebrowFontSize: 37,
        trackingEm: -0.025,
        canvasHeight: 1120,
      }
    );
    this.loadedTextures.push(q1Tex, q3Tex, s3TitleTex, s5TitleTex, s6TitleTex);
    this.quote1Mat.uniforms.uMap.value = q1Tex;
    this.quote3Mat.uniforms.uMap.value = q3Tex;
    this.s3TitleMat.uniforms.uMap.value = s3TitleTex;
    this.s5TitleMat.uniforms.uMap.value = s5TitleTex;
    this.s6TitleMat.uniforms.uMap.value = s6TitleTex;

    await this.pipeline.preloadInitial((seqRatio) => {
      onProgress(0.45 + seqRatio * 0.55);
    });

    const initialMan = this.pipeline.getFrame('man', 0, 1);
    if (initialMan.bitmap) {
      this.uploadManBitmap(initialMan.bitmap, initialMan.index);
    }
    const initialFire = this.pipeline.getFrame('fire', 0, 1);
    if (initialFire.bitmap) {
      this.uploadFireBitmap(initialFire.bitmap, initialFire.index);
    }
    const initialHorse = this.pipeline.getFrame('horse', 18, 1);
    if (initialHorse.bitmap) {
      this.uploadHorseBitmap(initialHorse.bitmap, initialHorse.index);
    }

    this.needsRender = true;
  }

  private uploadManBitmap(bitmap: ImageBitmap, index: number): void {
    if (index === this.currentManFrame && this.manTexture.image === bitmap) return;
    this.manTexture.image = bitmap;
    this.manTexture.needsUpdate = true;
    this.currentManFrame = index;
  }

  private uploadFireBitmap(bitmap: ImageBitmap, index: number): void {
    if (index === this.currentFireFrame && this.fireTexture.image === bitmap) return;
    this.fireTexture.image = bitmap;
    this.fireTexture.needsUpdate = true;
    this.currentFireFrame = index;
  }

  private uploadHorseBitmap(bitmap: ImageBitmap, index: number): void {
    if (index === this.currentHorseFrame && this.horseTexture.image === bitmap) return;
    this.horseTexture.image = bitmap;
    this.horseTexture.needsUpdate = true;
    this.currentHorseFrame = index;
  }

  private mapProgressToManFrame(p: number): number {
    if (p <= 0.65) {
      return THREE.MathUtils.clamp((p - 0.45) / 0.20, 0, 1) * 8;
    }
    if (p <= 0.72) {
      return 22 + ((p - 0.65) / 0.07) * 4;
    }
    if (p <= 0.87) {
      return 26 + ((p - 0.72) / 0.15) * 10;
    }
    return 36 + ((p - 0.87) / 0.13) * (MAN_FRAME_COUNT - 1 - 36);
  }

  public updateChromaParams(_partial: Record<string, unknown>): void {
    this.needsRender = true;
  }

  public toggleDepthOfField(): boolean {
    this.dofEnabled = !this.dofEnabled;
    this.needsRender = true;
    return this.dofEnabled;
  }

  public setSize(width: number, height: number): void {
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);
    const rw = Math.max(1, Math.round(width * dpr));
    const rh = Math.max(1, Math.round(height * dpr));

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    // Resize depth-aware background render target
    this.bgRenderTarget.setSize(rw, rh);
    this.dofBackdropMat.uniforms.uTexelSize.value.set(1 / rw, 1 / rh);

    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(
        Math.max(1, Math.round(width * (this.isMobile ? 0.45 : 0.65))),
        Math.max(1, Math.round(height * (this.isMobile ? 0.45 : 0.65)))
      );
    }
    if (this.particles) {
      this.particles.setPixelRatio(dpr);
      this.particles.setAspect(width / Math.max(1, height));
    }
    if (this.rig) {
      this.rig.setViewport(width, height);
    }
    this.needsRender = true;
  }

  public markDirty(): void {
    this.needsRender = true;
  }

  public renderStep(masterProgress: number, scrollDirection: number, isScrolling: boolean): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.reducedMotion) {
      this.elapsed += dt;
    }

    // Master progress P (0..1) maps cleanly across 7 continuous acts:
    //   0.000..0.365 -> Act 1-3 (First Spark -> Falling Spark -> The Birth of Fire)
    //   0.365..0.440 -> Zoom Inside the Fire portal
    //   0.408..0.518 -> Section 03 ("03 SHADOW THEATRE — LIGHT LEARNED TO CAST EMPIRES")
    //   0.506..0.568 -> Optical Iris Aperture Transition from Shadow Theatre -> Zoetrope workbench
    //   0.568..0.642 -> Section 04 ("04 THE ZOETROPE — STILL FRAMES BEGAN TO BREATHE.")
    //   0.642..0.708 -> Rapid Zoom Inside Center Golden Ring -> Section 05 emerges from inside the ring!
    //   0.708..0.790 -> Section 05 ("05 THE LANTERN — A BEAM CUT THROUGH THE DUSK.") with flickering beams
    //   0.790..0.870 -> Heavy Lantern-Beam Optical Flash Transition (peak at 0.832) -> Cinema Projector Beam!
    //   0.752..0.848 -> Section 06 ("06 THE CINEMA — A HUNDRED STRANGERS DREAMED AS ONE.") 40-frame horse + parallax
    //   0.848..0.922 -> Creative "Through the Silver Screen" Golden Aperture Transition into Section 07 Soundstage
    //   0.922..1.000 -> Section 07 ("07 THE STUDIO — FIRE LIGHT FILMS") Logo Ignition Animation & Finale
    const progress = THREE.MathUtils.clamp(masterProgress / ACT123_END, 0, 1);
    const isShadowsWorld = masterProgress >= FIRE_PORTAL_PEAK;
    const zoetropeIris = THREE.MathUtils.smoothstep(masterProgress, ZOETROPE_IRIS_START, ZOETROPE_FULL);
    const isShadowsVisible = isShadowsWorld && zoetropeIris < 0.995;

    const lanternZoom = THREE.MathUtils.smoothstep(masterProgress, ZOETROPE_END, LANTERN_FULL);
    const isZoetropeActive = masterProgress >= ZOETROPE_IRIS_START && lanternZoom < 0.992;

    // Heavy Lantern-Beam Optical Flash Transition (LANTERN_END -> CINEMA_FLASH_PEAK -> CINEMA_FULL)
    const flashIn = THREE.MathUtils.smoothstep(masterProgress, LANTERN_END - 0.008, CINEMA_FLASH_PEAK);
    const flashOut = 1.0 - THREE.MathUtils.smoothstep(masterProgress, CINEMA_FLASH_PEAK, CINEMA_FULL + 0.008);
    const cinemaFlashIntensity = flashIn * flashOut;
    const cinemaFlashPhase = THREE.MathUtils.clamp(
      (masterProgress - (LANTERN_END - 0.008)) / ((CINEMA_FULL + 0.008) - (LANTERN_END - 0.008)),
      0,
      1
    );

    // Creative Cinema -> Studio Burning Silver-Screen Aperture Portal (CINEMA_END -> STUDIO_PORTAL_PEAK -> STUDIO_FULL)
    const studioDive = THREE.MathUtils.smoothstep(masterProgress, CINEMA_END, STUDIO_PORTAL_PEAK + 0.008);
    const studioAppear = THREE.MathUtils.smoothstep(masterProgress, CINEMA_END + 0.018, STUDIO_PORTAL_PEAK + 0.016);
    const studioPortalIn = THREE.MathUtils.smoothstep(masterProgress, CINEMA_END + 0.004, STUDIO_PORTAL_PEAK);
    const studioPortalOut = 1.0 - THREE.MathUtils.smoothstep(masterProgress, STUDIO_PORTAL_PEAK + 0.002, STUDIO_FULL + 0.014);
    const studioPortalIntensity = studioPortalIn * studioPortalOut;
    const studioPortalProg = THREE.MathUtils.clamp(
      (masterProgress - (CINEMA_END + 0.004)) / ((STUDIO_FULL + 0.014) - (CINEMA_END + 0.004)),
      0,
      1
    );

    const isLanternActive = lanternZoom > 0.015 && masterProgress < CINEMA_FLASH_PEAK + 0.006;
    const isCinemaActive = masterProgress >= CINEMA_FLASH_PEAK - 0.006 && studioAppear < 0.992;
    const isStudioActive = studioAppear > 0.004;

    const portalIn = THREE.MathUtils.smoothstep(masterProgress, ACT123_END + 0.008, FIRE_PORTAL_PEAK);
    const portalOut = 1.0 - THREE.MathUtils.smoothstep(masterProgress, FIRE_PORTAL_PEAK + 0.004, FIRE_PORTAL_PEAK + 0.044);
    const firePortal = portalIn * portalOut;

    const shadowsT = THREE.MathUtils.clamp(
      (masterProgress - FIRE_PORTAL_PEAK) / (SHADOWS_END - FIRE_PORTAL_PEAK),
      0,
      1
    );
    const zoetropeT = THREE.MathUtils.clamp(
      (masterProgress - ZOETROPE_IRIS_START) / (LANTERN_FULL - ZOETROPE_IRIS_START),
      0,
      1
    );
    const lanternT = THREE.MathUtils.clamp(
      (masterProgress - LANTERN_FULL) / (LANTERN_END - LANTERN_FULL),
      0,
      1
    );
    const cinemaT = THREE.MathUtils.clamp(
      (masterProgress - CINEMA_FULL) / (CINEMA_END - CINEMA_FULL),
      0,
      1
    );
    const studioT = THREE.MathUtils.clamp(
      (masterProgress - STUDIO_PORTAL_PEAK) / (1.0 - STUDIO_PORTAL_PEAK),
      0,
      1
    );

    const fireIntensity = isShadowsVisible
      ? 1.0 - THREE.MathUtils.smoothstep(zoetropeIris, 0.25, 0.85)
      : isShadowsWorld
        ? 0.0
        : THREE.MathUtils.smoothstep(progress, 0.655, 0.92);
    // Synchronized organic firelight flicker shared across flames, caveman, rocks, woven cloth & lantern
    const flicker = this.reducedMotion
      ? 1.0
      : 0.90 +
        0.06 * Math.sin(this.elapsed * 9.8) +
        0.04 * Math.cos(this.elapsed * 16.3 + 0.7);
    const lanternFlicker = this.reducedMotion
      ? 1.0
      : 0.88 +
        0.07 * Math.sin(this.elapsed * 7.6) +
        0.04 * Math.cos(this.elapsed * 13.9 + 0.5) +
        0.03 * Math.sin(this.elapsed * 23.1 + 1.4);

    // Subtle high-frequency flint spark electrical crackle flicker for Scene 01
    const sparkFlicker = this.reducedMotion
      ? 1.0
      : 0.88 +
        0.08 * Math.sin(this.elapsed * 24.5) +
        0.04 * Math.cos(this.elapsed * 41.2 + 1.1);

    // Scene 01 always has gentle atmospheric mist & dust motion even at P = 0
    const hasActiveAnimation = !this.reducedMotion;
    if (!this.needsRender && !hasActiveAnimation) {
      return;
    }
    this.needsRender = false;

    // 1. Virtual Camera along continuous master spline (Act 1-3 -> Fire Zoom -> Shadows)
    const camSample = this.rig.update(masterProgress, dt, this.elapsed);
    const camY = camSample.position.y;
    const aspect = this.rig.camera.aspect;

    this.rig.camera.getWorldDirection(this.camForward);
    this.camUp.set(0, 1, 0).applyQuaternion(this.rig.camera.quaternion);
    this.camRight.set(1, 0, 0).applyQuaternion(this.rig.camera.quaternion);

    const speedMag = Math.min(1.0, Math.abs(camSample.verticalSpeed) * 0.032);
    const motionBlur = this.reducedMotion
      ? 0
      : speedMag * (progress > 0.27 && progress < 0.62 ? 1.0 : 0.16);

    // 2. True Multilayered World-Space Parallax (Sky 0.12x -> Far Mountains 0.34x -> Midground Valley 0.58x)
    this.skyMesh.position.y = camY * 0.88 + 14.5;
    this.skyMat.uniforms.uTime.value = this.elapsed;

    this.mountainsMesh.position.y = camY * 0.66 + 6.5;
    this.mountainsMat.uniforms.uTime.value = this.elapsed;

    this.valleyMesh.position.y = camY * 0.42 + 4.4;
    this.valleyMat.uniforms.uFireIntensity.value = fireIntensity * flicker;
    this.valleyMat.uniforms.uTime.value = this.elapsed;

    // Subtle drifting twilight valley mist between distant mountains & prehistoric valley
    const valleyMistVis = THREE.MathUtils.smoothstep(progress, 0.28, 0.44);
    this.valleyMistMesh.visible = valleyMistVis > 0.01;
    if (this.valleyMistMesh.visible) {
      this.valleyMistMesh.position.y = camY * 0.50 + 4.8;
      this.valleyMistMat.uniforms.uTime.value = this.elapsed;
      this.valleyMistMat.uniforms.uOpacity.value = valleyMistVis * 0.24;
      this.valleyMistMat.uniforms.uFireIntensity.value = 0.28 + fireIntensity * 0.30;
      this.valleyMistMat.uniforms.uFlicker.value = flicker;
    }

    // 3. Stone Collision Geometry & Synchronized Impact Flash Timing
    const handsDist = 4.65;
    const handsFit = aspect < 1.0 ? Math.max(0.50, aspect * 1.12) : 1.0;

    // Physical contact point where the two flint stones collide
    this.strikeOriginPos
      .copy(this.rig.camera.position)
      .addScaledVector(this.camForward, handsDist - 0.10)
      .addScaledVector(this.camUp, -0.02);

    // Sharp realistic flint collision flash envelope: peaks tightly at P=0.16..0.19, fades smoothly
    const strikePeak =
      THREE.MathUtils.smoothstep(progress, 0.138, 0.168) *
      (1.0 - THREE.MathUtils.smoothstep(progress, 0.205, 0.295));
    const strikeAfterglow =
      THREE.MathUtils.smoothstep(progress, 0.15, 0.19) *
      (1.0 - THREE.MathUtils.smoothstep(progress, 0.26, 0.35)) *
      0.38;
    const strikeLightIntensity = Math.min(1.25, strikePeak * 1.05 + strikeAfterglow);

    // Optical Depth of Field: 50mm f/2.8 bokeh behind hands in Scene 01, transitioning smoothly
    // to subtle distant optical defocus on far mountains/sky while cave, rocks & caveman stay razor-sharp!
    const scene1DofEnvelope = 1.0 - THREE.MathUtils.smoothstep(progress, 0.28, 0.48);
    const activeDofStrength = this.dofEnabled
      ? THREE.MathUtils.lerp(0.28, 1.0, scene1DofEnvelope)
      : 0.0;
    const focusDist = THREE.MathUtils.lerp(
      Math.max(6.0, this.rig.camera.position.z + 2.0),
      handsDist,
      scene1DofEnvelope
    );
    this.dofBackdropMat.uniforms.uDofStrength.value = activeDofStrength;
    this.dofBackdropMat.uniforms.uFocusDistance.value = focusDist;
    this.dofBackdropMat.uniforms.uCameraNear.value = this.rig.camera.near;
    this.dofBackdropMat.uniforms.uCameraFar.value = this.rig.camera.far;

    // 4. First-Person Hands (preserved placement, proportions, wristbands, stones & animation curve!)
    const handsVisible = progress < 0.36;
    this.handLeftMesh.visible = handsVisible;
    this.handRightMesh.visible = handsVisible;

    if (handsVisible) {
      const approach = THREE.MathUtils.smoothstep(progress, 0.00, 0.16);
      const recoil = Math.sin(THREE.MathUtils.clamp((progress - 0.16) / 0.08, 0, 1) * Math.PI) * 0.05;
      const exitT = THREE.MathUtils.smoothstep(progress, 0.22, 0.35);

      const baseX = THREE.MathUtils.lerp(0.18, -0.22, approach) + recoil;
      const xOffset = baseX + exitT * 3.15;
      const yOffset = THREE.MathUtils.lerp(-0.14, -0.06, approach) + exitT * 0.55;
      const handOpacity = 1.0 - THREE.MathUtils.smoothstep(progress, 0.28, 0.355);

      const planeW = 7.45 * handsFit;
      const planeH = 5.58 * handsFit;

      this.handLeftMesh.position
        .copy(this.rig.camera.position)
        .addScaledVector(this.camForward, handsDist)
        .addScaledVector(this.camRight, -xOffset * handsFit)
        .addScaledVector(this.camUp, yOffset * handsFit);
      this.handLeftMesh.quaternion.copy(this.rig.camera.quaternion);
      this.handLeftMesh.rotateZ(THREE.MathUtils.lerp(0.06, -0.03, approach) + exitT * 0.16);
      this.handLeftMesh.scale.set(planeW, planeH, 1);
      this.handLeftMat.uniforms.uOpacity.value = handOpacity;
      this.handLeftMat.uniforms.uSparkIntensity.value = strikeLightIntensity * 1.15;
      this.handLeftMat.uniforms.uFlicker.value = sparkFlicker;
      this.handLeftMat.uniforms.uSparkUv.value.set(0.51, 0.50);
      this.handLeftMat.uniforms.uTime.value = this.elapsed;

      this.handRightMesh.position
        .copy(this.rig.camera.position)
        .addScaledVector(this.camForward, handsDist - 0.03)
        .addScaledVector(this.camRight, xOffset * handsFit)
        .addScaledVector(this.camUp, yOffset * handsFit);
      this.handRightMesh.quaternion.copy(this.rig.camera.quaternion);
      this.handRightMesh.rotateZ(THREE.MathUtils.lerp(-0.06, 0.03, approach) - exitT * 0.16);
      this.handRightMesh.scale.set(planeW, planeH, 1);
      this.handRightMat.uniforms.uOpacity.value = handOpacity;
      this.handRightMat.uniforms.uSparkIntensity.value = strikeLightIntensity * 1.15;
      this.handRightMat.uniforms.uFlicker.value = sparkFlicker;
      this.handRightMat.uniforms.uSparkUv.value.set(0.49, 0.50);
      this.handRightMat.uniforms.uTime.value = this.elapsed;
    }

    // 5. Continuous Hero Falling Spark (P = 0.14 -> P = 0.665, preserved verbatim)
    let heroSparkOpacity = 0;
    let heroSparkScale = 0.9;
    let heroSparkStreak = 0.0;

    if (progress < 0.48) {
      const birth = THREE.MathUtils.smoothstep(progress, 0.145, 0.205);
      const streakIn = THREE.MathUtils.smoothstep(progress, 0.23, 0.33);
      const hoverDrift = Math.sin(this.elapsed * 3.4) * 0.03 * streakIn;

      this.heroSparkPos
        .copy(this.rig.camera.position)
        .addScaledVector(this.camForward, 4.42)
        .addScaledVector(this.camRight, hoverDrift)
        .addScaledVector(this.camUp, 0.02);

      heroSparkOpacity = birth;
      heroSparkScale = THREE.MathUtils.lerp(0.46, 0.96, THREE.MathUtils.smoothstep(progress, 0.17, 0.32));
      heroSparkStreak = streakIn * 1.0;
    } else {
      const dropT = THREE.MathUtils.clamp((progress - 0.48) / (0.652 - 0.48), 0, 1);
      const ease = dropT * dropT * (3 - 2 * dropT);
      this.tmpDropStart
        .copy(this.rig.camera.position)
        .addScaledVector(this.camForward, 4.42)
        .addScaledVector(this.camUp, 0.05);

      this.heroSparkPos.set(
        THREE.MathUtils.lerp(this.tmpDropStart.x, 0, ease) + Math.sin(dropT * Math.PI) * 0.07,
        THREE.MathUtils.lerp(this.tmpDropStart.y, -2.82, ease),
        THREE.MathUtils.lerp(this.tmpDropStart.z, -4.22, ease)
      );

      const touchFade = 1.0 - THREE.MathUtils.smoothstep(progress, 0.648, 0.675);
      heroSparkOpacity = touchFade;
      heroSparkScale = THREE.MathUtils.lerp(0.96, 0.56, dropT);
      heroSparkStreak = (1.0 - dropT * 0.72) * 1.0;
    }

    // 6. Upper 3D Displaced PBR Cave & Cliff Overhang (100% OPAQUE — exits top of frame via pure camera descent!)
    this.cliffMesh.visible = progress < 0.72;
    if (this.cliffMesh.visible) {
      const cliffH = aspect < 1.0 ? 44.0 : 36.0;
      const cliffY = aspect < 1.0 ? 22.8 : 24.8;
      this.cliffMesh.scale.set(48.0, cliffH, 1);
      this.cliffMesh.position.set(0, cliffY, -7.5);
      this.cliffMat.uniforms.uPlaneSize.value.set(48.0, cliffH);
      this.cliffMat.uniforms.uOpacity.value = 1.0;
      this.cliffMat.uniforms.uMotionBlur.value = motionBlur * 0.45;
      this.cliffMat.uniforms.uTime.value = this.elapsed;

      // Dynamic 3D spark point light reflects warmly on nearby displaced cave rocks!
      this.cliffMat.uniforms.uSparkWorldPos.value.copy(this.strikeOriginPos);
      this.cliffMat.uniforms.uSparkIntensity.value = strikeLightIntensity;
      this.cliffMat.uniforms.uSparkFlicker.value = sparkFlicker;

      // Falling hero spark dynamically grazes cliff rock crevices during descent
      this.cliffMat.uniforms.uHeroSparkWorldPos.value.copy(this.heroSparkPos);
      this.cliffMat.uniforms.uHeroSparkIntensity.value =
        heroSparkOpacity * THREE.MathUtils.smoothstep(progress, 0.21, 0.34) * 0.85;
    }

    // 7. Scene 01 Volumetric Cave Mist & Localized Collision Scattering Haze
    const s1AtmosphereFade = 1.0 - THREE.MathUtils.smoothstep(progress, 0.32, 0.46);
    this.s1DeepMistMesh.visible = s1AtmosphereFade > 0.01;
    if (this.s1DeepMistMesh.visible) {
      this.s1DeepMistMesh.position.set(
        this.rig.camera.position.x * 0.25,
        camY * 0.82 + 3.85,
        -1.8
      );
      this.s1DeepMistMat.uniforms.uTime.value = this.elapsed;
      // Delicate dark-amber atmospheric haze — preserves 4K PBR cave textures & dark moody walls!
      this.s1DeepMistMat.uniforms.uOpacity.value =
        s1AtmosphereFade * (0.11 + strikeLightIntensity * 0.06);
      this.s1DeepMistMat.uniforms.uFireIntensity.value = 0.14 + strikeLightIntensity * 0.62;
      this.s1DeepMistMat.uniforms.uFlicker.value = sparkFlicker;
    }

    const hazeVis = s1AtmosphereFade * (0.04 + strikeLightIntensity * 0.17);
    this.s1CollisionHazeMesh.visible = hazeVis > 0.01;
    if (this.s1CollisionHazeMesh.visible) {
      this.s1CollisionHazeMesh.position
        .copy(this.rig.camera.position)
        .addScaledVector(this.camForward, handsDist + 1.15)
        .addScaledVector(this.camUp, 0.04);
      this.s1CollisionHazeMesh.quaternion.copy(this.rig.camera.quaternion);
      this.s1CollisionHazeMat.uniforms.uTime.value = this.elapsed;
      this.s1CollisionHazeMat.uniforms.uOpacity.value = hazeVis;
      this.s1CollisionHazeMat.uniforms.uFireIntensity.value = 0.12 + strikeLightIntensity * 0.85;
      this.s1CollisionHazeMat.uniforms.uFlicker.value = sparkFlicker;
    }

    // 8. Scene 01 Behind-Hands Typography ("THE FIRST SPARK" + supporting sentence)
    // Crisp, visible from landing through stone collision with smooth scroll-driven depth parallax,
    // physically behind the hands & in front of the cave wall — never clipped by top nav.
    const q1In = 0.92 + 0.08 * THREE.MathUtils.smoothstep(progress, 0.0, 0.05);
    const q1Out = 1.0 - THREE.MathUtils.smoothstep(progress, 0.20, 0.27);
    const q1Alpha = q1In * q1Out;
    this.quote1Mesh.visible = q1Alpha > 0.01;
    if (this.quote1Mesh.visible) {
      const textFit = aspect < 1.0 ? Math.max(0.70, aspect * 1.44) : 1.0;
      const parallaxT = THREE.MathUtils.clamp(progress / 0.25, 0, 1);
      const easeRise = 1 - Math.pow(1 - parallaxT, 2);
      const scaleShift = THREE.MathUtils.lerp(0.96, 1.03, easeRise);
      const planeW = 6.35 * textFit * scaleShift;
      const planeH = planeW * (1680 / 2560);
      this.quote1Mesh.scale.set(planeW, planeH, 1);
      this.quote1Mesh.position.set(0, camY - 0.14 + easeRise * 0.22, 1.2);
      this.quote1Mat.uniforms.uOpacity.value = q1Alpha * 0.96;
      // Keep letters razor-sharp while visible; only soften lightly on exit fade
      this.quote1Mat.uniforms.uBlurMix.value = this.reducedMotion ? 0 : (1.0 - q1Out) * 0.55;
    }

    // 9. Continuous World-Space Lower Valley, Cave Entrance & Campfire (ZERO opacity crossfade!)
    // Solid geometry stays 100% opaque throughout Act 1-3, then transitions cleanly inside the Fire Portal into Shadows!
    const act123Visible = !isShadowsWorld;
    const lowerWorldActive = act123Visible && progress > 0.26;
    const clearingActive = lowerWorldActive;
    const mistEnvelope = act123Visible ? THREE.MathUtils.smoothstep(progress, 0.36, 0.56) : 0;

    this.dofBackdropMesh.visible = act123Visible;
    this.clearingGroundMesh.visible = lowerWorldActive;
    this.caveMoundMesh.visible = lowerWorldActive;
    this.backMistMesh.visible = mistEnvelope > 0.01;
    this.godRayMesh.visible = mistEnvelope > 0.01;
    this.cavemanShadowMesh.visible = clearingActive;
    this.midSmokeMesh.visible = mistEnvelope > 0.01;
    this.cavemanMesh.visible = clearingActive;
    this.fgFogMesh.visible = mistEnvelope > 0.01;

    const travelingSparkGlow = act123Visible
      ? THREE.MathUtils.smoothstep(progress, 0.44, 0.56) *
        (1.0 - THREE.MathUtils.smoothstep(progress, 0.66, 0.74))
      : 0;
    const sparkNormY = THREE.MathUtils.clamp((this.heroSparkPos.y + 2.5) / 10.0, 0.1, 0.9);

    if (this.clearingGroundMesh.visible) {
      this.clearingGroundMat.uniforms.uOpacity.value = 1.0;
      this.clearingGroundMat.uniforms.uFireIntensity.value = fireIntensity * flicker;
      this.clearingGroundMat.uniforms.uFireCenter.value.set(0.5, 0.78);
      this.clearingGroundMat.uniforms.uSparkWorldPos.value.copy(this.heroSparkPos);
      this.clearingGroundMat.uniforms.uSparkIntensity.value = travelingSparkGlow * 0.95;
      this.clearingGroundMat.uniforms.uTime.value = this.elapsed;
    }

    if (this.caveMoundMesh.visible) {
      // Anchored strictly in world space co-planar with clearingGroundMesh so ground never shifts during camera zoom
      this.caveMoundMesh.position.set(0, 2.15, -4.4);
      this.caveMoundMat.uniforms.uOpacity.value = 1.0;
      this.caveMoundMat.uniforms.uFireIntensity.value = fireIntensity;
      this.caveMoundMat.uniforms.uFlicker.value = flicker;
      this.caveMoundMat.uniforms.uSparkIntensity.value = travelingSparkGlow * 0.62;
      this.caveMoundMat.uniforms.uSparkUv.value.set(0.5, sparkNormY);
      this.caveMoundMat.uniforms.uMotionBlur.value = 0.0;
      this.caveMoundMat.uniforms.uTime.value = this.elapsed;
    }

    if (this.backMistMesh.visible) {
      this.backMistMat.uniforms.uTime.value = this.elapsed;
      this.backMistMat.uniforms.uOpacity.value = mistEnvelope * (0.14 + fireIntensity * 0.26);
      this.backMistMat.uniforms.uFireIntensity.value = fireIntensity;
      this.backMistMat.uniforms.uFlicker.value = flicker;
    }

    if (this.godRayMesh.visible) {
      this.godRayMat.uniforms.uOpacity.value =
        mistEnvelope * 0.10 * (1.0 - fireIntensity * 0.45);
      this.godRayMat.uniforms.uTime.value = this.elapsed;
    }

    // Layer 4 (Scene 02): Exact "THE BIRTH / OF FIRE" behind caveman (co-planar at z = -4.36)
    const q3ZoomExit = 1.0 - THREE.MathUtils.smoothstep(masterProgress, 0.442, 0.474);
    const q3In = THREE.MathUtils.smoothstep(progress, 0.72, 0.89) * q3ZoomExit;
    this.quote3Mesh.visible = act123Visible && q3In > 0.008;
    if (this.quote3Mesh.visible) {
      const mobileFit = aspect < 0.85 ? Math.max(0.60, aspect * 1.30) : 1.0;
      const travelT = THREE.MathUtils.clamp((progress - 0.72) / 0.28, 0, 1);
      const smoothRise = travelT * travelT * (3 - 2 * travelT);
      const scaleDepth = THREE.MathUtils.lerp(0.88, 1.0, smoothRise);
      // Positioned cleanly behind & slightly above the caveman's head/feathers at z = -4.36 with clear breathing room below navbar
      const targetY = aspect < 0.85 ? 4.02 : 3.62;
      const startY = targetY - 1.95;

      this.quote3Mesh.scale.set(
        14.20 * mobileFit * scaleDepth,
        5.44 * mobileFit * scaleDepth,
        1
      );
      this.quote3Mesh.position.set(
        0,
        THREE.MathUtils.lerp(startY, targetY, smoothRise) + (1.0 - q3ZoomExit) * 1.45,
        -4.36
      );
      this.quote3Mat.uniforms.uOpacity.value = q3In * 0.98;
      this.quote3Mat.uniforms.uBlurMix.value = this.reducedMotion ? 0 : (1.0 - q3In) * 0.5;
    }

    if (this.cavemanShadowMesh.visible) {
      this.cavemanShadowMat.uniforms.uOpacity.value = 0.92;
      this.cavemanShadowMat.uniforms.uFireIntensity.value = fireIntensity * flicker;
      this.cavemanShadowMat.uniforms.uTime.value = this.elapsed;
    }

    if (this.midSmokeMesh.visible) {
      this.midSmokeMat.uniforms.uTime.value = this.elapsed;
      this.midSmokeMat.uniforms.uOpacity.value = mistEnvelope * (0.12 + fireIntensity * 0.28);
      this.midSmokeMat.uniforms.uFireIntensity.value = fireIntensity;
      this.midSmokeMat.uniforms.uFlicker.value = flicker;
    }

    if (this.cavemanMesh.visible) {
      const targetMan = this.mapProgressToManFrame(progress);
      const manRes = this.pipeline.getFrame('man', targetMan, scrollDirection);
      if (manRes.bitmap) {
        this.uploadManBitmap(manRes.bitmap, manRes.index);
      }

      // Grounded co-planar with caveMoundMesh (z = -4.30) with bottom-anchored breathing so feet & sticks NEVER shift on the ground!
      const breath = this.reducedMotion ? 0 : Math.sin(this.elapsed * 1.45) * 0.005 * fireIntensity;
      const baseH = 7.47;
      const curH = baseH * (1 + breath);
      this.cavemanMesh.scale.set(5.31, curH, 1);
      this.cavemanMesh.position.set(0, 0.12 + (curH - baseH) * 0.5, -4.30);

      this.cavemanMat.uniforms.uOpacity.value = 1.0;
      this.cavemanMat.uniforms.uFireIntensity.value = fireIntensity * 1.05;
      this.cavemanMat.uniforms.uFlicker.value = flicker;
      this.cavemanMat.uniforms.uSparkIntensity.value = travelingSparkGlow * 0.65;
      this.cavemanMat.uniforms.uSparkUv.value.set(
        0.5,
        THREE.MathUtils.clamp((this.heroSparkPos.y + 3.6) / 7.5, 0.1, 0.95)
      );
      this.cavemanMat.uniforms.uMotionBlur.value = 0.0;
      this.cavemanMat.uniforms.uTime.value = this.elapsed;
    }

    // Continuous Persistent Campfire (co-planar with caveman on Scene 02 ground at z = -4.25 -> burns in Shadows stone pit at z = -3.8)
    const zoomFireBoost = !isShadowsWorld
      ? THREE.MathUtils.smoothstep(masterProgress, 0.445, 0.488)
      : 0;
    const shadowsFireFade = isShadowsWorld ? 1.0 - THREE.MathUtils.smoothstep(zoetropeIris, 0.15, 0.72) : 1.0;
    const isPortrait = aspect < 0.85;

    const activeFireY = isShadowsWorld ? (isPortrait ? -4.22 : -3.44) : -2.80;
    const activeFireZ = isShadowsWorld ? -3.8 : -4.25;
    const activeFireScale = isShadowsWorld
      ? (isPortrait ? 1.12 : 1.02)
      : (1.0 + zoomFireBoost * 0.68) * 1.572;
    this.fireCenterPos.set(0, activeFireY, activeFireZ);

    const emberAlpha = isShadowsWorld
      ? 0.92 * shadowsFireFade
      : THREE.MathUtils.smoothstep(progress, 0.635, 0.68) * (0.85 + fireIntensity * 0.25);
    this.charEmberMesh.visible = emberAlpha > 0.01;
    if (this.charEmberMesh.visible) {
      this.charEmberMesh.scale.set(1.52 * activeFireScale, 0.72 * activeFireScale, 1);
      this.charEmberMesh.position.set(0, activeFireY - 0.06 * activeFireScale, activeFireZ - 0.03);
      this.charEmberMat.uniforms.uOpacity.value = emberAlpha;
      this.charEmberMat.uniforms.uSpread.value = isShadowsWorld
        ? 1.0
        : THREE.MathUtils.smoothstep(progress, 0.64, 0.80);
      this.charEmberMat.uniforms.uFlicker.value = flicker;
      this.charEmberMat.uniforms.uTime.value = this.elapsed;
    }

    const procFireAlpha = isShadowsWorld
      ? 0.90 * shadowsFireFade
      : THREE.MathUtils.smoothstep(progress, 0.67, 0.80);
    this.photorealFireMesh.visible = procFireAlpha > 0.01;
    if (this.photorealFireMesh.visible) {
      const growth = isShadowsWorld
        ? 1.0
        : THREE.MathUtils.lerp(0.36, 1.0, THREE.MathUtils.smoothstep(progress, 0.67, 0.94));
      this.photorealFireMesh.scale.set(
        2.15 * growth * activeFireScale,
        2.25 * growth * activeFireScale,
        1
      );
      this.photorealFireMesh.position.set(
        0,
        activeFireY - 0.08 * activeFireScale + 0.92 * growth * activeFireScale,
        activeFireZ
      );
      this.photorealFireMat.uniforms.uTime.value = this.elapsed;
      this.photorealFireMat.uniforms.uOpacity.value = procFireAlpha * (isShadowsWorld ? 0.88 : 0.95);
      this.photorealFireMat.uniforms.uIntensity.value = isShadowsWorld
        ? 0.94
        : 0.88 + fireIntensity * 0.35 + zoomFireBoost * 0.55;
      this.photorealFireMat.uniforms.uFlicker.value = flicker;
    }

    const flameLoopAlpha = isShadowsWorld
      ? 0.56 * shadowsFireFade
      : THREE.MathUtils.smoothstep(progress, 0.69, 0.82) * 0.38;
    this.fireMesh.visible = flameLoopAlpha > 0.01;
    if (this.fireMesh.visible) {
      const fireIndex = this.reducedMotion
        ? 12
        : Math.floor((this.elapsed * 20) % FIRE_FRAME_COUNT);
      const fireRes = this.pipeline.getFrame('fire', fireIndex, 1);
      if (fireRes.bitmap) {
        this.uploadFireBitmap(fireRes.bitmap, fireRes.index);
      }
      const flameGrowth = isShadowsWorld
        ? 0.98
        : THREE.MathUtils.lerp(0.32, 0.96, THREE.MathUtils.smoothstep(progress, 0.69, 0.94));
      this.fireMesh.scale.set(
        2.32 * flameGrowth * activeFireScale,
        1.92 * flameGrowth * activeFireScale,
        1
      );
      this.fireMesh.position.set(
        0,
        activeFireY + 0.62 * flameGrowth * activeFireScale,
        activeFireZ + 0.01
      );
      this.fireMat.uniforms.uOpacity.value = flameLoopAlpha;
      this.fireMat.uniforms.uTime.value = this.elapsed;
    }

    if (this.fgFogMesh.visible) {
      this.fgFogMat.uniforms.uTime.value = this.elapsed;
      this.fgFogMat.uniforms.uOpacity.value = mistEnvelope * (0.10 + fireIntensity * 0.24);
      this.fgFogMat.uniforms.uFireIntensity.value = fireIntensity;
      this.fgFogMat.uniforms.uFlicker.value = flicker;
    }

    // Layer 6: Rigid Static World-Space 3D Mossy Boulder Cave Walls (z = +1.2, ZERO per-frame scale/offset wobble!)
    // Pure physical 3D camera descent and dolly naturally reveal and part these heavy stone archway walls smoothly.
    const canyonActive = lowerWorldActive && progress < 0.88;
    this.caveCurtainLeftMesh.visible = canyonActive;
    this.caveCurtainRightMesh.visible = canyonActive;

    if (canyonActive) {
      const wallH = 28.0;
      const wallW = 21.0; // exact 3:4 aspect matching cave_wall_left / cave_wall_right
      const wallY = 4.2;
      const wallZ = 1.2;
      const innerArchHalfW = isPortrait ? 3.15 : 8.45;
      const sparkGraze = heroSparkOpacity * THREE.MathUtils.smoothstep(progress, 0.34, 0.46);

      // Fixed world-space coordinates (zero scroll-driven wobble or scale clamping):
      // cave_wall_left inner boulder edge at u=0.60 (+0.10*W), cave_wall_right inner boulder edge at u=0.38 (-0.12*W)
      this.caveCurtainLeftMesh.scale.set(wallW, wallH, 1);
      this.caveCurtainLeftMesh.position.set(-innerArchHalfW - wallW * 0.10, wallY, wallZ);
      this.caveCurtainLeftMat.uniforms.uOpacity.value = 1.0;
      this.caveCurtainLeftMat.uniforms.uFireIntensity.value = fireIntensity * flicker;
      this.caveCurtainLeftMat.uniforms.uSparkWorldPos.value.copy(this.heroSparkPos);
      this.caveCurtainLeftMat.uniforms.uSparkIntensity.value = sparkGraze * 1.05;
      this.caveCurtainLeftMat.uniforms.uTime.value = this.elapsed;

      this.caveCurtainRightMesh.scale.set(wallW, wallH, 1);
      this.caveCurtainRightMesh.position.set(innerArchHalfW + wallW * 0.12, wallY, wallZ);
      this.caveCurtainRightMat.uniforms.uOpacity.value = 1.0;
      this.caveCurtainRightMat.uniforms.uFireIntensity.value = fireIntensity * flicker;
      this.caveCurtainRightMat.uniforms.uSparkWorldPos.value.copy(this.heroSparkPos);
      this.caveCurtainRightMat.uniforms.uSparkIntensity.value = sparkGraze * 1.05;
      this.caveCurtainRightMat.uniforms.uTime.value = this.elapsed;
    }

    // --- 9B. SECTION 3: "03 SHADOW THEATRE — LIGHT LEARNED TO CAST EMPIRES" ---
    this.s3SkyMesh.visible = isShadowsVisible;
    this.s3TitleMesh.visible = isShadowsVisible;
    this.s3GroundExtMesh.visible = isShadowsVisible;
    this.s3TheatreMesh.visible = isShadowsVisible;
    this.s3PuppetsMesh.visible = isShadowsVisible;
    this.s3FirepitMesh.visible = isShadowsVisible;
    this.s3FgLeftMesh.visible = isShadowsVisible;
    this.s3FgRightMesh.visible = isShadowsVisible;

    if (isShadowsVisible) {
      const s3IrisExit = THREE.MathUtils.smoothstep(zoetropeIris, 0.0, 0.65);

      // 1. Far Starry Night Sky (slowest parallax rate)
      this.s3SkyMesh.position.set(0, 2.8 - shadowsT * 1.6, -24.0);
      this.s3SkyMat.uniforms.uTime.value = this.elapsed;
      this.s3SkyMat.uniforms.uOpacity.value = 1.0;
      this.s3SkyMat.uniforms.uFireIntensity.value = 1.0;
      this.s3SkyMat.uniforms.uFlicker.value = flicker;

      // 2. Midground Outdoor Desert Theatre, Rope-Tied Wooden Posts & Rippling Woven Canvas
      const theatreW = isPortrait ? 15.8 : 23.6;
      const theatreH = theatreW * 0.75; // exact 4:3 native aspect of 2400x1800
      const theatreY = isPortrait ? -1.32 - shadowsT * 0.18 : -0.44 - shadowsT * 0.14;
      this.s3TheatreMesh.scale.set(theatreW, theatreH, 1);
      this.s3TheatreMesh.position.set(0, theatreY, -8.5);
      this.s3TheatreMat.uniforms.uTime.value = this.elapsed;
      this.s3TheatreMat.uniforms.uOpacity.value = 1.0;
      this.s3TheatreMat.uniforms.uFireIntensity.value = 1.0 + s3IrisExit * 0.45;
      this.s3TheatreMat.uniforms.uFlicker.value = flicker;

      // Seamless nocturnal desert ground extension locked STRICTLY below the theatre's desert horizon (v = 0.23)
      // so the dark starry night sky shows naturally underneath the woven cloth with ZERO flat brown band!
      const groundHorizonY = theatreY - theatreH * 0.278;
      this.s3GroundExtMesh.scale.set(56, 22, 1);
      this.s3GroundExtMesh.position.set(0, groundHorizonY - 11.0, -8.7);
      this.s3GroundExtMat.uniforms.uOpacity.value = 1.0;
      this.s3GroundExtMat.uniforms.uFireIntensity.value = 1.0;
      this.s3GroundExtMat.uniforms.uFlicker.value = flicker;

      // 3. Monumental Layered Display Typography ("03 SHADOW THEATRE" / "LIGHT LEARNED TO" / "CAST EMPIRES")
      const titleReveal =
        THREE.MathUtils.smoothstep(shadowsT, 0.12, 0.42) *
        (1.0 - THREE.MathUtils.smoothstep(zoetropeIris, 0.0, 0.35));
      const titleScale = THREE.MathUtils.lerp(0.94, isPortrait ? 0.96 : 1.02, shadowsT);
      const titleW = isPortrait ? 11.4 : 19.4;
      const titleH = titleW * (980 / 2560);
      this.s3TitleMesh.visible = titleReveal > 0.01;
      this.s3TitleMesh.scale.set(titleW * titleScale, titleH * titleScale, 1);
      this.s3TitleMesh.position.set(
        0,
        (isPortrait ? 4.02 : 3.20) - shadowsT * 0.30 + s3IrisExit * 0.9,
        -7.8
      );
      this.s3TitleMat.uniforms.uOpacity.value = titleReveal * 0.98;
      this.s3TitleMat.uniforms.uBlurMix.value = this.reducedMotion ? 0 : (1.0 - titleReveal) * 0.40;

      // 4. Dual Backlit Shadow Puppets (King + Queen) strictly co-registered with theatre cloth matte
      this.s3PuppetsMesh.scale.set(theatreW, theatreH, 1);
      this.s3PuppetsMesh.position.set(0, theatreY, -8.45);

      const kingReveal = THREE.MathUtils.smoothstep(shadowsT, 0.14, 0.44);
      const queenReveal = THREE.MathUtils.smoothstep(shadowsT, 0.20, 0.50);
      const duelAct = THREE.MathUtils.smoothstep(shadowsT, 0.22, 0.94);

      const kingBob = this.reducedMotion ? 0 : Math.sin(this.elapsed * 2.05) * 0.005;
      const queenBob = this.reducedMotion ? 0 : Math.cos(this.elapsed * 1.92 + 0.8) * 0.005;
      const kingSway = this.reducedMotion
        ? 0
        : Math.sin(this.elapsed * 1.32) * 0.032 + Math.cos(this.elapsed * 0.72) * 0.014;
      const queenSway = this.reducedMotion
        ? 0
        : -Math.sin(this.elapsed * 1.24 + 0.9) * 0.032 - Math.cos(this.elapsed * 0.68) * 0.014;

      this.s3PuppetsMat.uniforms.uOpacity.value = 1.0 - s3IrisExit * 0.85;
      this.s3PuppetsMat.uniforms.uFlicker.value = flicker;

      this.s3PuppetsMat.uniforms.uKingReveal.value = kingReveal;
      this.s3PuppetsMat.uniforms.uKingPos.value.set(
        THREE.MathUtils.lerp(0.335, 0.392, duelAct) - s3IrisExit * 0.09,
        THREE.MathUtils.lerp(0.285, 0.365, THREE.MathUtils.smoothstep(shadowsT, 0.14, 0.60)) + kingBob
      );
      this.s3PuppetsMat.uniforms.uKingTilt.value = kingSway;
      this.s3PuppetsMat.uniforms.uKingScale.value = THREE.MathUtils.lerp(0.82, 0.89, duelAct);

      this.s3PuppetsMat.uniforms.uQueenReveal.value = queenReveal;
      this.s3PuppetsMat.uniforms.uQueenPos.value.set(
        THREE.MathUtils.lerp(0.665, 0.608, duelAct) + s3IrisExit * 0.09,
        THREE.MathUtils.lerp(0.285, 0.365, THREE.MathUtils.smoothstep(shadowsT, 0.20, 0.66)) + queenBob
      );
      this.s3PuppetsMat.uniforms.uQueenTilt.value = queenSway;
      this.s3PuppetsMat.uniforms.uQueenScale.value = THREE.MathUtils.lerp(0.82, 0.89, duelAct);

      // 5. Photorealistic Grounded Stone Campfire Hearth right beneath the persistent rising flames
      const pitScale = isPortrait ? 1.15 : 1.05;
      this.s3FirepitMesh.scale.set(4.95 * pitScale, 2.78 * pitScale, 1);
      this.s3FirepitMesh.position.set(0, activeFireY - 0.14 * pitScale, activeFireZ - 0.04);
      this.s3FirepitMat.uniforms.uOpacity.value = 1.0 - THREE.MathUtils.smoothstep(zoetropeIris, 0.15, 0.72);
      this.s3FirepitMat.uniforms.uFlicker.value = flicker;
      this.s3FirepitMat.uniforms.uTime.value = this.elapsed;

      // 6. Realistic Nocturnal Desert Boulder Framing Outcrops strictly on the OUTER left & right flanks
      //    Positioned cleanly OUTSIDE the wooden theatre posts so ZERO overlap of the main stage occurs!
      const fgZ = -2.2;
      const dzFg = Math.max(2.0, this.rig.camera.position.z - fgZ);
      const visFgH = 2.0 * dzFg * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visFgW = visFgH * aspect;
      const fgOpacity = 1.0 - THREE.MathUtils.smoothstep(zoetropeIris, 0.22, 0.82);

      const rockW = visFgW * (isPortrait ? 0.34 : 0.27);
      const rockH = rockW * (4 / 3); // exact 3:4 aspect matching generated outcrops
      const rockY = camY - visFgH * 0.50 + rockH * 0.45 - shadowsT * 0.12 - s3IrisExit * 0.35;
      const edgePush = visFgW * (isPortrait ? 0.56 : 0.515) - rockW * (isPortrait ? 0.20 : 0.34) + s3IrisExit * 1.45;

      this.s3FgLeftMesh.scale.set(rockW, rockH, 1);
      this.s3FgLeftMesh.position.set(-edgePush, rockY, fgZ);
      this.s3FgLeftMat.uniforms.uOpacity.value = fgOpacity;
      this.s3FgLeftMat.uniforms.uFireIntensity.value = 1.0;
      this.s3FgLeftMat.uniforms.uFlicker.value = flicker;

      this.s3FgRightMesh.scale.set(rockW, rockH, 1);
      this.s3FgRightMesh.position.set(edgePush, rockY, fgZ);
      this.s3FgRightMat.uniforms.uOpacity.value = fgOpacity;
      this.s3FgRightMat.uniforms.uFireIntensity.value = 1.0;
      this.s3FgRightMat.uniforms.uFlicker.value = flicker;
    }

    // --- 9C. SECTION 04: "04 THE ZOETROPE" + QUICK ZOOM INTO CENTER GOLDEN RING ---
    this.s4WoodBgMesh.visible = isZoetropeActive;
    this.s4DrumShadowMesh.visible = isZoetropeActive && lanternZoom < 0.75;
    this.s4DrumMesh.visible = isZoetropeActive;

    if (isZoetropeActive) {
      // Exact full-bleed viewport dimensions at z = -4.0 so walnut wood fills 100% of ANY screen ratio!
      const dzS4 = Math.max(1.5, this.rig.camera.position.z - -4.0);
      const visS4H = 2.0 * dzS4 * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visS4W = visS4H * aspect;

      // Rapid exponential zoom straight into the center golden brass ring of s4_drum!
      const ringZoomExp = Math.pow(36.0, Math.pow(lanternZoom, 1.32));
      const woodZoomScale = 1.0 + (ringZoomExp - 1.0) * 0.65;

      // Smoothly center the drum vertically to (0,0) as the camera dives into the golden brass ring
      const baseDrumDiam = isPortrait
        ? Math.min(visS4W * 0.84, visS4H * 0.44)
        : Math.min(visS4H * 0.72, visS4W * 0.43);
      const drumAppear = THREE.MathUtils.smoothstep(zoetropeIris, 0.12, 0.92);
      const drumScaleEase = 1.0 - Math.pow(1.0 - drumAppear, 3.0);
      const drumDiam = baseDrumDiam * THREE.MathUtils.lerp(0.26, 1.0, drumScaleEase) * ringZoomExp;
      const baseCenterY = isPortrait ? visS4H * 0.055 : -visS4H * 0.018;
      const drumCenterY = baseCenterY * (1.0 - THREE.MathUtils.smoothstep(lanternZoom, 0.0, 0.35));

      // Center golden brass ring portal hole radius in drum UV space:
      // Starts inside the dark inner recess of the golden ring (r=0.020), widening smoothly as we zoom through!
      const drumPortalHole =
        lanternZoom > 0.01
          ? THREE.MathUtils.lerp(0.016, 0.036, THREE.MathUtils.smoothstep(lanternZoom, 0.04, 0.78)) *
            THREE.MathUtils.smoothstep(lanternZoom, 0.01, 0.12)
          : 0.0;

      // Matching hole radius in woodBg aspect-corrected UV space (slightly larger than inner hole so opaque brass ring cleanly covers boundary!)
      const woodW = visS4W * 1.06 * woodZoomScale;
      const woodH = visS4H * 1.06 * woodZoomScale;
      const worldHoleR = drumDiam * drumPortalHole * 1.18;
      const aspectNormScale = aspect >= 1.0 ? woodH : woodW;
      const woodHoleUvR = drumPortalHole > 0.001 ? worldHoleR / Math.max(0.001, aspectNormScale) : 0.0;

      // 1. Walnut Wood Workbench (iris reveal from S03 + clean center hole behind brass ring for S05)
      this.s4WoodBgMesh.position.set(this.rig.camera.position.x, this.rig.camera.position.y, -4.0);
      this.s4WoodBgMesh.scale.set(woodW, woodH, 1);
      this.s4WoodBgMat.uniforms.uOpacity.value = 1.0 - THREE.MathUtils.smoothstep(lanternZoom, 0.80, 0.98);
      this.s4WoodBgMat.uniforms.uIrisProgress.value = zoetropeIris;
      this.s4WoodBgMat.uniforms.uAspect.value = aspect;
      this.s4WoodBgMat.uniforms.uTime.value = this.elapsed;
      this.s4WoodBgMat.uniforms.uPortalHoleRadius.value = woodHoleUvR;
      this.s4WoodBgMat.uniforms.uPortalCenterY.value = drumCenterY / Math.max(0.001, woodH);

      // 2. Kinetic Zoetrope Wheel Spin Physics (living gentle ambient spin + scroll-driven crank + entrance twist + dive burst!)
      if (!this.reducedMotion) {
        this.s4ContinuousAngle += dt * 0.44 * drumAppear;
      }
      const entranceTwist = (1.0 - drumScaleEase) * -2.25;
      const scrollCrankAngle = zoetropeT * Math.PI * 3.85;
      const diveSpinBurst = Math.pow(lanternZoom, 1.4) * 1.35;
      const totalDrumAngle = scrollCrankAngle + this.s4ContinuousAngle + entranceTwist + diveSpinBurst;

      const rawVel = dt > 0.0005 ? (totalDrumAngle - this.s4PrevTotalAngle) / dt : 0;
      this.s4PrevTotalAngle = totalDrumAngle;
      const excessMag = Math.max(0, Math.abs(rawVel) - 0.65);
      const targetBlurVel = THREE.MathUtils.clamp(excessMag * Math.sign(rawVel), -6.5, 6.5);
      const velAlpha = 1.0 - Math.exp(-15.0 * dt);
      this.s4SmoothSpinVel += (targetBlurVel - this.s4SmoothSpinVel) * velAlpha;
      if (Math.abs(this.s4SmoothSpinVel) < 0.04) this.s4SmoothSpinVel = 0;

      // Soft grounded drop shadow resting on the walnut wood grain beneath the drum
      if (this.s4DrumShadowMesh.visible) {
        this.s4DrumShadowMesh.position.set(
          this.rig.camera.position.x + drumDiam * 0.018,
          this.rig.camera.position.y + drumCenterY - drumDiam * 0.024,
          -3.92
        );
        this.s4DrumShadowMesh.scale.set(drumDiam * 1.12, drumDiam * 1.12, 1);
        this.s4DrumShadowMat.uniforms.uOpacity.value =
          drumAppear * 0.92 * (1.0 - THREE.MathUtils.smoothstep(lanternZoom, 0.25, 0.72));
      }

      // Spinning Zoetrope Drum (`s4_drum_acb9ca21.webp`) zooming into its center golden brass ring!
      this.s4DrumMesh.position.set(
        this.rig.camera.position.x,
        this.rig.camera.position.y + drumCenterY,
        -3.85
      );
      this.s4DrumMesh.scale.set(drumDiam, drumDiam, 1);
      this.s4DrumMat.uniforms.uOpacity.value =
        drumAppear * (1.0 - THREE.MathUtils.smoothstep(lanternZoom, 0.88, 0.99));
      this.s4DrumMat.uniforms.uAngle.value = totalDrumAngle;
      this.s4DrumMat.uniforms.uSpinVel.value = this.reducedMotion ? 0 : this.s4SmoothSpinVel;
      this.s4DrumMat.uniforms.uTime.value = this.elapsed;
      this.s4DrumMat.uniforms.uPortalHole.value = drumPortalHole;
      this.s4DrumMat.uniforms.uPortalFlicker.value = lanternFlicker;
    }

    // --- 9D. SECTION 05: "05 THE LANTERN — A BEAM CUT THROUGH THE DUSK." ---
    // Emerges cleanly from inside the zooming golden ring of Section 04 with multi-layer depth & flickering volumetric beams!
    this.s5BgMesh.visible = isLanternActive;
    this.s5TitleMesh.visible = isLanternActive;
    this.s5DrumLensMesh.visible = isLanternActive;
    this.s5LampMesh.visible = isLanternActive;
    this.s5BeamsMesh.visible = isLanternActive;

    if (isLanternActive) {
      const dzS5 = Math.max(1.5, this.rig.camera.position.z - -4.0);
      const visS5H = 2.0 * dzS5 * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visS5W = visS5H * aspect;

      // Subtle arrival zoom-settle as Section 05 emerges from inside the golden brass ring
      const emergeEase = THREE.MathUtils.smoothstep(lanternZoom, 0.08, 0.96);
      const sceneScale = THREE.MathUtils.lerp(0.84, 1.0, emergeEase) + lanternT * 0.045;
      const lanternAlpha = THREE.MathUtils.smoothstep(lanternZoom, 0.02, 0.20);

      // 1. Dark Timber & Plaster Workshop Wall (full-bleed at all aspect ratios, slowest parallax)
      const bgW = Math.max(visS5W, visS5H * (4 / 3)) * 1.10 * (0.96 + lanternT * 0.04);
      const bgH = bgW * 0.75;
      this.s5BgMesh.position.set(
        this.rig.camera.position.x * 0.65,
        this.rig.camera.position.y * 0.65 - lanternT * visS5H * 0.015,
        -4.0
      );
      this.s5BgMesh.scale.set(bgW, bgH, 1);
      this.s5BgMat.uniforms.uOpacity.value = lanternAlpha;
      this.s5BgMat.uniforms.uFlicker.value = lanternFlicker;
      this.s5BgMat.uniforms.uTime.value = this.elapsed;

      // 2. Depth-Layered Monumental Title ("05 THE LANTERN / A BEAM CUT / THROUGH THE DUSK.")
      //    Positioned cleanly BEHIND the mahogany drum & top brass gears (matching 05_The_LANTERN reference!)
      const titleReveal = THREE.MathUtils.smoothstep(lanternZoom, 0.25, 0.92);
      const titleW = isPortrait ? visS5W * 1.24 : visS5W * 0.94;
      const titleH = titleW * (980 / 2560);
      this.s5TitleMesh.visible = titleReveal > 0.01;
      this.s5TitleMesh.scale.set(titleW * sceneScale, titleH * sceneScale, 1);
      this.s5TitleMesh.position.set(
        this.rig.camera.position.x * 0.82 - visS5W * 0.008,
        this.rig.camera.position.y * 0.82 +
          (isPortrait ? visS5H * 0.244 : visS5H * 0.226) -
          lanternT * visS5H * 0.022 +
          (1.0 - titleReveal) * visS5H * 0.04,
        -3.96
      );
      this.s5TitleMat.uniforms.uOpacity.value = titleReveal * 0.98;
      this.s5TitleMat.uniforms.uBlurMix.value = this.reducedMotion ? 0 : (1.0 - titleReveal) * 0.35;

      // 3. Co-registered Foreground Tabletop, Mahogany Slotted Drum, Brass Projector Lens & Oil Lamp
      const plateH = (isPortrait ? visS5W * 1.14 * 0.75 : visS5H * 1.30) * sceneScale;
      const plateW = plateH * (4 / 3);
      const plateCenterX =
        this.rig.camera.position.x + (isPortrait ? visS5W * 0.03 : -visS5W * 0.026) - lanternT * visS5W * 0.012;
      const plateCenterY =
        this.rig.camera.position.y + (isPortrait ? -visS5H * 0.095 : -visS5H * 0.072) + lanternT * visS5H * 0.012;

      this.s5DrumLensMesh.position.set(plateCenterX, plateCenterY, -3.92);
      this.s5DrumLensMesh.scale.set(plateW, plateH, 1);
      this.s5DrumLensMat.uniforms.uOpacity.value = lanternAlpha;
      this.s5DrumLensMat.uniforms.uFlicker.value = lanternFlicker;
      this.s5DrumLensMat.uniforms.uTime.value = this.elapsed;

      // Slight independent foreground parallax depth on the oil lamp + brass reflector mirror
      this.s5LampMesh.position.set(plateCenterX - lanternT * visS5W * 0.006, plateCenterY, -3.90);
      this.s5LampMesh.scale.set(plateW, plateH, 1);
      this.s5LampMat.uniforms.uOpacity.value = lanternAlpha;
      this.s5LampMat.uniforms.uFlicker.value = lanternFlicker;
      this.s5LampMat.uniforms.uTime.value = this.elapsed;

      // 4. Additive Volumetric Flickering Light Beams (surges dramatically into the heavy optical flash into Section 06!)
      const beamSurge = 1.0 + flashIn * 2.15;
      const extendRight = 0.45 + flashIn * 0.35;
      this.s5BeamsMesh.position.set(
        plateCenterX + plateW * extendRight * 0.5,
        plateCenterY,
        -3.88
      );
      this.s5BeamsMesh.scale.set(plateW * (1.0 + extendRight), plateH * (1.0 + flashIn * 0.25), 1);
      this.s5BeamsMat.uniforms.uOpacity.value =
        lanternAlpha * THREE.MathUtils.smoothstep(lanternZoom, 0.10, 0.65) * Math.min(1.0, 1.0 + flashIn * 0.2);
      this.s5BeamsMat.uniforms.uFlicker.value = lanternFlicker * beamSurge;
      this.s5BeamsMat.uniforms.uTime.value = this.elapsed;
      this.s5BeamsMat.uniforms.uExtendRight.value = extendRight;
    }

    // --- 9E. SECTION 06: "06 THE CINEMA — A HUNDRED STRANGERS DREAMED AS ONE." ---
    // Emerges cleanly out of the heavy lantern flash into 4-depth scroll parallax:
    //   Layer 1 (Back): Timber Cinema Hall & Stretched Linen Screen (`s6_room_screen`)
    //   Layer 2 (Screen): 40-Frame Scroll-Driven Galloping Horse (`horse_00..39`)
    //   Layer 3 (Atmosphere): Upper-Left Cinema Booth Volumetric Flickering Projector Beam
    //   Layer 4 (Mid-FG): Monumental 3-Line Depth Title ("06 THE CINEMA / A HUNDRED / STRANGERS / DREAMED AS ONE.")
    //   Layer 5 (Closest FG): Vintage Victorian Cinema Audience (`s6_audience`)
    this.s6RoomMesh.visible = isCinemaActive;
    this.s6HorseMesh.visible = isCinemaActive;
    this.s6ProjectorBeamMesh.visible = isCinemaActive;
    this.s6TitleMesh.visible = isCinemaActive;
    this.s6AudienceMesh.visible = isCinemaActive;

    if (isCinemaActive) {
      const dzS6 = Math.max(1.5, this.rig.camera.position.z - -4.0);
      const visS6H = 2.0 * dzS6 * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visS6W = visS6H * aspect;

      const cinemaArrive = THREE.MathUtils.smoothstep(masterProgress, CINEMA_FLASH_PEAK - 0.005, CINEMA_FULL);
      const cinemaAlpha =
        THREE.MathUtils.smoothstep(masterProgress, CINEMA_FLASH_PEAK - 0.005, CINEMA_FLASH_PEAK + 0.012) *
        (1.0 - studioAppear);
      const parallaxSigned = (cinemaT - 0.5) * 2.0; // -1.0 (entry) -> 0.0 (hero) -> +1.0 (end)

      // 1. Back Layer: Dark Timber Cinema Hall & Stretched Linen Screen (slowest background parallax)
      //    Scales forward smoothly during studioDive as camera steps through the silver linen screen into the Studio!
      const roomScale = 0.99 + cinemaT * 0.05 + studioDive * 0.52;
      const roomW = (isPortrait ? Math.max(visS6W * 1.18, visS6H * 1.06 * (4 / 3)) : visS6W * 1.20) * roomScale;
      const roomH = (isPortrait ? roomW * 0.75 : visS6H * 1.19) * roomScale;
      const roomBaseX = isPortrait ? 0 : visS6W * 0.058 * (1.0 - studioDive * 0.55);
      const roomBaseY = isPortrait ? -visS6H * 0.025 : visS6H * 0.032;
      const roomX = this.rig.camera.position.x * 0.72 + roomBaseX - parallaxSigned * visS6W * 0.016;
      const roomY = this.rig.camera.position.y * 0.72 + roomBaseY - parallaxSigned * visS6H * 0.012;

      this.s6RoomMesh.position.set(roomX, roomY, -4.0);
      this.s6RoomMesh.scale.set(roomW, roomH, 1);
      this.s6RoomMat.uniforms.uOpacity.value = cinemaAlpha;
      this.s6RoomMat.uniforms.uFlicker.value = lanternFlicker;
      this.s6RoomMat.uniforms.uTime.value = this.elapsed;

      // 2. Projected 40-Frame Galloping Horse (`horse_00..39`) locked inside the exact linen screen frame + scroll parallax!
      // Scrubs smoothly from horse entering left edge (frame 0) -> heroic centered gallop (~frame 18 at P=0.798) -> exiting right (frame 39 at CINEMA_END)
      const horseScrollProgress = THREE.MathUtils.clamp(
        (masterProgress - (CINEMA_FLASH_PEAK + 0.012)) / (CINEMA_END - (CINEMA_FLASH_PEAK + 0.012)),
        0,
        1
      );
      const targetHorseIdx = Math.round(horseScrollProgress * (HORSE_FRAME_COUNT - 1));
      const horseFrame = this.pipeline.getFrame('horse', targetHorseIdx, scrollDirection);
      if (horseFrame.bitmap) {
        this.uploadHorseBitmap(horseFrame.bitmap, horseFrame.index);
      }

      // Exact UV bounds of white linen cloth inside s6_room_screen_93f22747.webp: u[0.296..0.704], v[0.362..0.668]
      const screenW = roomW * 0.408;
      const screenH = roomH * 0.306;
      const screenCenterX = roomX;
      const screenCenterY = roomY + 0.015 * roomH;
      const gallopBob = this.reducedMotion ? 0 : Math.sin(horseScrollProgress * Math.PI * 12.0) * screenH * 0.012;

      this.s6HorseMesh.position.set(screenCenterX, screenCenterY - screenH * 0.045 + gallopBob, -3.96);
      this.s6HorseMesh.scale.set(screenW, screenH, 1);
      this.s6HorseMat.uniforms.uOpacity.value = cinemaAlpha * (1.0 - THREE.MathUtils.smoothstep(studioDive, 0.0, 0.45));
      this.s6HorseMat.uniforms.uFlicker.value = lanternFlicker;
      this.s6HorseMat.uniforms.uTime.value = this.elapsed;
      this.s6HorseMat.uniforms.uPlaneAspect.value = screenW / Math.max(0.01, screenH);
      this.s6HorseMat.uniforms.uSpriteAspect.value = 720 / 405;
      // Full-canvas horizontal sweep so aspect-locked horse enters from left screen edge and exits cleanly on the right
      this.s6HorseMat.uniforms.uParallaxShiftX.value = parallaxSigned * (isPortrait ? 0.04 : 0.14);

      // 3. Upper-Left Vintage Cinema Booth Volumetric Projector Beam sweeping down-right onto the screen
      this.s6ProjectorBeamMesh.position.set(this.rig.camera.position.x, this.rig.camera.position.y, -3.93);
      this.s6ProjectorBeamMesh.scale.set(visS6W * 1.06, visS6H * 1.06, 1);
      this.s6ProjectorBeamMat.uniforms.uOpacity.value =
        cinemaAlpha * THREE.MathUtils.smoothstep(cinemaArrive, 0.1, 0.95) * (1.0 - studioDive * 0.85);
      this.s6ProjectorBeamMat.uniforms.uFlicker.value = lanternFlicker;
      this.s6ProjectorBeamMat.uniforms.uTime.value = this.elapsed;
      const targetScreenU = THREE.MathUtils.clamp(0.5 + (screenCenterX - this.rig.camera.position.x) / Math.max(0.01, visS6W), 0.35, 0.78);
      const targetScreenV = THREE.MathUtils.clamp(0.5 + (screenCenterY - this.rig.camera.position.y) / Math.max(0.01, visS6H), 0.35, 0.72);
      this.s6ProjectorBeamMat.uniforms.uOrigin.value.set(
        isPortrait ? 0.14 : 0.245 - parallaxSigned * 0.012,
        isPortrait ? 0.86 : 0.848
      );
      this.s6ProjectorBeamMat.uniforms.uTarget.value.set(targetScreenU, targetScreenV);

      // 4. Mid-Parallax Layer (Slightly Behind the Galloping Horse & Audience for Depth + Crisp Readability)
      //    Glides smoothly off camera-left as camera steps forward through the screen into Section 07 Studio!
      const titleReveal = THREE.MathUtils.smoothstep(masterProgress, CINEMA_FLASH_PEAK + 0.012, CINEMA_FULL + 0.012);
      const titleExit = 1.0 - THREE.MathUtils.smoothstep(studioDive, 0.0, 0.36);
      const titleScale = THREE.MathUtils.lerp(0.93, 1.0, titleReveal) + cinemaT * 0.055 + studioDive * 0.18;
      const titleW = (isPortrait ? visS6W * 1.08 : visS6W * 0.78) * titleScale;
      const titleH = titleW * (1120 / 2560);
      this.s6TitleMesh.visible = titleReveal * titleExit > 0.01;
      this.s6TitleMesh.scale.set(titleW, titleH, 1);
      this.s6TitleMesh.position.set(
        this.rig.camera.position.x * 0.94 -
          (isPortrait ? visS6W * -0.02 : visS6W * 0.088) -
          parallaxSigned * visS6W * 0.026 -
          studioDive * visS6W * 0.24,
        this.rig.camera.position.y * 0.94 +
          (isPortrait ? visS6H * 0.248 : visS6H * 0.222) +
          parallaxSigned * visS6H * 0.022 +
          (1.0 - titleReveal) * visS6H * 0.04,
        -3.97
      );
      this.s6TitleMat.uniforms.uOpacity.value = titleReveal * titleExit * 0.98;
      this.s6TitleMat.uniforms.uBlurMix.value = this.reducedMotion ? 0 : (1.0 - titleReveal) * 0.32 + studioDive * 0.35;

      // 5. Closest Foreground Parallax Layer: Vintage Victorian Cinema Audience (`s6_audience_d61cefbd.webp`)
      //    Drops smoothly below frame as camera glides right over their heads toward the silver screen!
      const audScale = 1.0 + cinemaT * 0.075 + studioDive * 0.28;
      const audW = (isPortrait ? visS6W * 1.48 : visS6W * 1.08) * audScale;
      const audH = audW * 0.75;
      const audExit = 1.0 - THREE.MathUtils.smoothstep(studioDive, 0.05, 0.68);
      const audCenterY =
        this.rig.camera.position.y -
        visS6H * 0.5 +
        audH * (isPortrait ? 0.515 : 0.495) -
        (1.0 - cinemaArrive) * visS6H * 0.06 +
        parallaxSigned * visS6H * 0.018 -
        studioDive * visS6H * 0.30;
      const audCenterX =
        this.rig.camera.position.x + parallaxSigned * visS6W * 0.036;

      this.s6AudienceMesh.position.set(audCenterX, audCenterY, -3.86);
      this.s6AudienceMesh.scale.set(audW, audH, 1);
      this.s6AudienceMat.uniforms.uOpacity.value = cinemaAlpha * audExit;
      this.s6AudienceMat.uniforms.uFlicker.value = lanternFlicker;
      this.s6AudienceMat.uniforms.uTime.value = this.elapsed;
    }

    // --- 9F. HEAVY LANTERN-BEAM OPTICAL FLASH TRANSITION OVERLAY (Section 05 -> Section 06) ---
    this.s56FlashMesh.visible = cinemaFlashIntensity > 0.004;
    if (this.s56FlashMesh.visible) {
      const dzFl = Math.max(1.5, this.rig.camera.position.z - -3.80);
      const visFlH = 2.0 * dzFl * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visFlW = visFlH * aspect;
      this.s56FlashMesh.position.set(this.rig.camera.position.x, this.rig.camera.position.y, -3.80);
      this.s56FlashMesh.scale.set(visFlW * 1.08, visFlH * 1.08, 1);
      this.s56FlashMat.uniforms.uIntensity.value = cinemaFlashIntensity;
      this.s56FlashMat.uniforms.uPhase.value = cinemaFlashPhase;
      this.s56FlashMat.uniforms.uTime.value = this.elapsed;
      this.s56FlashMat.uniforms.uAspect.value = aspect;
    }

    // --- 9G. SECTION 07: "07 THE STUDIO — FIRE LIGHT FILMS" & SIGNATURE LOGO APPEARANCE ANIMATION ---
    // Emerges seamlessly through the burning silver-screen aperture into the timber soundstage!
    this.s7StageMesh.visible = isStudioActive;
    this.s7EmbersMesh.visible = isStudioActive;
    this.s7LogoMesh.visible = isStudioActive;
    this.s67PortalMesh.visible = studioPortalIntensity > 0.004;

    if (isStudioActive) {
      const dzS7 = Math.max(1.5, this.rig.camera.position.z - -4.0);
      const visS7H = 2.0 * dzS7 * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visS7W = visS7H * aspect;

      const stageEase = THREE.MathUtils.smoothstep(masterProgress, STUDIO_PORTAL_PEAK - 0.010, STUDIO_FULL + 0.015);
      const lightsUp = THREE.MathUtils.smoothstep(masterProgress, STUDIO_PORTAL_PEAK - 0.008, STUDIO_FULL + 0.012);
      // Signature scroll-driven Fire Light Films Logo Appearance Choreography (0.0 -> 1.0)
      const logoReveal = THREE.MathUtils.smoothstep(masterProgress, STUDIO_PORTAL_PEAK + 0.002, 0.974);
      const logoGlow = THREE.MathUtils.smoothstep(logoReveal, 0.25, 0.92);

      // 1. Clean-Plate Film Soundstage Background (exact 16:9 framing preserves left film-reel table & right lamp desk!)
      const stageAspect = 2720 / 1530;
      const coverW = Math.max(visS7W, visS7H * stageAspect);
      const coverH = coverW / stageAspect;
      const stageZoom = THREE.MathUtils.lerp(1.08, 1.005, stageEase) + studioT * 0.015;

      this.s7StageMesh.position.set(
        this.rig.camera.position.x * 0.85,
        this.rig.camera.position.y * 0.85 - (1.0 - stageEase) * visS7H * 0.018,
        -4.0
      );
      this.s7StageMesh.scale.set(coverW * stageZoom, coverH * stageZoom, 1);
      this.s7StageMat.uniforms.uOpacity.value = studioAppear;
      this.s7StageMat.uniforms.uLightsUp.value = lightsUp;
      this.s7StageMat.uniforms.uLogoGlow.value = logoGlow;
      this.s7StageMat.uniforms.uTime.value = this.elapsed;
      this.s7StageMat.uniforms.uFlicker.value = lanternFlicker;

      // 2. Floating Studio Golden Embers & Atmospheric Sparks
      this.s7EmbersMesh.position.set(this.rig.camera.position.x, this.rig.camera.position.y, -3.90);
      this.s7EmbersMesh.scale.set(visS7W * 1.06, visS7H * 1.06, 1);
      this.s7EmbersMat.uniforms.uOpacity.value =
        studioAppear * THREE.MathUtils.smoothstep(masterProgress, STUDIO_PORTAL_PEAK, 0.955);
      this.s7EmbersMat.uniforms.uTime.value = this.elapsed;

      // 3. Signature Animated Fire Light Films Circular Crest (`logo_a9eaed47.webp`)
      //    Quad is 1.48x larger than the emblem circle so the fiery amber corona breathes freely without clipping!
      const emblemTargetDiam = isPortrait ? visS7W * 0.52 : visS7H * 0.352;
      const logoScaleCurve = THREE.MathUtils.lerp(0.78, 1.0, THREE.MathUtils.smoothstep(logoReveal, 0.06, 0.84));
      const logoBreath = this.reducedMotion ? 1.0 : 1.0 + Math.sin(this.elapsed * 2.1) * 0.008 * logoGlow;
      const logoQuadSize = emblemTargetDiam * 1.48 * logoScaleCurve * logoBreath;
      const logoY =
        this.rig.camera.position.y +
        (isPortrait ? visS7H * 0.105 : visS7H * 0.082) -
        (1.0 - THREE.MathUtils.smoothstep(logoReveal, 0.0, 0.85)) * visS7H * 0.042;

      this.s7LogoMesh.visible = logoReveal > 0.005;
      this.s7LogoMesh.position.set(this.rig.camera.position.x, logoY, -3.84);
      this.s7LogoMesh.scale.set(logoQuadSize, logoQuadSize, 1);
      this.s7LogoMat.uniforms.uOpacity.value = studioAppear;
      this.s7LogoMat.uniforms.uReveal.value = logoReveal;
      this.s7LogoMat.uniforms.uTime.value = this.elapsed;
      this.s7LogoMat.uniforms.uFlicker.value = lanternFlicker;
    }

    // --- 9H. CREATIVE CINEMA -> STUDIO BURNING SILVER-SCREEN GOLDEN APERTURE PORTAL ---
    if (this.s67PortalMesh.visible) {
      const dzP = Math.max(1.5, this.rig.camera.position.z - -3.76);
      const visPH = 2.0 * dzP * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov * 0.5));
      const visPW = visPH * aspect;
      this.s67PortalMesh.position.set(this.rig.camera.position.x, this.rig.camera.position.y, -3.76);
      this.s67PortalMesh.scale.set(visPW * 1.08, visPH * 1.08, 1);
      this.s67PortalMat.uniforms.uProgress.value = studioPortalProg;
      this.s67PortalMat.uniforms.uIntensity.value = studioPortalIntensity;
      this.s67PortalMat.uniforms.uTime.value = this.elapsed;
      this.s67PortalMat.uniforms.uAspect.value = aspect;
    }

    // 10. Update GPU Stone Collision Sparks, Optical Bokeh Dust, Hero Falling Spark & Rising Campfire Embers
    const zoetropeEmberFade = 1.0 - THREE.MathUtils.smoothstep(zoetropeIris, 0.14, 0.65);
    this.particles.update(
      progress,
      this.elapsed,
      this.rig.camera,
      this.strikeOriginPos,
      this.heroSparkPos,
      act123Visible ? heroSparkOpacity : 0,
      heroSparkScale,
      heroSparkStreak,
      this.fireCenterPos,
      isShadowsVisible || act123Visible ? fireIntensity : 0,
      act123Visible ? strikeLightIntensity : 0,
      activeDofStrength,
      firePortal,
      isShadowsVisible ? (isPortrait ? -2.95 : -1.80) : 0,
      isShadowsVisible ? -3.8 : 0,
      zoetropeEmberFade
    );

    if (this.bloomPass) {
      const baseBloom = this.isMobile ? 0.22 : 0.30;
      this.bloomPass.strength =
        baseBloom +
        firePortal * 0.32 +
        cinemaFlashIntensity * 0.42 +
        studioPortalIntensity * 0.36;
    }

    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = this.elapsed;
      this.gradePass.uniforms.uSparkFlash.value = act123Visible
        ? strikePeak * sparkFlicker
        : Math.max(cinemaFlashIntensity * 0.55, studioPortalIntensity * 0.42);
      this.gradePass.uniforms.uFirePortal.value = firePortal;
    }

    // --- PASS 1: Render 3D PBR Cave & Backdrop into HDR+Depth RenderTarget (only during Act 1-3) ---
    if (act123Visible) {
      this.renderer.setRenderTarget(this.bgRenderTarget);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.bgScene, this.rig.camera);
      this.renderer.setRenderTarget(null);
    }

    // --- PASS 2 & 3: Composite Optical Bokeh Backdrop + Foreground + Selective HDR Bloom + ACES Grade ---
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.rig.camera);
    }

    // Keep scrolling flag acknowledged to satisfy strict noUnusedParameters
    void isScrolling;
  }

  public dispose(): void {
    this.pipeline.dispose();
    this.particles.dispose();
    this.manTexture.dispose();
    this.fireTexture.dispose();
    this.horseTexture.dispose();
    this.cliffGeo.dispose();
    this.dofBackdropMesh.geometry.dispose();
    this.dofBackdropMat.dispose();
    this.s3SkyMat.dispose();
    this.s3TitleMat.dispose();
    this.s3GroundExtMat.dispose();
    this.s3TheatreMat.dispose();
    this.s3PuppetsMat.dispose();
    this.s3FirepitMat.dispose();
    this.s3FgLeftMat.dispose();
    this.s3FgRightMat.dispose();
    this.s4WoodBgMat.dispose();
    this.s4DrumShadowMat.dispose();
    this.s4DrumMat.dispose();
    this.s5BgMat.dispose();
    this.s5TitleMat.dispose();
    this.s5DrumLensMat.dispose();
    this.s5LampMat.dispose();
    this.s5BeamsMat.dispose();
    this.s6RoomMat.dispose();
    this.s6HorseMat.dispose();
    this.s6ProjectorBeamMat.dispose();
    this.s6TitleMat.dispose();
    this.s6AudienceMat.dispose();
    this.s56FlashMat.dispose();
    this.s7StageMat.dispose();
    this.s7EmbersMat.dispose();
    this.s7LogoMat.dispose();
    this.s67PortalMat.dispose();
    this.bgRenderTarget.depthTexture?.dispose();
    this.bgRenderTarget.dispose();
    for (const tex of this.loadedTextures) tex.dispose();
    for (const synth of this.synthMaps) synth.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
