// Módulos da tela leem o endereço ao carregar. No teste não há navegador.
(globalThis as any).location ??= { origin: 'http://teste', pathname: '/', search: '', hash: '' };
(globalThis as any).matchMedia ??= () => ({ matches: false, addEventListener() {} });
