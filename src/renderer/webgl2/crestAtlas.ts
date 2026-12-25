// src/renderer/webgl2/crestAtlas.ts
// Lazy-streaming 256x256 x 64-layer WebGL2 TEXTURE_2D_ARRAY for esports team crests
// and custom holographic shield emblems. Keeps ShieldBatcher at 1 draw call per frame.

import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { type AnisoInfo, createTexture2DArray, uploadTexture2DArrayLayer } from './glUtils';

const CREST_TEX_SIZE = 256;
const MAX_CREST_LAYERS = 64;

interface CrestSlot {
  readonly layer: number;
  readonly url: string;
  image: HTMLImageElement | null;
  loaded: boolean;
  failed: boolean;
  uploaded: boolean;
}

export class CrestAtlas2DArray {
  private tex: WebGLTexture | null = null;
  private scratchCanvas: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;
  private readonly slotsByUrl = new Map<string, CrestSlot>();
  private readonly pendingUpload: CrestSlot[] = [];
  private nextLayer = 1; // Layer 0 is reserved for "no crest" (transparent)

  public init(gl: WebGL2RenderingContext, aniso: AnisoInfo): void {
    this.destroy(gl);
    this.tex = createTexture2DArray(gl, CREST_TEX_SIZE, MAX_CREST_LAYERS, aniso, [0, 0, 0, 0]);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = CREST_TEX_SIZE;
      c.height = CREST_TEX_SIZE;
      this.scratchCanvas = c;
      this.scratchCtx = c.getContext('2d');
    }
  }

  public getTexture(): WebGLTexture | null {
    return this.tex;
  }

  /**
   * O(1) hot-path lookup. Returns the uploaded TEXTURE_2D_ARRAY layer index (1..63),
   * or 0 if not yet loaded/empty. Triggers async image fetch once per unique URL.
   */
  public resolveLayer(assetKeyOrUrl: string | undefined | null): number {
    if (!assetKeyOrUrl) return 0;
    const url = resolveNarrativeMediaUrl(assetKeyOrUrl);
    if (!url) return 0;

    let slot = this.slotsByUrl.get(url);
    if (slot) {
      return slot.uploaded ? slot.layer : 0;
    }

    if (this.nextLayer >= MAX_CREST_LAYERS) return 0;
    const layer = this.nextLayer++;
    slot = {
      layer,
      url,
      image: null,
      loaded: false,
      failed: false,
      uploaded: false,
    };
    this.slotsByUrl.set(url, slot);

    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!slot || slot.failed) return;
        slot.image = img;
        slot.loaded = true;
        this.pendingUpload.push(slot);
      };
      img.onerror = () => {
        if (slot) slot.failed = true;
      };
      img.src = url;
    }

    return 0;
  }

  /**
   * Flushes any newly decoded crest images into the TEXTURE_2D_ARRAY once per frame.
   */
  public syncPendingUploads(gl: WebGL2RenderingContext): void {
    if (!this.tex || !this.scratchCanvas || this.pendingUpload.length === 0) return;

    let dirty = false;
    while (this.pendingUpload.length > 0) {
      const slot = this.pendingUpload.pop()!;
      if (slot.uploaded || slot.failed || !slot.image) continue;
      uploadTexture2DArrayLayer(
        gl,
        this.tex,
        slot.layer,
        CREST_TEX_SIZE,
        slot.image,
        this.scratchCanvas,
        this.scratchCtx
      );
      slot.uploaded = true;
      slot.image = null; // Release DOM image reference once resident on GPU
      dirty = true;
    }

    if (dirty) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    }
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.tex) {
      gl.deleteTexture(this.tex);
      this.tex = null;
    }
    this.slotsByUrl.clear();
    this.pendingUpload.length = 0;
    this.nextLayer = 1;
    this.scratchCanvas = null;
    this.scratchCtx = null;
  }
}
