// Lo mínimo para navegadores de tele algo antiguos (sintaxis antigua a propósito)
(function () {
  function def(o, k, f) { if (!o[k]) Object.defineProperty(o, k, { value: f, configurable: true, writable: true }); }
  function at(n) { n = Math.trunc(n) || 0; return this[n < 0 ? this.length + n : n]; }
  def(Array.prototype, 'at', at); def(String.prototype, 'at', at);
  def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  def(Element.prototype, 'replaceChildren', function () { while (this.firstChild) this.removeChild(this.firstChild); this.append.apply(this, arguments); });
  // Si el juego no llega a arrancar, decirlo en vez de quedarse en «Preparando la mesa»
  window.addEventListener('error', function () {
    var p = document.getElementById('hello');
    if (p && !window.magnate) p.textContent = 'Este navegador no puede abrir el juego. Actualízalo, prueba con otro o conecta un ordenador.';
  }, true);
}());
