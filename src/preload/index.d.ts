import type { LabBoxApi } from '@shared/index';

declare global {
  interface Window {
    labbox: LabBoxApi;
  }
}
