export function message() {
  return 'Built with Node.js 24, served by Nginx.';
}

if (typeof document !== 'undefined') {
  document.querySelector('#message').textContent = message();
}
