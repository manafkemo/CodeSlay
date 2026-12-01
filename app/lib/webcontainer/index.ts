import { WebContainer } from '@webcontainer/api';
import { WORK_DIR_NAME } from '~/utils/constants';
import { cleanStackTrace } from '~/utils/stacktrace';

interface WebContainerContext {
  loaded: boolean;
}

export interface LazyWebContainerPromise extends Promise<WebContainer> {
  __onLazyBoot?: (listener: (wc: WebContainer) => void) => () => void;
  __isBooted?: () => boolean;
}

export const webcontainerContext: WebContainerContext = import.meta.hot?.data.webcontainerContext ?? {
  loaded: false,
};

if (import.meta.hot) {
  import.meta.hot.data.webcontainerContext = webcontainerContext;
}

let bootPromise: Promise<WebContainer> | undefined = import.meta.hot?.data.webcontainerBootPromise;
let bootedInstance: WebContainer | undefined = import.meta.hot?.data.webcontainerInstance;

const bootListeners = new Set<(wc: WebContainer) => void>();

function ensureWebContainerBooted(): Promise<WebContainer> {
  if (bootPromise) {
    return bootPromise;
  }

  bootPromise = Promise.resolve()
    .then(() => {
      return WebContainer.boot({
        coep: 'credentialless',
        workdirName: WORK_DIR_NAME,
        forwardPreviewErrors: true,
      });
    })
    .then(async (instance) => {
      const { workbenchStore } = await import('~/lib/stores/workbench');

      const response = await fetch('/inspector-script.js');
      const inspectorScript = await response.text();
      await instance.setPreviewScript(inspectorScript);

      instance.on('preview-message', (message) => {
        console.log('WebContainer preview message:', message);

        if (message.type === 'PREVIEW_UNCAUGHT_EXCEPTION' || message.type === 'PREVIEW_UNHANDLED_REJECTION') {
          const isPromise = message.type === 'PREVIEW_UNHANDLED_REJECTION';
          const title = isPromise ? 'Unhandled Promise Rejection' : 'Uncaught Exception';
          workbenchStore.actionAlert.set({
            type: 'preview',
            title,
            description: 'message' in message ? message.message : 'Unknown error',
            content: `Error occurred at ${message.pathname}${message.search}${message.hash}\nPort: ${message.port}\n\nStack trace:\n${cleanStackTrace(message.stack || '')}`,
            source: 'preview',
          });
        }
      });

      bootedInstance = instance;
      webcontainerContext.loaded = true;

      if (import.meta.hot) {
        import.meta.hot.data.webcontainerInstance = instance;
      }

      for (const listener of bootListeners) {
        try {
          listener(instance);
        } catch (error) {
          console.error('WebContainer boot listener failed:', error);
        }
      }

      bootListeners.clear();

      return instance;
    });

  if (import.meta.hot) {
    import.meta.hot.data.webcontainerBootPromise = bootPromise;
  }

  return bootPromise;
}

function createLazyWebContainer(): LazyWebContainerPromise {
  const lazy: LazyWebContainerPromise = {
    [Symbol.toStringTag]: 'Promise',
    then<TResult1 = WebContainer, TResult2 = never>(
      onfulfilled?: ((value: WebContainer) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return ensureWebContainerBooted().then(onfulfilled, onrejected);
    },
    catch<TResult = never>(
      onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null,
    ): Promise<WebContainer | TResult> {
      return ensureWebContainerBooted().catch(onrejected);
    },
    finally(onfinally?: (() => void) | null): Promise<WebContainer> {
      return ensureWebContainerBooted().finally(onfinally);
    },
    __onLazyBoot(listener: (wc: WebContainer) => void) {
      if (bootedInstance) {
        listener(bootedInstance);
        return () => undefined;
      }

      bootListeners.add(listener);

      return () => {
        bootListeners.delete(listener);
      };
    },
    __isBooted() {
      return Boolean(bootedInstance || bootPromise);
    },
  };

  return lazy;
}

export let webcontainer: Promise<WebContainer> = new Promise(() => {
  // noop for ssr
});

if (!import.meta.env.SSR) {
  webcontainer = import.meta.hot?.data.webcontainer ?? createLazyWebContainer();

  if (import.meta.hot) {
    import.meta.hot.data.webcontainer = webcontainer;
  }
}
