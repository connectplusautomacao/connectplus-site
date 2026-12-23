(() => {
  const toggle = document.getElementById('primeReveal');
  const field = document.getElementById('password');
  function reveal(show) {
    field.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed',String(show));
    toggle.setAttribute('aria-label',show ? 'Ocultar senha' : 'Mostrar senha');
  }
  toggle.addEventListener('click',()=>reveal(field.type === 'password'));
  document.getElementById('loginForm').addEventListener('submit',()=>reveal(false));
})();