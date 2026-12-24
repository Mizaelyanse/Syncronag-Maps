// O que navegador antigo de TV não tem. Lista curta de propósito: trocar os iteradores nativos quebra a conversa com o motor do mapa no Chrome 69.
import 'core-js/actual/global-this';
import 'core-js/actual/array/at';
import 'core-js/actual/array/find-last';
import 'core-js/actual/array/find-last-index';
import 'core-js/actual/array/flat';
import 'core-js/actual/array/flat-map';
import 'core-js/actual/array/to-sorted';
import 'core-js/actual/array/to-reversed';
import 'core-js/actual/array/to-spliced';
import 'core-js/actual/array/with';
import 'core-js/actual/typed-array/at';
import 'core-js/actual/object/from-entries';
import 'core-js/actual/object/has-own';
import 'core-js/actual/string/at';
import 'core-js/actual/string/match-all';
import 'core-js/actual/string/replace-all';
import 'core-js/actual/promise/all-settled';
import 'core-js/actual/promise/any';
import 'core-js/actual/promise/with-resolvers';
import 'core-js/actual/queue-microtask';

// até o Chrome 74, postMessage só aceita a lista, e não { transfer: [...] }
const list = (o: any) => (o && !Array.isArray(o) ? o.transfer ?? [] : o ?? []);
export function plainPost(target: { postMessage: (...a: any[]) => void }) {
  const post = target.postMessage;
  target.postMessage = function (this: any, message: any, options?: any) { return post.call(this, message, list(options)); };
}
