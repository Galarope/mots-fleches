// Chargé avant l'affichage pour éviter un éclair clair en mode sombre.
try {
  const t = localStorage.getItem('theme');
  if (t === 'clair' || t === 'sombre') document.documentElement.dataset.theme = t;
} catch { /* stockage indisponible : on suit le système */ }
