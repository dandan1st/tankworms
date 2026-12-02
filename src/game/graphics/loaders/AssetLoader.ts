import { AssetContainer, Scene, SceneLoader } from '@babylonjs/core';
import '@babylonjs/loaders/glTF';

export interface AssetLoadOptions {
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number, lengthComputable: boolean) => void;
  useCache?: boolean;
}

/**
 * Future-ready GLB/GLTF asset loading service backed by @babylonjs/loaders.
 * Does not load or bundle external models unless explicitly requested by a caller.
 */
export class AssetLoader {
  private scene: Scene;
  private containers = new Map<string, AssetContainer>();
  private inFlight = new Map<string, Promise<AssetContainer>>();

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public isGltfSupported(): boolean {
    return Boolean(
      SceneLoader.GetPluginForExtension('.glb') && SceneLoader.GetPluginForExtension('.gltf')
    );
  }

  public getCachedCount(): number {
    return this.containers.size;
  }

  public async loadAssetContainer(
    url: string,
    options: AssetLoadOptions = {}
  ): Promise<AssetContainer> {
    const { signal, onProgress, useCache = true } = options;
    if (signal?.aborted) {
      throw new DOMException(`Asset load aborted for ${url}`, 'AbortError');
    }

    if (useCache) {
      const cached = this.containers.get(url);
      if (cached) return cached;
      const pending = this.inFlight.get(url);
      if (pending) return pending;
    }

    const lastSlash = url.lastIndexOf('/');
    const rootUrl = lastSlash >= 0 ? url.slice(0, lastSlash + 1) : '';
    const fileName = lastSlash >= 0 ? url.slice(lastSlash + 1) : url;

    const promise = SceneLoader.LoadAssetContainerAsync(
      rootUrl,
      fileName,
      this.scene,
      (evt) => {
        onProgress?.(evt.loaded, evt.total, evt.lengthComputable);
      }
    )
      .then((container) => {
        if (signal?.aborted) {
          container.dispose();
          throw new DOMException(`Asset load aborted for ${url}`, 'AbortError');
        }
        if (useCache) {
          this.containers.set(url, container);
        }
        return container;
      })
      .finally(() => {
        this.inFlight.delete(url);
      });

    if (useCache) {
      this.inFlight.set(url, promise);
    }
    return promise;
  }

  public async instantiateFromUrl(
    url: string,
    namePrefix?: string,
    options: AssetLoadOptions = {}
  ) {
    const container = await this.loadAssetContainer(url, options);
    return container.instantiateModelsToScene(
      namePrefix ? (sourceName) => `${namePrefix}-${sourceName}` : undefined
    );
  }

  public dispose(): void {
    for (const container of this.containers.values()) {
      container.dispose();
    }
    this.containers.clear();
    this.inFlight.clear();
  }
}
