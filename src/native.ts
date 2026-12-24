import { Capacitor } from '@capacitor/core';

/** App instalado no Android: só consulta e navegação, para todos os papéis. */
export const isApp = Capacitor.isNativePlatform();

/** Endereço do app para enviar às pessoas. Dentro do Android a página tem um endereço interno. */
export const SITE = isApp ? 'https://mizaelyanse.github.io/Syncronag-Maps/' : location.origin + location.pathname;
