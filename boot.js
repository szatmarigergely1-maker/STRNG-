// Hosted copies load editable ES modules. A downloaded copy also works via file://.
const entry = document.createElement('script');
if (location.protocol === 'file:') {
  entry.src = './file-app.js';
} else {
  entry.type = 'module';
  entry.src = './app.js';
}
entry.addEventListener('error', () => {
  const hint = document.getElementById('startup-hint');
  if (hint) hint.textContent = 'Az alkalmazásfájl nem nyílt meg. A letöltött ZIP-et csomagold ki teljesen, majd nyisd meg az index.html fájlt a böngésződben.';
});
document.head.append(entry);
