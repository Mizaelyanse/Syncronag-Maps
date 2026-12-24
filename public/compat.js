// Navegador antigo não entende o sistema e a tela ficaria branca. Aqui só entra o que navegador velho entende (ES5).
(function () {
  var tv = /[?&]tv(&|=|$)/.test(location.search), stage = 0;
  function say() {
    var root = document.getElementById('root');
    if (!root || root.childNodes.length) return;
    var v = (/Chrome\/(\d+)/.exec(navigator.userAgent) || [])[1], p = document.createElement('p');
    p.style.cssText = 'margin:12vh auto;max-width:34em;padding:0 24px;font:22px/1.5 sans-serif;color:#f5efe6;text-align:center';
    p.textContent = 'O navegador deste aparelho é antigo' + (v ? ' (versão ' + v + ')' : '') + ' e não abre o Syncronag Maps. Atualize o navegador na loja de aplicativos ou use outro aparelho.';
    document.body.style.background = '#2a2420';
    root.appendChild(p);
  }
  function old() {
    if (window.__pronto || stage) return;
    stage = 1;
    if (!tv) return say();
    var css = document.createElement('link'), js = document.createElement('script');
    css.rel = 'stylesheet'; css.href = './antiga/tv.css';
    js.src = './antiga/tv.js'; js.onerror = say;
    document.head.appendChild(css);
    document.head.appendChild(js);
    setTimeout(say, 20000);
  }
  // só erro de programa, antes de o sistema começar; falha de rede não conta
  addEventListener('error', function (e) { if (e.message) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', old); else old(); } });
  if (!('noModule' in document.createElement('script'))) addEventListener('DOMContentLoaded', old);
})();
