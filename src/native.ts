import { Capacitor } from '@capacitor/core';
import { version } from '../package.json';

/** Manter igual a versionName em android/app/build.gradle. */
export const VERSION = version;

/** App instalado no Android: só consulta e navegação, para todos os papéis. */
export const isApp = Capacitor.isNativePlatform();

/** Endereço do app para enviar às pessoas. Dentro do Android a página tem um endereço interno. */
export const SITE = isApp ? 'https://mizaelyanse.github.io/Syncronag-Maps/' : location.origin + location.pathname;
