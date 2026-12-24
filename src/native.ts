import { Capacitor } from '@capacitor/core';
import { version } from '../package.json';

/** Manter igual a versionName em android/app/build.gradle. */
export const VERSION = version;

/** App instalado no Android: só consulta e navegação, para todos os papéis. */
export const isApp = Capacitor.isNativePlatform();

/** Endereço do app para enviar às pessoas. Dentro do Android a página tem um endereço interno. */
export const SITE = isApp ? 'https://mizaelyanse.github.io/Syncronag-Maps/' : location.origin + location.pathname;

/** Tela de celular, em pé ou deitado. A mesma condição está em styles.css. */
export const COMPACT = '(max-width: 760px), (max-height: 500px) and (pointer: coarse)';

/** Celular ou tablet, no navegador ou no aplicativo. */
export const isMobile = isApp || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** Download direto do APK, só para Android no navegador. Quando o app for para a Play Store, trocar por null. */
export const APK: string | null = !isApp && /Android/i.test(navigator.userAgent) ? `${SITE}syncronag-maps.apk` : null;
