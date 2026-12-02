const printButton = document.getElementById('quote-print-button');
printButton.addEventListener('click', () => window.print());
window.addEventListener('load', () => { printButton.disabled = false; }, { once:true });
