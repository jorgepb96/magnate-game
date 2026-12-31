// Si el juego no arranca, decirlo en vez de dejar la pantalla en blanco (sintaxis antigua a propósito)
(function () {
  function tell(msg) { var b = document.getElementById('boot'); if (b) b.textContent = msg; }
  window.addEventListener('error', function () { tell('Este navegador no puede abrir el juego. Actualízalo o prueba con Chrome o Safari.'); }, true);
  setTimeout(function () { tell('Está tardando más de lo normal. Comprueba el wifi y recarga la página.'); }, 8000);
}());
